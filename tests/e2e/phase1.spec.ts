import { expect, test, type Page } from "@playwright/test";

const results = (page: Page) => page.getByRole("region", { name: /licitaci(ón|ones) encontradas?/i });

test("UX-3: un atajo se activa y desactiva sin perder otros filtros", async ({ page }) => {
  await page.goto("/?rubro=tecnologia-informatica");
  const shortcut = page.getByRole("navigation", { name: "Atajos de búsqueda" }).getByRole("link", { name: "Abiertas" });
  await shortcut.click();
  await expect(page).toHaveURL(/vigencia=abiertas/);
  await expect(page).toHaveURL(/rubro=tecnologia-informatica/);
  await expect(results(page).getByRole("link", { name: /Vigencia: Abiertas/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Atajos de búsqueda" }).getByRole("link", { name: "Abiertas" }).click();
  await expect(page).not.toHaveURL(/vigencia=/);
  await expect(page).toHaveURL(/rubro=tecnologia-informatica/);
});

test("L-1: el tamaño de página conserva los filtros; enlaces antiguos con vista=tabla muestran la lista", async ({ page }) => {
  await page.goto("/?rubro=tecnologia-informatica&orden=closing&vista=tabla");
  await expect(results(page).getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.getByRole("group", { name: "Resultados por página" }).getByRole("link", { name: /^50/ }).click();
  await expect(page).toHaveURL(/porPagina=50/);
  await expect(page).toHaveURL(/rubro=tecnologia-informatica/);
  await expect(page).toHaveURL(/orden=closing/);
  await expect(page).not.toHaveURL(/vista=/);
});

test("Q-2/Q-3: la búsqueda ordena por relevancia, marca el extracto y explica la coincidencia", async ({ page }) => {
  await page.goto("/?q=plataforma");
  await expect(results(page).locator("summary").filter({ hasText: "Más relevantes" })).toBeVisible();
  const card = results(page).getByRole("article").first();
  await expect(card.locator("mark").first()).toHaveText(/plataforma/i);
  await expect(card).toContainText("Coincide en");
});

test("G-1: seguir una licitación persiste al recargar y aparece en Seguidas", async ({ page }) => {
  await page.goto("/?q=computadores");
  const card = results(page).getByRole("article").first();
  await card.getByRole("button", { name: "Seguir" }).click();
  await expect(card.getByRole("button", { name: "Siguiendo" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(results(page).getByRole("article").first().getByRole("button", { name: "Siguiendo" })).toBeVisible();

  await page.goto("/seguidas");
  await expect(page.getByRole("heading", { level: 1, name: "Licitaciones seguidas" })).toBeVisible();
  await expect(page.getByRole("link", { name: /computadores portátiles/i })).toBeVisible();
  await page.getByRole("button", { name: "Siguiendo" }).click();
  await expect(page.getByRole("heading", { name: "Todavía no sigues licitaciones" })).toBeVisible();
});

test("G-3: descartar colapsa la licitación en su lugar y se puede deshacer", async ({ page }) => {
  await page.goto("/?q=computadores");
  await results(page).getByRole("article").first().getByRole("button", { name: "Descartar" }).click();
  await expect(results(page).getByText(/Descartaste/)).toBeVisible();
  await expect(results(page).getByRole("heading", { name: /licitación encontrada/ })).toBeVisible();
  await page.reload();
  await results(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(results(page).getByRole("article")).toHaveCount(1);
});

test("G-2: las novedades desde la última visita se filtran y se marcan", async ({ page }) => {
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem("licitafoco:visita-anterior")) {
      window.localStorage.setItem("licitafoco:ultima-visita", new Date(Date.now() - 24 * 3_600_000).toISOString());
    }
  });
  await page.goto("/");
  await page.getByRole("link", { name: /Ver lo nuevo desde tu última visita/ }).click();
  await expect(page).toHaveURL(/desde=/);
  await expect(results(page).getByRole("link", { name: /Novedades: desde/ })).toBeVisible();
  await expect(results(page).getByText("Nueva desde tu última visita").first()).toBeVisible();
  await expect(results(page).getByRole("article")).toHaveCount(2);
});

test("G-6: la exportación CSV respeta filtros, usa BOM y separador punto y coma", async ({ request }) => {
  const response = await request.get("/api/exportar?q=aseo");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect(response.headers()["content-disposition"]).toMatch(/attachment; filename="licitafoco-\d{4}-\d{2}-\d{2}\.csv"/);
  const body = await response.text();
  expect(body.charCodeAt(0)).toBe(0xfeff);
  expect(body).toContain("Código;Nombre;Estado");
  expect(body).toContain("DEMO-9901-3-L126");
  expect(body).not.toContain("DEMO-6120-5-LE26");
});

test("G-4: el feed Atom entrega las licitaciones de la búsqueda", async ({ request }) => {
  const response = await request.get("/feed.xml?q=aseo");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/atom+xml");
  const xml = await response.text();
  expect(xml).toContain("<feed");
  expect((xml.match(/<entry>/g) ?? []).length).toBe(2);
});

test("§6.4: la ficha muestra calendario, condiciones, cambios y acciones", async ({ page, request }) => {
  await page.goto("/licitaciones/DEMO-1042-18-LE26");
  await expect(page.getByRole("heading", { name: "Calendario de la licitación" })).toBeVisible();
  await expect(page.getByText("Próximo hito")).toBeVisible();
  await expect(page.getByText("Modalidad de pago")).toBeVisible();
  await expect(page.getByText("Pago a 30 días")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cambios detectados" })).toBeVisible();
  await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);

  const calendar = page.getByRole("link", { name: "Agregar al calendario" });
  const href = await calendar.getAttribute("href");
  expect(href).toBe("/licitaciones/DEMO-1042-18-LE26/calendario.ics");
  const ics = await request.get(href!);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  const text = await ics.text();
  expect(text).toContain("BEGIN:VCALENDAR");
  expect(text).toContain("Cierre de ofertas");
  expect(text.replace(/\r\n /g, "")).toContain("Los plazos pueden cambiar");
});

test("B-4/L-3: un plazo extendido se ve en el listado y en la ficha", async ({ page }) => {
  await page.goto("/?q=caminos");
  await expect(results(page).getByText("Plazo extendido")).toBeVisible();
  await results(page).getByRole("link", { name: /caminos rurales/i }).click();
  await expect(page.getByRole("dialog").getByText("Plazo extendido")).toBeVisible();
  await page.getByRole("dialog").getByRole("link", { name: "Ver ficha completa" }).click();
  await expect(page.getByRole("heading", { name: "Cambios detectados" })).toBeVisible();
  await expect(page.locator("#cambios-heading + ul")).toContainText("Plazo extendido");
});

test("UX-4: el organismo sugiere opciones bajo demanda", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.locator("summary").filter({ hasText: "Más filtros" }).click();
  await page.getByLabel("Organismo público").fill("educ");
  await expect(page.locator("#f-organismo-sugerencias option")).toHaveCount(1);
  await expect(page.locator("#f-organismo-sugerencias option").first()).toHaveAttribute("value", "Servicio local de educación de ejemplo");
});

test("rutas públicas nuevas responden con validación", async ({ request }) => {
  expect((await request.get("/metodologia")).status()).toBe(200);
  expect((await request.get("/api/opciones?tipo=otro")).status()).toBe(400);
  expect((await request.get("/licitaciones/%3Cscript%3E/calendario.ics")).status()).toBe(400);
  // Sin REVALIDATE_SECRET la ruta no existe para efectos prácticos.
  expect((await request.post("/api/revalidate")).status()).toBe(404);
  expect((await request.get("/api/seguidas/calendario")).status()).toBe(400);
  const calendar = await request.get("/api/seguidas/calendario?codigos=DEMO-1042-18-LE26,DEMO-2231-44-LP26");
  expect(calendar.status()).toBe(200);
  expect(calendar.headers()["content-type"]).toContain("text/calendar");
  expect(await calendar.text()).toContain("X-WR-CALNAME:Licitaciones seguidas en LicitaFoco");
  const followed = await request.get("/api/seguidas?codigos=DEMO-1042-18-LE26,<x>,DEMO-1042-18-LE26");
  const body = (await followed.json()) as { items: Array<{ externalCode: string }> };
  expect(body.items.map((item) => item.externalCode)).toEqual(["DEMO-1042-18-LE26"]);
});

test("S-x: la política de contenido no permite conexiones a terceros", async ({ request }) => {
  const csp = (await request.get("/")).headers()["content-security-policy"] ?? "";
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("supabase.co");
});
