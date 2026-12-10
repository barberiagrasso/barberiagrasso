"use client";

import { useState } from "react";
import ServiciosClient from "../servicios/ServiciosClient";
import ProductosClient from "../productos/ProductosClient";
import BonosClient from "./BonosClient";
import SedesClient from "./SedesClient";
import PortafolioClient from "./PortafolioClient";

interface Servicio {
  id: string;
  nombre: string;
  descripcion: string | null;
  duracion_minutos: number;
  precio_centimos: number;
  categoria: string | null;
  orden: number;
  activo: boolean;
  color?: string | null;
}
interface Producto {
  id: string;
  nombre: string;
  categoria: string | null;
  precio_centimos: number;
  orden: number;
  activo: boolean;
  stock: number | null;
  stock_minimo: number | null;
}
interface Sede {
  id: string;
  nombre: string;
}
interface SedeConNormas {
  id: string;
  nombre: string;
  acepta_tarjeta: boolean;
  acceso_movilidad_reducida: boolean;
  wifi: boolean;
  apto_ninos: boolean;
}
interface ServicioEquipo {
  id: string;
  nombre: string;
  categoria: string | null;
}
interface BonoTipo {
  id: string;
  clave: string;
  nombre: string;
  precio_centimos: number;
  usos_totales: number;
  dias_validez: number;
}

type Pestana = "servicios" | "productos" | "bonos" | "sedes" | "portafolio";

interface FotoPortafolio {
  id: string;
  url: string;
  servicio_id: string | null;
  sede_id: string | null;
  descripcion: string | null;
  created_at: string;
}
interface ResenaExterna {
  url: string | null;
  url_escribir: string | null;
  nota: number | null;
  total: number | null;
}

/**
 * "Mi barbería": agrupa lo que antes eran pestañas sueltas del menú
 * (Servicios, Productos) en una sola, con sus propias pestañas
 * internas — Diego pidió un menú más minimalista. "Bonos", "Sedes" y
 * "Portafolio" solo se ofrecen a rol "admin"; si esAdmin es false
 * directamente no se le pasan sus datos ni se pinta la pestaña.
 *
 * "Equipo" estuvo aquí hasta el 10/12/2026: ahora vive en el área
 * "Personal" del menú (ruta /admin/profesionales).
 *
 * Servicios y Productos son los mismos componentes que ya existían en
 * /admin/servicios y /admin/productos (esas rutas se dejan tal cual por
 * si hay algún enlace guardado, pero ya no están en el menú).
 */
export default function MiBarberiaClient({
  servicios,
  productos,
  bonoTipos,
  esAdmin,
  soloLectura = false,
  sedesEquipo,
  serviciosEquipo,
  sedesConNormas,
  fotosPortafolio,
  resenasExternas,
}: {
  servicios: Servicio[];
  productos: Producto[];
  bonoTipos: BonoTipo[];
  esAdmin: boolean;
  // Encargado: ve servicios y productos pero no puede tocar nada.
  soloLectura?: boolean;
  sedesEquipo: Sede[];
  serviciosEquipo: ServicioEquipo[];
  sedesConNormas: SedeConNormas[];
  fotosPortafolio: FotoPortafolio[];
  resenasExternas: Record<string, { booksy?: ResenaExterna; google?: ResenaExterna }>;
}) {
  const [pestana, setPestana] = useState<Pestana>("servicios");

  // "Bonos" solo la ve rol "admin": cambiar su precio es dinero, y la API
  // que lo hace ya exige requireRolAdminApi().
  const pestanas: { id: Pestana; label: string }[] = [
    { id: "servicios", label: "Servicios" },
    { id: "productos", label: "Productos" },
    ...(esAdmin ? [{ id: "bonos" as Pestana, label: "Bonos" }] : []),
    ...(esAdmin ? [{ id: "sedes" as Pestana, label: "Sedes" }] : []),
    ...(esAdmin ? [{ id: "portafolio" as Pestana, label: "Portafolio" }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-stone-300 p-1 sm:w-fit">
        {pestanas.map((p) => (
          <button
            key={p.id}
            onClick={() => setPestana(p.id)}
            className={
              "shrink-0 rounded-md px-3 py-1.5 text-sm " +
              (pestana === p.id ? "bg-stone-900 text-white" : "text-stone-600 hover:text-stone-900")
            }
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* <fieldset disabled> desactiva de golpe todos los campos y botones
          de dentro: el encargado lo ve todo pero no puede cambiar nada. */}
      <fieldset disabled={soloLectura} className="min-w-0">
        {pestana === "servicios" && <ServiciosClient servicios={servicios} />}
        {pestana === "productos" && <ProductosClient productos={productos} />}
      </fieldset>
      {pestana === "bonos" && esAdmin && <BonosClient tipos={bonoTipos} />}
      {pestana === "sedes" && esAdmin && <SedesClient sedes={sedesConNormas} resenasExternas={resenasExternas} />}
      {pestana === "portafolio" && esAdmin && (
        <PortafolioClient
          fotosIniciales={fotosPortafolio}
          servicios={serviciosEquipo.map((s) => ({ id: s.id, nombre: s.nombre }))}
          sedes={sedesEquipo}
        />
      )}
    </div>
  );
}
