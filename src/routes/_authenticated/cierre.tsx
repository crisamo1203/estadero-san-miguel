import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { cop, metodos } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/cierre")({
  head: () => ({
    meta: [
      { title: "Balance y cierre — Estadero San Miguel" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "description", content: "Balance diario de ventas y compras." },
      { property: "og:title", content: "Balance y cierre — Estadero San Miguel" },
      { property: "og:description", content: "Balance diario de ventas y compras." },
    ],
  }),
  component: Cierre,
});

const hoy = () => new Date().toLocaleDateString("en-CA");

function Cierre() {
  const [dia, setDia] = useState(hoy());

  const { data, isLoading } = useQuery({
    queryKey: ["cierre", dia],
    queryFn: async () => {
      const ini = new Date(`${dia}T00:00:00`);
      const fin = new Date(ini.getTime() + 86400000);

      const [ventasRes, comprasRes] = await Promise.all([
        supabase
          .from("ventas")
          .select("id,total,metodo_pago,ventas_detalle(unidades_totales,subtotal,productos(nombre))")
          .gte("created_at", ini.toISOString())
          .lt("created_at", fin.toISOString()),
        supabase
          .from("compras")
          .select("id,total,proveedor,created_at")
          .gte("created_at", ini.toISOString())
          .lt("created_at", fin.toISOString())
          .order("created_at", { ascending: false }),
      ]);

      if (ventasRes.error) throw ventasRes.error;
      if (comprasRes.error) throw comprasRes.error;

      const ventas = ventasRes.data ?? [];
      const compras = comprasRes.data ?? [];

      const porMetodo: Record<string, number> = {};
      const porMarca: Record<string, { u: number; v: number }> = {};

      for (const v of ventas) {
        porMetodo[v.metodo_pago] = (porMetodo[v.metodo_pago] ?? 0) + Number(v.total);
        for (const d of v.ventas_detalle ?? []) {
          const n = (d.productos as { nombre: string } | null)?.nombre ?? "?";
          porMarca[n] ??= { u: 0, v: 0 };
          porMarca[n].u += d.unidades_totales;
          porMarca[n].v += Number(d.subtotal);
        }
      }

      const totalCompras = compras.reduce((acc, c) => acc + Number(c.total), 0);

      return {
        nVentas: ventas.length,
        nCompras: compras.length,
        compras,
        totalCompras,
        porMetodo,
        porMarca,
      };
    },
  });

  const totalVentas = Object.values(data?.porMetodo ?? {}).reduce((a, b) => a + b, 0);
  const totalCompras = data?.totalCompras ?? 0;
  const balanceNeto = totalVentas - totalCompras;
  const efectivo = data?.porMetodo["efectivo"] ?? 0;

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl font-extrabold">Balance y cierre</h2>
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
            <p className="text-sm font-medium opacity-80">
              Ventas del día · {data?.nVentas ?? 0} ventas
            </p>
            <p className="text-4xl font-extrabold">{cop(totalVentas)}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Compras del día ({data?.nCompras ?? 0})</p>
              <p className="text-2xl font-extrabold text-destructive">{cop(totalCompras)}</p>
            </div>
            <div className="rounded-3xl bg-card p-4">
              <p className="text-sm text-muted-foreground">Balance (Ventas - Compras)</p>
              <p className={`text-2xl font-extrabold ${balanceNeto >= 0 ? "text-success" : "text-destructive"}`}>
                {cop(balanceNeto)}
              </p>
            </div>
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

          <div className="rounded-3xl bg-card p-4">
            <h3 className="mb-2 font-bold">Por método de pago</h3>
            {metodos.map((m) => (
              <div key={m.id} className="flex justify-between py-1">
                <span>{m.label}</span>
                <span className="font-bold">{cop(data?.porMetodo[m.id] ?? 0)}</span>
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-card p-4">
            <h3 className="mb-2 font-bold">Compras registradas ese día</h3>
            {(data?.compras.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Sin compras en esta fecha.</p>
            ) : (
              <div className="space-y-1.5 text-sm">
                {data?.compras.map((c) => (
                  <div key={c.id} className="flex justify-between py-1">
                    <span className="truncate">{c.proveedor}</span>
                    <span className="font-bold">{cop(Number(c.total))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-card p-4">
            <h3 className="mb-2 font-bold">Unidades vendidas por producto</h3>
            {Object.keys(data?.porMarca ?? {}).length === 0 && (
              <p className="text-sm text-muted-foreground">Sin ventas.</p>
            )}
            {Object.entries(data?.porMarca ?? {}).map(([n, x]) => (
              <div key={n} className="flex justify-between py-1">
                <span>{n}</span>
                <span>
                  <b>{x.u}</b> unid. · {cop(x.v)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
