/**
 * Glosario de códigos de la API v1 de licitaciones, según el "Diccionario de datos" oficial de
 * ChileCompra (sección 3, "Información de parámetros en etiquetas de licitación"). Los umbrales
 * en UTM son los del diccionario; la normativa vigente puede haberlos actualizado, por lo que la
 * interfaz siempre remite a la ficha oficial.
 */
export const TENDER_TYPES: Record<string, string> = {
  L1: "Licitación pública menor a 100 UTM",
  LE: "Licitación pública igual o superior a 100 UTM e inferior a 1.000 UTM",
  LP: "Licitación pública igual o superior a 1.000 UTM e inferior a 2.000 UTM",
  LQ: "Licitación pública igual o superior a 2.000 UTM e inferior a 5.000 UTM",
  LR: "Licitación pública igual o superior a 5.000 UTM",
  LS: "Licitación pública de servicios personales especializados",
  E2: "Licitación privada menor a 100 UTM",
  CO: "Licitación privada igual o superior a 100 UTM e inferior a 1.000 UTM",
  B2: "Licitación privada igual o superior a 1.000 UTM e inferior a 2.000 UTM",
  H2: "Licitación privada igual o superior a 2.000 UTM e inferior a 5.000 UTM",
  I2: "Licitación privada mayor a 5.000 UTM",
};

export function tenderTypeLabel(code: string | null): string | null {
  if (!code) return null;
  return TENDER_TYPES[code.toUpperCase()] ?? null;
}

/** Versión breve para listados y filtros (F-12). */
export const TENDER_TYPES_SHORT: Record<string, string> = {
  L1: "Pública, menos de 100 UTM",
  LE: "Pública, 100 a 1.000 UTM",
  LP: "Pública, 1.000 a 2.000 UTM",
  LQ: "Pública, 2.000 a 5.000 UTM",
  LR: "Pública, 5.000 UTM o más",
  LS: "Pública, servicios personales especializados",
  E2: "Privada, menos de 100 UTM",
  CO: "Privada, 100 a 1.000 UTM",
  B2: "Privada, 1.000 a 2.000 UTM",
  H2: "Privada, 2.000 a 5.000 UTM",
  I2: "Privada, más de 5.000 UTM",
};

export function tenderTypeShort(code: string | null): string | null {
  if (!code) return null;
  return TENDER_TYPES_SHORT[code.toUpperCase()] ?? null;
}

/**
 * Tono del estado (L-2): el color acompaña siempre a un texto. Publicada = acción posible;
 * desierta/revocada/suspendida = alerta; el resto (cerrada, adjudicada) = neutro.
 */
export type StatusTone = "open" | "alert" | "neutral";

export function statusTone(statusCode: number | null): StatusTone {
  if (statusCode === 5) return "open";
  if (statusCode === 7 || statusCode === 16 || statusCode === 18 || statusCode === 19) return "alert";
  return "neutral";
}

export const AMOUNT_ESTIMATION: Record<number, string> = {
  1: "Presupuesto disponible",
  2: "Precio referencial",
  3: "Monto no es posible de estimar",
};

export const PAYMENT_MODALITY: Record<number, string> = {
  1: "Pago a 30 días",
  2: "Pago a 30, 60 y 90 días",
  3: "Pago al día",
  4: "Pago anual",
  5: "Pago bimensual",
  6: "Pago contra entrega conforme",
  7: "Pagos mensuales",
  8: "Pago por estado de avance",
  9: "Pago trimestral",
  10: "Pago a 60 días",
};

/** Unidad de tiempo de la duración del contrato (UnidadTiempoDuracionContrato). */
export const TIME_UNITS: Record<number, [singular: string, plural: string]> = {
  1: ["hora", "horas"],
  2: ["día", "días"],
  3: ["semana", "semanas"],
  4: ["mes", "meses"],
  5: ["año", "años"],
};

