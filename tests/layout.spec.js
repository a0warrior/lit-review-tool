// layout.spec.js
//
// Takes screenshots of every screen at a desktop size and at a 390px phone
// width (saved in tests/output/), and checks that no screen makes the page
// scroll sideways. Look at the screenshots too: the checks only catch overflow.

const path = require("node:path");
const { test, expect } = require("./fixtures");
const { signIn, addArticle, seedArticles, mockCrossref, SAMPLE_CROSSREF_WORK, makeV1Article, fillArticleForm } = require("./helpers");

const OUTPUT = path.join(__dirname, "output");

const SIZES = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

// The page itself must not scroll sideways. (The table view scrolls inside its
// own box on purpose, which is fine.)
async function expectNoSidewaysScroll(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth, `${label}: page is wider than the screen`).toBeLessThanOrEqual(overflow.clientWidth);
}

// Same check inside the add/edit dialog, which has its own scrolling body.
async function expectDialogFits(page, label, dialogSelector = "#article-dialog", bodySelector = "#dialog-fields") {
  const box = await page.locator(dialogSelector).boundingBox();
  const viewport = page.viewportSize();
  expect(box.x, `${label}: dialog starts off-screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label}: dialog runs off the right edge`).toBeLessThanOrEqual(viewport.width);
  const innerOverflow = await page.locator(bodySelector).evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(innerOverflow, `${label}: form scrolls sideways`).toBeLessThanOrEqual(0);
}

async function shot(page, size, name) {
  await page.screenshot({ path: path.join(OUTPUT, `${size.name}-${name}.png`), fullPage: false });
}

