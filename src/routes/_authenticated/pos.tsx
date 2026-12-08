import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertCircle, Minus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { permiteCanasta, unidadesMovimiento } from "@/lib/inventario-calculos";
import { brandClass, cop, metodos, stockCorto, type Producto } from "@/lib/estadero";
import { CATALOGO, CATS, categoriaDe, type Categoria } from "@/lib/catalogo";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({
    meta: [
      { title: "POS — Estadero San Miguel" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "description", content: "Registrar ventas." },
      { property: "og:title", content: "POS — Estadero San Miguel" },
      { property: "og:description", content: "Registrar ventas." },
    ],
  }),
  component: Pos,
});

type Linea = { producto: Producto; tipo: "unidad" | "canasta"; cantidad: number };

function Pos() {
  const { data: productos = [], isLoading } = useQuery(productosQuery);
  const qc = useQueryClient();
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [cobrando, setCobrando] = useState(false);
  const [filtroCat, setFiltroCat] = useState<Categoria | "todas">("todas");
  const [avisoStock, setAvisoStock] = useState<string | null>(null);

  const unidadesEnCarrito = (productoId: string) =>
    carrito
      .filter((l) => l.producto.id === productoId)
      .reduce((sum, l) => sum + unidadesMovimiento(l.cantidad, l.producto.unidades_por_canasta, l.tipo), 0);

  const add = (p: Producto, tipo: Linea["tipo"]) => {
    const requerido = unidadesMovimiento(1, p.unidades_por_canasta, tipo);
    const yaEnCarrito = unidadesEnCarrito(p.id);
    const disponible = Math.max(0, Number(p.stock_unidades || 0) - yaEnCarrito);

    if (p.stock_unidades <= 0 || disponible < requerido) {
      const msg =
        p.stock_unidades <= 0
          ? `Inventario agotado: no queda stock de "${p.nombre}".`
          : `Stock insuficiente de "${p.nombre}": solo quedan ${disponible} und. disponibles para agregar.`;
      setAvisoStock(msg);
      toast.error(msg);
      return;
    }

    setAvisoStock(null);
    setCarrito((c) => {
      const i = c.findIndex((l) => l.producto.id === p.id && l.tipo === tipo);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, cantidad: l.cantidad + 1 } : l));
      return [...c, { producto: p, tipo, cantidad: 1 }];
    });
  };

  const quitar = (i: number) => {
    setAvisoStock(null);
    setCarrito((c) => c.flatMap((l, j) => (j !== i ? [l] : l.cantidad > 1 ? [{ ...l, cantidad: l.cantidad - 1 }] : [])));
  };

  const precio = (l: Linea) => (l.tipo === "canasta" ? l.producto.precio_canasta : l.producto.precio_unidad);
  const total = useMemo(() => carrito.reduce((s, l) => s + precio(l) * l.cantidad, 0), [carrito]);

  const visibles = useMemo(() => {
    const activos = productos.filter((p) => p.activo);
    if (filtroCat === "todas") return activos;
    return activos.filter((p) => categoriaDe(p.nombre) === filtroCat);
  }, [productos, filtroCat]);

  return (
    <div className="space-y-3 p-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFiltroCat("todas")}
          className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition ${
            filtroCat === "todas" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
          }`}
        >
          Todas
        </button>
        {CATS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFiltroCat(c)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition ${
              filtroCat === c ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            {CATALOGO[c].label}s
          </button>
        ))}
      </div>

      {avisoStock && (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm font-semibold text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{avisoStock}</span>
          </div>
          <button type="button" onClick={() => setAvisoStock(null)} aria-label="Cerrar aviso" className="p-0.5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoading && <p className="text-muted-foreground">Cargando...</p>}
      {!isLoading && visibles.length === 0 && (
        <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground">No hay productos activos en esta categoría.</p>
      )}

      <div className="grid grid-cols-1 gap-3">
        {visibles.map((p) => {
          const vendeCanasta = permiteCanasta(p.precio_canasta);
          const agotado = p.stock_unidades <= 0;
          const sinCanastaPorStock = p.stock_unidades < p.unidades_por_canasta;
          return (
            <div
              key={p.id}
              className={`rounded-3xl p-4 ${brandClass[p.marca_color] ?? brandClass["neutral"]} ${agotado ? "opacity-75" : ""}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="min-w-0 break-words text-2xl font-extrabold">{p.nombre}</h2>
                <span className="shrink-0 text-sm font-semibold opacity-90">
                  {agotado ? "AGOTADO" : stockCorto(p.stock_unidades, p.unidades_por_canasta)}
                </span>
              </div>
              <div className={`mt-3 grid gap-2 ${vendeCanasta ? "grid-cols-2" : "grid-cols-1"}`}>
                <Button
                  variant="ghost"
                  onClick={() => add(p, "unidad")}
                  className="rounded-2xl bg-background/20 py-4 font-bold active:scale-95"
                >
                  {agotado ? "Sin stock" : "+1 Unidad"}
                  <span className="block text-sm font-medium opacity-80">{cop(p.precio_unidad)}</span>
                </Button>
                {vendeCanasta && (
                  <Button
                    variant="ghost"
                    onClick={() => add(p, "canasta")}
                    className={`rounded-2xl bg-background/30 py-4 font-bold active:scale-95 ${sinCanastaPorStock ? "opacity-70" : ""}`}
                  >
                    +1 Canasta ({p.unidades_por_canasta} u.)
                    <span className="block text-sm font-medium opacity-80">{cop(p.precio_canasta)}</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {carrito.length > 0 && (
        <div className="fixed inset-x-0 bottom-[68px] z-20 px-3">
          <div className="mx-auto max-w-lg rounded-3xl border bg-card p-3 shadow-2xl">
            <ul className="max-h-36 space-y-1 overflow-y-auto">
              {carrito.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    {l.cantidad}× {l.producto.nombre} ({l.tipo === "canasta" ? `canasta ×${l.producto.unidades_por_canasta}` : "unidad"})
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
              className="mt-3 flex h-16 w-full items-center justify-between rounded-2xl bg-primary px-5 text-xl font-extrabold text-primary-foreground active:scale-[0.98]"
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
            const labelMetodo = metodos.find((m) => m.id === metodo)?.label ?? metodo;
            toast.success(`Venta registrada · Pago: ${labelMetodo}`);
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
  const metodoActual = metodos.find((m) => m.id === metodo);

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-background/70 backdrop-blur-sm" onClick={onClose}>
      <div className="pb-safe mx-auto w-full max-w-lg rounded-t-3xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-extrabold">Cobrar {cop(total)}</h2>
            <p className="text-sm font-semibold text-primary">
              Medio de pago seleccionado: {metodoActual?.label ?? metodo}
            </p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-secondary">
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {metodos.map((m) => (
            <Button
              variant="ghost"
              key={m.id}
              onClick={() => setMetodo(m.id)}
              className={`h-14 rounded-2xl text-lg font-bold ${metodo === m.id ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
            >
              {m.label}
            </Button>
          ))}
        </div>

        {metodo === "efectivo" ? (
          <div className="mt-4">
            <input
              inputMode="numeric"
              placeholder="Recibido en efectivo"
              value={recibido}
              onChange={(e) => setRecibido(e.target.value.replace(/\D/g, ""))}
              className="h-14 w-full rounded-2xl border border-input bg-background px-4 text-2xl font-bold outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {rapidos.map((v) => (
                <Button variant="ghost" key={v} onClick={() => setRecibido(String(v))} className="rounded-full bg-secondary px-3 py-2 text-sm font-medium">
                  {cop(v)}
                </Button>
              ))}
            </div>
            <p className={`mt-3 text-xl font-bold ${cambio >= 0 ? "text-success" : "text-destructive"}`}>
              {cambio >= 0 ? `Devuelta: ${cop(cambio)}` : `Faltan ${cop(-cambio)}`}
            </p>
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-secondary/60 p-3 text-sm text-muted-foreground">
            Cliente paga por <b className="text-foreground">{metodoActual?.label}</b> por un total de{" "}
            <b className="text-foreground">{cop(total)}</b>.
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
          {busy ? "Registrando..." : `CONFIRMAR (${metodoActual?.label.toUpperCase()})`}
        </Button>
      </div>
    </div>
  );
}
