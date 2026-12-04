import { chromium } from 'playwright-core';
const [,, width = '390', mode = 'mtg'] = process.argv;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: +width, height: 844 } });
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const info = await page.evaluate(() => {
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const out = { vw: innerWidth, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth };
  for (const sel of ['.topbar', '.logo', '.mode-switch', '.tabs', '.progress-wrap', '.topbar-actions', '.picker-btn', '#btn-suggested', '#btn-matches', '.stack', '.actions']) out[sel] = box(sel);
  return out;
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
