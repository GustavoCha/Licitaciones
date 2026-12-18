import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";

const siteUrl = process.env.SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "LicitaFoco · Licitaciones públicas de Chile",
    template: "%s · LicitaFoco",
  },
  description:
    "Encuentra licitaciones públicas de Chile publicadas durante los últimos 7 días, con filtros por rubro, ubicación, monto y fecha.",
  applicationName: "LicitaFoco",
  openGraph: {
    type: "website",
    locale: "es_CL",
    siteName: "LicitaFoco",
    title: "LicitaFoco · Tu próxima oportunidad comienza aquí",
    description: "Explora oportunidades recientes publicadas en Mercado Público.",
  },
  twitter: {
    card: "summary",
    title: "LicitaFoco",
    description: "Licitaciones públicas recientes de Chile, en un solo lugar.",
  },
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#EEF5F4",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es-CL" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
