import { test, expect, type Page } from "@playwright/test";
import { gisResultToProperty } from "../src/providers/gis/to-property";
import { emptyOrientation } from "../src/domain/orientation";
import type { GisOrientationResult } from "../src/providers/gis/orientation-from-gis";

async function startTrial(page: Page) {
  await page.goto("/try");
  await page.getByRole("button", { name: "Open my agent dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
}

test("chronological demo hot sheet, filter, review and undo", async ({ page }) => {
  await startTrial(page);
  await page.goto("/hot-sheet");
  await expect(page.getByText("Demo — fictional listings", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "112 Meridian Ridge Ct" })).toBeVisible();
  const groups = await page.getByRole("heading", { level: 3 }).allTextContents();
  expect(groups.indexOf("Today")).toBeGreaterThanOrEqual(0);
  expect(groups.indexOf("Yesterday")).toBeGreaterThan(groups.indexOf("Today"));
  const bulk = page.locator("[data-bulk-page]");
  await expect(bulk).toBeEnabled();
  const count = await page.getByRole("button", { name: "Mark reviewed", exact: true }).count();
  expect(count).toBeGreaterThan(0);
  await expect(bulk).toHaveAttribute("data-bulk-page", String(count));
  await bulk.click();
  await expect(bulk).toBeDisabled();
  await page.getByRole("button", { name: /Undo last review/ }).click();
  await expect(bulk).toHaveAttribute("data-bulk-page", String(count));
  await page.getByRole("searchbox", { name: "Filter listings in plain language" }).fill("at least 5 bedrooms");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator("[data-hs-filter]")).toContainText(/bed/i);
  await expect(page.getByRole("link", { name: "240 Oakmont Dr" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.getByRole("link", { name: "240 Oakmont Dr" })).toBeVisible();
});

test("shared demo workspace message persists; buyer preview hides private panel", async ({ page }) => {
  await startTrial(page);
  await page.goto("/clients");
  const client = page.getByRole("row", { name: /Chen household/ });
  const previewHref = await client.getByRole("link", { name: "Buyer view" }).getAttribute("href");
  expect(previewHref).toBeTruthy();
  await client.getByRole("link", { name: /Chen household/ }).click();
  await page.getByRole("button", { name: /240 Oakmont Dr/ }).click();
  const conversation = page.getByRole("region", { name: "Conversation about this home" });
  await expect(conversation).toContainText("Is there really no step at the front door?");
  const note = "Fictional QA message: please verify the entrance before touring.";
  await conversation.getByRole("textbox", { name: "Message" }).fill(note);
  await conversation.getByRole("button", { name: "Send", exact: true }).click();
  await expect(conversation.getByText(note, { exact: true })).toBeVisible();
  await page.reload();
  await expect(conversation.getByText(note, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Private to you" })).toBeVisible();
  await page.goto(previewHref!);
  await page.getByRole("button", { name: /240 Oakmont Dr/ }).click();
  await expect(conversation.getByText(note, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Private to you" })).toHaveCount(0);
});

test("guided intake previews text before applying criteria", async ({ page }) => {
  await page.goto("/intake");
  await expect(page.getByRole("heading", { name: "What does the right home look like?" })).toBeVisible();
  const budget = page.getByLabel("Max price ($)", { exact: true });
  const before = await budget.inputValue();
  await page.getByLabel(/Prefer to describe it/).fill("Cary under $850k, at least 4 bedrooms");
  await page.getByRole("button", { name: "Read this" }).click();
  await expect(page.locator("[data-describe-preview]")).toBeVisible();
  await expect(budget).toHaveValue(before);
  await page.getByRole("button", { name: "Fill in the questions" }).click();
  await expect(budget).toHaveValue("850000");
  await expect(page.getByLabel("Bedrooms (min)", { exact: true })).toHaveValue("4");
});

test("approved pricing and graduated brokerage seat calculations", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { name: "Starter", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pro", exact: true })).toBeVisible();
  await expect(page.getByText("$79/mo", { exact: true })).toBeVisible();
  await expect(page.getByText("$149/mo", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Free for buyers" })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Brokerage seats" })).toHaveValue("10");
  await expect(page.getByText("$1,090/mo", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "More Brokerage seats" }).click();
  await expect(page.getByText("$1,189/mo", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Available at launch" }).first()).toBeDisabled();
});

test("synthetic county lookup with no interior facts cannot invent prices or scores", async ({ page }) => {
  const orientation = emptyOrientation();
  orientation.frontageEstimate = { bearingDeg: 336, cardinal: "NW", northType: "true", uncertaintyDeg: 20, confirmed: false, source: "gis" };
  orientation.buildingFrontage = "NW";
  orientation.northType = "true";
  orientation.needsConfirmation = ["no_entrance", "near_sector_boundary"];
  // Local, fictional test fixture; the request is intercepted, not sent to a provider.
  const gis = {
    ok: true, stage: "complete", message: "Synthetic test fixture",
    matchedAddress: "100 EXAMPLE LN, TESTVILLE, NC, 00000", coords: { lng: -78.6, lat: 35.8 },
    parcel: { siteAddress: "100 EXAMPLE LN", city: "TESTVILLE", zip: "00000", deedAcres: 0.33, yearBuilt: 1958, heatedAreaSqft: 5400, assessedValue: 1600000, typeUse: "SINGLFAM" },
    vastuExterior: {
      facingDirection: { value: "NW", confidence: 0.62, source: "satellite" },
      lotShape: { value: "regular", confidence: 0.7, source: "satellite" },
      roadPosition: { value: "corner", confidence: 0.55, source: "inference" },
      openSpaceNE: { value: "open", confidence: 0.5, source: "satellite" },
    },
    orientation, aerialUrl: null,
  } as unknown as GisOrientationResult;
  const property = gisResultToProperty(gis, "qa-fictional-county")!;
  await page.route("**/api/property-lookup?*", route => route.fulfill({
    json: { ok: true, gis, property, crossRef: null, listing: { connected: false, found: false, message: "Demo", candidatesConsidered: 0 } },
  }));
  await page.goto("/analyze/address");
  await page.getByPlaceholder("123 Main St, Raleigh, NC 27601").fill("100 EXAMPLE LN, TESTVILLE, NC");
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Asking price unknown" })).toBeVisible();
  await expect(page.getByText(/County assessed value \$1,600,000/).first()).toBeVisible();
  await expect(page.getByText("Beds unknown", { exact: true })).toBeVisible();
  await expect(page.getByText("Baths unknown", { exact: true })).toBeVisible();
  await expect(page.locator('[data-score-unavailable="Vastu"]')).toContainText("Not enough data yet");
  await expect(page.locator('[data-score-unavailable="Value"]')).toContainText("No comparable sales");
  await expect(page.getByText(/Not assessed — too little is known/)).toBeVisible();
});

test("Vastu Ready Pro batch screening shows unresolved addresses without creating reports", async ({page}) => {
  await startTrial(page);
  await page.route("**/api/vastu-ready?*", route => route.fulfill({
    status:422, json:{ok:false,gis:{ok:false,stage:"parcel",message:"The public map located a different property. No orientation report was created."},property:null},
  }));
  await page.goto("/vastu-ready");
  await page.getByLabel("Property addresses (one per line)").fill("100 EXAMPLE LN, TESTVILLE, NC 00000\n101 EXAMPLE LN, TESTVILLE, NC 00000");
  await page.getByRole("button",{name:"Screen properties"}).click();
  await expect(page.getByRole("region",{name:"Screening results"}).getByText(/Unable to verify/)).toHaveCount(2);
  await expect(page.getByRole("button",{name:"Open full report"})).toHaveCount(0);
  await expect(page.getByText("2 / 15 addresses")).toBeVisible();
});
