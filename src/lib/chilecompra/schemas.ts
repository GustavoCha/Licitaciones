import { z } from "zod";

const nullableString = z.union([z.string(), z.number().transform(String), z.null()]).optional();
const nullableNumber = z.union([z.number(), z.string(), z.null()]).optional();

export const mercadoPublicoResponseSchema = z
  .object({
    Cantidad: z.coerce.number().int().nonnegative().optional(),
    FechaCreacion: nullableString,
    Version: nullableString,
    Listado: z.array(z.unknown()).default([]),
  })
  .passthrough();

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
  })
  .passthrough();

export type RawTenderListItem = z.infer<typeof tenderListItemSchema>;
export type RawTenderDetail = z.infer<typeof tenderDetailSchema>;
