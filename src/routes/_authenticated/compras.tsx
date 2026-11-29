import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { costoPorUnidad, costoSugerido, unidadesMovimiento } from "@/lib/inventario-calculos";
import { cop } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/compras")({
  head: () => ({ meta: [{ title: "Compras — Estadero San Miguel" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "description", content: "Entrada de mercancía." }, { property: "og:title", content: "Compras — Estadero San Miguel" }, { property: "og:description", content: "Entrada de mercancía." }] }),
  component: Compras,
});

type Item = { producto_id: string; tipo: "canasta" | "unidad"; cantidad: number; costo: number };

function Compras() {
  const { data: productos = [] } = useQuery(productosQuery);
  const qc = useQueryClient();
  const [proveedor, setProveedor] = useState("Bavaria");
  const [items, setItems] = useState<Item[]>([]);
  const [prod, setProd] = useState("");
  const [tipo, setTipo] = useState<Item["tipo"]>("canasta");
  const [cant, setCant] = useState("1");
  const [costo, setCosto] = useState("");
  const [busy, setBusy] = useState(false);

  const recientes = useQuery({
    queryKey: ["compras"],
    queryFn: async () => (await supabase.from("compras").select("*").order("created_at", { ascending: false }).limit(5)).data ?? [],
  });

  const prodSel = productos.find((p) => p.id === prod);

  function seleccionarProducto(id: string) {
    setProd(id);
    const p = productos.find((x) => x.id === id);
    if (!p || p.costo_unidad <= 0) {
      setCosto("");
      return;
    }
    const sugerido = costoSugerido(p.costo_unidad, p.unidades_por_canasta, tipo);
    setCosto(String(sugerido));
  }

  function cambiarTipo(nuevoTipo: Item["tipo"]) {
    setTipo(nuevoTipo);
    if (!prodSel || prodSel.costo_unidad <= 0) { setCosto(""); return; }
    const sugerido =
      costoSugerido(prodSel.costo_unidad, prodSel.unidades_por_canasta, nuevoTipo);
    setCosto(String(sugerido));
  }

  function agregar() {
    const n = Number(cant);
    if (!prod || !Number.isSafeInteger(n) || n <= 0) {
      toast.error("Elige producto y cantidad");
      return;
    }
    setItems((x) => [...x, { producto_id: prod, tipo, cantidad: n, costo: Number(costo || 0) }]);
    setCant("1");
    setCosto("");
    setProd("");
  }

  async function guardar() {
    if (!items.length) return;
    setBusy(true);
    const { error } = await supabase.rpc("registrar_compra", { _proveedor: proveedor, _items: items });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Compra registrada, stock y costos actualizados");
    setItems([]);
    qc.invalidateQueries();
  }

  const nombre = (id: string) => productos.find((p) => p.id === id)?.nombre ?? "";
  const total = items.reduce((s, i) => s + i.costo * i.cantidad, 0);
  const field = "h-14 w-full rounded-2xl border border-input bg-card px-4 text-lg outline-none focus:ring-2 focus:ring-ring";

  const costoNum = Number(costo || 0);
  const cantNum = Number(cant || 0);
  const costoUnitarioPreview =
    prodSel && costoNum > 0
      ? tipo === "canasta"
        ? costoPorUnidad(costoNum, prodSel.unidades_por_canasta)
        : costoNum
      : 0;
  const unidadesEntranPreview =
    prodSel && cantNum > 0 ? unidadesMovimiento(cantNum, prodSel.unidades_por_canasta, tipo) : 0;

  return (
    <div className="space-y-4 p-4">
      <h2 className="text-2xl font-extrabold">Entrada de mercancía</h2>
      <input className={field} placeholder="Proveedor" value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
      <div className="space-y-3 rounded-3xl bg-card p-4">
        <select aria-label="Producto" className={field + " bg-background"} value={prod} onChange={(e) => seleccionarProducto(e.target.value)}>
          <option value="">Producto...</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({p.unidades_por_canasta} u./can.)
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          {(["canasta", "unidad"] as const).map((t) => (
            <Button variant="ghost"
              type="button"
              key={t}
              onClick={() => cambiarTipo(t)}
              className={`h-14 rounded-2xl text-lg font-bold ${tipo === t ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
            >
              {t === "canasta" ? "Canastas" : "Unidades"}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            className={field + " bg-background"}
            inputMode="numeric"
            aria-label="Cantidad"
            placeholder="Cantidad"
            value={cant}
            onChange={(e) => setCant(e.target.value.replace(/\D/g, ""))}
          />
          <input
            className={field + " bg-background"}
            inputMode="numeric"
            aria-label="Costo de compra"
            placeholder={`Costo c/${tipo === "canasta" ? "canasta" : "unidad"}`}
            value={costo}
            onChange={(e) => setCosto(e.target.value.replace(/\D/g, ""))}
          />
        </div>

        {prodSel && (
          <div className="flex items-center justify-between rounded-2xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
            <span>Entran: <b className="text-foreground">+{unidadesEntranPreview} unid.</b></span>
            {costoUnitarioPreview > 0 && (
              <span>Costo/unid.: <b className="text-foreground">{cop(costoUnitarioPreview)}</b></span>
            )}
          </div>
        )}

        <Button variant="ghost" type="button" onClick={agregar} className="h-14 w-full rounded-2xl bg-secondary text-lg font-bold">
          + Agregar
        </Button>
      </div>

      {items.length > 0 && (
        <div className="rounded-3xl bg-card p-4">
          <ul className="space-y-2">
            {items.map((i, k) => (
              <li key={k} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {i.cantidad} {i.tipo === "canasta" ? "canasta(s)" : "unid."} · {nombre(i.producto_id)}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {cop(i.costo * i.cantidad)}
                  <Button variant="ghost" aria-label="Quitar" onClick={() => setItems((x) => x.filter((_, j) => j !== k))}>
                    <Trash2 className="h-5 w-5 text-destructive" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <Button variant="ghost"
            disabled={busy}
            onClick={guardar}
            className="mt-4 flex h-16 w-full items-center justify-between rounded-2xl bg-primary px-5 text-xl font-extrabold text-primary-foreground disabled:opacity-60"
          >
            <span>REGISTRAR</span>
            <span>{cop(total)}</span>
          </Button>
        </div>
      )}

      <div>
        <h3 className="mb-2 font-bold text-muted-foreground">Últimas compras</h3>
        <ul className="space-y-1 text-sm">
          {(recientes.data ?? []).map((c) => (
            <li key={c.id} className="flex justify-between rounded-xl bg-card px-3 py-2">
              <span>
                {c.proveedor} · {new Date(c.created_at).toLocaleDateString("es-CO")}
              </span>
              <span>{cop(Number(c.total))}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
