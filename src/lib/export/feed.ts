import { formatDeadline, formatMoney } from "@/lib/time";
import type { Tender } from "@/lib/types";

export function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Feed Atom (RFC 4287) de una búsqueda guardada (G-4): las 50 licitaciones más recientes que
 * cumplen los filtros. Se puede seguir en cualquier lector de feeds, sin cuenta ni correo.
 */
export function tendersFeed(options: {
  items: Tender[];
  siteUrl: string;
  selfUrl: string;
  searchUrl: string;
  subtitle: string;
  now?: Date;
}): string {
  const now = options.now ?? new Date();
  const updated = options.items.reduce(
    (latest, item) => (item.firstSeenAt ?? item.publishedAt) > latest ? (item.firstSeenAt ?? item.publishedAt) : latest,
    options.items.length ? "" : now.toISOString(),
  );
  const entries = options.items.map((item) => {
    const link = `${options.siteUrl}/licitaciones/${encodeURIComponent(item.externalCode)}`;
    const summary = [
      item.organizationName ?? "Organismo no informado",
      item.region ?? "Región no informada",
      `Cierre: ${formatDeadline(item.closingAt, now)}`,
      `Monto: ${formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}`,
    ].join(" · ");
    return [
      "  <entry>",
      `    <id>${xmlEscape(link)}</id>`,
      `    <title>${xmlEscape(`${item.title} (${item.externalCode})`)}</title>`,
      `    <link rel="alternate" type="text/html" href="${xmlEscape(link)}"/>`,
      `    <published>${xmlEscape(item.publishedAt)}</published>`,
      `    <updated>${xmlEscape(item.firstSeenAt ?? item.publishedAt)}</updated>`,
      `    <summary>${xmlEscape(summary)}</summary>`,
      ...item.rubrics.map((rubric) => `    <category term="${xmlEscape(rubric.slug)}" label="${xmlEscape(rubric.name)}"/>`),
      "  </entry>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="es-CL">',
    `  <id>${xmlEscape(options.selfUrl)}</id>`,
    "  <title>LicitaFoco · Licitaciones públicas de Chile</title>",
    `  <subtitle>${xmlEscape(options.subtitle)}</subtitle>`,
    `  <updated>${xmlEscape(updated)}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${xmlEscape(options.selfUrl)}"/>`,
    `  <link rel="alternate" type="text/html" href="${xmlEscape(options.searchUrl)}"/>`,
    "  <author><name>LicitaFoco</name></author>",
    "  <generator>LicitaFoco</generator>",
    ...entries,
    "</feed>",
    "",
  ].join("\n");
}
