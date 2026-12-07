// round2.spec.js
//
// Round 2: quotes and page notes, search log, PDF link, related articles,
// duplicate warning, plus backup of the new data and v1-shaped articles.
// Runs against v2 in preview mode (localStorage).

const { test, expect } = require("./fixtures");
const {
  openApp,
  signIn,
  addArticle,
  seedArticles,
  makeV1Article,
  readDownload,
  todayIsoDate,
  answerConfirm,
} = require("./helpers");

const detailTitle = (page) => page.locator("#detail-pane .detail-title");
const articleItem = (page, title) => page.locator("#article-list .article-item", { hasText: title });

async function openEdit(page, title) {
  await articleItem(page, title).click();
  await page.locator("#detail-pane button", { hasText: "Edit" }).click();
  await expect(page.locator("#article-dialog")).toBeVisible();
}

// The detail row for a field, found by its label.
function detailItem(page, label) {
  return page.locator("#detail-pane .detail-item").filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}`) }) });
}

async function readStored(page, kind, username = "tester") {
  return page.evaluate(
    ([key]) => JSON.parse(localStorage.getItem(key)),
    [`litreview.preview${kind}.preview-${username}@litreview.local`]
  );
}

// ---------------------------------------------------------------- 6. Quotes

test.describe("quotes and page notes", () => {
  const quotesEditor = (page) => page.locator(".quotes-editor");
  const quoteRows = (page) => page.locator(".quote-row");

  async function addQuote(page, { text = "", pageNumber = "", comment = "" }) {
    await quotesEditor(page).getByRole("button", { name: "Add quote" }).click();
    const row = quoteRows(page).last();
    await row.locator(".quote-input-text").fill(text);
    await row.locator(".quote-input-page").fill(pageNumber);
    await row.locator(".quote-input-comment").fill(comment);
  }

  async function addArticleWithQuotes(page) {
    await signIn(page);
    await page.locator("#add-button").click();
    await page.locator("#field-authors").fill("Smith, J.");
    await page.locator("#field-title").fill("Article with quotes");
    await addQuote(page, { text: "Transects were spaced at 10 m.", pageNumber: "14", comment: "Use in my methods section" });
    await addQuote(page, { text: "Results were stable.", pageNumber: "pp. 20-21", comment: "" });
    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
  }

  test("adds quotes in the form and lists them in the detail view", async ({ page }) => {
    await addArticleWithQuotes(page);
    const item = detailItem(page, "Quotes");
    await expect(item.locator(".new-tag")).toBeVisible();
    await expect(item.locator(".quote-item")).toHaveCount(2);
    await expect(item.locator(".quote-text").first()).toHaveText("Transects were spaced at 10 m.");
    await expect(item.locator(".quote-page").first()).toHaveText("p. 14");
    await expect(item.locator(".quote-comment").first()).toHaveText("Use in my methods section");
    await expect(item.locator(".quote-page").nth(1)).toHaveText("pp. 20-21"); // not turned into "p. pp. 20-21"

    const stored = await readStored(page, "Articles");
    expect(stored[0].quotes).toEqual([
      { text: "Transects were spaced at 10 m.", page: "14", comment: "Use in my methods section" },
      { text: "Results were stable.", page: "pp. 20-21", comment: "" },
    ]);
  });

  test("removes rows, renumbers them, and drops rows left empty", async ({ page }) => {
    await addArticleWithQuotes(page);
    await openEdit(page, "Article with quotes");
    await expect(quoteRows(page)).toHaveCount(2);
    await addQuote(page, {}); // a third, left completely blank
    await expect(quoteRows(page).nth(2).locator(".quote-row-title")).toHaveText("Quote 3");

    await quoteRows(page).first().getByRole("button", { name: "Remove quote 1" }).click();
    await expect(quoteRows(page)).toHaveCount(2);
    await expect(quoteRows(page).first().locator(".quote-row-title")).toHaveText("Quote 1");
    await expect(quoteRows(page).first().locator(".quote-input-text")).toHaveValue("Results were stable.");

    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
    await expect(detailItem(page, "Quotes").locator(".quote-item")).toHaveCount(1); // the blank one was dropped
  });

  test("shows 'No quotes yet' and 'Not filled in' when there are none", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "No quotes here" });
    await expect(detailItem(page, "Quotes").locator("dd")).toHaveText("Not filled in");
    await openEdit(page, "No quotes here");
    await expect(page.locator(".quote-empty")).toBeVisible();
    await quotesEditor(page).getByRole("button", { name: "Add quote" }).click();
    await expect(page.locator(".quote-empty")).toBeHidden();
  });

  test("puts all quotes in one CSV cell, and the search box finds quote text", async ({ page }) => {
    await addArticleWithQuotes(page);
    await addArticle(page, { authors: "B, B.", title: "Other article" });

    await page.locator("#search-input").fill("spaced at 10 m");
    await expect(page.locator("#article-list .article-item-title")).toHaveText(["Article with quotes"]);
    await page.locator("#search-input").fill("");

    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-button").click()]);
    const csv = (await readDownload(download)).slice(1);
    expect(csv.split("\r\n")[0]).toContain('"Quotes"');
    expect(csv).toContain('"""Transects were spaced at 10 m."" (p. 14) - Use in my methods section | ""Results were stable."" (pp. 20-21)"');
  });

  test("cleanQuotes drops junk and keeps the shape", async ({ page }) => {
    await openApp(page);
    const cleaned = await page.evaluate(async () => {
      const { cleanQuotes } = await import("/v2/quotes.js");
      return cleanQuotes([{ text: " hi ", page: 3, comment: null }, null, "x", {}, { text: "", page: "", comment: "c" }, { text: { a: 1 } }]);
    });
    expect(cleaned).toEqual([
      { text: "hi", page: "3", comment: "" },
      { text: "", page: "", comment: "c" },
    ]);
  });
});

// ---------------------------------------------------------------- 8. PDF link

test.describe("PDF link", () => {
  test("shows an 'Open PDF' link that opens in a new tab", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "With a PDF", pdfLink: "https://onedrive.live.com/redir?resid=ABC" });
    const item = detailItem(page, "Link to PDF");
    await expect(item.locator(".new-tag")).toBeVisible();
    const link = item.getByRole("link", { name: "Open PDF" });
    await expect(link).toHaveAttribute("href", "https://onedrive.live.com/redir?resid=ABC");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  });

  test("never turns an unsafe address into a link", async ({ page }) => {
    await openApp(page);
    await seedArticles(page, "tester", [makeV1Article({ pdfLink: "javascript:alert(1)" })]);
    await signIn(page);
    const item = detailItem(page, "Link to PDF");
    await expect(item.locator("a")).toHaveCount(0);
    await expect(item.locator("dd")).toHaveText("javascript:alert(1)");
  });

  test("says 'Not filled in' on older articles, and the form has no file upload", async ({ page }) => {
    await openApp(page);
    await seedArticles(page, "tester", [makeV1Article()]);
    await signIn(page);
    await expect(detailItem(page, "Link to PDF").locator("dd")).toHaveText("Not filled in");
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await expect(page.locator("#article-form input[type=file]")).toHaveCount(0);
    await expect(page.locator("#field-pdfLink")).toHaveAttribute("type", "url");
  });
});

// ---------------------------------------------------------------- 9. Related articles

test.describe("related articles", () => {
  async function addThree(page) {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Alpha study", year: 2019 });
    await addArticle(page, { authors: "B, B.", title: "Beta study", year: 2020 });
    await addArticle(page, { authors: "C, C.", title: "Gamma study", year: 2021 });
  }
  const option = (page, title) => page.locator(".related-option", { hasText: title });

  test("picks related articles in the form and opens them from the detail view", async ({ page }) => {
    await addThree(page);
    await openEdit(page, "Gamma study");
    await expect(page.locator(".related-option")).toHaveCount(2); // not itself
    await expect(option(page, "Gamma study")).toHaveCount(0);
    await option(page, "Alpha study").locator("input").check();
    await option(page, "Beta study").locator("input").check();
    await page.locator("#save-button").click();

    const related = detailItem(page, "Related to");
    await expect(related.locator(".new-tag")).toBeVisible();
    await expect(related.locator("button")).toHaveText(["Alpha study", "Beta study"]);
    await related.getByRole("button", { name: "Beta study" }).click();
    await expect(detailTitle(page)).toHaveText("Beta study");
    // One-way link: Beta didn't list Gamma.
    await expect(detailItem(page, "Related to").locator("dd")).toHaveText("Not filled in");
  });

  test("keeps the picked articles ticked when editing again", async ({ page }) => {
    await addThree(page);
    await openEdit(page, "Gamma study");
    await option(page, "Alpha study").locator("input").check();
    await page.locator("#save-button").click();
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await expect(option(page, "Alpha study").locator("input")).toBeChecked();
    await expect(option(page, "Beta study").locator("input")).not.toBeChecked();
  });

  test("removes the deleted article's id from other articles", async ({ page }) => {
    await addThree(page);
    await openEdit(page, "Gamma study");
    await option(page, "Alpha study").locator("input").check();
    await option(page, "Beta study").locator("input").check();
    await page.locator("#save-button").click();

    await openEdit(page, "Alpha study");
    await page.locator("#delete-button").click();
    await page.locator("#delete-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();

    const stored = await readStored(page, "Articles");
    const gamma = stored.find((article) => article.title === "Gamma study");
    const beta = stored.find((article) => article.title === "Beta study");
    expect(gamma.relatedIds).toEqual([beta.id]);
    await articleItem(page, "Gamma study").click();
    await expect(detailItem(page, "Related to").locator("button")).toHaveText(["Beta study"]);
  });

  test("quietly skips an id whose article no longer exists", async ({ page }) => {
    await openApp(page);
    await seedArticles(page, "tester", [
      makeV1Article({ id: "real-1", title: "Real one" }),
      makeV1Article({ id: "linked", title: "Has dangling link", relatedIds: ["ghost-id", "real-1", "linked", 42, null] }),
    ]);
    await signIn(page);
    await articleItem(page, "Has dangling link").click();
    await expect(detailItem(page, "Related to").locator("button")).toHaveText(["Real one"]);

    await seedArticles(page, "tester", [makeV1Article({ id: "only", title: "Only ghosts", relatedIds: ["ghost-id"] })]);
    await page.reload();
    await expect(detailItem(page, "Related to").locator("dd")).toHaveText("Not filled in");
  });

  test("shows a filter box once there are many articles", async ({ page }) => {
    await openApp(page);
    const many = Array.from({ length: 8 }, (_, i) => makeV1Article({ id: `m${i}`, title: `Study number ${i}`, createdAt: 1700000000000 + i }));
    await seedArticles(page, "tester", many);
    await signIn(page);
    await openEdit(page, "Study number 0");
    await expect(page.locator(".related-option")).toHaveCount(7);
    await page.locator(".related-filter").fill("number 5");
    await expect(page.locator(".related-option:not([hidden])")).toHaveCount(1);
  });

  test("says so when there are no other articles to pick", async ({ page }) => {
    await signIn(page);
    await page.locator("#add-button").click();
    await expect(page.locator(".related-empty")).toBeVisible();
  });

  test("lists titles in the CSV", async ({ page }) => {
    await addThree(page);
    await openEdit(page, "Gamma study");
    await option(page, "Alpha study").locator("input").check();
    await page.locator("#save-button").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-button").click()]);
    const csv = await readDownload(download);
    expect(csv).toContain('"Alpha study"');
    expect(csv.split("\r\n")[0]).toContain('"Related to"');
  });
});

// ---------------------------------------------------------------- 10. Duplicate warning

test.describe("duplicate warning", () => {
  async function startAddingDuplicate(page, fields) {
    await page.locator("#add-button").click();
    for (const [key, value] of Object.entries(fields)) await page.locator(`#field-${key}`).fill(String(value));
    await page.locator("#save-button").click();
  }

  test("warns about the same DOI, names the existing article, and lets you cancel", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Smith, J.", title: "The original", year: 2020, doi: "10.1234/abc" });
    await startAddingDuplicate(page, { authors: "Other, O.", title: "Totally different title", year: 1999, doi: "https://doi.org/10.1234/ABC" });

    const warning = await answerConfirm(page, "cancel");
    expect(warning).toContain("looks like a duplicate");
    expect(warning).toContain("Smith, J. (2020). The original");
    await expect(page.locator("#article-dialog")).toBeVisible(); // still open with the typed text
    await expect(page.locator("#field-title")).toHaveValue("Totally different title");
    await page.locator("#cancel-button").click();
    await expect(page.locator("#result-count")).toHaveText("1 article");
  });

  test("lets you save anyway", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Smith, J.", title: "The original", year: 2020 });
    await startAddingDuplicate(page, { authors: "Smith, J.", title: "THE ORIGINAL!", year: 2020 });
    const box = page.locator("#confirm-dialog");
    await expect(box).toContainText("looks like a duplicate");
    await expect(page.locator("#confirm-ok-button")).toHaveText("Save anyway");
    await page.locator("#confirm-ok-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
    await expect(page.locator("#result-count")).toHaveText("2 articles");
  });

  test("does not warn for the same title in a different year, or for other titles", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Smith, J.", title: "The original", year: 2020 });
    await addArticle(page, { authors: "Smith, J.", title: "The original", year: 2021 });
    await addArticle(page, { authors: "Smith, J.", title: "Something else entirely", year: 2020 });
    await expect(page.locator("#result-count")).toHaveText("3 articles");
  });

  test("never warns when editing an existing article", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Smith, J.", title: "The original", year: 2020, doi: "10.1234/abc" });
    await openEdit(page, "The original");
    await page.locator("#field-keyFindings").fill("Edited");
    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
    await expect(page.locator("#confirm-dialog")).toBeHidden();
  });

  test("normalizes DOIs and titles", async ({ page }) => {
    await openApp(page);
    const results = await page.evaluate(async () => {
      const { normalizeTitle, findDuplicateArticle } = await import("/v2/duplicates.js");
      const existing = [{ id: "1", title: "Hello, World!", year: 2020, doi: "10.1000/XYZ" }];
      return {
        title: normalizeTitle("  Hello,   WORLD!! "),
        sameDoi: findDuplicateArticle({ title: "x", doi: "https://doi.org/10.1000/xyz" }, existing) !== null,
        sameTitleYear: findDuplicateArticle({ title: "hello world", year: "2020" }, existing) !== null,
        sameTitleNoYear: findDuplicateArticle({ title: "hello world" }, existing) !== null,
        otherYear: findDuplicateArticle({ title: "hello world", year: 2019 }, existing) !== null,
        emptyTitles: findDuplicateArticle({ title: "" }, [{ id: "2", title: "" }]) !== null,
        noDoiBothSides: findDuplicateArticle({ title: "a", doi: "" }, [{ id: "3", title: "b", doi: "" }]) !== null,
      };
    });
    expect(results).toEqual({
      title: "hello world",
      sameDoi: true,
      sameTitleYear: true,
      sameTitleNoYear: true,
      otherYear: false,
      emptyTitles: false,
      noDoiBothSides: false,
    });
  });
});

