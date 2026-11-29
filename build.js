// Baut die finale Single-File-App:
// nimmt template.html und ersetzt die Marker
// durch die getestete Kernlogik (logic.js) und die UI-Logik (app.js).
const fs = require("fs");
const path = require("path");

const root = __dirname;
const logic = fs.readFileSync(path.join(root, "logic.js"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const template = fs.readFileSync(path.join(root, "template.html"), "utf8");

for (const marker of ["/*__LOGIC__*/", "/*__APP__*/"]) {
  if (!template.includes(marker)) {
    console.error("Fehler: Marker " + marker + " fehlt in template.html");
    process.exit(1);
  }
}

const html = template.replace("/*__LOGIC__*/", () => logic).replace("/*__APP__*/", () => app);

const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, "mtg-tinder.html");
fs.writeFileSync(out, html);
console.log("Gebaut:", out, "–", (html.length / 1024).toFixed(1), "KB");