for (const size of SIZES) {
  test.describe(`${size.name} (${size.width}px)`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test("sign-in page", async ({ page }) => {
      await page.goto("/v2/index.html");
      await expect(page.locator("#login-section")).toBeVisible();
      await shot(page, size, "01-sign-in");
      await expectNoSidewaysScroll(page, "sign-in");
    });

    test("list, detail, table and themes views", async ({ page }) => {
      await page.goto("/v2/index.html");
      await seedArticles(page, "tester", [makeV1Article()]);
      await signIn(page);
      await addArticle(page, {
        authors: "Lovelace, A.; Sartre, J.-P.; Coastal Survey Group",
        year: 2020,
        title: "Fieldwork and method in coastal ecology: a long title that has to wrap onto more than one line",
        publication: "Journal of Coastal Research",
        publicationType: "Journal article",
        doi: "10.1234/example.2020.001",
        url: "https://doi.org/10.1234/example.2020.001",
        tags: "coastal, methods, fieldwork",
        priority: 4,
        readingStatus: "Reading",
        keyFindings: "Transects spaced at 10 m intervals gave the most stable estimates.",
      });

      await shot(page, size, "02-list-detail");
      await expectNoSidewaysScroll(page, "list and detail");

      await page.locator("#table-view-button").click();
      await shot(page, size, "03-table");
      await expectNoSidewaysScroll(page, "table");

      await page.locator("#themes-view-button").click();
      const notes = page.locator(".theme-card textarea").first();
      await notes.fill("They agree that transects work. They disagree about spacing.");
      await page.locator("#themes-view .view-title").click();
      await expect(page.locator(".theme-save-status.saved")).toHaveCount(1);
      await shot(page, size, "04-themes");
      await expectNoSidewaysScroll(page, "themes");
    });

    test("add form with DOI import, and the confirm box", async ({ page }) => {
      await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
      await signIn(page);
      await page.locator("#add-button").click();
      await expect(page.locator("#article-dialog")).toBeVisible();
      await shot(page, size, "05-add-form-empty");
      await expectDialogFits(page, "empty add form");

      await fillArticleForm(page, { title: "A title I typed myself", doi: "https://doi.org/10.1234/example.2020.001" });
      await page.locator(".doi-row button").click();
      await expect(page.locator("#confirm-dialog")).toBeVisible();
      await shot(page, size, "06-confirm-overwrite");
      const confirmBox = await page.locator("#confirm-dialog").boundingBox();
      expect(confirmBox.x + confirmBox.width).toBeLessThanOrEqual(size.width);
      await page.locator("#confirm-cancel-button").click();

      await expect(page.locator(".import-status.success")).toBeVisible();
      await page.locator(".doi-row").scrollIntoViewIfNeeded();
      await shot(page, size, "07-add-form-imported");
      await expectDialogFits(page, "imported add form");
    });

    test("round 2 screens: quotes, related, search log, duplicate warning", async ({ page }) => {
      await signIn(page);
      await addArticle(page, { authors: "Lovelace, A.", title: "Alpha study of coastal transects", year: 2019, doi: "10.1234/alpha" });
      await addArticle(page, { authors: "Sartre, J.-P.", title: "Beta study with a rather long title that wraps", year: 2020 });

      // An article with quotes, a PDF link and related articles.
      await page.locator("#add-button").click();
      await fillArticleForm(page, {
        authors: "Smith, J.; Jones, K.",
        title: "Gamma study",
        year: 2022,
        pdfLink: "https://onedrive.live.com/redir?resid=ABC123",
      });
      const addQuote = page.locator(".quotes-editor").getByRole("button", { name: "Add quote" });
      await addQuote.click();
      await page.locator(".quote-input-text").nth(0).fill("Transects were spaced at 10 m intervals along the shoreline.");
      await page.locator(".quote-input-page").nth(0).fill("14");
      await page.locator(".quote-input-comment").nth(0).fill("Use this in my methods discussion.");
      await addQuote.click();
      await page.locator(".quote-input-text").nth(1).fill("Results were stable across seasons.");
      await page.locator(".related-option", { hasText: "Alpha study" }).locator("input").check();
      await page.locator(".quotes-editor").scrollIntoViewIfNeeded();
      await shot(page, size, "08-form-quotes-related");
      await expectDialogFits(page, "form with quotes and related");
      await page.locator("#save-button").click();
      await expect(page.locator("#article-dialog")).toBeHidden();

      await page.locator("#detail-pane .detail-item", { has: page.locator("dt", { hasText: /^Quotes/ }) }).scrollIntoViewIfNeeded();
      await shot(page, size, "09-detail-quotes-related");
      await expectNoSidewaysScroll(page, "detail with quotes");

      // Duplicate warning
      await page.locator("#add-button").click();
      await fillArticleForm(page, { authors: "Other, O.", title: "Different words", doi: "10.1234/alpha" });
      await page.locator("#save-button").click();
      await expect(page.locator("#confirm-dialog")).toBeVisible();
      await shot(page, size, "10-duplicate-warning");
      await page.locator("#confirm-cancel-button").click();
      await page.locator("#cancel-button").click();

      // Search log
      await page.locator("#search-log-view-button").click();
      await page.locator("#criteria-inclusion").fill("Peer-reviewed; published 2015 or later; studies coastal areas.");
      await page.locator("#criteria-exclusion").fill("Opinion pieces; not in English.");
      await page.locator("#search-log-view .view-title").click();
      for (const [date, source, terms] of [
        ["2026-03-02", "Scopus", '"coastal erosion" AND (transect OR quadrat) AND monitoring'],
        ["2026-02-10", "Google Scholar", "coastal transect sampling spacing"],
      ]) {
        await page.locator("#add-search-button").click();
        await page.locator("#search-field-date").fill(date);
        await page.locator("#search-field-source").fill(source);
        await page.locator("#search-field-terms").fill(terms);
        await page.locator("#search-field-limits").fill("2015 to 2025, English, peer-reviewed");
        await page.locator("#search-field-resultsCount").fill("412");
        await page.locator("#search-field-screenedCount").fill("60");
        await page.locator("#search-field-notes").fill("Too broad. Try adding the word city.");
        if (date === "2026-03-02") {
          await shot(page, size, "11-search-entry-form");
          await expectDialogFits(page, "search entry form", "#search-dialog", "#search-dialog-fields");
        }
        await page.locator("#search-save-button").click();
      }
      await expect(page.locator(".search-card")).toHaveCount(2);
      await shot(page, size, "12-search-log");
      await expectNoSidewaysScroll(page, "search log");
    });
  });
}
