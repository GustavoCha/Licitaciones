import { z } from "zod";

const nullableString = z.union([z.string(), z.number().transform(String), z.null()]).optional();
const nullableNumber = z.union([z.number(), z.string(), z.null()]).optional();

// La envoltura `{ Cantidad, Listado }` se valida en `interpretListResponse` (errors.ts): un
// esquema con `Listado.default([])` convertía los errores 203/10500 en listas vacías (D-1).

export const tenderListItemSchema = z
  .object({
    CodigoExterno: z.string().min(1).max(100),
    Nombre: nullableString,
    CodigoEstado: nullableNumber,
    Estado: nullableString,
    FechaCierre: nullableString,
  })
  .passthrough();

const buyerSchema = z
  .object({
    CodigoOrganismo: nullableString,
    NombreOrganismo: nullableString,
    CodigoUnidad: nullableString,
    NombreUnidad: nullableString,
    ComunaUnidad: nullableString,
    RegionUnidad: nullableString,
  })
  .passthrough()
  .optional()
  .nullable();

const datesSchema = z
  .object({
    FechaCreacion: nullableString,
    FechaCierre: nullableString,
    FechaPublicacion: nullableString,
    // Fechas documentadas en el diccionario oficial (sección "Fechas").
    FechaInicio: nullableString,
    FechaFinal: nullableString,
    FechaPubRespuestas: nullableString,
    FechaActoAperturaTecnica: nullableString,
    FechaActoAperturaEconomica: nullableString,
    FechaAdjudicacion: nullableString,
    FechaEstimadaAdjudicacion: nullableString,
    FechaEstimadaFirma: nullableString,
    FechaVisitaTerreno: nullableString,
    FechaEntregaAntecedentes: nullableString,
  })
  .passthrough()
  .optional()
  .nullable();

const detailItemSchema = z
  .object({
    Correlativo: nullableString,
    CodigoProducto: nullableString,
    CodigoCategoria: nullableString,
    Categoria: nullableString,
    NombreProducto: nullableString,
    Descripcion: nullableString,
    UnidadMedida: nullableString,
    Cantidad: nullableNumber,
  })
  .passthrough();

const awardSchema = z
  .object({
    Tipo: nullableNumber,
    Fecha: nullableString,
    Numero: nullableString,
    NumeroOferentes: nullableNumber,
    UrlActa: nullableString,
  })
  .passthrough()
  .optional()
  .nullable();

const itemsSchema = z
  .object({
    Cantidad: nullableNumber,
    Listado: z.array(detailItemSchema).default([]),
  })
  .passthrough()
  .optional()
  .nullable();

export const tenderDetailSchema = z
  .object({
    CodigoExterno: z.string().min(1).max(100),
    Nombre: nullableString,
    Descripcion: nullableString,
    CodigoEstado: nullableNumber,
    Estado: nullableString,
    CodigoTipo: nullableNumber,
    Tipo: nullableString,
    Moneda: nullableString,
    VisibilidadMonto: nullableNumber,
    MontoEstimado: nullableNumber,
    FechaCierre: nullableString,
    Comprador: buyerSchema,
    Fechas: datesSchema,
    Items: itemsSchema,
    // Condiciones documentadas (códigos del diccionario oficial).
    Estimacion: nullableNumber,
    Modalidad: nullableNumber,
    TiempoDuracionContrato: nullableNumber,
    UnidadTiempoDuracionContrato: nullableNumber,
    EsRenovable: nullableNumber,
    SubContratacion: nullableNumber,
    Etapas: nullableNumber,
    ExtensionPlazo: nullableNumber,
    CantidadReclamos: nullableNumber,
    DireccionVisita: nullableString,
    Adjudicacion: awardSchema,
  })
  .passthrough();

export type RawTenderListItem = z.infer<typeof tenderListItemSchema>;
export type RawTenderDetail = z.infer<typeof tenderDetailSchema>;