export function plural(count: number, singular: string, pluralForm: string): string {
  const formatted = new Intl.NumberFormat("es-CL").format(count);
  return `${formatted} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Regiones de Chile de norte a sur (UX-4). Se reconocen por una palabra clave porque la API
 * entrega el nombre con variantes ("Región Metropolitana de Santiago", "Región del Biobío").
 */
const REGION_ORDER: Array<[number, RegExp]> = [
  [1, /arica/i],
  [2, /tarapac/i],
  [3, /antofagasta/i],
  [4, /atacama/i],
  [5, /coquimbo/i],
  [6, /valpara/i],
  [7, /metropolitana|santiago/i],
  [8, /o.?higgins|libertador/i],
  [9, /maule/i],
  [10, /[ñn]uble/i],
  [11, /b[ií]o.?b[ií]o/i],
  [12, /araucan/i],
  [13, /los r[ií]os/i],
  [14, /los lagos/i],
  [15, /ays[eé]n|ais[eé]n/i],
  [16, /magallanes/i],
];

export function regionOrder(name: string): number {
  return REGION_ORDER.find(([, pattern]) => pattern.test(name))?.[0] ?? 99;
}

const REGION_SHORT: Record<number, string> = {
  1: "Arica y Parinacota",
  2: "Tarapacá",
  3: "Antofagasta",
  4: "Atacama",
  5: "Coquimbo",
  6: "Valparaíso",
  7: "Metropolitana",
  8: "O’Higgins",
  9: "Maule",
  10: "Ñuble",
  11: "Biobío",
  12: "La Araucanía",
  13: "Los Ríos",
  14: "Los Lagos",
  15: "Aysén",
  16: "Magallanes",
};

/** Nombre corto para listas angostas ("Región del Libertador General Bernardo O'Higgins" → "O’Higgins"). */
export function regionShortName(name: string): string {
  return REGION_SHORT[regionOrder(name)] ?? name.replace(/^Regi[oó]n (de la |de los |del |de )?/i, "");
}

export function sortRegions<T extends { label: string }>(regions: T[]): T[] {
  return [...regions].sort(
    (a, b) => regionOrder(a.label) - regionOrder(b.label) || a.label.localeCompare(b.label, "es-CL"),
  );
}

/** Cambios detectados por LicitaFoco (B-5), en lenguaje de usuario. */
export const EVENT_LABELS: Record<string, string> = {
  closing_extended: "Plazo extendido",
  closing_changed: "Cambió el cierre",
  status_changed: "Cambió de estado",
  amount_changed: "Cambió el monto",
  items_changed: "Cambiaron los productos",
  awarded: "Adjudicada",
  revoked: "Revocada o desierta",
};

export function eventLabel(kind: string): string {
  return EVENT_LABELS[kind] ?? "Cambio detectado";
}

/** Fechas clave del calendario de la licitación (`Fechas.*` del diccionario oficial). */
export const KEY_DATE_LABELS: Record<string, string> = {
  published: "Publicación",
  questionsStart: "Inicio de preguntas",
  questionsEnd: "Fin de preguntas",
  answersPublished: "Publicación de respuestas",
  siteVisit: "Visita a terreno",
  documentsDelivery: "Entrega de antecedentes",
  firstCallClosing: "Cierre del primer llamado",
  closing: "Cierre de ofertas",
  secondCallClosing: "Cierre del segundo llamado, si se abre",
  technicalOpening: "Apertura técnica",
  economicOpening: "Apertura económica",
  estimatedAward: "Adjudicación estimada",
  awardedAt: "Adjudicación",
  estimatedSigning: "Firma de contrato estimada",
};

/** Campos donde coincidió la búsqueda (Q-3, "por qué aparece"). */
export const MATCHED_FIELD_LABELS: Record<string, string> = {
  title: "nombre",
  items: "productos solicitados",
  description: "descripción",
  organization: "organismo o código",
  code: "código",
};
