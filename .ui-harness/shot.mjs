/* Screenshot harness: renders the app in system Chrome and captures states.
 * Usage: node .ui-harness/shot.mjs <out.png> [width] [height] [--mode=mtg|geschenke] [--wait=ms] [--tab=cards|commanders] [--panel=liked|suggested] [--empty]
 */
import { chromium } from "playwright-core";
import path from "node:path";
import fs from "node:fs";

const args = process.argv.slice(2);
const outArg = args.find((a) => !a.startsWith("--")) || "shot.png";
const get = (name, def) => {
  const a = args.find((x) => x.startsWith("--" + name + "="));
  return a ? a.split("=")[1] : def;
};
const width = parseInt(get("width", "1440"), 10);
const height = parseInt(get("height", "900"), 10);
const mode = get("mode", "mtg");
const wait = parseInt(get("wait", "1200"), 10);
const tab = get("tab", null);
const panel = get("panel", null);

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width, height } });
await page.goto("http://localhost:4173/", { waitUntil: "networkidle" });
await page.evaluate((m) => { try { localStorage.setItem("tinder-mode", m); } catch (e) {} }, mode);
await page.reload({ waitUntil: "networkidle" });
if (tab) await page.click(`.tab[data-tab="${tab}"]`);
if (panel === "liked") await page.click("#btn-matches");
if (panel === "suggested") await page.click("#btn-suggested");
await page.waitForTimeout(wait);
const out = path.resolve(".ui-harness", outArg);
fs.mkdirSync(path.dirname(out), { recursive: true });
await page.screenshot({ path: out });
await browser.close();
console.log("wrote " + out);
