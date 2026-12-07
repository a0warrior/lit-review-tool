// helpers.js
//
// Small helpers shared by the spec files.

const { expect } = require("@playwright/test");

const APP_URL = "/v2/index.html";

async function openApp(page) {
  await page.goto(APP_URL);
}

// Signs in with a preview-mode account (any username works).
async function signIn(page, username = "tester") {
  await openApp(page);
  await page.locator("#username").fill(username);
  await page.locator("#password").fill("password1");
  await page.locator("#sign-in-button").click();
  await expect(page.locator("#app-section")).toBeVisible();
}

// Fills the add/edit form from { fieldKey: value } without saving.
// Works out the kind of control from the element itself.
async function fillArticleForm(page, fields) {
  for (const [key, value] of Object.entries(fields)) {
    const control = page.locator(`#field-${key}`);
    const tag = await control.evaluate((element) => element.tagName.toLowerCase());
    const type = await control.evaluate((element) => element.type);
    if (type === "checkbox") {
      await control.setChecked(Boolean(value));
    } else if (tag === "select") {
      await control.selectOption(String(value));
    } else {
      await control.fill(String(value));
    }
  }
}

async function addArticle(page, fields) {
  await page.locator("#add-button").click();
  await expect(page.locator("#article-dialog")).toBeVisible();
  await fillArticleForm(page, fields);
  await page.locator("#save-button").click();
  await expect(page.locator("#article-dialog")).toBeHidden();
}

// Writes articles straight into the preview backend's storage, the way v1 left them.
async function seedArticles(page, username, articles) {
  const uid = `preview-${username}@litreview.local`;
  await page.evaluate(
    ([key, list]) => localStorage.setItem(key, JSON.stringify(list)),
    [`litreview.previewArticles.${uid}`, articles]
  );
}

// Answers Crossref lookups. Returns { requests: [urls] } so a test can check what was asked.
async function mockCrossref(page, { status = 200, work, delayMs = 0 } = {}) {
  const log = { requests: [] };
  await page.route("https://api.crossref.org/works/**", async (route) => {
    log.requests.push(route.request().url());
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({
      status,
      contentType: "application/json",
      // The real API sends this header; without it the browser blocks the answer.
      headers: { "access-control-allow-origin": "*" },
      body: status === 200 ? JSON.stringify({ status: "ok", "message-type": "work", message: work }) : "Resource not found.",
    });
  });
  return log;
}

// A Crossref answer with the awkward parts real ones have: HTML in the title,
// a hyphenated given name, and an organization author.
const SAMPLE_CROSSREF_WORK = {
  DOI: "10.1234/example.2020.001",
  type: "journal-article",
  title: ["Fieldwork &amp; <i>Method</i> in Coastal Ecology"],
  "container-title": ["Journal of Coastal Research"],
  author: [
    { given: "Ada", family: "Lovelace", sequence: "first" },
    { given: "Jean-Paul", family: "Sartre", sequence: "additional" },
    { name: "Coastal Survey Group", sequence: "additional" },
  ],
  issued: { "date-parts": [[2020, 5, 1]] },
  publisher: "Example Press",
};

// What a version 1 article looks like in storage: none of the version 2 fields.
function makeV1Article(overrides = {}) {
  return {
    id: "v1-article-1",
    authors: "Smith, J., Jones, K.",
    year: 2018,
    title: "An Older Article From Version One",
    publication: "Journal of Old Things",
    publicationType: "Journal article",
    url: "https://example.org/old",
    dateAccessed: "2024-02-01",
    topic: "Legacy data",
    methodology: "Survey",
    sampleSize: "n = 40",
    keyFindings: "It still opens.",
    tags: ["legacy"],
    priority: 3,
    reread: true,
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

// Reads a Playwright download into a string.
async function readDownload(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

// Today as the app writes it ("2026-12-07", local calendar day).
function todayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// Presses a button in the app's confirm box and returns the text it was showing.
// button is "ok" (the confirm button) or "cancel".
async function answerConfirm(page, button) {
  const dialog = page.locator("#confirm-dialog");
  await expect(dialog).toBeVisible();
  const text = await dialog.innerText();
  await page.locator(button === "cancel" ? "#confirm-cancel-button" : "#confirm-ok-button").click();
  await expect(dialog).toBeHidden();
  return text;
}

module.exports = {
  readDownload,
  todayIsoDate,
  answerConfirm,
  openApp,
  signIn,
  fillArticleForm,
  addArticle,
  seedArticles,
  mockCrossref,
  SAMPLE_CROSSREF_WORK,
  makeV1Article,
};
