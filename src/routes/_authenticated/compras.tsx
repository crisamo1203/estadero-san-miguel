import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2, TrendingDown, TrendingUp, Minus, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { costoPorUnidad, costoSugerido, unidadesMovimiento } from "@/lib/inventario-calculos";
import { cop, type Producto } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/compras")({
  head: () => ({
    meta: [
      { title: "Compras — Estadero San Miguel" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "description", content: "Entrada de mercancía e historial de precios." },
      { property: "og:title", content: "Compras — Estadero San Miguel" },
      { property: "og:description", content: "Entrada de mercancía e historial de precios." },
    ],
  }),
  component: Compras,
});

type Item = { producto_id: string; tipo: "canasta" | "unidad"; cantidad: number; costo: number };

type CompraDetalleRow = {
  id: string;
  producto_id: string;
  tipo: "canasta" | "unidad";
  cantidad: number;
  unidades_totales: number;
  costo: number;
  subtotal: number;
};

type CompraConDetalle = {
  id: string;
  proveedor: string;
  total: number;
  created_at: string;
  compras_detalle: CompraDetalleRow[];
};

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function parsearLineasPedido(texto: string, productos: Producto[]): { parsed: Item[]; omitidas: string[] } {
  const parsed: Item[] = [];
  const omitidas: string[] = [];

  for (const rawLine of texto.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // Formato esperado: Nombre/parcial | canasta/unidad | cantidad | costo
    const partes = line.split(/[|;,]/).map((p) => p.trim()).filter(Boolean);
    if (partes.length < 3) {
      omitidas.push(line);
      continue;
    }

    const q = normalizar(partes[0]);
    const prodMatch = productos.find((p) => normalizar(p.nombre).includes(q));
    if (!prodMatch) {
      omitidas.push(line);
      continue;
    }

    const tipoRaw = normalizar(partes[1]);
    const tipo: Item["tipo"] = tipoRaw.startsWith("unid") ? "unidad" : "canasta";

    const cantidad = Number(partes[2].replace(/\D/g, ""));
    const costo = partes[3] ? Number(partes[3].replace(/\D/g, "")) : costoSugerido(prodMatch.costo_unidad, prodMatch.unidades_por_canasta, tipo);

    if (!Number.isSafeInteger(cantidad) || cantidad <= 0 || Number.isNaN(costo) || costo < 0) {
      omitidas.push(line);
      continue;
    }

    parsed.push({ producto_id: prodMatch.id, tipo, cantidad, costo });
  }

  return { parsed, omitidas };
}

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

  // Borrador rápido opcional (no guarda directo: llena 'items' para revisar)
  const [mostrarBorrador, setMostrarBorrador] = useState(false);
  const [textoBorrador, setTextoBorrador] = useState("");

  const recientes = useQuery({
    queryKey: ["compras-historial"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("compras")
        .select("id, proveedor, total, created_at, compras_detalle(id, producto_id, tipo, cantidad, unidades_totales, costo, subtotal)")
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as unknown as CompraConDetalle[];
    },
  });

  const prodSel = productos.find((p) => p.id === prod);

  // Último costo registrado por producto en compras_detalle
  const ultimoCostoPorProducto = useMemo(() => {
    const mapa = new Map<string, { costo: number; tipo: "canasta" | "unidad"; fecha: string }>();
    for (const c of recientes.data ?? []) {
      for (const d of c.compras_detalle ?? []) {
        if (!mapa.has(d.producto_id)) {
          mapa.set(d.producto_id, { costo: Number(d.costo), tipo: d.tipo, fecha: c.created_at });
        }
      }
    }
    return mapa;
  }, [recientes.data]);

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
    if (!prodSel || prodSel.costo_unidad <= 0) {
      setCosto("");
      return;
    }
    const sugerido = costoSugerido(prodSel.costo_unidad, prodSel.unidades_por_canasta, nuevoTipo);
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

  function cargarBorrador() {
    const { parsed, omitidas } = parsearLineasPedido(textoBorrador, productos);
    if (parsed.length === 0) {
      toast.error("No se reconoció ninguna línea válida. Usa: Producto | canasta/unidad | cantidad | costo");
      return;
    }
    setItems((prev) => [...prev, ...parsed]);
    if (omitidas.length > 0) {
      toast.warning(`Se agregaron ${parsed.length} ítems; revisa ${omitidas.length} línea(s) omitida(s)`);
    } else {
      toast.success(`Borrador cargado (${parsed.length} ítems). Verifica y pulsa REGISTRAR.`);
    }
    setTextoBorrador("");
    setMostrarBorrador(false);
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
    qc.invalidateQueries({ queryKey: ["productos"] });
    qc.invalidateQueries({ queryKey: ["compras-historial"] });
  }

  const nombre = (id: string) => productos.find((p) => p.id === id)?.nombre ?? "Producto";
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

  const costoBaseActual = prodSel
    ? tipo === "canasta"
      ? costoSugerido(prodSel.costo_unidad, prodSel.unidades_por_canasta, "canasta")
      : prodSel.costo_unidad
    : 0;
  const diffCosto = prodSel && costoNum > 0 && costoBaseActual > 0 ? costoNum - costoBaseActual : 0;

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl font-extrabold">Entrada de mercancía</h2>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setMostrarBorrador((v) => !v)}
          className="h-10 rounded-full bg-secondary px-3.5 text-xs font-bold"
        >
          <Sparkles className="mr-1.5 h-4 w-4" />
          {mostrarBorrador ? "Cerrar borrador" : "Pegar pedido"}
        </Button>
      </div>

      {mostrarBorrador && (
        <div className="space-y-2 rounded-3xl border border-dashed bg-card p-4">
          <p className="text-xs text-muted-foreground">
            Pega una línea por ítem: <b>Producto | canasta/unidad | cantidad | costo</b> (ej.:{" "}
            <code>Aguila 330 | canasta | 4 | 64000</code>). Genera un borrador para confirmar antes de guardar.
          </p>
          <textarea
            rows={4}
            className="w-full rounded-2xl border border-input bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            placeholder={"Aguila 330 | canasta | 4 | 64000\nPoker 330 | canasta | 2 | 70000"}
            value={textoBorrador}
            onChange={(e) => setTextoBorrador(e.target.value)}
          />
          <Button type="button" onClick={cargarBorrador} className="h-11 w-full rounded-2xl font-bold">
            Pasar a revisión
          </Button>
        </div>
      )}

      <input
        className={field}
        placeholder="Proveedor"
        value={proveedor}
        onChange={(e) => setProveedor(e.target.value)}
      />

      <div className="space-y-3 rounded-3xl bg-card p-4">
        <select
          aria-label="Producto"
          className={field + " bg-background"}
          value={prod}
          onChange={(e) => seleccionarProducto(e.target.value)}
        >
          <option value="">Producto...</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({p.unidades_por_canasta} u./can.)
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          {(["canasta", "unidad"] as const).map((t) => (
            <Button
              variant="ghost"
              type="button"
              key={t}
              onClick={() => cambiarTipo(t)}
              className={`h-14 rounded-2xl text-lg font-bold ${
                tipo === t ? "bg-primary text-primary-foreground" : "bg-secondary"
              }`}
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
          <div className="space-y-1.5 rounded-2xl bg-secondary/60 px-3 py-2.5 text-xs text-muted-foreground">
            <div className="flex items-center justify-between">
              <span>
                Entran: <b className="text-foreground">+{unidadesEntranPreview} unid.</b>
              </span>
              {costoUnitarioPreview > 0 && (
                <span>
                  Costo/unid.: <b className="text-foreground">{cop(costoUnitarioPreview)}</b>
                </span>
              )}
            </div>
            {costoBaseActual > 0 && costoNum > 0 && (
              <div className="flex items-center justify-between border-t border-border/50 pt-1.5">
                <span>Ref. anterior ({tipo}): {cop(costoBaseActual)}</span>
                {diffCosto < 0 && (
                  <span className="flex items-center gap-1 font-semibold text-emerald-600">
                    <TrendingDown className="h-3.5 w-3.5" /> Bajó {cop(Math.abs(diffCosto))}
                  </span>
                )}
                {diffCosto > 0 && (
                  <span className="flex items-center gap-1 font-semibold text-amber-600">
                    <TrendingUp className="h-3.5 w-3.5" /> Subió {cop(diffCosto)}
                  </span>
                )}
                {diffCosto === 0 && (
                  <span className="flex items-center gap-1 font-medium">
                    <Minus className="h-3.5 w-3.5" /> Sin cambio
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <Button
          variant="ghost"
          type="button"
          onClick={agregar}
          className="h-14 w-full rounded-2xl bg-secondary text-lg font-bold"
        >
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
                  <Button
                    variant="ghost"
                    aria-label="Quitar"
                    onClick={() => setItems((x) => x.filter((_, j) => j !== k))}
                  >
                    <Trash2 className="h-5 w-5 text-destructive" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={guardar}
            className="mt-4 flex h-16 w-full items-center justify-between rounded-2xl bg-primary px-5 text-xl font-extrabold text-primary-foreground disabled:opacity-60"
          >
            <span>REGISTRAR</span>
            <span>{cop(total)}</span>
          </Button>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="font-bold text-muted-foreground">Historial de compras y precios recientes</h3>
        <div className="space-y-2">
          {(recientes.data ?? []).map((c) => (
            <div key={c.id} className="space-y-1.5 rounded-2xl bg-card p-3 text-sm">
              <div className="flex items-center justify-between font-semibold">
                <span>
                  {c.proveedor} · {new Date(c.created_at).toLocaleDateString("es-CO")}
                </span>
                <span>{cop(Number(c.total))}</span>
              </div>
              {c.compras_detalle?.length > 0 && (
                <ul className="space-y-1 border-t border-border/50 pt-1.5 text-xs text-muted-foreground">
                  {c.compras_detalle.map((d) => {
                    const pObj = productos.find((p) => p.id === d.producto_id);
                    const prev = ultimoCostoPorProducto.get(d.producto_id);
                    return (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {nombre(d.producto_id)} — {d.cantidad} {d.tipo === "canasta" ? "can." : "unid."}
                        </span>
                        <span className="shrink-0 font-medium text-foreground">
                          {cop(Number(d.costo))}/{d.tipo === "canasta" ? "can." : "unid."}
                          {pObj && d.tipo === "canasta" && (
                            <span className="ml-1 text-muted-foreground">
                              ({cop(costoPorUnidad(Number(d.costo), pObj.unidades_por_canasta))}/u.)
                            </span>
                          )}
                          {prev && prev.costo !== Number(d.costo) && (
                            <span className="ml-1 text-[11px] text-muted-foreground">
                              (ant: {cop(prev.costo)})
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
