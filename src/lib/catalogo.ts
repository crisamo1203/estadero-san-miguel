export type Categoria = "cerveza" | "gaseosa" | "licor" | "otro";
type Marca = { nombre: string; color: string; canastaDefault?: number };

export const CATALOGO: Record<
  Categoria,
  { label: string; marcas: Marca[]; presentaciones: string[]; canastaDefault: number }
> = {
  cerveza: {
    label: "Cerveza",
    canastaDefault: 30,
    marcas: [
      { nombre: "Águila", color: "aguila" },
      { nombre: "Águila Light", color: "aguila" },
      { nombre: "Poker", color: "poker" },
      { nombre: "Club Colombia", color: "club" },
      { nombre: "Costeña", color: "neutral" },
      { nombre: "Michelob", color: "neutral", canastaDefault: 6 },
      { nombre: "Refajo", color: "neutral", canastaDefault: 6 },
      { nombre: "Corona", color: "neutral", canastaDefault: 24 },
      { nombre: "Budweiser", color: "neutral", canastaDefault: 24 },
      { nombre: "Heineken", color: "neutral", canastaDefault: 24 },
    ],
    presentaciones: ["269 ml lata", "330 ml", "350 ml lata", "750 ml", "1 L", "1.5 L"],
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
      { nombre: "Aguardiente Amarillo", color: "neutral" },
      { nombre: "Aguardiente Antioqueño", color: "neutral" },
      { nombre: "Ron Viejo de Caldas", color: "neutral" },
      { nombre: "Ron Medellín", color: "neutral" },
      { nombre: "Old Parr", color: "neutral" },
    ],
    presentaciones: ["375 ml", "750 ml", "1 L"],
  },
  otro: {
    label: "Otro",
    canastaDefault: 24,
    marcas: [
      { nombre: "Vive 100", color: "neutral" },
      { nombre: "Energizante", color: "neutral" },
      { nombre: "Agua", color: "neutral" },
      { nombre: "Jugo Hit", color: "neutral" },
      { nombre: "Gatorade", color: "neutral" },
    ],
    presentaciones: ["Unidad", "380 ml", "500 ml", "600 ml", "1 L", "1.5 L"],
  },
};

export const CATS = Object.keys(CATALOGO) as Categoria[];
const sinTilde = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function categoriaDe(nombre: string): Categoria {
  const n = sinTilde(nombre);
  for (const c of CATS) {
    if (CATALOGO[c].marcas.some((m) => n.includes(sinTilde(m.nombre)))) return c;
  }
  return "otro";
}

export function detectarMarcaYPres(nombre: string, cat: Categoria) {
  const n = sinTilde(nombre);
  const marcaObj = [...CATALOGO[cat].marcas]
    .sort((a, b) => b.nombre.length - a.nombre.length)
    .find((m) => n.includes(sinTilde(m.nombre)));
  const pres = CATALOGO[cat].presentaciones.find((pr) => n.includes(sinTilde(pr))) ?? "";
  return { marca: marcaObj?.nombre ?? "", pres };
}
