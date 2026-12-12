import { expect, test, type Page } from "@playwright/test";
import { mobile, PDF, PNG, runTag } from "./helpers";

test("a player registers, downloads the acknowledgement and checks status", async ({ page, context }) => {
  const name = `Test Player ${runTag()}`;
  const mob = mobile();
  await page.goto("/register");
  test.skip(await page.getByText(/registrations are closed/i).isVisible(), "Registration is closed on this deployment");

  // Step 1: required fields are enforced.
  await page.getByRole("button", { name: /Continue to cricket profile/ }).click();
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await page.fill("#reg-full_name", name);
  await page.fill("#reg-date_of_birth", "1998-05-14");
  await page.fill("#reg-mobile", mob);
  await page.fill("#reg-email", `p${mob}@example.test`);
  await page.fill("#reg-city", "Krishnadham");
  await page.getByRole("button", { name: /Continue to cricket profile/ }).click();

  // Step 2: cricket profile.
  await page.selectOption("#reg-playing_role", "all_rounder");
  await page.selectOption("#reg-skill_level", "advanced");
  await page.selectOption("#reg-batting_style", "right_handed");
  await page.selectOption("#reg-bowling_style", "right_arm_medium");
  await page.fill("#reg-experience_years", "6");
  await page.getByRole("button", { name: /Continue to photos/ }).click();

  // Step 3: uploads go straight to private storage through signed URLs.
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();
  await page.selectOption("#reg-doc-type", "identity");
  await choose(page, "#reg-documents", { name: "id.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(page.getByText("id.pdf")).toBeVisible();
  await page.getByRole("button", { name: /Continue to review/ }).click();

  // Step 4: consent is required.
  for (const id of ["declaration_accurate", "consent_rules", "consent_data"]) await page.check(`#reg-${id}`);
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.getByText("Registration received")).toBeVisible({ timeout: 30_000 });
  const regId = (await page.locator("p.text-metal").first().textContent())!.trim();
  expect(regId).toMatch(/^[A-Z0-9]+-\d{4,}$/);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download acknowledgement/ }).click()]);
  expect(download.suggestedFilename()).toContain(regId);

  // Status needs the ID, mobile and date of birth together.
  const status = await context.newPage();
  await status.goto("/register/status");
  await status.fill("#registration_id", regId.toLowerCase());
  await status.fill("#mobile", mob);
  await status.fill("#date_of_birth", "1998-05-14");
  await status.getByRole("button", { name: "Check status" }).click();
  await expect(status.getByText(name)).toBeVisible();
  await status.fill("#date_of_birth", "1998-05-15");
  await status.getByRole("button", { name: "Check status" }).click();
  await expect(status.getByText(/couldn't find/i)).toBeVisible();

  // The same mobile number cannot register twice.
  await page.goto("/register");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.fill("#reg-full_name", `${name} Again`);
  await page.fill("#reg-date_of_birth", "1997-01-01");
  await page.fill("#reg-mobile", mob);
  await page.fill("#reg-city", "Krishnadham");
  await page.getByRole("button", { name: /Continue to cricket profile/ }).click();
  await page.selectOption("#reg-playing_role", "batsman");
  await page.selectOption("#reg-skill_level", "intermediate");
  await page.selectOption("#reg-batting_style", "left_handed");
  await page.selectOption("#reg-bowling_style", "right_arm_medium");
  await page.getByRole("button", { name: /Continue to photos/ }).click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Replace photo")).toBeVisible();
  const docRequired = await page.locator("#reg-documents").count();
  if (docRequired) await choose(page, "#reg-documents", { name: "id.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByRole("button", { name: /Continue to review/ }).click();
  for (const id of ["declaration_accurate", "consent_rules", "consent_data"]) await page.check(`#reg-${id}`);
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await expect(page.locator("[data-sonner-toast]").last()).toContainText(/already registered/i);
});

/** The upload controls are buttons that open the system file chooser. */
async function choose(page: Page, button: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(button)]);
  await chooser.setFiles(file);
}
