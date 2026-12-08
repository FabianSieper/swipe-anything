/* Static file server for the swipe-anything app (R5: purely static).
 *
 * The app is browser-only — all user data lives in the browser's
 * IndexedDB, and the app makes no external requests of its own (R7:
 * the Scryfall lookup is gone). This server does one job: serve the
 * built Angular app from dist/ and nothing else. No API, no data files,
 * no writes.
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname, resolve, sep } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");

const PORT = Number(process.env.PORT || 4173);

function contentType(filePath) {
  switch (extname(filePath)) {
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".html":
      return "text/html; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".md":
      return "text/markdown; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".ico":
      return "image/x-icon";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      try {
        const body = await readFile(join(dist, "index.html"), "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(body);
      } catch {
        res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
        return res.end("<h1>swipe-anything</h1><p>No build found — run <code>npm run build</code> first.</p>");
      }
    }

    // Static assets from dist/ (the built Angular app: main.js, styles.css,
    // agent.md, …). GET-only, like before: the healthcheck (and the app)
    // only ever GET.
    if (req.method === "GET") {
      let decoded = path;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        /* keep the raw path — it will simply 404 */
      }
      const safePath = normalize(decoded).replace(/^([/\\])+/, "");
      const filePath = resolve(dist, safePath);
      // Strict containment: the resolved path must be dist/ itself or below.
      if (filePath.startsWith(dist + sep)) {
        try {
          const content = await readFile(filePath);
          res.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-cache" });
          return res.end(content);
        } catch {
          /* not a file — fall through to 404 */
        }
      }
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (error) {
    console.error("Server error:", error);
    // A handler may fail AFTER writeHead already went out — a second
    // writeHead here would throw ERR_HTTP_HEADERS_SENT unhandled and kill
    // the whole process. Never double-send; close the response instead.
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal server error");
    } else {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`swipe-anything (static) running: http://localhost:${PORT}`);
});
