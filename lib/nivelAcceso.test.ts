import { describe, expect, it } from "vitest";
import {
  esGestor,
  filtrarSedesGestionadas,
  gestionaProfesional,
  gestionaSede,
  normalizarRol,
  SEDE_NINGUNA,
  sedeDelInforme,
  sedesGestionadas,
} from "./nivelAcceso";

const dueno = { rol: "admin", sede_id: null };
const encargadoA = { rol: "encargado", sede_id: "sede-a" };
const encargadoSinSede = { rol: "encargado", sede_id: null };
const barbero = { rol: "barbero", sede_id: null };

describe("normalizarRol", () => {
  it("mantiene admin y barbero", () => {
    expect(normalizarRol("admin", null)).toBe("admin");
    expect(normalizarRol("barbero", null)).toBe("barbero");
  });
  it("encargado con sede es encargado", () => {
    expect(normalizarRol("encargado", "sede-a")).toBe("encargado");
  });
  it("encargado sin sede cuenta como barbero (nunca más acceso del debido)", () => {
    expect(normalizarRol("encargado", null)).toBe("barbero");
    expect(normalizarRol("encargado", undefined)).toBe("barbero");
    expect(normalizarRol("encargado", "")).toBe("barbero");
  });
  it("valores desconocidos cuentan como barbero", () => {
    expect(normalizarRol("superadmin", "sede-a")).toBe("barbero");
    expect(normalizarRol(null, null)).toBe("barbero");
    expect(normalizarRol(undefined, undefined)).toBe("barbero");
  });
});

describe("esGestor", () => {
  it("dueño y encargado con sede sí; barbero y encargado sin sede no", () => {
    expect(esGestor(dueno)).toBe(true);
    expect(esGestor(encargadoA)).toBe(true);
    expect(esGestor(barbero)).toBe(false);
    expect(esGestor(encargadoSinSede)).toBe(false);
  });
});

describe("sedesGestionadas / gestionaSede", () => {
  it("el dueño gestiona todas", () => {
    expect(sedesGestionadas(dueno)).toBeNull();
    expect(gestionaSede(dueno, "sede-a")).toBe(true);
    expect(gestionaSede(dueno, "sede-b")).toBe(true);
  });
  it("el encargado solo la suya", () => {
    expect(sedesGestionadas(encargadoA)).toEqual(["sede-a"]);
    expect(gestionaSede(encargadoA, "sede-a")).toBe(true);
    expect(gestionaSede(encargadoA, "sede-b")).toBe(false);
  });
  it("sin sede en el dato, solo el dueño", () => {
    expect(gestionaSede(dueno, null)).toBe(true);
    expect(gestionaSede(encargadoA, null)).toBe(false);
    expect(gestionaSede(encargadoA, undefined)).toBe(false);
  });
  it("barbero y encargado sin sede no gestionan ninguna", () => {
    expect(sedesGestionadas(barbero)).toEqual([]);
    expect(gestionaSede(barbero, "sede-a")).toBe(false);
    expect(gestionaSede(encargadoSinSede, "sede-a")).toBe(false);
  });
});

describe("filtrarSedesGestionadas", () => {
  const sedes = [{ id: "sede-a" }, { id: "sede-b" }];
  it("filtra por nivel", () => {
    expect(filtrarSedesGestionadas(dueno, sedes)).toEqual(sedes);
    expect(filtrarSedesGestionadas(encargadoA, sedes)).toEqual([{ id: "sede-a" }]);
    expect(filtrarSedesGestionadas(barbero, sedes)).toEqual([]);
  });
});

describe("gestionaProfesional", () => {
  it("el encargado gestiona a quien trabaja (también) en su sede", () => {
    expect(gestionaProfesional(encargadoA, ["sede-a"])).toBe(true);
    expect(gestionaProfesional(encargadoA, ["sede-b", "sede-a"])).toBe(true);
    expect(gestionaProfesional(encargadoA, ["sede-b"])).toBe(false);
    expect(gestionaProfesional(encargadoA, [])).toBe(false);
  });
  it("el dueño a todos, el barbero a nadie", () => {
    expect(gestionaProfesional(dueno, [])).toBe(true);
    expect(gestionaProfesional(barbero, ["sede-a"])).toBe(false);
  });
});

describe("sedeDelInforme", () => {
  it("el dueño ve lo que pide (por defecto, todas)", () => {
    expect(sedeDelInforme(dueno, "sede-b")).toBe("sede-b");
    expect(sedeDelInforme(dueno, "todas")).toBe("todas");
    expect(sedeDelInforme(dueno, null)).toBe("todas");
  });
  it("el encargado ve siempre su sede, aunque pida otra o todas", () => {
    expect(sedeDelInforme(encargadoA, "sede-b")).toBe("sede-a");
    expect(sedeDelInforme(encargadoA, "todas")).toBe("sede-a");
    expect(sedeDelInforme(encargadoA, null)).toBe("sede-a");
  });
  it("cualquier otra cuenta no ve ninguna sede (nunca todas)", () => {
    expect(sedeDelInforme(barbero, "todas")).toBe(SEDE_NINGUNA);
    expect(sedeDelInforme(encargadoSinSede, "sede-a")).toBe(SEDE_NINGUNA);
  });
});
