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

  // Three auction-ready players from a spreadsheet (paid offline, so no payment check is needed).
  const csv = ["Name,Flat,Jersey Name,Size,Role", ...["Opener", "Spinner", "Keeper"].map((r, i) => `Auto ${r} ${letters},E-${tag}${i},${r.toUpperCase()},${["M", "L", "XL"][i]},${["Batsman", "Bowler", "Wicketkeeper"][i]}`)].join("\n");
  await page.goto("/admin/players/import");
  await page.locator("input[type=file]").setInputFiles({ name: "players.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Match columns")).toBeVisible();
  await page.getByRole("button", { name: /^Import 3 row/ }).click();
  await expect(page.getByText("Import finished")).toBeVisible();

  // Auction and pool.
  await page.goto("/admin/auction");
  await page.getByRole("button", { name: "New auction" }).first().click();
  await page.fill("#auc-name", `E2E Auction ${run}`);
  await dialog(page).locator("input[value=queue]").check();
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
  // A jump bid typed straight in; an amount below the minimum is refused.
  const amountBox = page.getByRole("textbox", { name: "Bid amount" });
  await amountBox.fill("500");
  await expect(page.getByRole("alert").filter({ hasText: "at least" })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`^${teams[1][0]} bids`) })).toBeDisabled();
  await amountBox.fill("3000");
  await bid(teams[1][0]);
  await expect(page.locator("[aria-live=polite]").first()).toHaveText("₹3,000");
  await expect(screen.locator("p.text-metal").first()).toHaveText("₹3,000", { timeout: 10_000 });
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

