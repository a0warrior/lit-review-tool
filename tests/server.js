// server.js
//
// A tiny static file server for the tests (no packages needed).
// Serves the repository root, so the app is at http://localhost:8765/v2/
// Browsers refuse to load ES modules from file:// so a server is required.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 8765);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const server = http.createServer((request, response) => {
  const urlPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  let filePath = path.join(ROOT, urlPath);

  // Stay inside the repository folder.
  if (!filePath.startsWith(ROOT)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath)) {
    response.writeHead(404).end("Not found");
    return;
  }

  const type = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
  response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(filePath).pipe(response);
});

server.listen(PORT, () => console.log(`Serving ${ROOT} at http://localhost:${PORT}/`));
