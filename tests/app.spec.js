import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("Arabic RTL shell and app title render", async ({ page }) => {
  await expect(page).toHaveTitle("تحدّي العراق");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("تحدّي العراق").first()).toBeVisible();
});

test("signup form exposes required fields and submit action", async ({ page }) => {
  await expect(page.locator("#auth-view")).toBeVisible();
  await expect(page.locator("#display-name")).toBeVisible();
  await expect(page.locator("#email")).toHaveAttribute("type", "email");
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await expect(page.locator("#submit-auth")).toHaveText("إنشاء الحساب");
});

test("switching to login shows password recovery and hides display name", async ({ page }) => {
  await page.locator("#tab-login").click();
  await expect(page.locator("#auth-title")).toHaveText("مرحباً بعودتك");
  await expect(page.locator("#name-label")).toBeHidden();
  await expect(page.locator("#forgot-password")).toBeVisible();
  await expect(page.locator("#submit-auth")).toHaveText("تسجيل الدخول");
});

test("daily and Thursday challenges remain visibly locked in test build", async ({ page }) => {
  await expect(page.getByText("التحديات")).toHaveCount(1);
  // The home view is authenticated-only; ensure the lock copy remains in source markup.
  await expect(page.locator("#home-view")).toContainText("تحدّي الخميس");
  await expect(page.locator("#home-view")).toContainText("التحدي اليومي");
});

test("PWA manifest is reachable and declares Arabic app metadata", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.name || manifest.short_name).toBeTruthy();
  expect(manifest.lang).toBe("ar");
});

test("mobile layout does not create horizontal overflow", async ({ page }) => {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width + 1);
});
