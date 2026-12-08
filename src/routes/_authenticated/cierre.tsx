import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cop, metodos } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/cierre")({
  head: () => ({
    meta: [
      { title: "Balance — Estadero San Miguel" },
      { name: "description", content: "Balance diario de ventas, caja y compras." },
    ],
  }),
  component: Balance,
});

const hoy = () => new Date().toLocaleDateString("en-CA");

type CompraResumen = {
  id: string;
  proveedor: string;
  total: number;
  created_at: string;
  compras_detalle: {
    id: string;
    tipo: "unidad" | "canasta";
    cantidad: number;
    unidades_totales: number;
    subtotal: number;
    productos: { nombre: string } | null;
  }[];
};

function Balance() {
  const [dia, setDia] = useState(hoy());
  const { data, isLoading } = useQuery({
    queryKey: ["balance", dia],
    queryFn: async () => {
      const ini = new Date(`${dia}T00:00:00`);
      const fin = new Date(ini.getTime() + 86400000);

      const [{ data: ventas, error: errV }, { data: compras, error: errC }] = await Promise.all([
        supabase
          .from("ventas")
          .select("id,total,metodo_pago,ventas_detalle(unidades_totales,subtotal,productos(nombre))")
          .gte("created_at", ini.toISOString())
          .lt("created_at", fin.toISOString()),
        supabase
          .from("compras")
          .select("id,proveedor,total,created_at,compras_detalle(id,tipo,cantidad,unidades_totales,subtotal,productos(nombre))")
          .gte("created_at", ini.toISOString())
          .lt("created_at", fin.toISOString())
          .order("created_at", { ascending: false }),
      ]);

      if (errV) throw errV;
      if (errC) throw errC;

      const porMetodo: Record<string, number> = {};
      const porMarca: Record<string, { u: number; v: number }> = {};
      for (const v of ventas ?? []) {
        porMetodo[v.metodo_pago] = (porMetodo[v.metodo_pago] ?? 0) + Number(v.total);
        for (const d of v.ventas_detalle ?? []) {
          const n = (d.productos as { nombre: string } | null)?.nombre ?? "?";
          porMarca[n] ??= { u: 0, v: 0 };
          porMarca[n].u += d.unidades_totales;
          porMarca[n].v += Number(d.subtotal);
        }
      }

      const listaCompras = (compras ?? []) as unknown as CompraResumen[];
      const totalCompras = listaCompras.reduce((acc, c) => acc + Number(c.total || 0), 0);
      const porProveedor: Record<string, number> = {};
      const itemsComprados: Record<string, { u: number; c: number }> = {};

      for (const c of listaCompras) {
        const prov = c.proveedor || "Sin proveedor";
        porProveedor[prov] = (porProveedor[prov] ?? 0) + Number(c.total || 0);
        for (const d of c.compras_detalle ?? []) {
          const n = d.productos?.nombre ?? "?";
          itemsComprados[n] ??= { u: 0, c: 0 };
          itemsComprados[n].u += Number(d.unidades_totales || 0);
          itemsComprados[n].c += Number(d.subtotal || 0);
        }
      }

      return {
        nVentas: ventas?.length ?? 0,
        porMetodo,
        porMarca,
        nCompras: listaCompras.length,
        totalCompras,
        porProveedor,
        itemsComprados,
      };
    },
  });

  const totalVentas = Object.values(data?.porMetodo ?? {}).reduce((a, b) => a + b, 0);
  const efectivo = data?.porMetodo["efectivo"] ?? 0;
  const totalCompras = data?.totalCompras ?? 0;
  const diferenciaCajaVsCompras = totalVentas - totalCompras;

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl font-extrabold">Balance</h2>
        <input
          type="date"
          value={dia}
          onChange={(e) => setDia(e.target.value)}
          className="h-11 rounded-xl border border-input bg-card px-2"
        />
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Cargando...</p>
      ) : (
        <>
          <div className="rounded-3xl bg-primary p-5 text-primary-foreground">
            <p className="text-sm font-medium opacity-80">Ventas del día · {data?.nVentas ?? 0} ventas</p>
            <p className="text-4xl font-extrabold">{cop(totalVentas)}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Efectivo en caja</p>
              <p className="text-2xl font-extrabold text-success">{cop(efectivo)}</p>
            </div>
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Digital / Tarjeta</p>
              <p className="text-2xl font-extrabold">{cop(totalVentas - efectivo)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Compras del día ({data?.nCompras ?? 0})</p>
              <p className="text-2xl font-extrabold text-destructive">{cop(totalCompras)}</p>
            </div>
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Ventas − Compras</p>
              <p className="text-2xl font-extrabold">{cop(diferenciaCajaVsCompras)}</p>
            </div>
          </div>

          <div className="rounded-3xl bg-card p-4">
            <h3 className="mb-2 font-bold">Ventas por método de pago</h3>
            {metodos.map((m) => (
              <div key={m.id} className="flex justify-between py-1">
                <span>{m.label}</span>
                <span className="font-bold">{cop(data?.porMetodo[m.id] ?? 0)}</span>
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-card p-4">
            <h3 className="mb-2 font-bold">Unidades vendidas por producto</h3>
            {Object.keys(data?.porMarca ?? {}).length === 0 && (
              <p className="text-sm text-muted-foreground">Sin ventas en esta fecha.</p>
            )}
            {Object.entries(data?.porMarca ?? {}).map(([n, x]) => (
              <div key={n} className="flex justify-between py-1">
                <span>{n}</span>
                <span>
                  <b>{x.u}</b> und. · {cop(x.v)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-3xl bg-card p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Resumen de compras</h3>
              <span className="text-sm font-extrabold">{cop(totalCompras)}</span>
            </div>

            {Object.keys(data?.porProveedor ?? {}).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin compras registradas en esta fecha.</p>
            ) : (
              <>
                <div className="space-y-1 border-b border-border/60 pb-2 text-sm">
                  <p className="text-xs font-semibold text-muted-foreground">Por proveedor</p>
                  {Object.entries(data?.porProveedor ?? {}).map(([prov, monto]) => (
                    <div key={prov} className="flex justify-between py-0.5">
                      <span>{prov}</span>
                      <span className="font-bold">{cop(monto)}</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 text-sm">
                  <p className="text-xs font-semibold text-muted-foreground">Mercancía comprada</p>
                  {Object.entries(data?.itemsComprados ?? {}).map(([n, x]) => (
                    <div key={n} className="flex justify-between py-0.5">
                      <span>{n}</span>
                      <span>
                        <b>+{x.u}</b> und. · {cop(x.c)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
