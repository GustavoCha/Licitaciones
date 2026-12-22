import { isCompraAgil } from "@/lib/mechanism";
import type { ExportRow } from "@/lib/types";

/** Máximo de filas exportables (G-6); el mismo tope se impone en `export_tenders`. */
export const EXPORT_MAX_ROWS = 1000;

const LOCAL_DATE_TIME = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * Celda segura para planillas (OWASP CSV Injection): un texto que empieza con `=`, `+`, `-`, `@`,
 * tabulador o retorno se antepone con `'` para que Excel/Sheets no lo evalúe como fórmula.
 * Luego se aplican las comillas de RFC 4180 si hay separador, comillas o saltos de línea.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? formatNumber(value) : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Número sin separador de miles y con coma decimal (configuración regional de Chile). */
function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value).replace(".", ",") : "";
}

/** Fecha y hora de Chile en formato ordenable ("2026-12-30 15:00"). */
export function csvDateTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : LOCAL_DATE_TIME.format(date);
}

function visibilityLabel(row: ExportRow): string | null {
  if (row.amountVisibility === 0) return "No publicado por el organismo";
  return row.estimatedAmount === null ? "No informado" : "Publicado";
}

const HEADER = [
  "Código",
  "Nombre",
  "Estado",
  "Tipo",
  "Organismo",
  "Región",
  "Comuna",
  "Publicada (hora de Chile)",
  "Cierre (hora de Chile)",
  "Monto estimado",
  "Moneda",
  "Monto",
  "Áreas de negocio",
  "Ficha oficial",
];

/**
 * CSV para Excel en español: separador `;`, BOM UTF-8 y fin de línea CRLF. Un dato desconocido
 * queda como celda vacía, nunca como cero (AGENTS.md).
 */
export function toCsv(rows: ExportRow[]): string {
  const lines = [HEADER.map(csvCell).join(";")];
  for (const row of rows.slice(0, EXPORT_MAX_ROWS)) {
    lines.push(
      [
        row.externalCode,
        row.title,
        row.status,
        // Compra Ágil no tiene tipo de licitación: la columna indica el mecanismo.
        row.tenderType ?? (isCompraAgil(row.externalCode) ? "Compra Ágil" : null),
        row.organizationName,
        row.region,
        row.commune,
        csvDateTime(row.publishedAt),
        csvDateTime(row.closingAt),
        row.amountVisibility === 0 ? null : row.estimatedAmount,
        row.currency,
        visibilityLabel(row),
        row.rubrics,
        row.officialUrl,
      ]
        .map(csvCell)
        .join(";"),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
