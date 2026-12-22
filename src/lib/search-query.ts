/**
 * Búsqueda más amplia: sinónimos de compras públicas y "alguna de las palabras".
 *
 * La lista vive aquí y no en SQL para que la búsqueda en vivo (`p_q_alt` de las funciones de
 * búsqueda) y el modo demo usen exactamente las mismas variantes, y para poder probarla sin base
 * de datos. SQL recibe las variantes ya armadas, las acota y las combina con OR.
 */

/** Minúsculas sin tildes, como `unaccent(lower(...))` en SQL. Conserva el largo del texto. */
export function fold(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CL");
}

/**
 * Grupos de frases que en Mercado Público nombran lo mismo. Cada frase equivale a las demás de su
 * grupo. Sólo equivalencias claras: un término ambiguo ("curso", "plataforma") traería ruido.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["página web", "sitio web", "portal web"],
  ["aseo", "limpieza"],
  ["mantención", "mantenimiento"],
  ["arriendo", "arrendamiento", "alquiler"],
  ["notebook", "laptop", "computador portátil"],
  ["celular", "teléfono móvil", "smartphone"],
  ["mobiliario", "mueble"],
  ["vestuario", "uniforme", "ropa de trabajo"],
  ["fumigación", "control de plagas", "desratización"],
  ["sanitización", "desinfección"],
  ["traslado", "transporte"],
  ["guardia", "vigilancia"],
  ["cámara de seguridad", "cámara de vigilancia", "cctv"],
  ["aire acondicionado", "climatización"],
  ["asesoría", "consultoría"],
  ["medicamento", "fármaco"],
  ["insumos médicos", "insumos clínicos"],
  ["bencina", "gasolina"],
  ["petróleo", "diésel"],
  ["impresora", "multifuncional"],
  ["banquetería", "catering", "coffee break"],
  ["artículos de oficina", "útiles de oficina", "materiales de oficina"],
  ["útiles escolares", "artículos escolares", "material escolar"],
  ["áreas verdes", "jardinería", "paisajismo"],
  ["residuos", "basura", "desechos"],
  ["software", "sistema informático"],
  ["aplicación móvil", "app móvil"],
  ["vehículo", "automóvil"],
  ["publicidad", "difusión"],
];

/** Variantes como máximo, además de la búsqueda original (SQL aplica el mismo tope). */
export const MAX_SEARCH_VARIANTS = 8;

/** Palabras que no aportan a "alguna de las palabras" (SQL también las ignora). */
const STOPWORDS = new Set(["a", "al", "con", "de", "del", "e", "el", "en", "la", "las", "lo", "los", "o", "or", "para", "por", "u", "un", "una", "y"]);

const CODE = /^\s*\d+-\d+-[a-z0-9]+\s*$/i;
const LETTER = "[\\p{L}\\p{N}]";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Patrón de una frase: palabras completas, plural opcional ("páginas web") y nunca precedida de
 * un guion, porque "-aseo" excluye y su sinónimo no debe volver a incluirlo.
 */
function phrasePattern(phrase: string): RegExp {
  const words = fold(phrase)
    .split(" ")
    .map((word) => `${escapeRegExp(word)}(?:es|s)?`);
  return new RegExp(`(?<![\\p{L}\\p{N}-])${words.join("\\s+")}(?!${LETTER})`, "gu");
}

const GROUPS = SYNONYM_GROUPS.map((group) => ({
  phrases: group,
  // Se busca primero la frase más larga: "computador portátil" antes que una palabra suelta.
  matchers: [...group].sort((a, b) => b.length - a.length).map((phrase) => ({ phrase, pattern: phrasePattern(phrase) })),
}));

/** Tramos entre comillas: una frase exacta no se cambia por sus sinónimos. */
function quotedRanges(text: string): Array<[number, number]> {
  return [...text.matchAll(/"[^"]*"?/g)].map((match) => [match.index, match.index + match[0].length]);
}

function outsideQuotes(index: number, ranges: Array<[number, number]>): boolean {
  return !ranges.some(([from, to]) => index >= from && index < to);
}

/** Primera aparición de la frase fuera de comillas, o null. */
function findOutsideQuotes(text: string, pattern: RegExp): RegExpExecArray | null {
  const ranges = quotedRanges(text);
  pattern.lastIndex = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (outsideQuotes(match.index, ranges)) return match;
  }
  return null;
}

function replaceOutsideQuotes(text: string, pattern: RegExp, replacement: string): string {
  const match = findOutsideQuotes(text, pattern);
  if (!match) return text;
  return text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
}

export type SearchExpansion = {
  /** Búsquedas alternativas (sin la original), en minúsculas y sin tildes salvo el sinónimo. */
  variants: string[];
  /** Sinónimos que se sumaron, para explicarlos en pantalla. */
  synonyms: string[];
};

/**
 * Variantes de una búsqueda con sinónimos: "pagina web municipal" también busca "sitio web
 * municipal" y "portal web municipal". Lo escrito entre comillas y lo excluido con guion no se
 * toca; un código ("1234-5-LE26") no se expande.
 */
export function expandSearch(q: string | null | undefined): SearchExpansion {
  if (!q || CODE.test(q)) return { variants: [], synonyms: [] };
  const original = fold(q).replace(/\s+/g, " ").trim();
  let variants = [original];
  const synonyms: string[] = [];
  for (const group of GROUPS) {
    const hit = group.matchers.find((entry) => findOutsideQuotes(original, entry.pattern));
    if (!hit) continue;
    // En el orden de la lista, que es el que se muestra.
    const alternatives = group.phrases.filter((phrase) => phrase !== hit.phrase);
    const added = variants.flatMap((variant) =>
      alternatives.map((alternative) => replaceOutsideQuotes(variant, hit.pattern, alternative)),
    );
    variants = [...new Set([...variants, ...added])].slice(0, MAX_SEARCH_VARIANTS + 1);
    synonyms.push(...alternatives);
  }
  return { variants: variants.slice(1), synonyms: [...new Set(synonyms)] };
}

/** Palabras con contenido de una búsqueda simple (sin comillas, exclusiones ni códigos). */
export function significantWords(q: string | null | undefined): string[] {
  if (!q || q.includes('"') || CODE.test(q) || q.split(/\s+/).some((token) => token.startsWith("-"))) return [];
  const words = fold(q)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
  return [...new Set(words)];
}

/**
 * "Alguna de las palabras" en sintaxis de `websearch_to_tsquery` ("aseo or oficinas"), o null si
 * la búsqueda no tiene al menos dos palabras con contenido o usa comillas, guiones o un código:
 * quien escribe esa sintaxis pidió algo preciso y no se le cambia.
 */
export function anyWordQuery(q: string | null | undefined): string | null {
  const words = significantWords(q);
  return words.length >= 2 ? words.join(" or ") : null;
}
