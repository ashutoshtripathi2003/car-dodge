import { expect, test } from "@playwright/test";
import { hasAdmin, signIn } from "./helpers";

test.skip(!hasAdmin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run admin tests");

test("bad credentials get a generic message", async ({ page }) => {
  await page.goto("/admin/login");
  await page.fill("#email", process.env.E2E_ADMIN_EMAIL!);
  await page.fill("#password", "definitely-not-the-password-1A");
  await page.click("button[type=submit]");
  await expect(page.locator("form [role=alert]")).toContainText(/not recognised/i);
});

test("a super admin can reach every console area", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await signIn(page);
  for (const path of ["/admin", "/admin/players", "/admin/players/import", "/admin/teams", "/admin/auction", "/admin/auction/reports",
    "/admin/fixtures", "/admin/news", "/admin/pages", "/admin/gallery", "/admin/sponsors", "/admin/messages", "/admin/settings", "/admin/users", "/admin/audit"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    expect(new URL(page.url()).pathname, path).toBe(path);
  }
  expect(errors).toEqual([]);
});

test("player exports download as files", async ({ page }) => {
  await signIn(page);
  for (const format of ["csv", "xlsx", "pdf"]) {
    const res = await page.request.get(`/api/admin/players/export?preset=all&format=${format}`);
    expect(res.status(), format).toBe(200);
    expect(res.headers()["content-disposition"]).toContain(`.${format}`);
    expect(res.headers()["cache-control"]).toContain("no-store");
  }
});

test("sign-ins are recorded in the audit log", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/audit?area=auth");
  await expect(page.getByText("Signed in").first()).toBeVisible();
});
