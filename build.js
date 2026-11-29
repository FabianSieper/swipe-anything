// Builds the final single-file app:
// takes template.html and replaces the markers
// with the tested core logic (logic.js) and the UI logic (app.js).
const fs = require("fs");
const path = require("path");

const root = __dirname;
const logic = fs.readFileSync(path.join(root, "logic.js"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const template = fs.readFileSync(path.join(root, "template.html"), "utf8");

for (const marker of ["/*__LOGIC__*/", "/*__APP__*/"]) {
  if (!template.includes(marker)) {
    console.error("Error: marker " + marker + " missing in template.html");
    process.exit(1);
  }
}

const html = template.replace("/*__LOGIC__*/", () => logic).replace("/*__APP__*/", () => app);

const dist = path.join(root, "dist");
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, "mtg-tinder.html");
fs.writeFileSync(out, html);
console.log("Built:", out, "–", (html.length / 1024).toFixed(1), "KB");
