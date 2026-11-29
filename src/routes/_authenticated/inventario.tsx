import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { brandClass, cop, desgloseStock, stockTexto, type Producto } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/inventario")({
  head: () => ({ meta: [{ title: "Inventario — Estadero San Miguel" }, { name: "description", content: "Stock de productos." }] }),
  component: Inventario,
});

type Categoria = "cerveza" | "gaseosa" | "licor" | "otro";
type Marca = { nombre: string; color: string; canastaDefault?: number };

const CATALOGO: Record<Categoria, { label: string; marcas: Marca[]; presentaciones: string[]; canastaDefault: number }> = {
  cerveza: {
    label: "Cerveza",
    canastaDefault: 30,
    marcas: [
      { nombre: "Águila", color: "aguila" },
      { nombre: "Águila Light", color: "aguila" },
      { nombre: "Poker", color: "poker" },
      { nombre: "Club Colombia", color: "club" },
      { nombre: "Costeña", color: "neutral" },
      { nombre: "Corona", color: "neutral", canastaDefault: 24 },
      { nombre: "Budweiser", color: "neutral", canastaDefault: 24 },
      { nombre: "Heineken", color: "neutral", canastaDefault: 24 },
    ],
    presentaciones: ["330 ml", "350 ml lata", "750 ml", "1 L"],
  },
  gaseosa: {
    label: "Gaseosa",
    canastaDefault: 30,
    marcas: [
      { nombre: "Postobón", color: "neutral" },
      { nombre: "Pony Malta", color: "neutral" },
      { nombre: "Coca-Cola", color: "neutral" },
      { nombre: "Colombiana", color: "neutral" },
      { nombre: "Pepsi", color: "neutral" },
      { nombre: "Sprite", color: "neutral" },
      { nombre: "Quatro", color: "neutral" },
    ],
    presentaciones: ["250 ml", "350 ml", "400 ml", "1.5 L", "2.5 L", "3 L"],
  },
  licor: {
    label: "Licor",
    canastaDefault: 12,
    marcas: [
      { nombre: "Aguardiente Antioqueño", color: "neutral" },
      { nombre: "Ron Medellín", color: "neutral" },
      { nombre: "Ron Viejo de Caldas", color: "neutral" },
      { nombre: "Old Parr", color: "neutral" },
    ],
    presentaciones: ["375 ml", "750 ml", "1 L"],
  },
  otro: {
    label: "Otro",
    canastaDefault: 24,
    marcas: [
      { nombre: "Agua", color: "neutral" },
      { nombre: "Jugo Hit", color: "neutral" },
      { nombre: "Vive 100", color: "neutral" },
      { nombre: "Gatorade", color: "neutral" },
    ],
    presentaciones: ["Unidad", "500 ml", "600 ml", "1 L", "1.5 L"],
  },
};

const CATS = Object.keys(CATALOGO) as Categoria[];
const sinTilde = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function categoriaDe(nombre: string): Categoria {
  const n = sinTilde(nombre);
  for (const c of CATS) {
    if (CATALOGO[c].marcas.some((m) => n.includes(sinTilde(m.nombre)))) return c;
  }
  return "otro";
}

function detectarMarcaYPres(nombre: string, cat: Categoria) {
  const n = sinTilde(nombre);
  const marcaObj = CATALOGO[cat].marcas.find((m) => n.includes(sinTilde(m.nombre)));
  const pres = CATALOGO[cat].presentaciones.find((pr) => n.includes(sinTilde(pr))) ?? "";
  return { marca: marcaObj?.nombre ?? "", pres };
}

