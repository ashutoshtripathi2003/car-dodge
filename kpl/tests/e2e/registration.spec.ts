import { expect, test } from "@playwright/test";
import { choose, flat, PNG, runTag, utr } from "./helpers";

test("a player registers with a UPI reference, downloads the acknowledgement and checks status", async ({ page, context }) => {
  const name = `Test Player ${runTag()}`;
  const myFlat = flat();
  const ref = utr();
  await page.goto("/register");
  test.skip(!(await page.locator("#reg-full_name").isVisible()), "Registration is closed or UPI is not set up on this deployment");

  // The payment panel shows the fee, a QR code and the UPI ID to copy.
  await expect(page.getByRole("heading", { name: /Pay ₹350/ })).toBeVisible();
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

  await page.fill("#reg-payment_utr", `${ref.slice(0, 4)} ${ref.slice(4, 8)} ${ref.slice(8)}`);
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText("Registration received")).toBeVisible({ timeout: 30_000 });
  const regId = (await page.locator("p.text-metal").first().textContent())!.trim();
  expect(regId).toMatch(/^[A-Z0-9]+-\d{4,}$/);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download acknowledgement/ }).click()]);
  expect(download.suggestedFilename()).toContain(regId);

  // Status needs the ID and the flat number together, and shows the payment is being checked.
  const status = await context.newPage();
  await status.goto("/register/status");
  await status.fill("#registration_id", regId.toLowerCase());
  await status.fill("#flat_number", myFlat);
  await status.getByRole("button", { name: "Check status" }).click();
  await expect(status.getByText(name)).toBeVisible();
  await expect(status.getByText(/payment/i).first()).toBeVisible();
  await status.fill("#flat_number", "Z-0");
  await status.getByRole("button", { name: "Check status" }).click();
  await expect(status.getByText(/couldn't find/i)).toBeVisible();

  // The same UPI reference cannot be used twice.
  await page.goto("/register");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.fill("#reg-full_name", `${name} Again`);
  await page.fill("#reg-flat_number", flat());
  await page.fill("#reg-jersey_name", "AGAIN");
  await page.locator('label:has(input[name="tshirt_size"][value="M"])').click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();
  await page.fill("#reg-payment_utr", ref);
  await page.check("#reg-consent");
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText(/already been used/i).first()).toBeVisible({ timeout: 30_000 });
});
