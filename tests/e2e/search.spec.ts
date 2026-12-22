import { expect, test, type Page } from "@playwright/test";

const results = (page: Page) => page.getByRole("region", { name: /encontradas?/i });
const note = (page: Page) => page.getByTestId("nota-busqueda");

test("búsqueda: suma sinónimos y lo explica sobre la lista", async ({ page }) => {
  await page.goto("/?q=mantencion+plataforma");
  await expect(results(page).getByRole("article").first()).toContainText("mantenimiento de plataforma municipal");
  await expect(note(page)).toContainText("También buscamos «mantenimiento».");
  await expect(note(page)).not.toContainText("Ninguna");
});

test("búsqueda: sin coincidencias con todas las palabras muestra las que tienen alguna", async ({ page }) => {
  await page.goto("/?q=drenaje+telecomunicaciones");
  await expect(results(page).getByRole("heading", { level: 2 })).toContainText("2 licitaciones encontradas");
  await expect(note(page)).toContainText("Ninguna licitación tiene todas las palabras de «drenaje telecomunicaciones»");
  // La pestaña anuncia lo mismo que muestra la lista.
  const switcher = page.getByRole("navigation", { name: "Tipo de compra" });
  await expect(switcher.locator('[aria-current="page"]')).toContainText("2");
});

test("búsqueda: entre comillas se busca tal cual, sin sinónimos ni respaldo", async ({ page }) => {
  await page.goto("/?q=%22mantencion+plataforma%22");
  await expect(results(page).getByRole("heading", { level: 2 })).toContainText("0 licitaciones encontradas");
  await expect(note(page)).toHaveCount(0);
});
