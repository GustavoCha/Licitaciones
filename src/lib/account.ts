import { z } from "zod";

import { TENDER_CODE_PATTERN } from "@/lib/site";

/** Tipos y validaciones de la cuenta, compartidos entre las rutas del servidor y el navegador. */

export const STAGE_VALUES = ["revisar", "preparando", "enviada"] as const;
export const ACCOUNT_FOLLOW_LIMIT = 100;
export const ACCOUNT_DISMISS_LIMIT = 500;
export const ACCOUNT_NOTE_LIMIT = 280;

export type FollowState = { code: string; stage: (typeof STAGE_VALUES)[number]; note: string | null };

export type AccountProviders = { google: boolean; email: boolean };

export type AccountResponse =
  | { enabled: false }
  | {
      enabled: true;
      providers: AccountProviders;
      user: null;
    }
  | {
      enabled: true;
      providers: AccountProviders;
      user: { email: string | null; key: string };
      follows: FollowState[];
      dismissed: string[];
      unread: number;
      imported?: { followsAdded: number; followsSkipped: number; dismissedAdded: number };
    };

export const NOTIFICATION_KINDS = [
  "closing_extended",
  "closing_changed",
  "amount_changed",
  "status_changed",
  "closing_soon",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type AccountNotification = {
  id: number;
  externalCode: string;
  title: string | null;
  mechanism: "licitacion" | "compra_agil" | null;
  kind: NotificationKind;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
  readAt: string | null;
};

const code = z.string().trim().toUpperCase().regex(TENDER_CODE_PATTERN);
const stage = z.enum(STAGE_VALUES);
const note = z.string().max(ACCOUNT_NOTE_LIMIT);

export const followChangeSchema = z.object({ code, following: z.boolean() });
export const followUpdateSchema = z
  .object({ code, stage: stage.optional(), note: note.optional() })
  .refine((value) => value.stage !== undefined || value.note !== undefined, "Indica la etapa o la nota.");
export const dismissChangeSchema = z.union([
  z.object({ code, discarded: z.boolean() }),
  z.object({ clear: z.literal(true) }),
]);
export const importSchema = z.object({
  follows: z
    .array(z.object({ code: z.string().max(40), stage: z.string().max(20).optional(), note: z.string().max(ACCOUNT_NOTE_LIMIT).nullish() }))
    .max(ACCOUNT_FOLLOW_LIMIT),
  dismissed: z.array(z.string().max(40)).max(ACCOUNT_DISMISS_LIMIT),
});
export const markReadSchema = z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) })]);
export const magicLinkSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) });

/** Cambio hecho en el navegador que debe llegar a la cuenta. */
export type AccountOp =
  | { type: "follow"; code: string; following: boolean }
  | { type: "update"; code: string; change: { stage?: FollowState["stage"]; note?: string } }
  | { type: "discard"; code: string; discarded: boolean }
  | { type: "clearDiscarded" };

/**
 * Aplica sobre el estado de la cuenta los cambios hechos mientras ésta cargaba, para que un clic
 * temprano no se pierda cuando lo local pasa a reflejar la cuenta.
 */
export function applyAccountOps(
  state: { follows: FollowState[]; dismissed: string[] },
  ops: AccountOp[],
): { follows: FollowState[]; dismissed: string[] } {
  let follows = [...state.follows];
  let dismissed = [...state.dismissed];
  for (const op of ops) {
    if (op.type === "follow") {
      const existing = follows.find((item) => item.code === op.code);
      follows = follows.filter((item) => item.code !== op.code);
      if (op.following) follows.unshift(existing ?? { code: op.code, stage: "revisar", note: null });
    } else if (op.type === "update") {
      follows = follows.map((item) =>
        item.code !== op.code
          ? item
          : {
              ...item,
              ...(op.change.stage ? { stage: op.change.stage } : {}),
              ...(op.change.note !== undefined ? { note: op.change.note.trim() ? op.change.note : null } : {}),
            },
      );
    } else if (op.type === "discard") {
      dismissed = dismissed.filter((code) => code !== op.code);
      if (op.discarded) dismissed.unshift(op.code);
    } else {
      dismissed = [];
    }
  }
  return { follows: follows.slice(0, ACCOUNT_FOLLOW_LIMIT), dismissed: dismissed.slice(0, ACCOUNT_DISMISS_LIMIT) };
}
