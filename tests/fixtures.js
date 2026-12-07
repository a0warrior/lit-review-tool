// fixtures.js
//
// Shared setup for every test.
//
//  * Preview mode: v2/firebase-config.js holds real Firebase settings, so the
//    app would talk to Firebase. The test swaps it (in the browser only, the
//    file on disk is untouched) for a config that is "not set up", which makes
//    the app use its localStorage backend.
//  * No real network: fonts are blocked, and Crossref is blocked unless a test
//    mocks it.
//  * Any uncaught page error fails the test.

const base = require("@playwright/test");

const PREVIEW_CONFIG = `
export const firebaseConfig = { apiKey: "PASTE_API_KEY", authDomain: "", projectId: "PASTE_PROJECT_ID", appId: "" };
export const LOGIN_EMAIL_DOMAIN = "litreview.local";
export const DEMO_USERNAME = "demo";
export const DEMO_PASSWORD = "ThePassword1!";
export function isFirebaseConfigured() { return false; }
`;

const test = base.test.extend({
  page: async ({ page }, use) => {
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.route("**/v2/firebase-config.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: PREVIEW_CONFIG })
    );
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    await page.route("https://api.crossref.org/**", (route) => route.abort("internetdisconnected"));

    await use(page);

    base.expect(pageErrors, "uncaught errors in the page").toEqual([]);
  },
});

module.exports = { test, expect: base.expect };
