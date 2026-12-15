import { expect, test } from "@playwright/test";
import { choose, flat, PNG, runTag, utr } from "./helpers";

test("a player registers with a UPI reference", async ({ page }) => {
  const name = `Test Player ${runTag()}`;
  const myFlat = flat();
  const ref = utr();
  await page.goto("/register");
  test.skip(!(await page.locator("#reg-full_name").isVisible()), "Registration is closed or UPI is not set up on this deployment");

  // The payment panel shows the fee, a QR code and the UPI ID to copy.
  await expect(page.getByRole("heading", { name: /Pay the fee/ })).toBeVisible();
  // The fee is shown once, in the payment panel.
  await expect(page.getByText("₹350", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("img", { name: /QR code/i })).toBeVisible();
  // No link that opens a UPI app: apps decline those payments to personal UPI IDs.
  await expect(page.locator('a[href^="upi:"]')).toHaveCount(0);
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save QR code" }).click()]);
  expect(saved.suggestedFilename()).toMatch(/^KPL-payment-QR\.(png|jpg|webp)$/);

  // Required fields are enforced.
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.locator("[role=alert]").first()).toBeVisible();

  await page.fill("#reg-full_name", name);
  await page.fill("#reg-flat_number", myFlat.toLowerCase());
  // A short mobile number is refused; +91 and spaces are accepted.
  await page.fill("#reg-mobile", "98765");
  await page.fill("#reg-jersey_name", "rocky");
  await expect(page.locator("#reg-jersey_name")).toHaveValue("ROCKY");
  await page.locator('label:has(input[name="tshirt_size"][value="L"])').click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();

  // A short reference is refused before anything is sent.
  await page.fill("#reg-payment_utr", "12345");
  await page.check("#reg-consent");
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText(/12-digit/).first()).toBeVisible();
  await expect(page.getByText("Enter a 10-digit mobile number")).toBeVisible();
  await page.fill("#reg-mobile", "+91 98765 43210");
  await expect(page.locator("#reg-playing_role-error")).toHaveText("Choose your playing role");
  await page.locator('label:has(input[name="playing_role"][value="bowler"])').click();
  // An error goes away as soon as the field is fixed.
  await expect(page.locator("#reg-playing_role-error")).toHaveCount(0);
  await expect(page.getByText("Enter a 10-digit mobile number")).toHaveCount(0);

  await page.fill("#reg-payment_utr", `${ref.slice(0, 4)} ${ref.slice(4, 8)} ${ref.slice(8)}`);
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText("Registration received")).toBeVisible({ timeout: 30_000 });
  // The mobile number is stored as 10 digits, for the committee only.
  expect(await page.content()).not.toContain("9876543210");
  // Players are not shown a registration ID or sent to a status page.
  await expect(page.getByText(/registration id/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Important dates" }).first()).toBeVisible();

  // The same UPI reference cannot be used twice.
  await page.goto("/register");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.fill("#reg-full_name", `${name} Again`);
  await page.fill("#reg-flat_number", flat());
  await page.fill("#reg-mobile", "9876543210");
  await page.locator('label:has(input[name="playing_role"][value="batsman"])').click();
  await page.fill("#reg-jersey_name", "AGAIN");
  await page.locator('label:has(input[name="tshirt_size"][value="M"])').click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();
  await page.fill("#reg-payment_utr", ref);
  await page.check("#reg-consent");
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText(/already been used/i).first()).toBeVisible({ timeout: 30_000 });
});
