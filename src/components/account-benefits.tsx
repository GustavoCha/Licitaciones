import { CalendarClock, CircleCheck, Clock, Star, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type Step = { icon: LucideIcon; tone: string; title: string; text: string };

/*
 * Lo que vive una licitación seguida, en el orden en que llegan los avisos. Los títulos son los
 * mismos de la bandeja de Avisos (src/lib/notifications.ts) y usan su mismo color de estado.
 */
const STEPS: Step[] = [
  {
    icon: Star,
    tone: "text-stamp",
    title: "La sigues",
    text: "Queda en tu cuenta con su etapa y tus notas, y la ves igual en el computador y en el celular.",
  },
  {
    icon: CalendarClock,
    tone: "text-soon",
    title: "Se amplió el plazo de cierre",
    text: "Te avisamos con la fecha anterior y la nueva. También cuando cambia el monto estimado.",
  },
  {
    icon: Clock,
    tone: "text-due",
    title: "Cierra en menos de 24 horas",
    text: "Te recordamos el cierre a 48, 24 y 3 horas, mientras no marques tu oferta como enviada.",
  },
  {
    icon: CircleCheck,
    tone: "text-ink",
    title: "Se adjudicó",
    text: "O quedó desierta, se revocó o se suspendió. La seguimos revisando hasta que tenga resultado.",
  },
];

/** Qué cambia al tener cuenta, contado como la secuencia de avisos de una licitación seguida. */
export function AccountBenefits() {
  return (
    <section aria-labelledby="con-tu-cuenta">
      <h2 id="con-tu-cuenta" className="text-lg font-semibold text-ink">
        Qué pasa con lo que sigues
      </h2>
      <p className="mt-1 max-w-[56ch] text-sm leading-6 text-ink-2">
        Los avisos quedan en tu bandeja de Avisos. Revisamos los cambios con cada actualización de datos, más o menos cada hora.
      </p>
      <ol className="mt-6">
        {STEPS.map(({ icon: Icon, tone, title, text }, index) => (
          <li key={title} className="relative flex gap-4 pb-7 last:pb-0">
            {index < STEPS.length - 1 && (
              <span className="absolute bottom-0 left-5 top-10 w-px -translate-x-1/2 bg-rule" aria-hidden="true" />
            )}
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-rule bg-white">
              <Icon className={cn("size-5", tone)} aria-hidden="true" />
            </span>
            <div className="min-w-0 pt-1.5">
              <h3 className={cn("cond text-[22px] font-extrabold leading-tight tracking-[-0.01em]", tone)}>{title}</h3>
              <p className="mt-1 max-w-[52ch] text-sm leading-6 text-ink-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
