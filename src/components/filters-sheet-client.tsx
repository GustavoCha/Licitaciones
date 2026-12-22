"use client";

import { useEffect } from "react";

/**
 * En móvil los filtros viven en una hoja (`popover`). Next conserva el elemento entre navegaciones,
 * así que al elegir una faceta la hoja seguiría tapando los resultados: se cierra en cuanto cambia
 * la búsqueda (`searchKey`) para mostrar el listado ya filtrado.
 */
export function CloseSheetOnSearchChange({ panelId, searchKey }: { panelId: string; searchKey: string }) {
  useEffect(() => {
    const panel = document.getElementById(panelId);
    if (panel?.matches(":popover-open")) panel.hidePopover();
  }, [panelId, searchKey]);
  return null;
}
