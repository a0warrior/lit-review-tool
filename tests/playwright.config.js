// playwright.config.js
//
// Runs the tests against v2 in preview mode (localStorage backend).
// Usage:  cd tests && npm install && npx playwright install chromium && npx playwright test
//
// If you already have a Chromium that Playwright can drive but it isn't the exact
// build this Playwright version wants, point at it instead of downloading another:
//   PLAYWRIGHT_CHROMIUM_PATH="C:/path/to/chrome.exe" npx playwright test

const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.js/,
  timeout: 30000,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: "http://localhost:8765",
    viewport: { width: 1280, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command: "node server.js",
    url: "http://localhost:8765/v2/index.html",
    reuseExistingServer: true,
    timeout: 15000,
  },
});