test("category draw: chits, an unsold player and the last player at the average price", async ({ page, context }) => {
  const run = runId();
  const letters = runTag();
  const tag = run.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-4).padStart(4, "X");
  await signIn(page);

  const teams = [[`Charlie ${run}`, `C${tag.slice(0, 3)}`], [`Delta ${run}`, `D${tag.slice(0, 3)}`]];
  const teamUrls: string[] = [];
  for (const [name, short] of teams) {
    await page.goto("/admin/teams/new");
    await page.getByLabel("Team name").fill(name);
    await page.getByLabel("Short name").fill(short);
    await page.getByRole("button", { name: /Create team/ }).click();
    await page.waitForURL(/\/admin\/teams\/[0-9a-f-]{36}/);
    teamUrls.push(page.url());
  }

  // A category with one player per team, and two players in it.
  const category = `Black Horse ${letters}`;
  await page.goto("/admin/auction");
  await page.getByRole("button", { name: "Add category" }).click();
  await page.fill("#cat-name", category);
  await page.fill("#cat-price", "300");
  await page.fill("#cat-max", "1");
  await dialog(page).getByRole("button", { name: "Add category" }).click();
  await expect(dialog(page)).toHaveCount(0);

  const csv = ["Name,Flat,Jersey Name,Size,Role", ...["Pacer", "Slugger"].map((r, i) => `Draw ${r} ${letters},F-${tag}${i},${r.toUpperCase()},M,${["Bowler", "Batsman"][i]}`)].join("\n");
  await page.goto("/admin/players/import");
  await page.locator("input[type=file]").setInputFiles({ name: "players.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Match columns")).toBeVisible();
  await page.getByRole("button", { name: /^Import 2 row/ }).click();
  await expect(page.getByText("Import finished")).toBeVisible();

  // New auctions use the category draw format.
  await page.goto("/admin/auction");
  await page.getByRole("button", { name: "New auction" }).first().click();
  await page.fill("#auc-name", `E2E Draw ${run}`);
  await expect(dialog(page).locator("input[value=category_draw]")).toBeChecked();
  await dialog(page).getByRole("button", { name: "Create auction" }).click();
  await page.waitForURL(/\/admin\/auction\/[0-9a-f-]{36}$/);
  await markToastsRead(page);
  const auctionId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Add players" }).first().click();
  await page.fill("#ap-q", letters);
  await dialog(page).getByRole("button", { name: "Search" }).click();
  await expect(dialog(page).locator("tbody tr")).toHaveCount(2);
  await dialog(page).getByLabel("Select all").check();
  const catOption = await dialog(page).locator("#ap-cat option", { hasText: category }).getAttribute("value");
  await dialog(page).locator("#ap-cat").selectOption(catOption!);
  await dialog(page).getByRole("button", { name: "Add 2 to pool" }).click();
  expect(await nextToast(page)).toContain("2 players added");

  const screen = await context.newPage();
  await screen.goto(`/admin/auction/${auctionId}/display`);
  await page.goto(`/admin/auction/${auctionId}/room`);
  await page.getByRole("button", { name: "Start auction" }).click();
  expect(await nextToast(page)).toContain("live");

  // Put the category on the board: the big screen shows its players.
  await page.getByRole("navigation", { name: "Categories" }).getByRole("button", { name: new RegExp(`^${category}`) }).click();
  await expect(page.getByText("2 chits in the bowl")).toBeVisible();
  await expect(screen.getByRole("heading", { name: category })).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText(`Draw Pacer ${letters}`)).toBeVisible();

  // First chit: nobody bids, so the player is unsold.
  await page.getByRole("button", { name: "Draw a chit" }).click();
  await expect(page.getByText("Awaiting opening bid")).toBeVisible();
  await expect(screen.getByRole("status", { name: /^Chit drawn: Draw / })).toBeVisible({ timeout: 10_000 });
  const first = (await page.locator("h2").first().textContent())!;
  await page.getByRole("button", { name: "Unsold", exact: true }).click();
  await dialog(page).getByRole("button", { name: "Mark unsold" }).click();
  expect(await nextToast(page)).toContain("Marked unsold");
  // The big screen shows UNSOLD for that player; on the board they are marked UNSOLD.
  await expect(screen.getByRole("status").getByText("UNSOLD", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText("UNSOLD", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

  // Second chit: the first team buys at the base price.
  await page.getByRole("button", { name: "Draw a chit" }).click();
  await expect(page.getByText("Awaiting opening bid")).toBeVisible();
  await page.getByRole("button", { name: new RegExp(`^${teams[0][0]} bids`) }).click();
  await expect(page.locator("[aria-live=polite]").first()).toHaveText("₹300");
  // The team that has its player from this category cannot bid again.
  await page.getByRole("button", { name: /^Sell to/ }).click();
  await dialog(page).getByRole("button", { name: /^Sell for/ }).click();
  expect(await nextToast(page)).toContain(`SOLD to ${teams[0][0]}`);

  // One player and one team left: the unsold player goes at the average price.
  const give = page.getByRole("button", { name: `Give to ${teams[1][0]} for ₹300` });
  await expect(give).toBeVisible();
  await expect(page.getByRole("button", { name: "Draw a chit" })).toHaveCount(0);
  await give.click();
  await dialog(page).getByRole("button", { name: "Give player for ₹300" }).click();
  expect(await nextToast(page)).toContain(`${first} joins ${teams[1][0]}`);
  await expect(page.getByText(`${category} is complete`)).toBeVisible();
  await expect(screen.getByText(/player, at the average price/)).toBeVisible({ timeout: 10_000 });

  // Between players, the control room can put every team's squad on the big screen.
  await page.getByRole("button", { name: "Show squads" }).click();
  expect(await nextToast(page)).toContain("Squads are on the big screen");
  const squads = screen.getByRole("region", { name: "Team squads" });
  await expect(squads).toBeVisible({ timeout: 10_000 });
  await expect(squads.getByText(first)).toBeVisible();
  await expect(squads.getByText(teams[1][0])).toBeVisible();
  await page.getByRole("button", { name: "Back to auction" }).click();
  expect(await nextToast(page)).toContain("back on the auction");
  await expect(squads).toHaveCount(0, { timeout: 10_000 });

  await page.getByRole("button", { name: "End auction" }).click();
  await dialog(page).getByRole("button", { name: "End auction" }).click();
  expect(await nextToast(page)).toContain("ended");

  for (const url of teamUrls) {
    await page.goto(url);
    await page.uncheck("#tm-active");
    await page.getByRole("button", { name: "Save team" }).click();
    expect(await nextToast(page)).toMatch(/saved/i);
  }
});

test("import a pool list by name, with block categories, creating categories and players", async ({ page }) => {
  const run = runId();
  const letters = runTag();
  await signIn(page);
  await page.goto("/admin/auction");
  await page.getByRole("button", { name: "New auction" }).first().click();
  await page.fill("#auc-name", `E2E Pool Import ${run}`);
  await dialog(page).getByRole("button", { name: "Create auction" }).click();
  await page.waitForURL(/\/admin\/auction\/[0-9a-f-]{36}$/);
  const auctionId = page.url().split("/").pop()!;

  // The owners' sheet: the category and price sit only on the first row of
  // each block (merged cells), and players are listed by name.
  const csv = [
    "Slide Number,Player Name,Type,Base Price,Sold At,Team",
    `1 (Captains ${letters}),Lead ${letters},Batsman,500,,`,
    `,Second ${letters},All Rounder,,,`,
    `2 (Stars ${letters}),Third ${letters},Bowler,400,,`,
    `,Fourth ${letters},All Rounder,,,`,
  ].join("\n");
  await page.goto(`/admin/auction/${auctionId}/import`);
  await page.locator("input[type=file]").setInputFiles({ name: "owners.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Match columns")).toBeVisible();
  await expect(page.getByText(`Stars ${letters}, base 400`)).toHaveCount(2);
  await page.getByRole("button", { name: /^Import 4 rows/ }).click();
  const status = page.getByRole("status");
  await expect(status).toContainText("4 players added to the pool.");
  await expect(status).toContainText("4 new players registered");
  await expect(status).toContainText(`Categories created: Captains ${letters}, Stars ${letters}`);

  await page.goto(`/admin/auction/${auctionId}`);
  await expect(page.getByText(`Fourth ${letters}`)).toBeVisible();
});
