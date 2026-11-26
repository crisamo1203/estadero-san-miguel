import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { brandClass, cop, stockTexto, type Producto } from "@/lib/estadero";

export const Route = createFileRoute("/_authenticated/inventario")({
  head: () => ({ meta: [{ title: "Inventario — Estadero San Miguel" }, { name: "description", content: "Stock de productos." }] }),
  component: Inventario,
});

type Categoria = "cerveza" | "gaseosa" | "licor" | "otro";
type Marca = { nombre: string; color: string };
const CATALOGO: Record<Categoria, { label: string; marcas: Marca[]; presentaciones: string[] }> = {
  cerveza: {
    label: "Cerveza",
    marcas: [
      { nombre: "Águila", color: "aguila" }, { nombre: "Poker", color: "poker" }, { nombre: "Club Colombia", color: "club" },
      { nombre: "Costeña", color: "neutral" }, { nombre: "Corona", color: "neutral" }, { nombre: "Budweiser", color: "neutral" },
    ],
    presentaciones: ["330 ml", "350 ml lata", "750 ml"],
  },
  gaseosa: {
    label: "Gaseosa",
    marcas: [
      { nombre: "Pony Malta", color: "neutral" }, { nombre: "Postobón", color: "neutral" }, { nombre: "Coca-Cola", color: "neutral" },
      { nombre: "Colombiana", color: "neutral" }, { nombre: "Sprite", color: "neutral" },
    ],
    presentaciones: ["250 ml", "400 ml", "1.5 L", "2.5 L"],
  },
  licor: {
    label: "Licor",
    marcas: [
      { nombre: "Aguardiente Antioqueño", color: "neutral" }, { nombre: "Ron Medellín", color: "neutral" }, { nombre: "Old Parr", color: "neutral" },
    ],
    presentaciones: ["375 ml", "750 ml", "1 L"],
  },
  otro: { label: "Otro", marcas: [{ nombre: "Agua", color: "neutral" }], presentaciones: ["Unidad", "600 ml", "1 L"] },
};
const CATS = Object.keys(CATALOGO) as Categoria[];
const sinTilde = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function categoriaDe(nombre: string): Categoria {
  const n = sinTilde(nombre);
  for (const c of CATS) if (CATALOGO[c].marcas.some((m) => n.includes(sinTilde(m.nombre)))) return c;
  return "otro";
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
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-2xl font-extrabold">Inventario</h2>
        {isAdmin && <button onClick={() => setEdit({ marca_color: "neutral", unidades_por_canasta: 30, activo: true })}
          className="flex h-11 items-center gap-1 rounded-full bg-primary px-4 font-bold text-primary-foreground">
          <Plus className="h-5 w-5" /> Nuevo
        </button>}
      </div>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {(["todas", ...CATS] as const).map((c) => (
          <button key={c} onClick={() => setFiltro(c)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold ${filtro === c ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>
            {c === "todas" ? "Todas" : CATALOGO[c].label}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {visibles.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">No hay productos en esta categoría.</li>}
        {visibles.map((p) => {
          const bajo = p.stock_unidades < 30;
          return (
            <li key={p.id}>
              <button onClick={() => isAdmin && setEdit(p)} className="flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left">
                <span className={`h-12 w-2 shrink-0 rounded-full ${brandClass[p.marca_color] ?? brandClass["neutral"]}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-bold">{p.nombre}</span>
                    {!p.activo && <span className="text-xs text-muted-foreground">(inactivo)</span>}
                  </div>
                  <p className={`text-sm ${bajo ? "text-warning" : "text-muted-foreground"}`}>
                    {stockTexto(p.stock_unidades, p.unidades_por_canasta)}
                  </p>
                  <p className="text-xs text-muted-foreground">{cop(p.precio_unidad)} / {cop(p.precio_canasta)} canasta</p>
                </div>
                {bajo && <AlertTriangle className="h-6 w-6 shrink-0 text-warning" aria-label="Stock bajo" />}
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
  const porCanasta = f.unidades_por_canasta || 30;
  const [cat, setCat] = useState<Categoria>(p.nombre ? categoriaDe(p.nombre) : "cerveza");
  const [marca, setMarca] = useState("");
  const [pres, setPres] = useState("");
  const [costoCanasta, setCostoCanasta] = useState<number>(Math.round((p.costo_unidad ?? 0) * porCanasta));
  const [stockCanastas, setStockCanastas] = useState<number>(0);
  function elegir(m: string, pr: string, color?: string) {
    setMarca(m); setPres(pr);
    setF((x) => ({ ...x, nombre: [m, pr].filter(Boolean).join(" "), ...(color ? { marca_color: color } : {}) }));
  }
  const set = (k: keyof Producto, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const num = (k: keyof Producto) => (
    <input inputMode="numeric" value={String(f[k] ?? "")} onChange={(e) => set(k, Number(e.target.value.replace(/\D/g, "")))}
      className="h-12 w-full rounded-xl border border-input bg-background px-3 text-lg" />
  );
  async function guardar() {
    if (!f.nombre?.trim()) { toast.error("Falta el nombre"); return; }
    const row = {
      nombre: f.nombre.trim(), marca_color: f.marca_color ?? "neutral",
      precio_unidad: f.precio_unidad ?? 0, precio_canasta: f.precio_canasta ?? 0, costo_unidad: Math.round(costoCanasta / porCanasta),
      unidades_por_canasta: porCanasta, stock_unidades: f.id ? (f.stock_unidades ?? 0) : stockCanastas * porCanasta, activo: f.activo ?? true,
    };
    const { error } = f.id ? await supabase.from("productos").update(row).eq("id", f.id) : await supabase.from("productos").insert(row);
    if (error) { toast.error(error.message); return; }
    toast.success("Guardado");
    qc.invalidateQueries({ queryKey: ["productos"] });
    onClose();
  }
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-background/70 backdrop-blur-sm" onClick={onClose}>
      <div className="pb-safe mx-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">{f.id ? "Editar" : "Nuevo"} producto</h2>
          <button onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full bg-secondary"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          <div>Categoría
            <div className="mt-1 grid grid-cols-4 gap-2">
              {CATS.map((c) => (
                <button key={c} onClick={() => { setCat(c); setMarca(""); setPres(""); }}
                  className={`h-11 rounded-xl text-xs font-bold ${cat === c ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{CATALOGO[c].label}</button>
              ))}
            </div>
          </div>
          <div>Marca
            <div className="mt-1 flex flex-wrap gap-2">
              {CATALOGO[cat].marcas.map((m) => (
                <button key={m.nombre} onClick={() => elegir(m.nombre, pres, m.color)}
                  className={`h-10 rounded-full px-3 text-xs font-bold ${marca === m.nombre ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{m.nombre}</button>
              ))}
            </div>
          </div>
          <div>Presentación
            <div className="mt-1 flex flex-wrap gap-2">
              {CATALOGO[cat].presentaciones.map((pr) => (
                <button key={pr} onClick={() => elegir(marca, pr)}
                  className={`h-10 rounded-full px-3 text-xs font-bold ${pres === pr ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{pr}</button>
              ))}
            </div>
          </div>
          <label className="block">Nombre<input value={f.nombre ?? ""} onChange={(e) => set("nombre", e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg" /></label>
          <div>Color
            <div className="mt-1 grid grid-cols-4 gap-2">
              {Object.keys(brandClass).map((c) => (
                <button key={c} onClick={() => set("marca_color", c)}
                  className={`h-11 rounded-xl text-xs font-bold capitalize ${brandClass[c]} ${f.marca_color === c ? "ring-2 ring-ring ring-offset-2 ring-offset-card" : ""}`}>{c}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label>Precio botella{num("precio_unidad")}</label>
            <label>Precio canasta{num("precio_canasta")}</label>
            <label>Costo compra canasta
              <input inputMode="numeric" value={String(costoCanasta || "")} onChange={(e) => setCostoCanasta(Number(e.target.value.replace(/\D/g, "")))}
                className="h-12 w-full rounded-xl border border-input bg-background px-3 text-lg" />
            </label>
            <label>Unid. por canasta{num("unidades_por_canasta")}</label>
          </div>
          <p className="text-muted-foreground">Costo por botella: <b className="text-foreground">{cop(Math.round(costoCanasta / porCanasta))}</b></p>
          {!f.id && <label className="block">Stock inicial (canastas)
            <input inputMode="numeric" value={String(stockCanastas || "")} onChange={(e) => setStockCanastas(Number(e.target.value.replace(/\D/g, "")))}
              className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg" />
            <span className="mt-1 block text-muted-foreground">= {stockCanastas * porCanasta} botellas</span>
          </label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.activo ?? true} onChange={(e) => set("activo", e.target.checked)} className="h-5 w-5" /> Activo en POS</label>
        </div>
        <button onClick={guardar} className="mt-5 h-14 w-full rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground">GUARDAR</button>
      </div>
    </div>
  );
}
