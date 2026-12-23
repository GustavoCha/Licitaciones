import { expect, test } from "@playwright/test";

// Las pruebas E2E corren con DEMO_MODE=true: las cuentas quedan apagadas y todo debe seguir
// funcionando sólo con el navegador, sin mostrar un ingreso que no puede completarse.

test("cuentas apagadas: la API lo informa y no expone usuario", async ({ request }) => {
  const response = await request.get("/api/cuenta");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({ enabled: false });
});

test("cuentas apagadas: el encabezado no ofrece ingresar ni avisos", async ({ page }) => {
  const account = page.waitForResponse((response) => response.url().endsWith("/api/cuenta"));
  await page.goto("/seguidas");
  await account;
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Ingresar" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: /Avisos/ })).toHaveCount(0);
  await expect(page.getByText("calendario. Se guardan sólo en este navegador.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Ingresa" })).toHaveCount(0);
});

test("cuentas apagadas: ingresar, avisos y cuenta explican que no están disponibles", async ({ page }) => {
  await page.goto("/ingresar");
  await expect(page.getByRole("heading", { level: 1, name: "Ingresa a LicitaFoco" })).toBeVisible();
  await expect(page.getByText("El ingreso no está disponible en este momento.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continuar con Google" })).toHaveCount(0);

  await page.goto("/avisos");
  await expect(page.getByText("Los avisos no están disponibles en este momento.")).toBeVisible();

  await page.goto("/cuenta");
  await expect(page.getByText("Las cuentas no están disponibles en este momento.")).toBeVisible();
});

test("cuentas apagadas: las rutas de ingreso y de cuenta no aceptan uso", async ({ request }) => {
  const google = await request.get("/auth/google", { maxRedirects: 0 });
  expect(google.status()).toBe(303);
  expect(google.headers().location).toContain("/ingresar?error=no-disponible");

  const link = await request.post("/api/auth/enlace", {
    headers: { origin: "http://127.0.0.1:" + (process.env.E2E_PORT ?? "3000") },
    data: { email: "persona@example.com", volver: "/seguidas" },
  });
  expect(link.status()).toBe(503);

  const follow = await request.post("/api/cuenta/seguidas", {
    headers: { origin: "http://127.0.0.1:" + (process.env.E2E_PORT ?? "3000") },
    data: { code: "DEMO-1042-18-LE26", following: true },
  });
  expect(follow.status()).toBe(401);
});
