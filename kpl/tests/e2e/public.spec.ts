import { expect, test } from "@playwright/test";

const PAGES = ["/", "/rules", "/important-dates", "/register", "/auction", "/teams", "/gallery"];
const REMOVED = ["/about", "/about/faq", "/about/eligibility", "/register/status", "/fixtures", "/results", "/news", "/contact"];

test("public pages load without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  for (const path of PAGES) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("home page shows the hero and countdown", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/the game begins here/i);
  await expect(page.getByRole("link", { name: /register/i }).first()).toBeVisible();
});

test("unknown and removed pages return 404", async ({ page }) => {
  for (const path of ["/no-such-page", ...REMOVED]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test("the menu shows only the kept pages", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const name of ["Rules", "Important dates", "Teams", "Auction", "Gallery"]) {
    await expect(nav.getByRole("link", { name, exact: true }).first()).toBeAttached();
  }
  for (const name of [/news/i, /fixtures/i, /results/i, /contact/i, /faq/i, /eligibility/i, /status/i]) {
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }
});

test("admin areas are private", async ({ page, request }) => {
  for (const path of ["/admin", "/admin/players", "/admin/auction", "/admin/users", "/admin/settings"]) {
    await page.goto(path);
    expect(new URL(page.url()).pathname, path).toBe("/admin/login");
  }
  for (const path of ["/api/admin/players/export?preset=all&format=csv", "/api/admin/auction/export?auction=00000000-0000-0000-0000-000000000000&report=results&format=csv"]) {
    const res = await request.get(path);
    expect([401, 403], path).toContain(res.status());
  }
  // There is no public sign-up page.
  await page.goto("/admin/signup");
  expect(new URL(page.url()).pathname).toBe("/admin/login");
  await expect(page.getByRole("link", { name: /sign up|create account/i })).toHaveCount(0);
});

test("the public live-auction feed exposes no private fields", async ({ request }) => {
  const res = await request.get("/api/public/live-auction");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).not.toMatch(/mobile|whatsapp|email|date_of_birth|address|document|flat|utr|payment/i);
});
