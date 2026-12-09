export type Producto = {
  id: string;
  nombre: string;
  marca_color: string;
  precio_unidad: number;
  precio_canasta: number;
  costo_unidad: number;
  unidades_por_canasta: number;
  stock_unidades: number;
  activo: boolean;
  imagen_url?: string | null;
};

export const cop = (n: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n || 0);

export function desgloseStock(unidades: number, porCanasta: number) {
  const cap = Math.max(porCanasta || 30, 1);
  const neg = unidades < 0;
  const u = Math.abs(unidades);
  const canastas = Math.floor(u / cap);
  const sueltas = u % cap;
  return { neg, total: u, canastas, sueltas, cap };
}

export function stockTexto(unidades: number, porCanasta: number) {
  const { neg, total, canastas, sueltas } = desgloseStock(unidades, porCanasta);
  const signo = neg ? "-" : "";
  return `${signo}${canastas} Canasta${canastas === 1 ? "" : "s"} + ${sueltas} Unid. (${signo}${total} total)`;
}

export function stockCorto(unidades: number, porCanasta: number) {
  const { neg, canastas, sueltas } = desgloseStock(unidades, porCanasta);
  const signo = neg ? "-" : "";
  if (canastas === 0) return `${signo}${sueltas} unid.`;
  if (sueltas === 0) return `${signo}${canastas} can.`;
  return `${signo}${canastas} can. + ${sueltas} unid.`;
}

export const brandClass: Record<string, string> = {
  poker: "bg-poker text-poker-foreground",
  aguila: "bg-aguila text-aguila-foreground",
  club: "bg-club text-club-foreground",
  neutral: "bg-neutral-brand text-neutral-brand-foreground",
};

export const metodos = [
  { id: "efectivo", label: "Efectivo" },
  { id: "nequi", label: "Nequi" },
  { id: "daviplata", label: "Daviplata" },
  { id: "tarjeta", label: "Tarjeta" },
] as const;

export const usuarioAEmail = (u: string) =>
  `${u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "")}@estadero.local`;
