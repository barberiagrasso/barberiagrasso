import { notFound } from "next/navigation";
import InformesPagosDemo from "./InformesPagosDemo";

// Solo para probar Informes → "Formas de pago" en local con citas inventadas.
// En producción (npm run build / Vercel) esta ruta es un 404.
export default function InformesPagosDemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <InformesPagosDemo />;
}
