export function costoPorUnidad(costoCanasta: number, unidadesPorCanasta: number) {
  return Math.round(costoCanasta / Math.max(unidadesPorCanasta, 1));
}

export function unidadesDeStock(canastas: number, sueltas: number, unidadesPorCanasta: number) {
  return canastas * unidadesPorCanasta + sueltas;
}

export function costoSugerido(costoUnidad: number, unidadesPorCanasta: number, tipo: "unidad" | "canasta") {
  return Math.round(costoUnidad * (tipo === "canasta" ? unidadesPorCanasta : 1));
}

export function unidadesMovimiento(cantidad: number, unidadesPorCanasta: number, tipo: "unidad" | "canasta") {
  return cantidad * (tipo === "canasta" ? unidadesPorCanasta : 1);
}

export function permiteCanasta(precioCanasta: number) {
  return precioCanasta > 0;
}