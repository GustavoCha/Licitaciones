import { expect, test, type Page } from "@playwright/test";

const results = (page: Page) => page.getByRole("region", { name: /licitaci(ón|ones) encontradas?/i });
const agenda = (page: Page) => page.getByRole("region", { name: "Agenda de cierres" });

test("agenda: un día filtra por cierre y su conteo calza con el listado", async ({ page }) => {
  await page.goto("/");
  const days = agenda(page).getByRole("listitem").getByRole("link");
  await expect(days).toHaveCount(15);
  const labels = await days.evaluateAll((links) => links.map((link) => link.getAttribute("aria-label") ?? ""));
  const index = labels.findIndex((label) => /: [1-9]\d* licitaci/.test(label) && !label.startsWith("Desde"));
  expect(index).toBeGreaterThanOrEqual(0);
  const count = Number(/: (\d+) licitaci/.exec(labels[index]!)![1]);

  await days.nth(index).click();
  await expect(page).toHaveURL(/cierreDesde=(\d{4}-\d{2}-\d{2})&cierreHasta=\1/);
  await expect(results(page).getByRole("heading", { level: 2 })).toContainText(`${count} licitaci`);
  await expect(agenda(page).locator('[aria-current="date"]')).toHaveCount(1);
  // La agenda sigue mostrando los demás días para cambiar de fecha.
  await expect(days).toHaveCount(15);
  await agenda(page).getByRole("link", { name: "Ver todas las fechas de cierre" }).click();
  await expect(page).not.toHaveURL(/cierreDesde/);
});

test("facetas: la región se elige y se quita con conteos, sin perder otros filtros", async ({ page, isMobile }) => {
  await page.goto("/?vigencia=abiertas");
  if (isMobile) await page.getByRole("button", { name: /^Filtros/ }).click();
  const regions = page.getByRole("region", { name: "Región, de norte a sur" });
  // Plegada, la lista muestra las seis regiones con más resultados; Valparaíso puede estar tras «Ver más».
  // «Ver más» necesita la página hidratada: en CI el primer clic puede llegar antes, así que se reintenta.
  const option = regions.getByRole("link", { name: /Valparaíso/ });
  if (!(await option.isVisible())) {
    await expect(async () => {
      await regions.getByRole("button", { name: /^Ver \d+ más$/ }).click({ timeout: 2000 });
      await expect(option).toBeVisible({ timeout: 1000 });
    }).toPass();
  }
  await expect(option).toContainText(/\d+/);
  await option.click();
  await expect(page).toHaveURL(/region=Regi%C3%B3n\+de\+Valpara%C3%ADso|region=Regi%C3%B3n%20de%20Valpara%C3%ADso/);
  await expect(page).toHaveURL(/vigencia=abiertas/);
  await expect(results(page).getByRole("link", { name: /Región: Región de Valparaíso/ })).toBeVisible();
  if (isMobile) await page.getByRole("button", { name: /^Filtros/ }).click();
  const selected = page.getByRole("region", { name: "Región, de norte a sur" }).locator('[aria-current="true"]');
  await expect(selected).toContainText("Valparaíso");
  await selected.click();
  await expect(page).not.toHaveURL(/region=/);
});

test("seguidas: tablero por etapa con nota y calendario de plazos", async ({ page }) => {
  await page.goto("/?q=computadores");
  await results(page).getByRole("article").first().getByRole("button", { name: "Seguir" }).click();
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: /Seguidas/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Licitaciones seguidas" })).toBeVisible();

  const review = page.getByRole("region", { name: /Por revisar/ });
  await expect(review.getByRole("link", { name: /computadores portátiles/i })).toBeVisible();
  await review.getByLabel("Etapa").selectOption("preparando");
  const preparing = page.getByRole("region", { name: /Preparando oferta/ });
  await expect(preparing.getByRole("link", { name: /computadores portátiles/i })).toBeVisible();

  await preparing.getByText("Agregar nota").click();
  await preparing.getByRole("textbox").fill("Pedir boleta de garantía");
  await preparing.getByRole("textbox").blur();
  await page.reload();
  await expect(page.getByRole("region", { name: /Preparando oferta/ }).getByRole("textbox")).toHaveValue("Pedir boleta de garantía");
  await expect(page.getByRole("link", { name: "Agregar todos los plazos a mi calendario" })).toHaveAttribute(
    "href",
    /\/api\/seguidas\/calendario\?codigos=DEMO-6120-5-LE26/,
  );
});

