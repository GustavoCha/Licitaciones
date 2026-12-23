"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Menú desplegable sobre `<details>`: sin JavaScript igual abre y cierra con su `<summary>`.
 * Con JavaScript además se cierra al hacer clic o mover el foco afuera, con Esc, y al elegir un
 * enlace (Next conserva el elemento entre navegaciones, así que quedaría abierto).
 */
export function Dropdown({
  className,
  children,
  onToggle,
}: {
  className?: string;
  children: ReactNode;
  /** Se llama al abrir o cerrar, por cualquier vía (clic, teclado, Esc o clic afuera). */
  onToggle?: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const outside = (target: EventTarget | null) => !(target instanceof Node && details.contains(target));
    const onPointerDown = (event: PointerEvent) => {
      if (details.open && outside(event.target)) details.open = false;
    };
    const onFocusIn = (event: FocusEvent) => {
      if (details.open && outside(event.target)) details.open = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) details.open = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    details.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      details.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <details ref={ref} className={className} onToggle={onToggle ? (event) => onToggle(event.currentTarget.open) : undefined}>
      {children}
    </details>
  );
}
