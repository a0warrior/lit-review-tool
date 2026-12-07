// round1.spec.js
//
// Round 1: setup, DOI import, APA citation, reading status, themes, backup.
// All tests run against v2 in preview mode (localStorage), with Crossref mocked.

const { test, expect } = require("./fixtures");
const {
  openApp,
  signIn,
  addArticle,
  fillArticleForm,
  seedArticles,
  mockCrossref,
  SAMPLE_CROSSREF_WORK,
  makeV1Article,
  readDownload,
  todayIsoDate,
  answerConfirm,
} = require("./helpers");

const detailTitle = (page) => page.locator("#detail-pane .detail-title");

// ---------------------------------------------------------------- setup

test.describe("setup", () => {
  test("shows the version 2 label and signs in and out", async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle("Literature Review Tool, Version 2, revised design");
    await page.locator("#username").fill("tester");
    await page.locator("#password").fill("password1");
    await page.locator("#sign-in-button").click();
    await expect(page.locator("#version-note")).toHaveText("Version 2, revised design");
    await expect(page.locator("#account-email")).toHaveText("tester (preview mode)");
    await page.locator("#sign-out-button").click();
    await expect(page.locator("#login-section")).toBeVisible();
  });

  test("adds an article that defaults to 'To read' and marks new fields", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Lovelace, A.", title: "A first article", year: 2021 });
    await expect(detailTitle(page)).toHaveText("A first article");
    await expect(page.locator("#detail-pane .detail-meta .status-chip")).toHaveText("To read");

    // "New in v2" tags appear in the form labels.
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await expect(page.locator("#dialog-fields .new-tag").first()).toBeVisible();
    await expect(page.locator("#field-readingStatus")).toHaveValue("To read");
  });

  test("a v1-shaped article (no new fields) renders everywhere without errors", async ({ page }) => {
    await openApp(page);
    await seedArticles(page, "tester", [makeV1Article({ futureField: "keep me" })]);
    await signIn(page);

    // List and detail
    await expect(page.locator("#article-list .article-item-title")).toHaveText("An Older Article From Version One");
    await expect(page.locator("#article-list .status-chip")).toHaveText("To read");
    await expect(detailTitle(page)).toHaveText("An Older Article From Version One");
    const doiItem = page.locator("#detail-pane .detail-item").filter({ has: page.locator("dt", { hasText: /^DOI/ }) });
    await expect(doiItem.locator("dd")).toHaveText("Not filled in");
    await expect(page.locator("#detail-pane .apa-preview")).toContainText("Smith, J., & Jones, K. (2018).");

    // Table and themes
    await page.locator("#table-view-button").click();
    await expect(page.locator("#table-body tr")).toHaveCount(1);
    await expect(page.locator("#table-body td[data-key='readingStatus']")).toHaveText("To read");
    await page.locator("#themes-view-button").click();
    await expect(page.locator(".theme-card-title")).toContainText("legacy");

    // The status filter treats it as "To read"
    await page.locator("#status-filter").selectOption("Read");
    await expect(page.locator("#result-count")).toHaveText("Showing 0 of 1 articles");
    await page.locator("#status-filter").selectOption("To read");
    await expect(page.locator("#result-count")).toHaveText("1 article");

    // Editing and saving keeps old data and fields this form doesn't know about.
    await page.locator("#list-view-button").click();
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await expect(page.locator("#field-readingStatus")).toHaveValue("To read");
    await expect(page.locator("#field-reread")).toBeChecked();
    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("litreview.previewArticles.preview-tester@litreview.local"))
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ futureField: "keep me", reread: true, readingStatus: "To read", priority: 3 });
  });
});

// ---------------------------------------------------------------- 1. DOI import

