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

test("empty signup is rejected locally without contacting Supabase", async ({ page }) => {
  let authRequests = 0;
  page.on("request", request => {
    if (request.url().includes("/auth/v1/")) authRequests += 1;
  });
  await page.locator("#submit-auth").click();
  await expect(page.locator("#message")).toContainText("أكمل الحقول المطلوبة");
  expect(authRequests).toBe(0);
});

test("short password is rejected locally", async ({ page }) => {
  await page.locator("#display-name").fill("لاعب تجريبي");
  await page.locator("#email").fill("test@example.com");
  await page.locator("#password").fill("123");
  await page.locator("#submit-auth").click();
  await expect(page.locator("#message")).toContainText("8 أحرف على الأقل");
});

test("switching to login shows password recovery and hides display name", async ({ page }) => {
  await page.locator("#tab-login").click();
  await expect(page.locator("#auth-title")).toHaveText("مرحباً بعودتك");
  await expect(page.locator("#name-label")).toBeHidden();
  await expect(page.locator("#forgot-password")).toBeVisible();
  await expect(page.locator("#submit-auth")).toHaveText("تسجيل الدخول");
});

test("daily and Thursday challenge sections remain locked in test build", async ({ page }) => {
  await expect(page.locator("#home-view")).toContainText("تحدّي الخميس");
  await expect(page.locator("#home-view")).toContainText("التحدي اليومي");
  await expect(page.locator("#home-view")).toContainText("قيد الاختبار");
});

test("PWA manifest is reachable and declares Arabic app metadata", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.name || manifest.short_name).toBeTruthy();
  expect(manifest.lang).toBe("ar");
  expect(manifest.dir).toBe("rtl");
});

test("service worker file is reachable", async ({ request }) => {
  const response = await request.get("/sw.js");
  expect(response.ok()).toBeTruthy();
  expect(await response.text()).toContain("addEventListener");
});

test("public client code does not contain a Supabase service role key", async ({ request }) => {
  const response = await request.get("/app.js");
  expect(response.ok()).toBeTruthy();
  const source = await response.text();
  expect(source).not.toMatch(/service_role/i);
  expect(source).not.toMatch(/sb_secret_[A-Za-z0-9_]+/);
});

test("login form rejects missing credentials locally", async ({ page }) => {
  await page.locator("#tab-login").click();
  let authRequests = 0;
  page.on("request", request => {
    if (request.url().includes("/auth/v1/")) authRequests += 1;
  });
  await page.locator("#submit-auth").click();
  await expect(page.locator("#message")).toContainText("أكمل الحقول المطلوبة");
  expect(authRequests).toBe(0);
});

test("password recovery asks for email before network request", async ({ page }) => {
  await page.locator("#tab-login").click();
  let authRequests = 0;
  page.on("request", request => {
    if (request.url().includes("/auth/v1/recover")) authRequests += 1;
  });
  await page.locator("#forgot-password").click();
  await expect(page.locator("#message")).toContainText("اكتب بريدك الإلكتروني أولاً");
  expect(authRequests).toBe(0);
});

test("signup and login tabs switch consistently in both directions", async ({ page }) => {
  await page.locator("#tab-login").click();
  await expect(page.locator("#name-label")).toBeHidden();
  await page.locator("#tab-signup").click();
  await expect(page.locator("#name-label")).toBeVisible();
  await expect(page.locator("#forgot-password")).toBeHidden();
  await expect(page.locator("#submit-auth")).toHaveText("إنشاء الحساب");
});

test("sign out control exists in authenticated home markup", async ({ page }) => {
  await expect(page.locator("#signout")).toHaveText("تسجيل الخروج");
});

test("mobile layout does not create horizontal overflow", async ({ page }) => {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width + 1);
});