test("atajo /: lleva el foco al buscador", async ({ page, isMobile }) => {
  test.skip(isMobile, "Atajo de teclado físico");
  await page.goto("/");
  // El atajo se registra al hidratar; en CI la primera tecla puede llegar antes.
  await expect(async () => {
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("/");
    await expect(page.getByRole("searchbox", { name: "Buscar licitaciones" })).toBeFocused({ timeout: 1000 });
  }).toPass();
});

test("vista rápida: una recarga de la misma URL muestra la ficha completa", async ({ page }) => {
  await page.goto("/?q=software");
  await results(page).getByRole("link", { name: /desarrollo y mantenimiento/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("plataforma municipal");
});

test("agenda: se puede ocultar y sigue oculta al volver", async ({ page }) => {
  await page.goto("/");
  const toggle = agenda(page).getByRole("button", { name: "Ocultar agenda" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(agenda(page).getByRole("listitem")).toHaveCount(0);
  await expect(agenda(page)).toContainText(/Hoy cierra(n)? \d+ y mañana \d+\./);
  await expect(agenda(page).getByRole("button", { name: "Mostrar agenda" })).toHaveAttribute("aria-expanded", "false");

  // La preferencia llega al servidor: la portada ya viene plegada, sin parpadeo.
  await page.reload();
  await expect(agenda(page).getByRole("button", { name: "Mostrar agenda" })).toBeVisible();
  await expect(agenda(page).getByRole("listitem")).toHaveCount(0);
  await agenda(page).getByRole("button", { name: "Mostrar agenda" }).click();
  await expect(agenda(page).getByRole("listitem")).toHaveCount(15);
  await page.reload();
  await expect(agenda(page).getByRole("listitem")).toHaveCount(15);
});

test("orden: el menú se cierra al hacer clic afuera, con Esc y al elegir una opción", async ({ page }) => {
  await page.goto("/");
  const menu = results(page).locator("details").filter({ has: page.locator("summary", { hasText: "Más recientes" }) });
  const summary = menu.locator("summary");
  const option = menu.getByRole("link", { name: "Próximas a cerrar" });

  await summary.click();
  await expect(option).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(option).toBeHidden();

  await summary.click();
  await expect(option).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(option).toBeHidden();
  await expect(summary).toBeFocused();

  await summary.click();
  await option.click();
  await expect(page).toHaveURL(/orden=closing/);
  const sorted = results(page).locator("details").filter({ has: page.locator("summary", { hasText: "Próximas a cerrar" }) });
  await expect(sorted.getByRole("link", { name: "Más recientes" })).toBeHidden();
});

test("tipo de compra: el selector principal cambia entre licitaciones, compras ágiles y todas", async ({ page, isMobile }) => {
  await page.goto("/?region=Regi%C3%B3n+de+Valpara%C3%ADso");
  const switcher = page.getByRole("navigation", { name: "Tipo de compra" });
  await expect(switcher.locator('[aria-current="page"]')).toContainText("Licitaciones");
  const countOf = async (name: RegExp) => Number(((await switcher.getByRole("link", { name }).textContent()) ?? "").replace(/\D/g, ""));
  const lic = await countOf(/^Licitaciones/);
  const agil = await countOf(/^Compras ágiles/);
  expect(await countOf(/^Todas/)).toBe(lic + agil);

  await switcher.getByRole("link", { name: /^Compras ágiles/ }).click();
  await expect(page).toHaveURL(/mecanismo=compra-agil/);
  await expect(page).toHaveURL(/region=/);
  await expect(page.getByRole("heading", { level: 1, name: "Compras ágiles de los últimos 7 días" })).toBeVisible();
  const results = page.getByRole("region", { name: /encontradas?/ });
  await expect(results.getByRole("heading", { level: 2 })).toContainText(`${agil} compra`);
  await expect(results.getByRole("article").first()).toContainText("Compra Ágil");
  await expect(results.getByRole("article").first()).toContainText("Monto disponible");

  // En el panel es la primera faceta y el tipo de licitación (LE, LP…) desaparece.
  if (isMobile) await page.getByRole("button", { name: /^Filtros/ }).click();
  const facet = page.getByRole("region", { name: "Tipo de compra" });
  await expect(facet.locator('[aria-current="true"]')).toContainText("Compras ágiles");
  await expect(page.getByRole("region", { name: "Tipo de licitación" })).toHaveCount(0);
  await facet.getByRole("link", { name: /^Todas/ }).click();
  await expect(page).toHaveURL(/mecanismo=todas/);
  await expect(page.getByRole("heading", { level: 1, name: "Licitaciones y compras ágiles de los últimos 7 días" })).toBeVisible();

  // Buscar desde el formulario conserva el mecanismo elegido.
  if (isMobile && (await page.getByRole("button", { name: "Cerrar filtros" }).isVisible())) {
    await page.getByRole("button", { name: "Cerrar filtros" }).click();
  }
  await page.getByRole("searchbox", { name: "Buscar licitaciones y compras ágiles" }).fill("aseo");
  await page.getByRole("searchbox", { name: "Buscar licitaciones y compras ágiles" }).press("Enter");
  await expect(page).toHaveURL(/q=aseo/);
  await expect(page).toHaveURL(/mecanismo=todas/);
});

test("compra ágil: ficha con monto disponible, entrega y segundo llamado", async ({ page }) => {
  await page.goto("/licitaciones/DEMO-2676-1008-COT26");
  await expect(page.getByRole("heading", { level: 1, name: /escritorios/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Calendario de la compra" })).toBeVisible();
  await expect(page.getByText("Cierre del segundo llamado, si se abre")).toBeVisible();
  await expect(page.getByText("Monto disponible")).toBeVisible();
  const conditions = page.getByRole("region", { name: "Condiciones" });
  await expect(conditions).toContainText("Dirección de entrega");
  await expect(conditions).toContainText("2 días");
  await expect(conditions).toContainText("Primer llamado");
  await expect(page.getByRole("link", { name: "Todas las compras ágiles" })).toHaveAttribute("href", "/?mecanismo=compra-agil");
});

test("facetas: «Ver más» de regiones deja el botón al final de la lista", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: /^Filtros/ }).click();
  const regions = page.getByRole("region", { name: "Región, de norte a sur" });
  const more = regions.getByRole("button", { name: /^Ver \d+ más$/ });
  await expect(more).toBeVisible();
  const visibleBefore = await regions.getByRole("listitem").filter({ visible: true }).count();
  expect(visibleBefore).toBeLessThanOrEqual(6);
  const less = regions.getByRole("button", { name: "Ver menos" });
  await expect(async () => {
    await more.click({ timeout: 2000 });
    await expect(less).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(less).toHaveAttribute("aria-expanded", "true");
  const items = regions.getByRole("listitem").filter({ visible: true });
  expect(await items.count()).toBeGreaterThan(visibleBefore);
  const lastItem = await items.last().boundingBox();
  const button = await less.boundingBox();
  expect(button!.y).toBeGreaterThan(lastItem!.y);
  await less.click();
  await expect(regions.getByRole("listitem").filter({ visible: true })).toHaveCount(visibleBefore);
});