test.describe("DOI import", () => {
  async function openAddDialog(page) {
    await signIn(page);
    await page.locator("#add-button").click();
    await expect(page.locator("#article-dialog")).toBeVisible();
  }
  const importButton = (page) => page.locator(".doi-row button");
  const status = (page) => page.locator(".import-status");

  test("extractDoi accepts bare DOIs, doi: prefixes and links", async ({ page }) => {
    await openApp(page);
    const results = await page.evaluate(async () => {
      const { extractDoi, normalizeDoi } = await import("/v2/doi.js");
      return {
        bare: extractDoi("10.1234/Example.2020.001"),
        prefixed: extractDoi("doi:10.1234/abc"),
        link: extractDoi("https://doi.org/10.1234/abc"),
        oldLink: extractDoi("http://dx.doi.org/10.1234/abc?utm_source=x#top"),
        encoded: extractDoi("https://doi.org/10.1002%2Fabc.123"),
        sentence: extractDoi("See (10.1234/abc)."),
        keepsBracket: extractDoi("10.1016/0021-9681(87)90171-8"),
        junk: extractDoi("hello"),
        empty: extractDoi("   "),
        notAString: extractDoi(null),
        normalized: normalizeDoi("HTTPS://DOI.ORG/10.1234/ABC"),
      };
    });
    expect(results).toEqual({
      bare: "10.1234/Example.2020.001",
      prefixed: "10.1234/abc",
      link: "10.1234/abc",
      oldLink: "10.1234/abc",
      encoded: "10.1002/abc.123",
      sentence: "10.1234/abc",
      keepsBracket: "10.1016/0021-9681(87)90171-8",
      junk: "",
      empty: "",
      notAString: "",
      normalized: "10.1234/abc",
    });
  });

  test("fills the citation fields from Crossref", async ({ page }) => {
    const log = await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);

    await page.locator("#field-doi").fill("https://doi.org/10.1234/Example.2020.001");
    await importButton(page).click();

    await expect(status(page)).toHaveClass(/success/);
    await expect(status(page)).toContainText("Imported from Crossref");
    await expect(page.locator("#field-doi")).toHaveValue("10.1234/Example.2020.001");
    await expect(page.locator("#field-authors")).toHaveValue("Lovelace, A.; Sartre, J.-P.; Coastal Survey Group");
    await expect(page.locator("#field-year")).toHaveValue("2020");
    await expect(page.locator("#field-title")).toHaveValue("Fieldwork & Method in Coastal Ecology");
    await expect(page.locator("#field-publication")).toHaveValue("Journal of Coastal Research");
    await expect(page.locator("#field-publicationType")).toHaveValue("Journal article");
    await expect(page.locator("#field-url")).toHaveValue("https://doi.org/10.1234/Example.2020.001");
    await expect(page.locator("#field-dateAccessed")).toHaveValue(todayIsoDate());
    expect(log.requests).toHaveLength(1);
    expect(log.requests[0]).toBe("https://api.crossref.org/works/10.1234/Example.2020.001");

    // And it can be saved, and the detail view shows the DOI as a link.
    await page.locator("#save-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
    await expect(detailTitle(page)).toHaveText("Fieldwork & Method in Coastal Ecology");
    const doiLink = page.locator("#detail-pane .detail-item").filter({ has: page.locator("dt", { hasText: /^DOI/ }) }).locator("a");
    await expect(doiLink).toHaveAttribute("href", "https://doi.org/10.1234/Example.2020.001");
  });

  test("maps Crossref types onto the publication types", async ({ page }) => {
    await openApp(page);
    const mapped = await page.evaluate(async () => {
      const { mapCrossrefType } = await import("/v2/doi.js");
      const types = [
        "journal-article", "posted-content", "book-chapter", "book", "monograph",
        "proceedings-article", "report", "dissertation", "dataset", "something-new", undefined,
      ];
      return types.map((type) => mapCrossrefType(type));
    });
    expect(mapped).toEqual([
      "Journal article", "Journal article", "Book chapter", "Book", "Book",
      "Conference paper", "Report", "Thesis or dissertation", "Other", "Other", "Other",
    ]);
  });

  test("keeps what was typed when asked, and fills only the empty fields", async ({ page }) => {
    await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);
    await fillArticleForm(page, { title: "My own title", year: 1999, doi: "10.1234/abc" });
    await importButton(page).click();

    const question = await answerConfirm(page, "cancel"); // "Keep mine"
    expect(question).toContain("Title");
    expect(question).toContain("Year");
    expect(question).not.toContain("Journal"); // only the conflicting fields are listed

    await expect(page.locator("#field-title")).toHaveValue("My own title");
    await expect(page.locator("#field-year")).toHaveValue("1999");
    await expect(page.locator("#field-authors")).toHaveValue("Lovelace, A.; Sartre, J.-P.; Coastal Survey Group");
    await expect(page.locator("#field-publication")).toHaveValue("Journal of Coastal Research");
  });

  test("replaces typed fields when asked", async ({ page }) => {
    await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);
    await fillArticleForm(page, { title: "My own title", year: 1999, doi: "10.1234/abc" });
    await importButton(page).click();
    await answerConfirm(page, "ok"); // "Replace with Crossref's"
    await expect(page.locator("#field-title")).toHaveValue("Fieldwork & Method in Coastal Ecology");
    await expect(page.locator("#field-year")).toHaveValue("2020");
  });

  test("never replaces a date accessed that was already written down", async ({ page }) => {
    await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);
    await fillArticleForm(page, { dateAccessed: "2020-01-02", doi: "10.1234/abc" });
    await importButton(page).click();
    await expect(status(page)).toHaveClass(/success/);
    await expect(page.locator("#field-dateAccessed")).toHaveValue("2020-01-02");
  });

  test("explains a badly formatted DOI without contacting Crossref", async ({ page }) => {
    const log = await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);
    await page.locator("#field-doi").fill("not a doi");
    await importButton(page).click();
    await expect(status(page)).toHaveClass(/error/);
    await expect(status(page)).toContainText("doesn't look like a DOI");
    expect(log.requests).toHaveLength(0);
  });

  test("explains a DOI that Crossref doesn't know (404)", async ({ page }) => {
    await mockCrossref(page, { status: 404 });
    await openAddDialog(page);
    await page.locator("#field-doi").fill("10.9999/does-not-exist");
    await importButton(page).click();
    await expect(status(page)).toHaveClass(/error/);
    await expect(status(page)).toContainText("no record of that DOI");
    await expect(page.locator("#field-title")).toHaveValue("");
  });

  test("explains a Crossref server error", async ({ page }) => {
    await mockCrossref(page, { status: 503 });
    await openAddDialog(page);
    await page.locator("#field-doi").fill("10.1234/abc");
    await importButton(page).click();
    await expect(status(page)).toContainText("Crossref returned an error");
  });

  test("explains a network failure", async ({ page }) => {
    // The fixture aborts every Crossref request unless a test mocks it.
    await openAddDialog(page);
    await page.locator("#field-doi").fill("10.1234/abc");
    await importButton(page).click();
    await expect(status(page)).toHaveClass(/error/);
    await expect(status(page)).toContainText("Couldn't reach Crossref");
    await expect(importButton(page)).toBeEnabled();
  });

  test("shows a loading message and disables the button while waiting", async ({ page }) => {
    await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK, delayMs: 700 });
    await openAddDialog(page);
    await page.locator("#field-doi").fill("10.1234/abc");
    await importButton(page).click();
    await expect(status(page)).toHaveClass(/loading/);
    await expect(status(page)).toContainText("Looking up");
    await expect(importButton(page)).toBeDisabled();
    await expect(status(page)).toHaveClass(/success/);
    await expect(importButton(page)).toBeEnabled();
  });

  test("pressing Enter in the DOI box imports instead of submitting the form", async ({ page }) => {
    const log = await mockCrossref(page, { work: SAMPLE_CROSSREF_WORK });
    await openAddDialog(page);
    await fillArticleForm(page, { authors: "Someone, A.", title: "Already complete" });
    await page.locator("#field-doi").fill("10.1234/abc");
    await page.locator("#field-doi").press("Enter");
    await expect.poll(() => log.requests.length).toBe(1);
    await expect(page.locator("#article-dialog")).toBeVisible(); // not saved or closed
    await expect(page.locator("#article-list .article-item")).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- 2. APA citation

test.describe("APA citation", () => {
  test("builds APA 7 references from the fields", async ({ page }) => {
    await openApp(page);
    const cases = await page.evaluate(async () => {
      const { buildApaSegments, apaSegmentsToText, parseAuthorList } = await import("/v2/apa.js");
      const text = (article) => apaSegmentsToText(buildApaSegments(article));
      const manyAuthors = Array.from({ length: 21 }, (_, i) => `Author${i + 1}, A.`).join("; ");
      return {
        twoAuthorsDoi: text({
          authors: "Lovelace, A.; Sartre, J.-P.", year: 2020, title: "Fieldwork in ecology",
          publication: "Journal of Coastal Research", publicationType: "Journal article", doi: "https://doi.org/10.1234/abc",
        }),
        v1CommaFormat: text({
          authors: "Smith, J., Jones, K.", year: 2018, title: "Old article",
          publication: "Journal of Old Things", url: "https://example.org/old",
        }),
        threeAuthors: text({ authors: "A, X.; B, Y.; C, Z.", year: 2001, title: "Three" }),
        missingMost: text({ authors: "Smith, J.", title: "Only a title" }),
        noAuthors: text({ year: 2020, title: "Anonymous report", publication: "A Journal", url: "https://example.org/x" }),
        organization: text({ authors: "World Health Organization", year: 2021, title: "Guidelines", url: "https://example.org/g" }),
        book: text({ authors: "Smith, J.", year: 2019, title: "A Book Title", publication: "Big Press", publicationType: "Book" }),
        chapter: text({ authors: "Smith, J.", year: 2019, title: "A chapter", publication: "The Big Book", publicationType: "Book chapter" }),
        question: text({ authors: "Smith, J.", year: 2019, title: "Why does it matter?", publication: "A Journal", publicationType: "Journal article" }),
        thesis: text({ authors: "Smith, J.", year: 2015, title: "A thesis", publication: "Example University", publicationType: "Thesis or dissertation" }),
        websiteAccessed: text({
          authors: "Smith, J.", year: 2022, title: "A page", publication: "Site Name", publicationType: "Website",
          url: "https://example.org/p", dateAccessed: "2026-12-07",
        }),
        unparseable: text({ authors: "Smith, John", year: 2020, title: "T" }),
        unsafeUrl: text({ authors: "Smith, J.", year: 2020, title: "T", url: "javascript:alert(1)" }),
        manyAuthors: text({ authors: manyAuthors, year: 2020, title: "T" }),
        italics: buildApaSegments({ authors: "Smith, J.", year: 2019, title: "A Book Title", publication: "Big Press", publicationType: "Book" })
          .filter((segment) => segment.italic).map((segment) => segment.text),
        parsedWithAmpersand: parseAuthorList("Smith, J. K., Jones, K. L., & Lee, M."),
        parsedLooseInitials: parseAuthorList("Smith, JK, Jones, J.P."),
        parsedSemicolons: parseAuthorList("Smith, J.; Jones, K."),
        empty: text({}),
      };
    });

    expect(cases.twoAuthorsDoi).toBe("Lovelace, A., & Sartre, J.-P. (2020). Fieldwork in ecology. Journal of Coastal Research. https://doi.org/10.1234/abc");
    expect(cases.v1CommaFormat).toBe("Smith, J., & Jones, K. (2018). Old article. Journal of Old Things. https://example.org/old");
    expect(cases.threeAuthors).toBe("A, X., B, Y., & C, Z. (2001). Three.");
    expect(cases.missingMost).toBe("Smith, J. (n.d.). Only a title.");
    expect(cases.noAuthors).toBe("Anonymous report. (2020). A Journal. https://example.org/x");
    expect(cases.organization).toBe("World Health Organization. (2021). Guidelines. https://example.org/g");
    expect(cases.book).toBe("Smith, J. (2019). A Book Title. Big Press.");
    expect(cases.italics).toEqual(["A Book Title"]);
    expect(cases.chapter).toBe("Smith, J. (2019). A chapter. In The Big Book.");
    expect(cases.question).toBe("Smith, J. (2019). Why does it matter? A Journal.");
    expect(cases.thesis).toBe("Smith, J. (2015). A thesis [Thesis or dissertation, Example University].");
    expect(cases.websiteAccessed).toBe("Smith, J. (2022). A page. Site Name. Retrieved December 7, 2026, from https://example.org/p");
    expect(cases.unparseable).toBe("Smith, John. (2020). T.");
    expect(cases.unsafeUrl).toBe("Smith, J. (2020). T."); // never turns a javascript: link into a reference
    expect(cases.manyAuthors).toContain("Author19, A., . . . Author21, A. (2020).");
    expect(cases.manyAuthors).not.toContain("Author20");
    expect(cases.parsedWithAmpersand).toEqual(["Smith, J. K.", "Jones, K. L.", "Lee, M."]);
    expect(cases.parsedLooseInitials).toEqual(["Smith, J. K.", "Jones, J. P."]);
    expect(cases.parsedSemicolons).toEqual(["Smith, J.", "Jones, K."]);
    expect(typeof cases.empty).toBe("string");
  });

  async function addCitableArticle(page) {
    await signIn(page);
    await addArticle(page, {
      authors: "Lovelace, A.; Sartre, J.-P.",
      year: 2020,
      title: "Fieldwork in ecology",
      publication: "Journal of Coastal Research",
      publicationType: "Journal article",
      doi: "10.1234/abc",
    });
  }
  const expectedCitation =
    "Lovelace, A., & Sartre, J.-P. (2020). Fieldwork in ecology. Journal of Coastal Research. https://doi.org/10.1234/abc";

  test("shows the reference with italics, a warning note, and copies it", async ({ page }) => {
    await addCitableArticle(page);
    const box = page.locator("#detail-pane .apa-box");
    await expect(box.locator(".apa-preview")).toHaveText(expectedCitation);
    await expect(box.locator(".apa-preview em")).toHaveText("Journal of Coastal Research");
    await expect(box.locator(".apa-note")).toContainText("double-check");
    await expect(box.locator(".new-tag")).toBeVisible();

    await box.getByRole("button", { name: "Copy APA citation" }).click();
    await expect(page.locator("#toast")).toHaveText("APA citation copied");
    await expect(page.locator("#toast")).toHaveClass(/visible/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedCitation);
  });

  test("falls back to a hidden textarea and execCommand when the clipboard API is missing", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      const original = document.execCommand.bind(document);
      window.__copyAttempts = [];
      document.execCommand = (command, ...rest) => {
        const field = document.activeElement;
        const selected =
          field && field.tagName === "TEXTAREA" ? field.value.slice(field.selectionStart, field.selectionEnd) : "";
        const result = original(command, ...rest);
        window.__copyAttempts.push({ command, selected, result });
        return result;
      };
    });
    await addCitableArticle(page);
    await page.getByRole("button", { name: "Copy APA citation" }).click();
    await expect(page.locator("#toast")).toHaveText("APA citation copied");
    const attempts = await page.evaluate(() => window.__copyAttempts);
    expect(attempts).toEqual([{ command: "copy", selected: expectedCitation, result: true }]);
    await expect(page.locator("textarea.offscreen")).toHaveCount(0); // the helper cleans up after itself
  });

  test("tells the person when copying fails", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      document.execCommand = () => false;
    });
    await addCitableArticle(page);
    await page.getByRole("button", { name: "Copy APA citation" }).click();
    await expect(page.locator("#toast")).toHaveClass(/error/);
    await expect(page.locator("#toast")).toContainText("Couldn't copy automatically");
  });

  test("handles an article with almost nothing filled in", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "Smith, J.", title: "Bare minimum" });
    await expect(page.locator(".apa-preview")).toHaveText("Smith, J. (n.d.). Bare minimum.");
  });
});

