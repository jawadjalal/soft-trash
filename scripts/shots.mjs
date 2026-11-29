// Stills on a stepped clock: node scripts/shots.mjs [url] [outDir]
// Drives the real pointer path with Playwright's mouse; the page runs ?rec=1 (manual clock).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5180/?rec=1';
const out = process.argv[3] ?? 'out/shots';
const variant = process.argv[4] ?? 'trash';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 900, height: 720 }, deviceScaleFactor: 2 });
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const F = 1000 / 60;
const step = (ms = F) => page.evaluate((m) => window.__step(m), ms);
const frames = async (n) => { for (let i = 0; i < n; i++) await step(); };
await frames(30);

const desk = await page.locator('.desk').boundingBox();
const bin = await page.locator('.bin').boundingBox();
const clip = {
  x: Math.min(desk.x, bin.x) - 60,
  y: desk.y - 50,
  width: Math.max(desk.width, bin.width) + 120,
  height: bin.y + bin.height + 70 - (desk.y - 50),
};
let n = 0;
const shot = (name) => page.screenshot({ path: `${out}/${String(n++).padStart(3, '0')}-${name}.png`, clip });

await page.mouse.move(clip.x + clip.width - 40, clip.y + clip.height - 30);
await step();
await shot('rest');

const idx = variant === 'trash' ? 2 : 0;
const card = await page.locator(variant === 'copy' ? '.chip' : '.card').nth(idx).boundingBox();
const sx = card.x + card.width / 2, sy = card.y + card.height / 2;
const ex = bin.x + bin.width / 2 + 6, ey = bin.y + bin.height / 2 - 8;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Move onto the card, press, drag along an arc to the pill.
for (let i = 0; i <= 12; i++) {
  const t = ease(i / 12);
  await page.mouse.move(clip.x + clip.width - 40 + (sx - (clip.x + clip.width - 40)) * t, clip.y + clip.height - 30 + (sy - (clip.y + clip.height - 30)) * t);
  await step();
}
await page.mouse.down();
await frames(3);
const DR = 44;
for (let i = 1; i <= DR; i++) {
  const t = ease(i / DR);
  const x = sx + (ex - sx) * t + Math.sin(t * Math.PI) * -40;
  const y = sy + (ey - sy) * t;
  await page.mouse.move(x, y);
  await step();
  if (i >= DR - 14 && i % 2 === 0) await shot(`drag-${i}`);
}
await frames(6);
await shot('hover');
await page.mouse.up();
for (let i = 0; i < 70; i++) {
  await step();
  if (i < 50 && i % 2 === 0) await shot(`swallow-${i}`);
}
await frames(20);
await shot('deleted');
// Undo by clicking the pill.
await page.mouse.move(bin.x + bin.width / 2 + 40, bin.y + bin.height / 2);
await frames(4);
await page.mouse.down();
await step();
await page.mouse.up();
for (let i = 0; i < 80; i++) {
  await step();
  if (i < 60 && i % 2 === 0) await shot(`spit-${i}`);
}
await frames(40);
await shot('end');
await browser.close();
console.log('shots', n);
