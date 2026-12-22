import type { ReactNode } from "react";

import { QuickView } from "@/components/quick-view";

/** El diálogo vive en el layout para no reabrirse entre la carga y el contenido. */
export default function QuickViewLayout({ children }: { children: ReactNode }) {
  return <QuickView>{children}</QuickView>;
}
