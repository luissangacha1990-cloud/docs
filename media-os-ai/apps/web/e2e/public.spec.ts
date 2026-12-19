import { expect, test } from "@playwright/test";

test.describe("acceso y protección de rutas", () => {
  test("la raíz redirige al login si no hay sesión", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  });

  for (const path of ["/dashboard", "/brands", "/settings", "/library", "/ai", "/mfa", "/publish", "/calendar", "/distribution"]) {
    test(`${path} exige sesión y conserva el destino`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${path.replace("/", "%2F")}`));
    });
  }

  test("el OAuth de YouTube exige sesión", async ({ page }) => {
    await page.goto("/api/integrations/youtube/connect?brand=00000000-0000-4000-8000-000000000000");
    await expect(page).toHaveURL(/\/login/);
  });

  test("las descargas exigen sesión", async ({ page }) => {
    await page.goto("/library/00000000-0000-4000-8000-000000000000/download");
    await expect(page).toHaveURL(/\/login/);
  });

  test("el login muestra la identidad del producto y no ofrece registro", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("MEDIA OS AI").first()).toBeVisible();
    await expect(page.getByText("Broadcast Control Center").first()).toBeVisible();
    await expect(page.getByText("El registro público está desactivado")).toBeVisible();
    await expect(page.getByRole("link", { name: /registr/i })).toHaveCount(0);
  });

  test("credenciales rechazadas muestran un error genérico", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nadie@example.com");
    await page.getByLabel("Contraseña").fill("incorrecta-123");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Email o contraseña incorrectos.");
  });

  test("valida el email antes de llamar a la autenticación", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("no-es-un-email");
    await page.getByLabel("Contraseña").fill("x");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText("Introduce un email válido");
  });

  test("la página de configuración inicial está disponible", async ({ page }) => {
    await page.goto("/setup");
    await expect(page.getByRole("heading", { name: "Falta conectar Supabase" })).toBeVisible();
  });

  test("envía cabeceras de seguridad", async ({ request }) => {
    const res = await request.get("/login");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
    const csp = res.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  test("la CSP no bloquea la propia aplicación", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (msg) => {
      if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
    });
    await page.goto("/login");
    await page.getByLabel("Email").fill("nadie@example.com");
    await expect(page.getByRole("button", { name: "Iniciar sesión" })).toBeEnabled();
    expect(violations).toEqual([]);
  });

  test("el login no desborda en pantallas pequeñas", async ({ page }) => {
    await page.goto("/login");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
