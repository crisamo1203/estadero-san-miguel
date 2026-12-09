import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Minus, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { permiteCanasta } from "@/lib/inventario-calculos";
import { brandClass, cop, metodos, stockCorto, type Producto } from "@/lib/estadero";
import { CATALOGO, CATS, categoriaDe, type Categoria } from "@/lib/catalogo";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({
    meta: [
      { title: "POS — Estadero San Miguel" },
      { name: "description", content: "Registrar ventas." },
    ],
  }),
  component: Pos,
});

type Linea = { producto: Producto; tipo: "unidad" | "canasta"; cantidad: number };

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function Pos() {
  const { data: productos = [], isLoading } = useQuery(productosQuery);
  const qc = useQueryClient();
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [cobrando, setCobrando] = useState(false);
  const [categoria, setCategoria] = useState<Categoria | "todas">("todas");
  const [buscar, setBuscar] = useState("");
  const [soloDisponibles, setSoloDisponibles] = useState(true);

  const productosFiltrados = useMemo(() => {
    const q = normalizar(buscar.trim());
    return productos.filter((p) => {
      if (!p.activo) return false;
      if (soloDisponibles && p.stock_unidades <= 0) return false;
      if (categoria !== "todas" && categoriaDe(p.nombre) !== categoria) return false;
      if (q && !normalizar(p.nombre).includes(q)) return false;
      return true;
    });
  }, [productos, categoria, buscar, soloDisponibles]);

  const add = (p: Producto, tipo: Linea["tipo"]) => {
    const cap = Math.max(p.unidades_por_canasta || 1, 1);
    const unidadesPedidas = tipo === "canasta" ? cap : 1;
    const yaEnCarritoUnidades = carrito
      .filter((l) => l.producto.id === p.id)
      .reduce((acc, l) => acc + l.cantidad * (l.tipo === "canasta" ? cap : 1), 0);

    if (yaEnCarritoUnidades + unidadesPedidas > p.stock_unidades) {
      toast.error(`Stock insuficiente de ${p.nombre} (disponible: ${p.stock_unidades} unid.)`);
      return;
    }

    setCarrito((c) => {
      const i = c.findIndex((l) => l.producto.id === p.id && l.tipo === tipo);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, cantidad: l.cantidad + 1 } : l));
      return [...c, { producto: p, tipo, cantidad: 1 }];
    });
  };

  const quitar = (i: number) =>
    setCarrito((c) =>
      c.flatMap((l, j) => (j !== i ? [l] : l.cantidad > 1 ? [{ ...l, cantidad: l.cantidad - 1 }] : [])),
    );

  const precio = (l: Linea) => (l.tipo === "canasta" ? l.producto.precio_canasta : l.producto.precio_unidad);
  const total = useMemo(() => carrito.reduce((s, l) => s + precio(l) * l.cantidad, 0), [carrito]);

  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Buscar en POS..."
            className="h-11 w-full rounded-2xl border border-input bg-card pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          type="button"
          onClick={() => setSoloDisponibles((v) => !v)}
          className={`h-11 shrink-0 rounded-2xl px-4 text-xs font-bold transition ${
            soloDisponibles ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground"
          }`}
        >
          {soloDisponibles ? "Disponibles en stock" : "Ver todos"}
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {(["todas", ...CATS] as const).map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setCategoria(c)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition ${
              categoria === c ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-accent"
            }`}
          >
            {c === "todas" ? "Todas" : CATALOGO[c].label}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-muted-foreground">Cargando...</p>}

      {!isLoading && productosFiltrados.length === 0 && (
        <div className="rounded-3xl bg-card p-6 text-center text-sm text-muted-foreground">
          No hay productos para mostrar con este filtro.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {productosFiltrados.map((p) => {
          const cap = Math.max(p.unidades_por_canasta || 1, 1);
          const vendeCanasta = cap > 1 && permiteCanasta(p.precio_canasta);
          const sinStock = p.stock_unidades <= 0;
          const etiquetaStock =
            cap <= 1
              ? `${p.stock_unidades} unid.`
              : stockCorto(p.stock_unidades, cap);

          return (
            <div
              key={p.id}
              className={`flex flex-col justify-between rounded-3xl p-4 ${
                brandClass[p.marca_color] ?? brandClass["neutral"]
              } ${sinStock ? "opacity-60" : ""}`}
            >
              <div className="flex items-start gap-3">
                {p.imagen_url && (
                  <img
                    src={p.imagen_url}
                    alt={p.nombre}
                    className="h-16 w-16 shrink-0 rounded-xl bg-background/95 object-contain p-1"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 break-words text-base font-extrabold leading-snug">{p.nombre}</h2>
                    <span className="shrink-0 rounded-full bg-background/20 px-2.5 py-0.5 text-xs font-bold">
                      {etiquetaStock}
                    </span>
                  </div>
                </div>
              </div>

              <div className={`mt-3 grid gap-2 ${vendeCanasta ? "grid-cols-2" : "grid-cols-1"}`}>
                <Button
                  variant="ghost"
                  disabled={sinStock}
                  onClick={() => add(p, "unidad")}
                  className="h-auto flex-col rounded-2xl bg-background/20 py-3 font-bold active:scale-95"
                >
                  <span>+1 Unidad</span>
                  <span className="text-xs font-semibold opacity-85">{cop(p.precio_unidad)}</span>
                </Button>
                {vendeCanasta && (
                  <Button
                    variant="ghost"
                    disabled={sinStock}
                    onClick={() => add(p, "canasta")}
                    className="h-auto flex-col rounded-2xl bg-background/30 py-3 font-bold active:scale-95"
                  >
                    <span>+1 Canasta ({cap} u.)</span>
                    <span className="text-xs font-semibold opacity-85">{cop(p.precio_canasta)}</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {carrito.length > 0 && (
        <div className="fixed inset-x-0 bottom-[68px] z-20 px-3 md:bottom-4">
          <div className="mx-auto max-w-lg rounded-3xl border bg-card p-3 shadow-2xl">
            <ul className="max-h-36 space-y-1 overflow-y-auto">
              {carrito.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    {l.cantidad}× {l.producto.nombre} (
                    {l.tipo === "canasta"
                      ? `canasta ×${Math.max(l.producto.unidades_por_canasta || 1, 1)}`
                      : "unidad"}
                    )
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {cop(precio(l) * l.cantidad)}
                    <Button
                      variant="ghost"
                      onClick={() => quitar(i)}
                      aria-label="Quitar"
                      className="grid h-8 w-8 place-items-center rounded-full bg-secondary"
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              onClick={() => setCobrando(true)}
              className="mt-3 flex h-14 w-full items-center justify-between rounded-2xl bg-primary px-5 text-lg font-extrabold text-primary-foreground active:scale-[0.98]"
            >
              <span>COBRAR</span>
              <span>{cop(total)}</span>
            </Button>
          </div>
        </div>
      )}

      {cobrando && (
        <Cobro
          total={total}
          onClose={() => setCobrando(false)}
          onConfirm={async (metodo, recibido) => {
            const { error } = await supabase.rpc("registrar_venta", {
              _items: carrito.map((l) => ({ producto_id: l.producto.id, tipo: l.tipo, cantidad: l.cantidad })),
              _metodo: metodo,
              _recibido: recibido as number,
            });
            if (error) {
              toast.error("No se pudo registrar: " + error.message);
              return;
            }
            toast.success("Venta registrada");
            setCarrito([]);
            setCobrando(false);
            qc.invalidateQueries();
          }}
        />
      )}
    </div>
  );
}

function Cobro({
  total,
  onClose,
  onConfirm,
}: {
  total: number;
  onClose: () => void;
  onConfirm: (m: string, r: number | null) => Promise<void>;
}) {
  const [metodo, setMetodo] = useState<string>("efectivo");
  const [recibido, setRecibido] = useState("");
  const [busy, setBusy] = useState(false);
  const rec = Number(recibido || 0);
  const cambio = rec - total;
  const rapidos = [total, Math.ceil(total / 10000) * 10000, Math.ceil(total / 50000) * 50000, 100000].filter(
    (v, i, a) => v >= total && a.indexOf(v) === i,
  );
  const valido = metodo !== "efectivo" || rec >= total;

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-background/70 backdrop-blur-sm" onClick={onClose}>
      <div className="pb-safe mx-auto w-full max-w-lg rounded-t-3xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">Cobrar {cop(total)}</h2>
          <Button
            variant="ghost"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-10 w-10 place-items-center rounded-full bg-secondary"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {metodos.map((m) => (
            <Button
              variant="ghost"
              key={m.id}
              onClick={() => setMetodo(m.id)}
              className={`h-14 rounded-2xl text-lg font-bold ${
                metodo === m.id ? "bg-primary text-primary-foreground" : "bg-secondary"
              }`}
            >
              {m.label}
            </Button>
          ))}
        </div>
        {metodo === "efectivo" && (
          <div className="mt-4">
            <input
              inputMode="numeric"
              placeholder="Recibido"
              value={recibido}
              onChange={(e) => setRecibido(e.target.value.replace(/\D/g, ""))}
              className="h-14 w-full rounded-2xl border border-input bg-background px-4 text-2xl font-bold outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {rapidos.map((v) => (
                <Button
                  variant="ghost"
                  key={v}
                  onClick={() => setRecibido(String(v))}
                  className="rounded-full bg-secondary px-3 py-2 text-sm font-medium"
                >
                  {cop(v)}
                </Button>
              ))}
            </div>
            <p className={`mt-3 text-xl font-bold ${cambio >= 0 ? "text-success" : "text-destructive"}`}>
              {cambio >= 0 ? `Devuelta: ${cop(cambio)}` : `Faltan ${cop(-cambio)}`}
            </p>
          </div>
        )}
        <Button
          variant="ghost"
          disabled={!valido || busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm(metodo, metodo === "efectivo" ? rec : null);
            setBusy(false);
          }}
          className="mt-5 h-16 w-full rounded-2xl bg-primary text-xl font-extrabold text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Registrando..." : "CONFIRMAR VENTA"}
        </Button>
      </div>
    </div>
  );
}
