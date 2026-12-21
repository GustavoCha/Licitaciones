import { ImageResponse } from "next/og";

import { getTenderByCode } from "@/lib/data";
import { formatDeadline, formatMoney } from "@/lib/time";

export const alt = "Resumen de la licitación en LicitaFoco";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Imagen para compartir (SEO, §6.4): nombre, organismo, cierre y monto. Plana, sin degradados,
 * siguiendo la dirección "Framed sheet". Generada sin fuentes ni recursos externos.
 */
export default async function Image({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  let code = codigo;
  try {
    code = decodeURIComponent(codigo);
  } catch {
    // Código mal codificado: se usa tal cual y la búsqueda no lo encontrará.
  }
  const { tender } = await getTenderByCode(code.slice(0, 100));
  const title = tender ? (tender.title.length > 110 ? `${tender.title.slice(0, 107)}…` : tender.title) : "Licitación pública";
  const rows = tender
    ? [
        ["Organismo", tender.organizationName ?? "No informado"],
        ["Cierre", formatDeadline(tender.closingAt)],
        ["Monto estimado", formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)],
      ]
    : [];
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#eef5f4", padding: 40 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            background: "#ffffff",
            border: "2px solid #cbd5e1",
            borderRadius: 24,
            padding: 56,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 26, color: "#0f766e", fontWeight: 700 }}>LicitaFoco</div>
            <div style={{ display: "flex", marginTop: 12, fontSize: 24, color: "#475569" }}>{tender?.externalCode ?? code}</div>
            <div style={{ display: "flex", marginTop: 20, fontSize: 52, lineHeight: 1.15, color: "#020617", fontWeight: 700 }}>{title}</div>
          </div>
          <div style={{ display: "flex", gap: 40 }}>
            {rows.map(([label, value]) => (
              <div key={label} style={{ display: "flex", flexDirection: "column", maxWidth: 360 }}>
                <div style={{ display: "flex", fontSize: 22, color: "#475569" }}>{label}</div>
                <div style={{ display: "flex", marginTop: 6, fontSize: 28, color: "#0f172a", fontWeight: 600 }}>{value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