// ---------------------------------------------------------------- 3. Reading status

test.describe("reading status", () => {
  async function addThree(page) {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Alpha study", readingStatus: "Reading" });
    await addArticle(page, { authors: "B, B.", title: "Beta study", readingStatus: "Read" });
    await addArticle(page, { authors: "C, C.", title: "Gamma study" });
  }

  test("filters the list by status and shows it in list, detail and table", async ({ page }) => {
    await addThree(page);
    await expect(page.locator("#result-count")).toHaveText("3 articles");

    await page.locator("#status-filter").selectOption("Reading");
    await expect(page.locator("#result-count")).toHaveText("Showing 1 of 3 articles");
    await expect(page.locator("#article-list .article-item-title")).toHaveText(["Alpha study"]);
    await expect(page.locator("#article-list .status-chip")).toHaveText("Reading");
    await expect(page.locator("#detail-pane .detail-meta .status-chip")).toHaveText("Reading");

    await page.locator("#status-filter").selectOption("To read");
    await expect(page.locator("#article-list .article-item-title")).toHaveText(["Gamma study"]);

    await page.locator("#status-filter").selectOption("");
    await page.locator("#table-view-button").click();
    await expect(page.locator("#table-head th[data-key='readingStatus']")).toContainText("Status");
    const statuses = await page.locator("#table-body td[data-key='readingStatus']").allInnerTexts();
    expect(statuses.sort()).toEqual(["Read", "Reading", "To read"]);
  });

  test("searching for 'read' does not match every article just because of its status", async ({ page }) => {
    await addThree(page);
    await page.locator("#search-input").fill("read");
    await expect(page.locator("#result-count")).toHaveText("Showing 0 of 3 articles");
  });

  test("keeps the reread checkbox working alongside it", async ({ page }) => {
    await addThree(page);
    await page.locator("#article-list .article-item", { hasText: "Beta study" }).click();
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await page.locator("#field-reread").check();
    await page.locator("#save-button").click();
    await page.locator("#reread-filter").check();
    await expect(page.locator("#article-list .article-item-title")).toHaveText(["Beta study"]);
    await page.locator("#status-filter").selectOption("Reading");
    await expect(page.locator("#result-count")).toHaveText("Showing 0 of 3 articles");
  });

  test("includes reading status in the CSV, and neutralizes spreadsheet formulas", async ({ page }) => {
    await addThree(page);
    await addArticle(page, { authors: "D, D.", title: '=HYPERLINK("http://example.org")' });

    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-button").click()]);
    expect(download.suggestedFilename()).toBe("literature-review-articles.csv");
    const csv = await readDownload(download);

    expect(csv.charCodeAt(0)).toBe(0xfeff); // byte-order mark so Excel reads accents correctly
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toContain('"Reading status"');
    expect(lines[0]).toContain('"DOI"');
    expect(csv).toContain('"Reading"');
    expect(csv).toContain('"Read"');
    expect(csv).toContain('"To read"');
    expect(csv).toContain("\"'=HYPERLINK(");
    expect(csv).not.toMatch(/(^|,)"=HYPERLINK/m);
  });
});

// ---------------------------------------------------------------- 4. Themes

test.describe("themes view", () => {
  async function addTagged(page) {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Alpha study", year: 2019, tags: "coastal, methods" });
    await addArticle(page, { authors: "B, B.", title: "Beta study", tags: "methods" });
    await addArticle(page, { authors: "C, C.", title: "Gamma study" });
    await page.locator("#themes-view-button").click();
  }
  const card = (page, name) =>
    page.locator(".theme-card", { has: page.locator(".theme-card-title", { hasText: name }) });

  test("groups articles under each of their tags, with an Untagged group last", async ({ page }) => {
    await addTagged(page);
    await expect(page.locator("#themes-view .new-tag")).toBeVisible();
    await expect(page.locator(".theme-card-title")).toHaveText(["coastal1 article", "methods2 articles", "Untagged1 article"]);
    await expect(card(page, "methods").locator(".theme-articles li")).toHaveCount(2);
    await expect(card(page, "coastal").locator(".theme-articles li")).toContainText(["Alpha study"]);
    await expect(card(page, "Untagged").locator(".theme-articles li")).toContainText(["Gamma study"]);
  });

  test("opens an article from a theme card", async ({ page }) => {
    await addTagged(page);
    await card(page, "methods").getByRole("button", { name: "Beta study" }).click();
    await expect(page.locator("#list-view")).toBeVisible();
    await expect(detailTitle(page)).toHaveText("Beta study");
  });

  test("saves notes on blur, shows 'Saved', and keeps them after a reload", async ({ page }) => {
    await addTagged(page);
    const notes = card(page, "methods").locator("textarea");
    await notes.fill("They agree on sampling. They disagree on scale.");
    await expect(card(page, "methods").locator(".theme-save-status")).toHaveText("");
    await page.locator("#themes-view .view-title").click(); // click away: blur
    await expect(card(page, "methods").locator(".theme-save-status")).toHaveText("Saved");

    await page.reload();
    await page.locator("#themes-view-button").click();
    await expect(card(page, "methods").locator("textarea")).toHaveValue("They agree on sampling. They disagree on scale.");
    await expect(card(page, "coastal").locator("textarea")).toHaveValue("");

    // Stored under users/{uid}/themes/{themeId}, with an id that has no slash.
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("litreview.previewThemes.preview-tester@litreview.local"))
    );
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toMatch(/^methods-[a-z0-9]+$/);
    expect(stored[0]).toMatchObject({ tag: "methods", notes: "They agree on sampling. They disagree on scale." });
  });

  test("notes for the Untagged group are saved too", async ({ page }) => {
    await addTagged(page);
    await card(page, "Untagged").locator("textarea").fill("Loose ends.");
    await page.locator("#themes-view .view-title").click();
    await expect(card(page, "Untagged").locator(".theme-save-status")).toHaveText("Saved");
    const ids = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("litreview.previewThemes.preview-tester@litreview.local")).map((theme) => theme.id)
    );
    expect(ids).toEqual(["untagged"]);
  });

  test("makes safe, distinct theme ids", async ({ page }) => {
    await openApp(page);
    const ids = await page.evaluate(async () => {
      const { themeIdForTag } = await import("/v2/themes.js");
      const tags = ["a/b", "A/B", "C++", "C", "Café", "cafe", "気候", "../..", "x".repeat(300), "", null];
      return tags.map((tag) => themeIdForTag(tag));
    });
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/)); // no slashes or dots
    expect(new Set(ids.slice(0, 8)).size).toBe(8); // all different, even when the readable part matches
    expect(ids[8].length).toBeLessThan(60);
    expect(ids[9]).toBe("untagged");
    expect(ids[10]).toBe("untagged");
    expect(ids.slice(0, 9).every((id) => id !== "untagged")).toBe(true);
  });

  test("respects the search filter", async ({ page }) => {
    await addTagged(page);
    await page.locator("#search-input").fill("Beta");
    await expect(page.locator(".theme-card-title")).toHaveText(["methods1 article"]);
  });

  test("shows a helpful message when there are no articles", async ({ page }) => {
    await signIn(page);
    await page.locator("#themes-view-button").click();
    await expect(page.locator("#theme-grid")).toContainText("No articles to group yet");
  });
});

