import { expect, test, type Page } from "@playwright/test";

const results = (page: Page) => page.getByRole("region", { name: /licitaci(ón|ones) encontradas?/i });

async function openFiltersIfMobile(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("button", { name: /^Filtros/ }).click();
    await expect(page.getByRole("heading", { name: "Filtros", exact: true })).toBeVisible();
  }
}

test("searches and opens a tender in demo mode", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Licitaciones de los últimos 7 días" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Modo demostración" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar licitaciones" }).fill("software");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();

  await expect(page).toHaveURL(/q=software/);
  const link = page.getByRole("link", { name: /desarrollo y mantenimiento/i });
  await expect(link).toBeVisible();
  // Desde el listado se abre la vista rápida; Esc vuelve al listado con la misma búsqueda.
  // Un clic antes de hidratar navega a la ficha completa en vez de abrir la vista rápida (visto
  // con varios workers en paralelo): en ese caso se vuelve al listado y se reintenta.
  const quickView = page.getByRole("dialog", { name: /plataforma municipal/i });
  await expect(async () => {
    if (!/q=software/.test(page.url())) await page.goBack();
    await link.click({ timeout: 2000 });
    await expect(quickView).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/licitaciones\/DEMO-1042-18-LE26$/);
  await page.keyboard.press("Escape");
  await expect(quickView).toBeHidden();
  await expect(page).toHaveURL(/q=software/);

  // La ficha completa se abre como página propia.
  await link.click();
  await page.getByRole("dialog").getByRole("link", { name: "Ver ficha completa" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("plataforma municipal");
  await expect(page.getByRole("button", { name: /Ficha oficial no disponible/i })).toBeDisabled();
});

test("F-1: a new search keeps the active filters", async ({ page }) => {
  await page.goto("/?rubro=tecnologia-informatica&orden=amount_desc");
  await page.getByRole("searchbox", { name: "Buscar licitaciones" }).fill("software");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page).toHaveURL(/q=software/);
  await expect(page).toHaveURL(/rubro=tecnologia-informatica/);
  await expect(page).toHaveURL(/orden=amount_desc/);
});

test("UX-1/UX-2: sort is shown next to results and chips remove one filter", async ({ page }) => {
  await page.goto("/?rubro=tecnologia-informatica&orden=amount_desc");
  await expect(results(page).locator("summary").filter({ hasText: "Mayor monto" })).toBeVisible();
  const chip = results(page).getByRole("link", { name: /Área: .*quitar filtro/ });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).not.toHaveURL(/rubro=/);
  await expect(page).toHaveURL(/orden=amount_desc/);
});

test("F-7: there is a single filters form; facets and form combine on mobile and desktop", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.locator("form#filtros")).toHaveCount(1);
  await expect(page.locator('[name="codigo"]')).toHaveCount(1);
  await openFiltersIfMobile(page, isMobile);
  await page.getByRole("region", { name: "Tipo de licitación" }).getByRole("link", { name: /^LE/ }).click();
  await expect(page).toHaveURL(/tipo=LE/);
  await expect(results(page).getByRole("link", { name: /Tipo: LE/ })).toBeVisible();

  // El formulario conserva la faceta elegida al aplicar el resto de los filtros.
  await openFiltersIfMobile(page, isMobile);
  await page.locator("summary").filter({ hasText: "Más filtros" }).click();
  await page.getByLabel("Vigencia").selectOption("abiertas");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/vigencia=abiertas/);
  await expect(page).toHaveURL(/tipo=LE/);
});

test("F-2: closing sort lists open deadlines before finished ones", async ({ page }) => {
  await page.goto("/?orden=closing");
  await expect(results(page).locator("[data-urgency]").first()).toBeVisible();
  const urgencies = await results(page).locator("[data-urgency]").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-urgency")),
  );
  expect(urgencies.length).toBeGreaterThan(1);
  const firstClosed = urgencies.indexOf("closed");
  if (firstClosed >= 0) {
    expect(urgencies.slice(firstClosed).every((value) => value === "closed" || value === "unknown")).toBe(true);
  }
  expect(urgencies[0]).not.toBe("closed");
});

test("F-4/L-7: deadlines show Chilean time and CLF is shown as UF", async ({ page }) => {
  await page.goto("/?q=aseo+industrial");
  const card = results(page).getByRole("article").first();
  await expect(card).toContainText(/Cierre: \p{L}{3} \d{1,2} \p{L}{3}.*, \d{2}:\d{2} h/u);
  await expect(card).toContainText("UF 2.450,5");
});

test("F-3: an unknown tender code answers with a real 404", async ({ page }) => {
  const response = await page.goto("/licitaciones/NO-EXISTE");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Licitación no disponible" })).toBeVisible();
  await expect(page.getByText("NO-EXISTE")).toBeVisible();
});

test("F-6: interactive controls are at least 44 px tall on mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Sólo aplica al viewport móvil");
  await page.goto("/?rubro=tecnologia-informatica");
  const small = await page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll<HTMLElement>("button, input, select, summary, a"));
    return controls
      .filter((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return false;
        // Enlaces dentro de un texto (títulos, párrafos) quedan exentos, como en WCAG 2.5.8.
        if (element.tagName === "A" && element.closest("h1, h2, h3, p")) return false;
        // Ocultos visualmente hasta recibir foco (p. ej. "Saltar al contenido").
        if (box.width <= 1 && box.height <= 1) return false;
        return box.height < 44;
      })
      .map((element) => `${element.tagName} ${element.textContent?.trim().slice(0, 30) ?? ""} ${element.getBoundingClientRect().height}`);
  });
  expect(small).toEqual([]);
});

test("detail shows the tender type explanation and a pluralized item count", async ({ page }) => {
  await page.goto("/licitaciones/DEMO-1042-18-LE26");
  await expect(page.getByText(/Licitación pública|Licitación privada/).first()).toBeVisible();
  await expect(page.getByText(/^\d+ ítems?$/)).toBeVisible();
});
