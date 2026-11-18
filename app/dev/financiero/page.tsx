import { notFound } from "next/navigation";
import FinancieroDemo from "./FinancieroDemo";

// Solo para probar la pestaña Financiero en local con datos inventados.
// En producción (npm run build / Vercel) esta ruta es un 404.
export default function FinancieroDemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <FinancieroDemo />;
}