function Inventario() {
  const { data: productos = [] } = useQuery(productosQuery);
  const [edit, setEdit] = useState<Partial<Producto> | null>(null);
  const { isAdmin } = Route.useRouteContext();
  const [filtro, setFiltro] = useState<Categoria | "todas">("todas");

  const visibles = useMemo(
    () => (filtro === "todas" ? productos : productos.filter((p) => categoriaDe(p.nombre) === filtro)),
    [productos, filtro],
  );

  return (
    <div className="p-4 md:px-0 md:py-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-extrabold md:text-3xl">Inventario</h2>
        {isAdmin && (
          <button
            onClick={() => setEdit({ marca_color: "aguila", unidades_por_canasta: 30, activo: true })}
            className="flex h-11 items-center gap-1.5 rounded-full bg-primary px-4 font-bold text-primary-foreground transition hover:opacity-95"
          >
            <Plus className="h-5 w-5" /> Nuevo
          </button>
        )}
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {(["todas", ...CATS] as const).map((c) => (
          <button
            key={c}
            onClick={() => setFiltro(c)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition ${filtro === c ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-accent"}`}
          >
            {c === "todas" ? "Todas" : CATALOGO[c].label}
          </button>
        ))}
      </div>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {visibles.length === 0 && (
          <li className="col-span-full rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">
            No hay productos en esta categoría.
          </li>
        )}
        {visibles.map((p) => {
          const bajo = p.stock_unidades < (p.unidades_por_canasta || 30);
          return (
            <li key={p.id}>
              <button
                onClick={() => isAdmin && setEdit(p)}
                className="flex h-full w-full items-stretch gap-3 rounded-2xl bg-card p-3.5 text-left transition hover:bg-accent/60"
              >
                <span className={`w-2 shrink-0 rounded-full ${brandClass[p.marca_color] ?? brandClass["neutral"]}`} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-base font-bold">{p.nombre}</span>
                    {bajo && <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-label="Stock bajo" />}
                  </div>
                  {!p.activo && <span className="inline-block text-xs text-muted-foreground">(inactivo)</span>}
                  <p className={`text-sm font-semibold ${bajo ? "text-warning" : "text-foreground/95"}`}>
                    {stockTexto(p.stock_unidades, p.unidades_por_canasta)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Venta: {cop(p.precio_unidad)} unid. · {cop(p.precio_canasta)} canasta ({p.unidades_por_canasta} u.)
                  </p>
                  {isAdmin && p.costo_unidad > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Compra: {cop(Math.round(p.costo_unidad * p.unidades_por_canasta))} canasta ({cop(p.costo_unidad)}/unid.)
                    </p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {edit && <Editor p={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Editor({ p, onClose }: { p: Partial<Producto>; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(p);
  const catInicial = p.nombre ? categoriaDe(p.nombre) : "cerveza";
  const detectado = p.nombre ? detectarMarcaYPres(p.nombre, catInicial) : { marca: "", pres: "" };

  const [cat, setCat] = useState<Categoria>(catInicial);
  const [marca, setMarca] = useState(detectado.marca);
  const [pres, setPres] = useState(detectado.pres);

  const porCanasta = Math.max(f.unidades_por_canasta || 30, 1);
  const [costoCanasta, setCostoCanasta] = useState<number>(Math.round((p.costo_unidad ?? 0) * porCanasta));

  const inicial = desgloseStock(p.stock_unidades ?? 0, porCanasta);
  const [stockCanastas, setStockCanastas] = useState<number>(inicial.canastas);
  const [stockSueltas, setStockSueltas] = useState<number>(inicial.sueltas);

  const costoUnitarioCalc = porCanasta > 0 ? Math.round(costoCanasta / porCanasta) : 0;
  const gananciaUnidad = (f.precio_unidad ?? 0) - costoUnitarioCalc;
  const gananciaCanasta = (f.precio_canasta ?? 0) - costoCanasta;
  const totalUnidadesStock = stockCanastas * porCanasta + stockSueltas;

  function cambiarCategoria(nueva: Categoria) {
    setCat(nueva);
    setMarca("");
    setPres("");
    const def = CATALOGO[nueva].canastaDefault;
    setF((x) => ({ ...x, unidades_por_canasta: def }));
  }

  function elegir(m: string, pr: string, color?: string, canastaDefault?: number) {
    setMarca(m);
    setPres(pr);
    setF((x) => ({
      ...x,
      nombre: [m, pr].filter(Boolean).join(" "),
      ...(color ? { marca_color: color } : {}),
      ...(canastaDefault ? { unidades_por_canasta: canastaDefault } : {}),
    }));
  }

  const set = (k: keyof Producto, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: keyof Producto) => (
    <input
      inputMode="numeric"
      value={String(f[k] || "")}
      onChange={(e) => set(k, Number(e.target.value.replace(/\D/g, "")))}
      className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
    />
  );

  async function guardar() {
    if (!f.nombre?.trim()) {
      toast.error("Falta el nombre del producto");
      return;
    }
    const row = {
      nombre: f.nombre.trim(),
      marca_color: f.marca_color ?? "neutral",
      precio_unidad: f.precio_unidad ?? 0,
      precio_canasta: f.precio_canasta ?? 0,
      costo_unidad: costoUnitarioCalc,
      unidades_por_canasta: porCanasta,
      stock_unidades: totalUnidadesStock,
      activo: f.activo ?? true,
    };
    const { error } = f.id
      ? await supabase.from("productos").update(row).eq("id", f.id)
      : await supabase.from("productos").insert(row);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Guardado");
    qc.invalidateQueries({ queryKey: ["productos"] });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-background/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="pb-safe mx-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">{f.id ? "Editar" : "Nuevo"} producto</h2>
          <button onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-secondary">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm">
          <div>
            <span className="font-semibold">1. Categoría</span>
            <div className="mt-1 grid grid-cols-4 gap-2">
              {CATS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => cambiarCategoria(c)}
                  className={`h-11 rounded-xl text-xs font-bold ${cat === c ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
                >
                  {CATALOGO[c].label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="font-semibold">2. Variante / Marca ({CATALOGO[cat].label})</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {CATALOGO[cat].marcas.map((m) => (
                <button
                  type="button"
                  key={m.nombre}
                  onClick={() => elegir(m.nombre, pres, m.color, m.canastaDefault)}
                  className={`h-10 rounded-full px-3 text-xs font-bold ${marca === m.nombre ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
                >
                  {m.nombre}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="font-semibold">3. Tamaño / Presentación</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {CATALOGO[cat].presentaciones.map((pr) => (
                <button
                  type="button"
                  key={pr}
                  onClick={() => elegir(marca, pr)}
                  className={`h-10 rounded-full px-3 text-xs font-bold ${pres === pr ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
                >
                  {pr}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            Nombre final en lista
            <input
              value={f.nombre ?? ""}
              onChange={(e) => set("nombre", e.target.value)}
              placeholder="Ej: Águila 330 ml"
              className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
            />
          </label>

          <div>
            Color de tarjeta
            <div className="mt-1 grid grid-cols-4 gap-2">
              {Object.keys(brandClass).map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => set("marca_color", c)}
                  className={`h-10 rounded-xl text-xs font-bold capitalize ${brandClass[c]} ${f.marca_color === c ? "ring-2 ring-ring ring-offset-2 ring-offset-card" : ""}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl bg-secondary/50 p-3">
            <p className="font-bold">Costos y Precios</p>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Compra por canasta
                <input
                  inputMode="numeric"
                  placeholder="0"
                  value={String(costoCanasta || "")}
                  onChange={(e) => setCostoCanasta(Number(e.target.value.replace(/\D/g, "")))}
                  className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
                />
              </label>
              <label>
                Unid. por canasta
                {num("unidades_por_canasta")}
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-background px-3 py-2 text-xs">
              <span className="text-muted-foreground">Costo calculado por unidad:</span>
              <span className="text-sm font-extrabold">{cop(costoUnitarioCalc)}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label>
                Venta por unidad
                {num("precio_unidad")}
              </label>
              <label>
                Venta por canasta
                {num("precio_canasta")}
              </label>
            </div>

            {costoCanasta > 0 && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-background px-3 py-2">
                  <span className="block text-muted-foreground">Ganancia/unid.</span>
                  <span className={`font-bold ${gananciaUnidad >= 0 ? "text-success" : "text-destructive"}`}>
                    {cop(gananciaUnidad)}
                  </span>
                </div>
                <div className="rounded-xl bg-background px-3 py-2">
                  <span className="block text-muted-foreground">Ganancia/canasta</span>
                  <span className={`font-bold ${gananciaCanasta >= 0 ? "text-success" : "text-destructive"}`}>
                    {cop(gananciaCanasta)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-secondary/50 p-3">
            <p className="font-bold">Stock en bodega</p>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Canastas completas
                <input
                  inputMode="numeric"
                  placeholder="0"
                  value={String(stockCanastas || "")}
                  onChange={(e) => setStockCanastas(Number(e.target.value.replace(/\D/g, "")))}
                  className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
                />
              </label>
              <label>
                Unidades sueltas
                <input
                  inputMode="numeric"
                  placeholder="0"
                  value={String(stockSueltas || "")}
                  onChange={(e) => setStockSueltas(Number(e.target.value.replace(/\D/g, "")))}
                  className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
                />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Total automático: <b className="text-foreground">{totalUnidadesStock} unidades</b> ({stockCanastas} canasta{stockCanastas === 1 ? "" : "s"} + {stockSueltas} suelta{stockSueltas === 1 ? "" : "s"})
            </p>
          </div>

          <label className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={f.activo ?? true}
              onChange={(e) => set("activo", e.target.checked)}
              className="h-5 w-5"
            />
            Activo en POS
          </label>
        </div>

        <button
          onClick={guardar}
          className="mt-5 h-14 w-full rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground"
        >
          GUARDAR
        </button>
      </div>
    </div>
  );
}
