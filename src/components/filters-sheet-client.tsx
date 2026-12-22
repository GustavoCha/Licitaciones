"use client";

import { useEffect, useRef } from "react";

/**
 * En móvil los filtros viven en una hoja (`popover`). Next conserva el elemento entre navegaciones,
 * así que al elegir una faceta la hoja seguiría tapando los resultados: se cierra en cuanto cambia
 * la búsqueda (`searchKey`) para mostrar el listado ya filtrado.
 *
 * Sólo cuando cambia: la hoja abre sin JavaScript (`popovertarget`), y en un teléfono lento la
 * persona puede abrirla antes de que la página termine de cargar; cerrarla al montar la cerraría
 * sola en sus manos.
 */
export function CloseSheetOnSearchChange({ panelId, searchKey }: { panelId: string; searchKey: string }) {
  const previousKey = useRef(searchKey);
  useEffect(() => {
    if (previousKey.current === searchKey) return;
    previousKey.current = searchKey;
    const panel = document.getElementById(panelId);
    if (panel?.matches(":popover-open")) panel.hidePopover();
  }, [panelId, searchKey]);
  return null;
}
