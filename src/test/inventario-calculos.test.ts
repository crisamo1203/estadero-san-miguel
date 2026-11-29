import { describe, expect, it } from "vitest";
import { CATALOGO, categoriaDe, detectarMarcaYPres } from "@/lib/catalogo";
import { costoPorUnidad, costoSugerido, permiteCanasta, unidadesDeStock, unidadesMovimiento } from "@/lib/inventario-calculos";
import { desgloseStock } from "@/lib/estadero";

describe("Inventario por categoría y canastas", () => {
  it("mantiene las ocho variantes de cerveza y sus cuatro presentaciones", () => {
    expect(CATALOGO.cerveza.marcas.map((m) => m.nombre)).toEqual(["Águila", "Águila Light", "Poker", "Club Colombia", "Costeña", "Corona", "Budweiser", "Heineken"]);
    expect(CATALOGO.cerveza.presentaciones).toEqual(["330 ml", "350 ml lata", "750 ml", "1 L"]);
    expect(categoriaDe("Águila Light 330 ml")).toBe("cerveza");
    expect(detectarMarcaYPres("Águila Light 330 ml", "cerveza")).toEqual({ marca: "Águila Light", pres: "330 ml" });
  });

  it("mantiene las siete marcas de gaseosa separadas de la cerveza", () => {
    expect(CATALOGO.gaseosa.marcas.map((m) => m.nombre)).toEqual(["Postobón", "Pony Malta", "Coca-Cola", "Colombiana", "Pepsi", "Sprite", "Quatro"]);
    expect(CATALOGO.gaseosa.presentaciones).toEqual(["250 ml", "350 ml", "400 ml", "1.5 L", "2.5 L", "3 L"]);
    expect(categoriaDe("Coca-Cola 2.5 L")).toBe("gaseosa");
  });

  it("redondea al peso el costo de compra por unidad", () => {
    expect(costoPorUnidad(100000, 30)).toBe(3333);
    expect(4500 - costoPorUnidad(100000, 30)).toBe(1167);
  });

  it("convierte canastas completas y unidades sueltas al stock total", () => {
    expect(unidadesDeStock(2, 7, 30)).toBe(67);
    expect(desgloseStock(67, 30)).toMatchObject({ canastas: 2, sueltas: 7 });
  });

  it("autocompleta costos de compra por canasta y unidad", () => {
    expect(costoSugerido(2600, 30, "canasta")).toBe(78000);
    expect(costoSugerido(2600, 30, "unidad")).toBe(2600);
  });

  it("calcula las unidades que entran y salen por presentación", () => {
    expect(unidadesMovimiento(2, 30, "canasta")).toBe(60);
    expect(unidadesMovimiento(2, 30, "unidad")).toBe(2);
  });

  it("solo permite vender canastas con precio mayor que cero", () => {
    expect(permiteCanasta(0)).toBe(false);
    expect(permiteCanasta(-1)).toBe(false);
    expect(permiteCanasta(95000)).toBe(true);
  });
});