// ---------------------------------------------------------------- 7. Search log

test.describe("search log", () => {
  const dialog = (page) => page.locator("#search-dialog");
  const cards = (page) => page.locator(".search-card");

  async function addSearch(page, fields) {
    await page.locator("#add-search-button").click();
    await expect(dialog(page)).toBeVisible();
    for (const [key, value] of Object.entries(fields)) await page.locator(`#search-field-${key}`).fill(String(value));
    await page.locator("#search-save-button").click();
    await expect(dialog(page)).toBeHidden();
  }

  async function openSearchLog(page) {
    await signIn(page);
    await page.locator("#search-log-view-button").click();
    await expect(page.locator("#search-log-view")).toBeVisible();
  }

  test("is a fourth view with a New in v2 marker, an empty state, and no article toolbar", async ({ page }) => {
    await openSearchLog(page);
    await expect(page.locator("#search-log-view .new-tag")).toBeVisible();
    await expect(page.locator("#search-log-list")).toContainText("No searches logged yet");
    await expect(page.locator(".toolbar")).toBeHidden();
    await page.locator("#list-view-button").click();
    await expect(page.locator(".toolbar")).toBeVisible();
  });

  test("adds an entry with every field, and the date starts as today", async ({ page }) => {
    await openSearchLog(page);
    await page.locator("#add-search-button").click();
    await expect(page.locator("#search-field-date")).toHaveValue(todayIsoDate());
    await page.locator("#search-cancel-button").click();

    await addSearch(page, {
      date: "2026-03-02",
      source: "Scopus",
      terms: '"urban heat" AND vegetation',
      limits: "2015 to 2025, English",
      resultsCount: 412,
      screenedCount: 60,
      notes: "Too broad; try adding 'city'.",
    });
    await expect(cards(page)).toHaveCount(1);
    const card = cards(page).first();
    await expect(card.locator(".search-card-source")).toHaveText("Scopus");
    await expect(card.locator(".search-card-date")).toHaveText("March 2, 2026");
    await expect(card.locator(".search-terms")).toHaveText('"urban heat" AND vegetation');
    await expect(card).toContainText("2015 to 2025, English");
    await expect(card).toContainText("412 results, 60 screened");
    await expect(card).toContainText("Too broad; try adding 'city'.");

    const stored = await readStored(page, "SearchLog");
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ source: "Scopus", resultsCount: 412, screenedCount: 60, date: "2026-03-02" });
  });

  test("lists the newest search first", async ({ page }) => {
    await openSearchLog(page);
    await addSearch(page, { date: "2026-01-10", source: "Middle", terms: "m" });
    await addSearch(page, { date: "2026-03-01", source: "Newest", terms: "n" });
    await addSearch(page, { date: "2025-12-31", source: "Oldest", terms: "o" });
    await addSearch(page, { date: "2026-03-01", source: "Newest, added later", terms: "n2" });
    await expect(page.locator(".search-card-source")).toHaveText(["Newest, added later", "Newest", "Middle", "Oldest"]);
  });

  test("requires a source and search terms", async ({ page }) => {
    await openSearchLog(page);
    await page.locator("#add-search-button").click();
    await page.locator("#search-save-button").click();
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator("#search-field-source")).toBeFocused();
    await expect(cards(page)).toHaveCount(0);
  });

  test("edits an entry", async ({ page }) => {
    await openSearchLog(page);
    await addSearch(page, { date: "2026-03-02", source: "Scopus", terms: "first terms", resultsCount: 10 });
    await cards(page).first().getByRole("button", { name: /Edit search/ }).click();
    await expect(page.locator("#search-dialog-title")).toHaveText("Edit search");
    await expect(page.locator("#search-field-terms")).toHaveValue("first terms");
    await page.locator("#search-field-terms").fill("revised terms");
    await page.locator("#search-field-screenedCount").fill("5");
    await page.locator("#search-save-button").click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first().locator(".search-terms")).toHaveText("revised terms");
    await expect(cards(page).first()).toContainText("10 results, 5 screened");
    const stored = await readStored(page, "SearchLog");
    expect(stored).toHaveLength(1);
  });

  test("deletes with a two-click button", async ({ page }) => {
    await openSearchLog(page);
    await addSearch(page, { source: "Scopus", terms: "a" });
    await addSearch(page, { source: "Web of Science", terms: "b" });
    await cards(page).filter({ hasText: "Scopus" }).getByRole("button", { name: /Edit search/ }).click();
    await expect(page.locator("#search-delete-button")).toBeVisible();
    await page.locator("#search-delete-button").click();
    await expect(page.locator("#search-delete-button")).toHaveText("Click again to delete");
    await expect(cards(page)).toHaveCount(2); // the first click only arms it
    await page.locator("#search-delete-button").click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator(".search-card-source")).toHaveText(["Web of Science"]);

    // A new entry has no delete button, and closing the box disarms it.
    await page.locator("#add-search-button").click();
    await expect(page.locator("#search-delete-button")).toBeHidden();
  });

  test("saves inclusion and exclusion criteria on blur, and keeps them after a reload", async ({ page }) => {
    await openSearchLog(page);
    await page.locator("#criteria-inclusion").fill("Peer-reviewed; 2015 or later");
    await page.locator("#criteria-exclusion").click(); // blur the first box
    await expect(page.locator(".criteria-card .theme-save-status")).toHaveText("Saved");
    await page.locator("#criteria-exclusion").fill("Opinion pieces");
    await page.locator("#search-log-view .view-title").click();
    await expect(page.locator(".criteria-card .theme-save-status")).toHaveText("Saved");

    await page.reload();
    await page.locator("#search-log-view-button").click();
    await expect(page.locator("#criteria-inclusion")).toHaveValue("Peer-reviewed; 2015 or later");
    await expect(page.locator("#criteria-exclusion")).toHaveValue("Opinion pieces");
    const stored = await readStored(page, "Criteria");
    expect(stored).toMatchObject({ inclusion: "Peer-reviewed; 2015 or later", exclusion: "Opinion pieces" });
  });

  test("doesn't save criteria when nothing changed", async ({ page }) => {
    await openSearchLog(page);
    await page.locator("#criteria-inclusion").click();
    await page.locator("#criteria-exclusion").click();
    await page.locator("#search-log-view .view-title").click();
    await expect(page.locator(".criteria-card .theme-save-status")).toHaveText("");
    expect(await readStored(page, "Criteria")).toBeNull();
  });

  test("shows text from the database as text, not markup", async ({ page }) => {
    await openSearchLog(page);
    await addSearch(page, { source: "<b>Bold</b>", terms: "<img src=x onerror=window.__pwned=true>" });
    await expect(page.locator(".search-card-source")).toHaveText("<b>Bold</b>");
    await expect(page.locator(".search-card img, .search-card b")).toHaveCount(0);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  });
});

