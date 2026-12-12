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
export const mobile = () => "9" + String(Date.now()).slice(-6) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");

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
