import { MATCHED_FIELD_LABELS } from "@/lib/glossary";

/**
 * Extracto de la coincidencia (Q-3). SQL marca los términos entre \u0002 y \u0003; aquí se
 * convierten en <mark> como texto de React (nunca HTML), así que no hay riesgo de inyección.
 */
export function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\u0002[^\u0003]*\u0003)/g).filter(Boolean);
  return (
    <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-ink-2">
      {parts.map((part, index) =>
        part.startsWith("\u0002") ? (
          <mark key={index} className="rounded-sm bg-stamp-tint px-0.5 font-medium text-stamp-strong">
            {part.slice(1, -1)}
          </mark>
        ) : (
          <span key={index}>{part.replace(/[\u0002\u0003]/g, "")}</span>
        ),
      )}
    </p>
  );
}

/** "Por qué aparece": campos donde coincidió la búsqueda. */
export function MatchReason({ fields }: { fields: string[] | undefined }) {
  const labels = [...new Set((fields ?? []).map((field) => MATCHED_FIELD_LABELS[field]).filter(Boolean))];
  if (!labels.length) return null;
  const text = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} y ${labels.at(-1)}`;
  return <p className="mt-1 text-xs text-ink-3">Coincide en {text}.</p>;
}
