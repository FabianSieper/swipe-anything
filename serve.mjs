/* Lokaler Server für die MTG-Tinder-App.
 * Serviert dist/mtg-tinder.html und persistiert den Zustand in einer Datei
 * neben der HTML-Datei (dist/mtg-tinder-state.json).
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const statePath = join(dist, "mtg-tinder-state.json");
const suggestionsPath = join(dist, "suggestions.json");
const deckPath = join(root, "data", "deck-list.json");
const seedPath = join(root, "data", "suggested-list.json");

const PORT = Number(process.env.PORT || 4173);

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function html(res, body) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(body);
}

async function readJson(path, fallback) {
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      const body = await readFile(join(dist, "mtg-tinder.html"), "utf8");
      return html(res, body);
    }

    if (req.method === "GET" && path === "/suggestions.json") {
      return json(res, 200, await readJson(suggestionsPath, { version: 1, cards: [] }));
    }

    if (req.method === "GET" && path === "/deck-list.json") {
      const deck = await readJson(deckPath, null);
      if (deck === null) return json(res, 404, { error: "deck-list.json fehlt — bitte data/deck-list.json bereitstellen (siehe README)" });
      return json(res, 200, deck);
    }

    if (req.method === "GET" && path === "/seed-list.json") {
      const seed = await readJson(seedPath, null);
      if (seed === null) return json(res, 404, { error: "suggested-list.json fehlt — bitte data/suggested-list.json bereitstellen (siehe README)" });
      return json(res, 200, seed);
    }

    if (req.method === "GET" && path === "/state") {
      const state = await readJson(statePath, null);
      if (state === null) {
        return json(res, 404, { error: "no state yet" });
      }
      return json(res, 200, state);
    }

    if (req.method === "POST" && path === "/suggestions") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let suggestions;
      try {
        suggestions = JSON.parse(body);
      } catch {
        return json(res, 400, { error: "invalid JSON" });
      }
      if (!suggestions || !Array.isArray(suggestions.cards)) {
        return json(res, 400, { error: "suggestions.cards must be an array" });
      }
      await mkdir(dist, { recursive: true });
      await writeFile(suggestionsPath, JSON.stringify({
        version: suggestions.version || 1,
        source: suggestions.source || "",
        generatedAt: suggestions.generatedAt || new Date().toISOString(),
        cards: suggestions.cards,
      }, null, 2));
      return json(res, 200, { ok: true, cards: suggestions.cards.length });
    }

    if (req.method === "POST" && path === "/state") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let state;
      try {
        state = JSON.parse(body);
      } catch {
        return json(res, 400, { error: "invalid JSON" });
      }
      if (!state || !Array.isArray(state.suggested) || !Array.isArray(state.liked)) {
        return json(res, 400, { error: "state must have suggested[] and liked[]" });
      }
      await mkdir(dist, { recursive: true });
      await writeFile(statePath, JSON.stringify({ version: state.version || 1, suggested: state.suggested, liked: state.liked }, null, 2));
      return json(res, 200, { ok: true, suggested: state.suggested.length, liked: state.liked.length });
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (error) {
    console.error("Server error:", error);
    json(res, 500, { error: String(error && error.message || error) });
  }
});

server.listen(PORT, () => {
  console.log(`MTG Tinder läuft: http://localhost:${PORT}`);
  console.log(`Zustandsdatei: ${statePath}`);
});
