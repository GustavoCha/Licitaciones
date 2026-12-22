import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";

import "./globals.css";

const siteUrl = process.env.SITE_URL || "http://localhost:3000";

// Archivo (Omnibus-Type) con su eje de ancho: normal para leer, condensada para plazos y cifras.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-archivo",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "LicitaFoco · Licitaciones públicas de Chile",
    template: "%s · LicitaFoco",
  },
  description:
    "Encuentra licitaciones públicas de Chile publicadas durante los últimos 7 días, ordénalas por fecha de cierre y filtra por región, área, monto y tipo.",
  applicationName: "LicitaFoco",
  openGraph: {
    type: "website",
    locale: "es_CL",
    siteName: "LicitaFoco",
    title: "LicitaFoco · Licitaciones públicas de Chile",
    description: "Lo que se publicó esta semana en Mercado Público, ordenado por cuándo cierra.",
  },
  twitter: {
    card: "summary",
    title: "LicitaFoco",
    description: "Licitaciones públicas recientes de Chile, ordenadas por cierre.",
  },
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#FFFFFF",
};

/** `modal`: vista rápida de una licitación sobre el listado (ruta interceptada, ver `@modal`). */
export default function RootLayout({ children, modal }: Readonly<{ children: ReactNode; modal: ReactNode }>) {
  return (
    <html lang="es-CL" data-scroll-behavior="smooth" className={archivo.variable}>
      <body>
        {children}
        {modal}
      </body>
    </html>
  );
}
