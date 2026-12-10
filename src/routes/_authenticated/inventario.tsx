import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, Plus, Search, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { productosQuery } from "@/lib/queries";
import { brandClass, cop, desgloseStock, stockTexto, type Producto } from "@/lib/estadero";
import { CATALOGO, CATS, categoriaDe, detectarMarcaYPres, type Categoria } from "@/lib/catalogo";

export const Route = createFileRoute("/_authenticated/inventario")({
  head: () => ({
    meta: [
      { title: "Inventario — Estadero San Miguel" },
      { name: "description", content: "Stock de productos." },
    ],
  }),
  component: Inventario,
});

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function Inventario() {
  const { data: productos = [] } = useQuery(productosQuery);
  const [edit, setEdit] = useState<Partial<Producto> | null>(null);
  const { isAdmin } = Route.useRouteContext();
  const [filtro, setFiltro] = useState<Categoria | "todas">("todas");
  const [buscar, setBuscar] = useState("");

  const visibles = useMemo(() => {
    const q = normalizar(buscar.trim());
    return productos.filter((p) => {
      if (filtro !== "todas" && categoriaDe(p.nombre) !== filtro) return false;
      if (q && !normalizar(p.nombre).includes(q)) return false;
      return true;
    });
  }, [productos, filtro, buscar]);

  return (
    <div className="p-4 md:px-0 md:py-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-extrabold md:text-3xl">Inventario</h2>
          {!isAdmin && (
            <p className="text-xs text-muted-foreground">Modo consulta: solo lectura para empleados.</p>
          )}
        </div>
        {isAdmin && (
          <button
            onClick={() => setEdit({ marca_color: "aguila", unidades_por_canasta: 30, activo: true })}
            className="flex h-11 items-center gap-1.5 rounded-full bg-primary px-4 font-bold text-primary-foreground transition hover:opacity-95"
          >
            <Plus className="h-5 w-5" /> Nuevo
          </button>
        )}
      </div>

      <div className="mb-3 relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="Buscar producto en inventario..."
          className="h-11 w-full rounded-2xl border border-input bg-card pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {(["todas", ...CATS] as const).map((c) => (
          <button
            key={c}
            onClick={() => setFiltro(c)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition ${
              filtro === c ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-accent"
            }`}
          >
            {c === "todas" ? "Todas" : CATALOGO[c].label}
          </button>
        ))}
      </div>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {visibles.length === 0 && (
          <li className="col-span-full rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">
            No hay productos con este filtro.
          </li>
        )}
        {visibles.map((p) => {
          const cap = Math.max(p.unidades_por_canasta || 1, 1);
          const esUnitario = cap <= 1;
          const bajo = esUnitario ? p.stock_unidades <= 0 : p.stock_unidades < cap;
          const textoStock = esUnitario
            ? `${p.stock_unidades} Unidad${p.stock_unidades === 1 ? "" : "es"} en bodega`
            : stockTexto(p.stock_unidades, cap);

          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => isAdmin && setEdit(p)}
                className={`flex h-full w-full items-start gap-3 rounded-2xl bg-card p-3.5 text-left transition ${
                  isAdmin ? "hover:bg-accent/60" : "cursor-default"
                }`}
              >
                {p.imagen_url ? (
                  <img
                    src={p.imagen_url}
                    alt={p.nombre}
                    className="h-16 w-16 shrink-0 rounded-xl border bg-background object-contain p-1"
                  />
                ) : (
                  <span className={`mt-0.5 h-16 w-2 shrink-0 rounded-full ${brandClass[p.marca_color] ?? brandClass["neutral"]}`} />
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-base font-bold">{p.nombre}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isAdmin && (
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          Solo lectura
                        </span>
                      )}
                      {bajo && <AlertTriangle className="h-5 w-5 text-warning" aria-label="Stock bajo" />}
                    </div>
                  </div>
                  {!p.activo && <span className="inline-block text-xs text-muted-foreground">(inactivo)</span>}
                  <p className={`text-sm font-semibold ${bajo ? "text-warning" : "text-foreground/95"}`}>
                    {textoStock}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {esUnitario || p.precio_canasta <= 0
                      ? `Venta: ${cop(p.precio_unidad)} unid.`
                      : `Venta: ${cop(p.precio_unidad)} unid. · ${cop(p.precio_canasta)} canasta (${cap} u.)`}
                  </p>
                  {isAdmin && p.costo_unidad > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {esUnitario
                        ? `Compra: ${cop(p.costo_unidad)}/unid.`
                        : `Compra: ${cop(Math.round(p.costo_unidad * cap))} canasta (${cop(p.costo_unidad)}/unid.)`}
                    </p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {isAdmin && edit && <Editor p={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Editor({ p, onClose }: { p: Partial<Producto>; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(p);
  const [subiendoImg, setSubiendoImg] = useState(false);

  const catInicial = p.nombre ? categoriaDe(p.nombre) : "cerveza";
  const detectado = p.nombre ? detectarMarcaYPres(p.nombre, catInicial) : { marca: "", pres: "" };

  const [cat, setCat] = useState<Categoria>(catInicial);
  const [marca, setMarca] = useState(detectado.marca);
  const [pres, setPres] = useState(detectado.pres);

  const porCanasta = Math.max(f.unidades_por_canasta || 1, 1);
  const esUnitario = porCanasta <= 1;
  const [costoCanasta, setCostoCanasta] = useState<number>(Math.round((p.costo_unidad ?? 0) * porCanasta));

  const inicial = desgloseStock(p.stock_unidades ?? 0, porCanasta);
  const [stockCanastas, setStockCanastas] = useState<number>(esUnitario ? 0 : inicial.canastas);
  const [stockSueltas, setStockSueltas] = useState<number>(esUnitario ? (p.stock_unidades ?? 0) : inicial.sueltas);

  const costoUnitarioCalc = porCanasta > 0 ? Math.round(costoCanasta / porCanasta) : 0;
  const gananciaUnidad = (f.precio_unidad ?? 0) - costoUnitarioCalc;
  const gananciaCanasta = (f.precio_canasta ?? 0) - costoCanasta;
  const totalUnidadesStock = esUnitario ? stockSueltas : stockCanastas * porCanasta + stockSueltas;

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

  async function manejarArchivoImagen(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;

    if (!archivo.type.startsWith("image/")) {
      toast.error("Selecciona un archivo de imagen válido");
      return;
    }
    if (archivo.size > 3 * 1024 * 1024) {
      toast.error("La imagen no debe superar 3 MB");
      return;
    }

    setSubiendoImg(true);
    try {
      const ext = archivo.name.split(".").pop()?.toLowerCase() || "png";
      const baseName = (f.nombre || "producto")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-|-$/g, "");
      const ruta = `${baseName || "producto"}-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("productos-img")
        .upload(ruta, archivo, { upsert: true, contentType: archivo.type });

      if (uploadError) {
        toast.error("Error al subir imagen: " + uploadError.message);
        return;
      }

      const { data: pub } = supabase.storage.from("productos-img").getPublicUrl(ruta);
      set("imagen_url", pub.publicUrl);
      toast.success("Imagen subida");
    } finally {
      setSubiendoImg(false);
      e.target.value = "";
    }
  }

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
      precio_canasta: esUnitario ? 0 : (f.precio_canasta ?? 0),
      costo_unidad: costoUnitarioCalc,
      unidades_por_canasta: porCanasta,
      stock_unidades: totalUnidadesStock,
      activo: f.activo ?? true,
      imagen_url: f.imagen_url ?? null,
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
    <div
      className="fixed inset-0 z-40 flex items-end bg-background/70 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="pb-safe mx-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-card p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold">{f.id ? "Editar" : "Nuevo"} producto</h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-10 w-10 place-items-center rounded-full bg-secondary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm">
          <div className="rounded-2xl bg-secondary/50 p-3">
            <span className="font-bold">Imagen del producto</span>
            <div className="mt-2 flex items-center gap-3">
              {f.imagen_url ? (
                <img
                  src={f.imagen_url}
                  alt={f.nombre || "Vista previa"}
                  className="h-16 w-16 shrink-0 rounded-xl border bg-background object-contain p-1"
                />
              ) : (
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-dashed text-xs text-muted-foreground">
                  Sin foto
                </div>
              )}
              <div className="flex flex-1 flex-wrap gap-2">
                <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground">
                  <Upload className="h-4 w-4" />
                  {subiendoImg ? "Subiendo..." : "Subir archivo"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={subiendoImg}
                    onChange={manejarArchivoImagen}
                    className="hidden"
                  />
                </label>
                {f.imagen_url && (
                  <button
                    type="button"
                    onClick={() => set("imagen_url", null)}
                    className="h-10 rounded-xl bg-secondary px-3 text-xs font-bold text-destructive"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <span className="font-semibold">1. Categoría</span>
            <div className="mt-1 grid grid-cols-4 gap-2">
              {CATS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => cambiarCategoria(c)}
                  className={`h-11 rounded-xl text-xs font-bold ${
                    cat === c ? "bg-primary text-primary-foreground" : "bg-secondary"
                  }`}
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
                  className={`h-10 rounded-full px-3 text-xs font-bold ${
                    marca === m.nombre ? "bg-primary text-primary-foreground" : "bg-secondary"
                  }`}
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
                  className={`h-10 rounded-full px-3 text-xs font-bold ${
                    pres === pr ? "bg-primary text-primary-foreground" : "bg-secondary"
                  }`}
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
                  className={`h-10 rounded-xl text-xs font-bold capitalize ${brandClass[c]} ${
                    f.marca_color === c ? "ring-2 ring-ring ring-offset-2 ring-offset-card" : ""
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl bg-secondary/50 p-3">
            <p className="font-bold">Costos y Precios</p>
            <div className={`grid gap-3 ${esUnitario ? "grid-cols-2" : "grid-cols-2"}`}>
              <label>
                {esUnitario ? "Costo de compra (unid.)" : "Compra por canasta"}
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

            {!esUnitario && (
              <div className="flex items-center justify-between rounded-xl bg-background px-3 py-2 text-xs">
                <span className="text-muted-foreground">Costo calculado por unidad:</span>
                <span className="text-sm font-extrabold">{cop(costoUnitarioCalc)}</span>
              </div>
            )}

            <div className={`grid gap-3 ${esUnitario ? "grid-cols-1" : "grid-cols-2"}`}>
              <label>
                Venta por unidad
                {num("precio_unidad")}
              </label>
              {!esUnitario && (
                <label>
                  Venta por canasta
                  {num("precio_canasta")}
                </label>
              )}
            </div>

            {costoCanasta > 0 && (
              <div className={`grid gap-2 text-xs ${esUnitario ? "grid-cols-1" : "grid-cols-2"}`}>
                <div className="rounded-xl bg-background px-3 py-2">
                  <span className="block text-muted-foreground">Ganancia/unid.</span>
                  <span className={`font-bold ${gananciaUnidad >= 0 ? "text-success" : "text-destructive"}`}>
                    {cop(gananciaUnidad)}
                  </span>
                </div>
                {!esUnitario && (
                  <div className="rounded-xl bg-background px-3 py-2">
                    <span className="block text-muted-foreground">Ganancia/canasta</span>
                    <span className={`font-bold ${gananciaCanasta >= 0 ? "text-success" : "text-destructive"}`}>
                      {cop(gananciaCanasta)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-secondary/50 p-3">
            <p className="font-bold">Stock en bodega</p>
            {esUnitario ? (
              <label className="block">
                Unidades en bodega
                <input
                  inputMode="numeric"
                  placeholder="0"
                  value={String(stockSueltas || "")}
                  onChange={(e) => setStockSueltas(Number(e.target.value.replace(/\D/g, "")))}
                  className="mt-1 h-12 w-full rounded-xl border border-input bg-background px-3 text-lg"
                />
              </label>
            ) : (
              <>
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
                  Total automático: <b className="text-foreground">{totalUnidadesStock} unidades</b> ({stockCanastas}{" "}
                  canasta{stockCanastas === 1 ? "" : "s"} + {stockSueltas} suelta{stockSueltas === 1 ? "" : "s"})
                </p>
              </>
            )}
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
          disabled={subiendoImg}
          className="mt-5 h-14 w-full rounded-2xl bg-primary text-lg font-extrabold text-primary-foreground disabled:opacity-50"
        >
          GUARDAR
        </button>
      </div>
    </div>
  );
}