// ---------------------------------------------------------------- 5. Backup

test.describe("backup and import", () => {
  async function seedLibrary(page) {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Alpha study", year: 2019, tags: "methods", doi: "10.1234/alpha" });
    await addArticle(page, { authors: "B, B.", title: "Beta study", year: 2020, tags: "methods, coastal" });
    await page.locator("#themes-view-button").click();
    const notes = page
      .locator(".theme-card", { has: page.locator(".theme-card-title", { hasText: "methods" }) })
      .locator("textarea");
    await notes.fill("Methods notes");
    await page.locator("#themes-view .view-title").click();
    await expect(page.locator(".theme-save-status.saved")).toHaveCount(1);
    await page.locator("#list-view-button").click();
  }

  async function exportBackup(page) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-backup-button").click()]);
    return { download, text: await readDownload(download) };
  }

  async function importFile(page, contents, name = "backup.json") {
    await page.locator("#import-backup-input").setInputFiles({
      name,
      mimeType: "application/json",
      buffer: Buffer.from(typeof contents === "string" ? contents : JSON.stringify(contents)),
    });
  }

  // Imports, confirms, and returns the text of the summary dialog.
  // The summary opens in the same box the moment the question closes, so wait
  // for its title instead of waiting for the box to be hidden in between.
  async function importAndSummarize(page, contents) {
    const box = page.locator("#confirm-dialog");
    await importFile(page, contents);
    await expect(box).toContainText("Import this backup?");
    await page.locator("#confirm-ok-button").click();
    await expect(box).toContainText("Import finished");
    return answerConfirm(page, "ok");
  }

  async function deleteArticleByTitle(page, title) {
    await page.locator("#article-list .article-item", { hasText: title }).click();
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await page.locator("#delete-button").click();
    await page.locator("#delete-button").click();
    await expect(page.locator("#article-dialog")).toBeHidden();
  }

  test("exports articles, themes, search log and a version/date stamp", async ({ page }) => {
    await seedLibrary(page);
    const { download, text } = await exportBackup(page);
    expect(download.suggestedFilename()).toMatch(/^literature-review-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const backup = JSON.parse(text);
    expect(backup).toMatchObject({ app: "literature-review-tool", formatVersion: 2, toolVersion: "Version 2, revised design" });
    expect(new Date(backup.exportedAt).toString()).not.toBe("Invalid Date");
    expect(backup.articles.map((article) => article.title).sort()).toEqual(["Alpha study", "Beta study"]);
    expect(backup.themes).toHaveLength(1);
    expect(backup.themes[0]).toMatchObject({ tag: "methods", notes: "Methods notes" });
    expect(Array.isArray(backup.searchLog)).toBe(true);
    expect(backup).toHaveProperty("criteria");
  });

  test("importing the same file again adds nothing and skips the duplicates", async ({ page }) => {
    await seedLibrary(page);
    const { text } = await exportBackup(page);
    const summary = await importAndSummarize(page, text);
    expect(summary).toContain("Articles added: 0");
    expect(summary).toContain("Articles skipped as duplicates: 2");
    expect(summary).toContain("Theme notes added: 0");
    expect(summary).toContain("Theme notes skipped");
    await expect(page.locator("#result-count")).toHaveText("2 articles");
  });

  test("brings back a deleted article but never deletes or overwrites anything", async ({ page }) => {
    await seedLibrary(page);
    const { text } = await exportBackup(page);

    await deleteArticleByTitle(page, "Beta study");
    await expect(page.locator("#result-count")).toHaveText("1 article");
    await page.locator("#article-list .article-item", { hasText: "Alpha study" }).click();
    await page.locator("#detail-pane button", { hasText: "Edit" }).click();
    await page.locator("#field-keyFindings").fill("Findings I wrote after the backup");
    await page.locator("#save-button").click();

    const summary = await importAndSummarize(page, text);
    expect(summary).toContain("Articles added: 1");
    expect(summary).toContain("Articles skipped as duplicates: 1");
    await expect(page.locator("#result-count")).toHaveText("2 articles");
    await page.locator("#article-list .article-item", { hasText: "Alpha study" }).click();
    await expect(page.locator("#detail-pane")).toContainText("Findings I wrote after the backup");
  });

  test("cancelling the import changes nothing", async ({ page }) => {
    await seedLibrary(page);
    const { text } = await exportBackup(page);
    await deleteArticleByTitle(page, "Beta study");
    await importFile(page, text);
    const question = await answerConfirm(page, "cancel");
    expect(question).toContain("2 article(s)");
    await expect(page.locator("#result-count")).toHaveText("1 article");
  });

  test("restores everything into a different, empty account", async ({ page }) => {
    await seedLibrary(page);
    const { text } = await exportBackup(page);
    await page.locator("#sign-out-button").click();
    await signIn(page, "second");
    await expect(page.locator("#result-count")).toHaveText("No articles yet");

    const summary = await importAndSummarize(page, text);
    expect(summary).toContain("Articles added: 2");
    expect(summary).toContain("Theme notes added: 1");
    await expect(page.locator("#result-count")).toHaveText("2 articles");
    await page.locator("#themes-view-button").click();
    await expect(page.locator(".theme-card textarea").first()).toBeVisible();
    const allNotes = await page.locator(".theme-card textarea").evaluateAll((boxes) => boxes.map((box) => box.value));
    expect(allNotes).toContain("Methods notes");

    // Importing again keeps the notes it already has.
    const again = await importAndSummarize(page, text);
    expect(again).toContain("Articles added: 0");
    expect(again).toContain("Theme notes skipped");
  });

  test("skips duplicates by DOI or by title and year, including inside one file", async ({ page }) => {
    await signIn(page);
    await addArticle(page, { authors: "A, A.", title: "Existing article", year: 2019, doi: "10.1234/existing" });
    const file = {
      app: "literature-review-tool",
      articles: [
        { title: "Different title, same DOI", authors: "X, X.", doi: "https://doi.org/10.1234/EXISTING" },
        { title: "existing ARTICLE!", authors: "X, X.", year: 2019 },
        { title: "Existing article", authors: "X, X.", year: 2005 }, // same title, different year: kept
        { title: "Brand new", authors: "X, X.", year: 2021 },
        { title: "Brand new", authors: "X, X.", year: 2021 }, // repeated inside the file
      ],
    };
    const summary = await importAndSummarize(page, file);
    expect(summary).toContain("Articles added: 2");
    expect(summary).toContain("Articles skipped as duplicates: 3");
  });

  test("rejects files that are not backups, with a clear message", async ({ page }) => {
    await signIn(page);
    const cases = [
      ["this is not json", "isn't valid JSON"],
      ["[1, 2, 3]", "expected an object"],
      [{ app: "something-else", articles: [] }, "wasn't made by this tool"],
      [{ app: "literature-review-tool" }, "no 'articles' list"],
      [{ app: "literature-review-tool", articles: [], themes: "nope" }, "'themes' isn't a list"],
    ];
    for (const [contents, expectedMessage] of cases) {
      await importFile(page, contents);
      const message = await answerConfirm(page, "ok");
      expect(message).toContain("Couldn't import that file");
      expect(message).toContain(expectedMessage);
    }
    await expect(page.locator("#result-count")).toHaveText("No articles yet");
  });

  test("treats the file as untrusted: cleans values, drops junk, never runs markup", async ({ page }) => {
    await signIn(page);
    const file = {
      app: "literature-review-tool",
      articles: [
        {
          id: "../../evil/path",
          title: "<img src=x onerror=window.__pwned=true>",
          authors: "Hacker, H.",
          year: "2020",
          tags: "x, y",
          priority: 99,
          readingStatus: "Bogus",
          reread: "yes",
          url: "javascript:alert(1)",
          dateAccessed: "not a date",
          notAField: "ignored",
        },
        "just a string",
        { authors: "No title, N." },
        null,
      ],
      themes: [{ tag: "a/b/c", notes: "Notes for a slashed tag" }, { tag: "empty", notes: "   " }, "junk"],
    };
    const summary = await importAndSummarize(page, JSON.stringify(file));
    expect(summary).toContain("Articles added: 1");
    expect(summary).toContain("no title or were unreadable: 3");
    expect(summary).toContain("Theme notes added: 1");

    await expect(detailTitle(page)).toHaveText("<img src=x onerror=window.__pwned=true>");
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    await expect(page.locator("#detail-pane img")).toHaveCount(0);
    await expect(page.locator("#detail-pane .status-chip").first()).toHaveText("To read");
    await expect(page.locator("#detail-pane a[href^='javascript']")).toHaveCount(0);

    const stored = await page.evaluate(() => ({
      articles: JSON.parse(localStorage.getItem("litreview.previewArticles.preview-tester@litreview.local")),
      themes: JSON.parse(localStorage.getItem("litreview.previewThemes.preview-tester@litreview.local")),
    }));
    expect(stored.articles).toHaveLength(1);
    expect(stored.articles[0]).toMatchObject({
      year: 2020, tags: ["x", "y"], priority: "", readingStatus: "To read", reread: false, dateAccessed: "",
    });
    expect(stored.articles[0]).not.toHaveProperty("notAField");
    expect(stored.articles[0].id).not.toContain("/");
    expect(stored.themes).toHaveLength(1);
    expect(stored.themes[0].id).toMatch(/^a-b-c-[a-z0-9]+$/);
  });
});
