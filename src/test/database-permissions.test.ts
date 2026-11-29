// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const owner = "11111111-1111-4111-8111-111111111111";
const staff = "22222222-2222-4222-8222-222222222222";
const db = new PGlite();

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
  `);
  const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
  for (const entry of journal.entries) {
    await db.exec(readFileSync(`drizzle/migrations/${entry.tag}.sql`, "utf8"));
  }
  await db.exec(`
    INSERT INTO auth.users(id,email) VALUES ('${owner}', 'owner@example.test'), ('${staff}', 'staff@example.test');
    INSERT INTO public.user_roles(user_id,role) VALUES ('${owner}', 'admin'), ('${staff}', 'staff');
  `);
}, 30000);
afterAll(async () => { await db.close(); });

async function asUser<T>(id: string, query: string, params: unknown[] = []) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${id}',false);`);
  try { return await db.query<T>(query, params); }
  finally { await db.exec("RESET ROLE;"); }
}

describe("Roles activos y operaciones atómicas", () => {
  it("el dueño con un único rol admin lee productos y todas las operaciones", async () => {
    const { rows } = await asUser<{ n: number }>(owner, "SELECT count(*)::int AS n FROM public.productos");
    expect(rows[0]?.n).toBe(3);
    const roles = await db.query<{ role: string }>("SELECT role FROM public.user_roles WHERE user_id = $1", [owner]);
    expect(roles.rows).toEqual([{ role: "admin" }]);
    for (const table of ["ventas", "ventas_detalle", "compras", "compras_detalle"]) {
      const result = await asUser<{ n: number }>(owner, `SELECT count(*)::int AS n FROM public.${table}`);
      expect(result.rows[0]?.n).toBe(0);
    }
  });

  it("el empleado activo lee productos pero no puede editarlos", async () => {
    const { rows } = await asUser<{ n: number }>(staff, "SELECT count(*)::int AS n FROM public.productos");
    expect(rows[0]?.n).toBe(3);
    const result = await asUser<{ id: string }>(staff, "UPDATE public.productos SET precio_unidad = 1 RETURNING id");
    expect(result.rows).toEqual([]);
  });

  it("nadie recibe rol automáticamente y no se permiten roles duplicados", async () => {
    await expect(db.exec(`INSERT INTO public.user_roles(user_id,role) VALUES ('${owner}', 'staff')`)).rejects.toThrow(/unique/i);
    await db.exec("INSERT INTO auth.users(id,email) VALUES ('33333333-3333-4333-8333-333333333333','unassigned@example.test')");
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.user_roles WHERE user_id = '33333333-3333-4333-8333-333333333333'");
    expect(rows[0]?.n).toBe(0);
  });

  it("un empleado inactivo no lee productos ni registra compras o ventas", async () => {
    await db.exec(`UPDATE public.profiles SET activo = false WHERE id = '${staff}'`);
    try {
      const { rows } = await asUser<{ n: number }>(staff, "SELECT count(*)::int AS n FROM public.productos");
      expect(rows[0]?.n).toBe(0);
      await expect(asUser(staff, "SELECT public.registrar_compra('Prueba','[]'::jsonb)")).rejects.toThrow(/no autorizado/i);
      await expect(asUser(staff, "SELECT public.registrar_venta('[]'::jsonb,'nequi',null)")).rejects.toThrow(/no autorizado/i);
    } finally { await db.exec(`UPDATE public.profiles SET activo = true WHERE id = '${staff}'`); }
  });

  it("comprar por canasta actualiza costo y stock, vender una canasta descuenta 30 unidades", async () => {
    const product = (await db.query<{ id: string }>("SELECT id FROM public.productos WHERE nombre = 'Poker'")).rows[0];
    if (!product) throw new Error("Missing seeded product");
    const items = JSON.stringify([{ producto_id: product.id, tipo: "canasta", cantidad: 2, costo: 90000 }]);
    await asUser(owner, "SELECT public.registrar_compra('Prueba', $1::jsonb)", [items]);
    let result = await asUser<{ stock_unidades: number; costo_unidad: string }>(owner, "SELECT stock_unidades,costo_unidad FROM public.productos WHERE id=$1", [product.id]);
    expect(result.rows[0]).toEqual({ stock_unidades: 125, costo_unidad: "3000.00" });
    await asUser(owner, "SELECT public.registrar_venta($1::jsonb,'nequi',null)", [JSON.stringify([{ producto_id: product.id, tipo: "canasta", cantidad: 1 }])]);
    result = await asUser(owner, "SELECT stock_unidades,costo_unidad FROM public.productos WHERE id=$1", [product.id]);
    expect(result.rows[0]).toEqual({ stock_unidades: 95, costo_unidad: "3000.00" });
    const details = await asUser<{ unidades_totales: number }>(owner, "SELECT unidades_totales FROM public.ventas_detalle");
    expect(details.rows[0]?.unidades_totales).toBe(30);
  });

  it("comprar unidades actualiza el costo unitario y costo cero conserva el anterior", async () => {
    const product = (await db.query<{ id: string }>("SELECT id FROM public.productos WHERE nombre = 'Águila'")).rows[0];
    if (!product) throw new Error("Missing seeded product");
    for (const costo of [2800, 0]) {
      await asUser(staff, "SELECT public.registrar_compra('Prueba',$1::jsonb)", [JSON.stringify([{ producto_id: product.id, tipo: "unidad", cantidad: 1, costo }])]);
      const result = await asUser<{ costo_unidad: string }>(staff, "SELECT costo_unidad FROM public.productos WHERE id=$1", [product.id]);
      expect(result.rows[0]?.costo_unidad).toBe("2800.00");
    }
  });
});