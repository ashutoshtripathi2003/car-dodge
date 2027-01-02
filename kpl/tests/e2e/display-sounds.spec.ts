import { expect, test, type Page } from "@playwright/test";
import { hasAdmin, nextToast, signIn } from "./helpers";

/** A tiny valid WAV file: 0.1 s of silence. */
function wav(): Buffer {
  const rate = 8000, n = 800, b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b;
}

const row = (page: Page, label: string) => page.locator("div.flex-col", { has: page.getByText(label, { exact: true }) }).last();

test("the owner uploads and removes big screen sounds", async ({ page }) => {
  test.skip(!hasAdmin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (a Super Admin) to run");
  await signIn(page);
  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { name: "Big screen sounds" })).toBeVisible();

  // Upload a horn recording: it is saved at once and can be played back.
  const horn = row(page, "Truck horn");
  await expect(horn.getByText("Empty: the built-in sound plays.")).toBeVisible();
  await horn.locator('input[type="file"]').setInputFiles({ name: "horn.wav", mimeType: "audio/x-wav", buffer: wav() });
  expect(await nextToast(page)).toContain("Big screen sounds saved");
  await expect(horn.getByText("Your recording is used.")).toBeVisible();
  const src = await horn.locator("audio").getAttribute("src");
  expect(src).toMatch(/sounds\/[0-9a-f-]{36}\.wav$/);
  const file = await page.request.get(src!);
  expect(file.ok()).toBe(true);

  // A file that is not sound is refused, and nothing changes.
  await row(page, "Shutter opening").locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  expect(await nextToast(page)).toContain("Choose an MP3");

  // The setting survives a reload; then the owner removes it again.
  await page.reload();
  await expect(row(page, "Truck horn").getByText("Your recording is used.")).toBeVisible();
  await page.getByRole("button", { name: "Remove Truck horn" }).click();
  expect(await nextToast(page)).toContain("Big screen sounds saved");
  await expect(row(page, "Truck horn").getByText("Empty: the built-in sound plays.")).toBeVisible();
});