// ---------------------------------------------------------------- Backup of the new data

test.describe("backup with the new data", () => {
  async function buildLibrary(page) {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Alpha study", year: 2019 });
    await page.locator("#add-button").click();
    await page.locator("#field-authors").fill("B, B.");
    await page.locator("#field-title").fill("Beta study");
    await page.locator(".quotes-editor").getByRole("button", { name: "Add quote" }).click();
    await page.locator(".quote-input-text").fill("A quote worth keeping");
    await page.locator(".quote-input-page").fill("7");
    await page.locator(".related-option", { hasText: "Alpha study" }).locator("input").check();
    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();

    await page.locator("#search-log-view-button").click();
    await page.locator("#add-search-button").click();
    await page.locator("#search-field-source").fill("Scopus");
    await page.locator("#search-field-terms").fill("heat AND trees");
    await page.locator("#search-field-date").fill("2026-02-02");
    await page.locator("#search-save-button").click();
    await page.locator("#criteria-inclusion").fill("Peer-reviewed");
    await page.locator("#search-log-view .view-title").click();
    await expect(page.locator(".criteria-card .theme-save-status.saved")).toHaveCount(1);
    await page.locator("#list-view-button").click();
  }

  async function exportBackup(page) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-backup-button").click()]);
    return readDownload(download);
  }

  async function importAndSummarize(page, text) {
    const box = page.locator("#confirm-dialog");
    await page.locator("#import-backup-input").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await expect(box).toContainText("Import this backup?");
    await page.locator("#confirm-ok-button").click();
    await expect(box).toContainText("Import finished");
    return answerConfirm(page, "ok");
  }

  test("exports quotes, related ids, search log and criteria", async ({ page }) => {
    await buildLibrary(page);
    const backup = JSON.parse(await exportBackup(page));
    const alpha = backup.articles.find((article) => article.title === "Alpha study");
    const beta = backup.articles.find((article) => article.title === "Beta study");
    expect(beta.quotes).toEqual([{ text: "A quote worth keeping", page: "7", comment: "" }]);
    expect(beta.relatedIds).toEqual([alpha.id]);
    expect(backup.searchLog).toHaveLength(1);
    expect(backup.searchLog[0]).toMatchObject({ source: "Scopus", terms: "heat AND trees", date: "2026-02-02" });
    expect(backup.criteria).toMatchObject({ inclusion: "Peer-reviewed", exclusion: "" });
  });

  test("restores everything into another account, with related links pointing at the new ids", async ({ page }) => {
    await buildLibrary(page);
    const text = await exportBackup(page);
    await page.locator("#sign-out-button").click();
    await signIn(page, "second");

    const summary = await importAndSummarize(page, text);
    expect(summary).toContain("Articles added: 2");
    expect(summary).toContain("Searches added to the search log: 1");
    expect(summary).toContain("criteria: added");

    await articleItem(page, "Beta study").click();
    await expect(detailItem(page, "Quotes").locator(".quote-text")).toHaveText("A quote worth keeping");
    await detailItem(page, "Related to").getByRole("button", { name: "Alpha study" }).click();
    await expect(detailTitle(page)).toHaveText("Alpha study");

    const stored = await readStored(page, "Articles", "second");
    const alpha = stored.find((article) => article.title === "Alpha study");
    const beta = stored.find((article) => article.title === "Beta study");
    expect(beta.relatedIds).toEqual([alpha.id]);
    expect(await readStored(page, "SearchLog", "second")).toHaveLength(1);
    expect((await readStored(page, "Criteria", "second")).inclusion).toBe("Peer-reviewed");

    // Importing the same file again skips the search and the criteria.
    const again = await importAndSummarize(page, text);
    expect(again).toContain("Articles added: 0");
    expect(again).toContain("Searches added to the search log: 0");
    expect(again).toContain("Searches skipped because they are already in your log: 1");
    expect(again).toContain("criteria: skipped");
    expect(await readStored(page, "SearchLog", "second")).toHaveLength(1);
  });

  test("keeps the links when the other article was already there (skipped as a duplicate)", async ({ page }) => {
    await buildLibrary(page);
    const text = await exportBackup(page);
    // Delete Beta only; Alpha stays. Importing brings Beta back, linked to the existing Alpha.
    await openEdit(page, "Beta study");
    await page.locator("#delete-button").click();
    await page.locator("#delete-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();

    const summary = await importAndSummarize(page, text);
    expect(summary).toContain("Articles added: 1");
    expect(summary).toContain("Articles skipped as duplicates: 1");
    await articleItem(page, "Beta study").click();
    await expect(detailItem(page, "Related to").locator("button")).toHaveText(["Alpha study"]);
  });

  test("cleans quotes, links and search entries from an untrusted file", async ({ page }) => {
    await signIn(page);
    const file = {
      app: "literature-review-tool",
      articles: [
        {
          id: "x1",
          title: "Odd article",
          authors: "A, A.",
          quotes: [{ text: "<b>q</b>", page: 5, comment: { evil: true } }, "junk", null],
          relatedIds: ["x1", "missing", 7],
          pdfLink: "https://example.org/a.pdf",
        },
      ],
      searchLog: [{ source: "DB", terms: "t", date: "bad date", resultsCount: -4, screenedCount: "12" }, "junk", {}],
      criteria: { inclusion: "in", exclusion: { no: 1 }, extra: "x" },
    };
    const summary = await importAndSummarize(page, JSON.stringify(file));
    expect(summary).toContain("Articles added: 1");
    expect(summary).toContain("Searches added to the search log: 1");
    const [article] = await readStored(page, "Articles");
    expect(article.quotes).toEqual([{ text: "<b>q</b>", page: "5", comment: "" }]);
    expect(article.relatedIds).toEqual([]); // a link to itself or to nothing is dropped
    const [entry] = await readStored(page, "SearchLog");
    expect(entry).toMatchObject({ source: "DB", date: "", resultsCount: "", screenedCount: 12 });
    expect(await readStored(page, "Criteria")).toMatchObject({ inclusion: "in", exclusion: "" });
    await expect(detailItem(page, "Quotes").locator("b")).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- v1 articles with the new fields

test("a v1-shaped article works with every Round 2 feature", async ({ page }) => {
  await openApp(page);
  await seedArticles(page, "tester", [makeV1Article()]);
  await signIn(page);

  await expect(detailItem(page, "Quotes").locator("dd")).toHaveText("Not filled in");
  await expect(detailItem(page, "Related to").locator("dd")).toHaveText("Not filled in");
  await expect(detailItem(page, "Link to PDF").locator("dd")).toHaveText("Not filled in");

  await page.locator("#detail-pane button", { hasText: "Edit" }).click();
  await expect(page.locator(".quote-row")).toHaveCount(0);
  await expect(page.locator(".related-empty")).toBeVisible();
  await page.locator("#save-button").click(); // editing an old article never triggers the duplicate warning
  await expect(page.locator("#article-dialog")).toBeHidden();
  const [stored] = await readStored(page, "Articles");
  expect(stored).toMatchObject({ quotes: [], relatedIds: [], pdfLink: "", priority: 3 });

  await page.locator("#search-log-view-button").click();
  await expect(page.locator("#search-log-list")).toContainText("No searches logged yet");
});
