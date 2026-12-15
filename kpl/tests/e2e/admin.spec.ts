import { expect, test } from "@playwright/test";
import { flat, hasAdmin, nextToast, registerPlayer, runTag, signIn, utr } from "./helpers";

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
  for (const path of ["/admin", "/admin/players", "/admin/players/import", "/admin/players/payments", "/admin/teams", "/admin/auction", "/admin/auction/reports",
    "/admin/pages", "/admin/gallery", "/admin/sponsors", "/admin/settings", "/admin/users", "/admin/audit"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    expect(new URL(page.url()).pathname, path).toBe(path);
    await expect(page.getByText(/could not load/i), path).toHaveCount(0);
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

test("a new player is auction-ready at once, and payments are matched from a bank statement", async ({ page, context }) => {
  const name = `Paying Player ${runTag()}`;
  const ref = utr();
  await registerPlayer(await context.newPage(), { name, flat: flat(), utr: ref });

  await signIn(page);
  // No approval step: the player is auction-ready while the payment still waits for a check.
  await page.goto(`/admin/players?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).click();
  await expect(page.getByText("Auction-ready")).toBeVisible();
  await expect(page.getByText("Payment to check").first()).toBeVisible();

  await page.goto("/admin/players/payments");
  await expect(page.getByText(ref)).toBeVisible();

  // A statement in the usual bank layout: title lines, then a table with the UPI reference inside the narration.
  const statement = [
    "Account statement,,,",
    "Date,Narration,Withdrawal,Deposit",
    `12/12/2026,UPI/${ref}/PAYINGPLAYER/okicici,,350.00`,
    "12/12/2026,UPI/111122223333/SOMEONE/okaxis,,500.00",
  ].join("\n");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload bank statement/ }).click()]);
  await chooser.setFiles({ name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(statement) });
  await expect(page.getByText(/1 match/)).toBeVisible();
  await page.getByRole("button", { name: /^Mark 1 payment received$/ }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Payments received" }).click();
  expect(await nextToast(page)).toMatch(/marked received/i);

  await page.goto("/admin/players/payments?show=verified");
  await expect(page.getByText(ref)).toBeVisible();
});

test("a super admin deletes a player permanently, with the photo", async ({ page, context }) => {
  const name = `Delete Me ${runTag()}`;
  await registerPlayer(await context.newPage(), { name, flat: flat(), utr: utr() });

  await signIn(page);
  await page.goto(`/admin/players?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  const dialog = page.locator("dialog[open]");
  const confirm = dialog.getByRole("button", { name: "Delete permanently" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/Type DELETE to confirm/).fill("delete");
  await confirm.click();
  expect(await nextToast(page)).toMatch(/1 player deleted permanently\.$/);
  await expect(page).toHaveURL(/\/admin\/players$/);

  await page.goto(`/admin/players?q=${encodeURIComponent(name)}&archived=all`);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
