import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
export const hasAdmin = Boolean(ADMIN_EMAIL && ADMIN_PASSWORD);

/** A unique suffix so repeated runs never collide on unique fields. */
export const runId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
/** Letters only: player names must not contain digits. */
export const runTag = () =>
  Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
/** A 12-digit UPI reference that is unique to this run. */
export const utr = () => String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
export const flat = () => `T-${Math.floor(Math.random() * 90000) + 10000}`;

// A 1x1 PNG and a minimal PDF: real file signatures, as the server sniffs them.
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

const SESSION_FILE = path.resolve("playwright/.auth/admin.json");

/**
 * Sign in as the test admin. The session is cached for the run, because
 * sign-in is rate limited per email (six attempts in 15 minutes) and the
 * suite would otherwise trip that limit by itself.
 */
export async function signIn(page: Page) {
  if (fs.existsSync(SESSION_FILE) && Date.now() - fs.statSync(SESSION_FILE).mtimeMs < 30 * 60_000) {
    const state = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8"));
    await page.context().addCookies(state.cookies);
    await page.goto("/admin");
    if (!new URL(page.url()).pathname.startsWith("/admin/login")) return;
    await page.context().clearCookies();
  }
  await page.goto("/admin/login");
  await page.fill("#email", ADMIN_EMAIL!);
  await page.fill("#password", ADMIN_PASSWORD!);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/admin/login"));
  expect(new URL(page.url()).pathname).not.toContain("security");
  fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true });
  await page.context().storageState({ path: SESSION_FILE });
}

/** Wait for the next toast that has not been read yet and return its text. */
export async function nextToast(page: Page) {
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>("[data-sonner-toast]")].some((e) => !e.dataset.read));
  return page.evaluate(() => {
    const fresh = [...document.querySelectorAll<HTMLElement>("[data-sonner-toast]")].filter((e) => !e.dataset.read);
    fresh.forEach((e) => (e.dataset.read = "1"));
    return fresh.map((e) => e.textContent ?? "").join(" / ");
  });
}
export const markToastsRead = (page: Page) => page.evaluate(() => document.querySelectorAll<HTMLElement>("[data-sonner-toast]").forEach((e) => (e.dataset.read = "1")));

/** The upload controls are buttons that open the system file chooser. */
export async function choose(page: Page, button: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(button)]);
  await chooser.setFiles(file);
}

/** Register a player through the public form. */
export async function registerPlayer(page: Page, p: { name: string; flat: string; utr: string; size?: string }) {
  await page.goto("/register");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.fill("#reg-full_name", p.name);
  await page.fill("#reg-flat_number", p.flat);
  await page.fill("#reg-mobile", "98765 43210");
  await page.locator('label:has(input[name="playing_role"][value="all_rounder"])').click();
  await page.fill("#reg-jersey_name", p.name.split(" ")[0]);
  await page.locator(`label:has(input[name="tshirt_size"][value="${p.size ?? "L"}"])`).click();
  await choose(page, "#reg-photo", { name: "photo.png", mimeType: "image/png", buffer: PNG });
  await page.getByText("Replace photo").waitFor();
  await page.fill("#reg-payment_utr", p.utr);
  await page.check("#reg-consent");
  await page.getByRole("button", { name: /Submit registration/ }).click();
  await page.getByText("Registration received").waitFor({ timeout: 30_000 });
}
