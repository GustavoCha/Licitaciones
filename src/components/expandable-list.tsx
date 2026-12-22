"use client";

import { useId, useState, type ReactNode } from "react";

export type ExpandableEntry = { key: string; extra: boolean; node: ReactNode };

/**
 * Lista con "Ver N más": las entradas `extra` se ocultan hasta expandir, en su lugar dentro de la
 * lista (así una lista ordenada de norte a sur sigue en ese orden), y el botón queda siempre al final.
 */
export function ExpandableList({ entries, className }: { entries: ExpandableEntry[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const extra = entries.filter((entry) => entry.extra).length;
  return (
    <>
      <ul id={id} className={className}>
        {entries.map((entry) => (
          <li key={entry.key} hidden={entry.extra && !open}>
            {entry.node}
          </li>
        ))}
      </ul>
      {extra > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="mt-0.5 flex min-h-11 w-full items-center rounded-md px-2 text-left text-sm font-medium text-stamp hover:underline lg:min-h-9"
        >
          {open ? "Ver menos" : `Ver ${extra} más`}
        </button>
      )}
    </>
  );
}
