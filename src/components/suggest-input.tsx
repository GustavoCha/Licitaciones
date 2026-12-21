"use client";

import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import type { FilterOption, SuggestionKind } from "@/lib/types";

type Props = {
  id: string;
  name: string;
  kind: SuggestionKind;
  defaultValue?: string;
  placeholder: string;
  describedBy?: string;
  /** Nombre del campo de región del mismo formulario (comunas dependientes de la región). */
  regionField?: string;
};

/**
 * Campo con sugerencias bajo demanda (UX-4) usando `<datalist>` nativo: accesible por teclado y
 * lectores de pantalla sin ARIA propio. Pide máximo 12 opciones a /api/opciones mientras se escribe.
 */
export function SuggestInput({ id, name, kind, defaultValue, placeholder, describedBy, regionField }: Props) {
  const [options, setOptions] = useState<FilterOption[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const controller = useRef<AbortController | null>(null);
  const listId = `${id}-sugerencias`;

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      controller.current?.abort();
    },
    [],
  );

  function load(input: HTMLInputElement) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      controller.current?.abort();
      controller.current = new AbortController();
      const params = new URLSearchParams({ tipo: kind });
      const q = input.value.trim();
      if (q) params.set("q", q.slice(0, 80));
      const region = regionField ? input.form?.elements.namedItem(regionField) : null;
      if (region && "value" in region && region.value) params.set("region", String(region.value));
      try {
        const response = await fetch(`/api/opciones?${params}`, { signal: controller.current.signal });
        if (!response.ok) return;
        const body = (await response.json()) as { options?: FilterOption[] };
        const list = Array.isArray(body.options) ? body.options.slice(0, 12) : [];
        // El campo envía el nombre (organismo, comuna) o el código (categoría): se agrupan por ese valor.
        const unique = new Map<string, FilterOption>();
        for (const option of list) {
          const submitted = kind === "categoria" ? option.value : option.label;
          const previous = unique.get(submitted);
          unique.set(submitted, previous ? { ...previous, count: (previous.count ?? 0) + (option.count ?? 0) } : option);
        }
        setOptions([...unique.values()]);
      } catch {
        // Cancelada o sin red: el campo sigue funcionando como texto libre.
      }
    }, 200);
  }

  return (
    <>
      <Input
        id={id}
        name={name}
        list={listId}
        defaultValue={defaultValue}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={kind === "categoria" ? 8 : 200}
        inputMode={kind === "categoria" ? "numeric" : undefined}
        aria-describedby={describedBy}
        onFocus={(event) => load(event.currentTarget)}
        onInput={(event) => load(event.currentTarget)}
      />
      <datalist id={listId}>
        {options.map((option) => (
          <option key={kind === "categoria" ? option.value : option.label} value={kind === "categoria" ? option.value : option.label}>
            {kind === "categoria" ? option.label : option.count ? `${option.count.toLocaleString("es-CL")} licitaciones` : undefined}
          </option>
        ))}
      </datalist>
    </>
  );
}
