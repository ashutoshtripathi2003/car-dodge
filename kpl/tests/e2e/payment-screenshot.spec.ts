import { expect, test } from "@playwright/test";
import { choose, flat, hasAdmin, nextToast, PNG, runTag, signIn, utr } from "./helpers";

test("the owner deletes a payment screenshot once the payment is checked", async ({ page }) => {
  test.skip(!hasAdmin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (a Super Admin) to run");
  const name = `Proof Player ${runTag()}`;

  // A player registers and uploads a payment screenshot.
  await page.goto("/register");
  test.skip(!(await page.locator("#reg-full_name").isVisible()), "Registration is closed or UPI is not set up on this deployment");
  await page.fill("#reg-full_name", name);
  await page.fill("#reg-flat_number", flat());
  await page.fill("#reg-mobile", "9876543210");
  await page.locator('label:has(input[name="playing_role"][value="batsman"])').click();
  await page.fill("#reg-jersey_name", "PROOF");
  await page.locator('label:has(input[name="tshirt_size"][value="M"])').click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();
  await page.fill("#reg-payment_utr", utr());
  await choose(page, "#reg-payment_proof", { name: "payment.png", mimeType: "image/png", buffer: PNG });
  await page.check("#reg-consent");
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText("Registration received")).toBeVisible({ timeout: 30_000 });

  await signIn(page);
  await page.goto(`/admin/players?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).first().click();
  await page.waitForURL(/\/admin\/players\/[0-9a-f-]{36}$/);

  // Before the payment is checked, the screenshot cannot be deleted.
  await expect(page.getByText("You can delete the screenshot after the payment is marked received")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete screenshot" })).toHaveCount(0);

  await page.getByRole("button", { name: "Payment received" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Payment received" }).click();
  expect(await nextToast(page)).toContain("marked received");

  await page.getByRole("button", { name: "Delete screenshot" }).click();
  await expect(page.getByRole("dialog")).toContainText("deleted from storage for good");
  await page.getByRole("dialog").getByRole("button", { name: "Delete screenshot" }).click();
  expect(await nextToast(page)).toContain("1 payment screenshot deleted.");
  await expect(page.getByText("No screenshot is kept.")).toBeVisible();
  // The payment record itself stays.
  await expect(page.getByText("UPI reference", { exact: true })).toBeVisible();
});
