import { expect, test, type Page } from "@playwright/test";
import { hasAdmin, markToastsRead, nextToast, runId, runTag, signIn } from "./helpers";

test.skip(!hasAdmin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run auction tests");

const dialog = (page: Page) => page.locator("dialog[open]");

test("run an auction from pool to sale, with the big screen and reports", async ({ page, context }) => {
  const run = runId();
  const letters = runTag();
  const tag = run.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-4).padStart(4, "X");
  await signIn(page);

  // Two teams. The league allows four active teams, so they are hidden again at the end.
  const teams = [[`Alpha ${run}`, `A${tag.slice(0, 3)}`], [`Bravo ${run}`, `B${tag.slice(0, 3)}`]];
  const teamUrls: string[] = [];
  for (const [name, short] of teams) {
    await page.goto("/admin/teams/new");
    await page.getByLabel("Team name").fill(name);
    await page.getByLabel("Short name").fill(short);
    await page.getByRole("button", { name: /Create team/ }).click();
    await page.waitForURL(/\/admin\/teams\/[0-9a-f-]{36}/);
    teamUrls.push(page.url());
  }

  // Three approved, auction-eligible players from a spreadsheet (paid offline, so no payment check is needed).
  const csv = ["Name,Flat,Jersey Name,Size,Role", ...["Opener", "Spinner", "Keeper"].map((r, i) => `Auto ${r} ${letters},E-${tag}${i},${r.toUpperCase()},${["M", "L", "XL"][i]},${["Batsman", "Bowler", "Wicketkeeper"][i]}`)].join("\n");
  await page.goto("/admin/players/import");
  await page.locator("input[type=file]").setInputFiles({ name: "players.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Match columns")).toBeVisible();
  await page.check("#imp-eligible");
  await page.getByRole("button", { name: /^Import 3 row/ }).click();
  await expect(page.getByText("Import finished")).toBeVisible();

  // Auction and pool.
  await page.goto("/admin/auction");
  await page.getByRole("button", { name: "New auction" }).first().click();
  await page.fill("#auc-name", `E2E Auction ${run}`);
  await dialog(page).getByRole("button", { name: "Create auction" }).click();
  await page.waitForURL(/\/admin\/auction\/[0-9a-f-]{36}$/);
  await markToastsRead(page);
  const auctionId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Add players" }).first().click();
  await page.fill("#ap-q", letters);
  await dialog(page).getByRole("button", { name: "Search" }).click();
  await expect(dialog(page).locator("tbody tr")).toHaveCount(3);
  await dialog(page).getByLabel("Select all").check();
  await page.fill("#ap-price", "1000");
  await dialog(page).getByRole("button", { name: "Add 3 to pool" }).click();
  expect(await nextToast(page)).toContain("3 players added");

  // Control room and big screen.
  const screen = await context.newPage();
  await screen.goto(`/admin/auction/${auctionId}/display`);
  await expect(screen.getByText("The auction begins shortly")).toBeVisible();
  await page.goto(`/admin/auction/${auctionId}/room`);
  await page.getByRole("button", { name: "Start auction" }).click();
  expect(await nextToast(page)).toContain("live");
  await page.getByRole("button", { name: /Next player/ }).click();
  await expect(page.getByText("Awaiting opening bid")).toBeVisible();
  const bid = (team: string) => page.getByRole("button", { name: new RegExp(`^${team} bids`) }).click();
  await bid(teams[0][0]);
  await expect(page.locator("[aria-live=polite]").first()).toHaveText("₹1,000");
  await bid(teams[1][0]);
  await expect(page.locator("[aria-live=polite]").first()).not.toHaveText("₹1,000");
  await expect(screen.locator("p.text-metal").first()).not.toHaveText("₹1,000", { timeout: 10_000 });
  await page.getByRole("button", { name: /^Sell to/ }).click();
  await dialog(page).getByRole("button", { name: /^Sell for/ }).click();
  expect(await nextToast(page)).toContain(`SOLD to ${teams[1][0]}`);
  await expect(screen.getByText("SOLD", { exact: true })).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: /Next player/ }).click();
  await expect(page.getByText("Awaiting opening bid")).toBeVisible();
  await page.getByRole("button", { name: "Unsold" }).click();
  await dialog(page).getByRole("button", { name: "Mark unsold" }).click();
  expect(await nextToast(page)).toContain("unsold");
  await page.getByRole("button", { name: "End auction" }).click();
  await dialog(page).getByRole("button", { name: "End auction" }).click();
  expect(await nextToast(page)).toContain("ended");

  // Reports, exports and a sale reversal.
  await page.goto(`/admin/auction/reports?auction=${auctionId}`);
  await expect(page.getByText(teams[1][0]).first()).toBeVisible();
  for (const [report, format] of [["results", "pdf"], ["teams", "xlsx"], ["bids", "csv"]]) {
    const res = await page.request.get(`/api/admin/auction/export?auction=${auctionId}&report=${report}&format=${format}`);
    expect(res.status(), `${report}.${format}`).toBe(200);
  }
  await page.getByRole("button", { name: "Reverse sale" }).first().click();
  await dialog(page).locator("textarea").fill("End-to-end test reversal");
  await dialog(page).getByRole("button", { name: "Reverse sale" }).click();
  expect(await nextToast(page)).toContain("Sale reversed");

  for (const url of teamUrls) {
    await page.goto(url);
    await page.uncheck("#tm-active");
    await page.getByRole("button", { name: "Save team" }).click();
    expect(await nextToast(page)).toMatch(/saved/i);
  }
});
