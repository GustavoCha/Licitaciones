import { expect, test } from "@playwright/test";

test("searches and opens a tender in demo mode", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Licitaciones recientes" })).toBeVisible();
  await expect(page.getByText("Modo demostración", { exact: true })).toBeVisible();

  await page.getByRole("textbox", { name: "Buscar licitaciones" }).fill("software");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page).toHaveURL(/q=software/);
  await expect(page.getByRole("link", { name: /desarrollo y mantenimiento/i })).toBeVisible();
  await page.getByRole("link", { name: /desarrollo y mantenimiento/i }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("plataforma municipal");
  await expect(page.getByRole("button", { name: /Ficha oficial no disponible/i })).toBeDisabled();
});

test("keeps filters in the URL", async ({ page }) => {
  await page.goto("/?rubro=tecnologia-informatica&orden=amount_desc");
  await expect(page).toHaveURL(/rubro=tecnologia-informatica/);
  await expect(
    page.getByRole("region", { name: "Resultados" }).getByText("Mayor monto", { exact: true }),
  ).toBeVisible();
});
