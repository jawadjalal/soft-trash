// Film on a stepped clock: node scripts/film.mjs [url] [outDir]
// Locked camera: a 462x260 CSS crop around the pill, screenshotted at deviceScaleFactor 4.15
// = 1920x1080 per frame. Sharp at any zoom (no screencast, which is CSS px).
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5180/?rec=1&film=1';
const out = process.argv[3] ?? 'out/film';
const FPS = 30;
const CH = 150;
const DSF = 1080 / CH;
const CW = 1920 / DSF;
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map(Number)) : null; // stills mode
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: DSF });
page.on('pageerror', (e) => console.error('pageerror:', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => window.__step(500));

const box = async (sel, i = 0) => page.locator(sel).nth(i).boundingBox();
const center = (b, dx = 0, dy = 0) => ({ x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy });
const bin = center(await box('.bin'));
const clip = { x: bin.x - CW / 2, y: bin.y - 98, width: CW, height: CH };
await page.evaluate(({ c }) => {
  const s = document.body.style;
  s.setProperty('--cx', `${c.x + c.width / 2}px`);
  s.setProperty('--cy', `${c.y + c.height / 2}px`);
  s.setProperty('--cw', `${c.width}px`);
  s.setProperty('--ch', `${c.height}px`);
}, { c: clip });

let f = 0;
let rec = false; // pre-roll frames run the clock but are not saved
let mouse = { x: clip.x + CW - 40, y: clip.y + CH - 30 };
const frame = async () => {
  await page.evaluate((ms) => window.__step(ms), 1000 / FPS);
  if (!rec) return;
  if (!only || only.has(f)) await page.screenshot({ path: `${out}/${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 94, clip });
  f++;
};
const hold = async (s) => { for (let i = 0, n = Math.round(s * FPS); i < n; i++) await frame(); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
// Move the real mouse along an eased path with a sideways arc; one frame per step.
const move = async (x, y, s, { arc = 0, fn = ease } = {}) => {
  const x0 = mouse.x, y0 = mouse.y, n = Math.max(1, Math.round(s * FPS));
  const len = Math.hypot(x - x0, y - y0) || 1;
  const nx = -(y - y0) / len, ny = (x - x0) / len;
  for (let i = 1; i <= n; i++) {
    const t = fn(i / n), b = Math.sin(t * Math.PI) * arc;
    mouse = { x: x0 + (x - x0) * t + nx * b, y: y0 + (y - y0) * t + ny * b };
    await page.mouse.move(mouse.x, mouse.y);
    await frame();
  }
};
const cards = [await box('.card', 0), await box('.card', 1), await box('.card', 2)];

// Beat 1, frame 0: already holding trash.ts on its way down. Swallowed by about 1.3 s.
const c3 = center(cards[2], 0, 44);
mouse = { ...c3 };
await page.mouse.move(c3.x, c3.y);
await page.mouse.down();
await page.mouse.move(c3.x - 5, c3.y + 6); // past the drag threshold
// Pre-roll (not saved): carry the card down onto the right side of the pill and let go.
await move(bin.x + 58, bin.y - 10, 0.55, { arc: -16, fn: easeOut });
await page.mouse.up();
await hold(0.25);
rec = true; // frame 0: the swallow is already happening
await hold(1.45); // slides in, digests, Deleted · Undo
const undoAt = center(await box('.bin .st-undo'));
await move(undoAt.x, undoAt.y, 0.5, { arc: 14, fn: easeOut });
await hold(0.2);
await page.mouse.down(); await frame(); await page.mouse.up();
await hold(0.6); // spit-out and wobble
rec = false; // cut: skip the idle pill while the card settles home
await hold(1.1);

// Beat 2: notes.md goes in, then gets pulled back out mid-swallow.
const c1 = center(cards[0], 0, 46);
await move(c1.x, c1.y, 0.55, { arc: 24 });
await page.mouse.down(); await frame();
rec = true;
await move(bin.x - 12, bin.y - 4, 0.7, { arc: 30 });
await page.mouse.up();
// Chase the card for a few frames (it is still sliding), then grab it.
let grab = mouse;
for (let i = 0; i < 4; i++) {
  grab = center(await page.locator('.bin .st-card').boundingBox());
  const t = (i + 1) / 4;
  mouse = { x: mouse.x + (grab.x - mouse.x) * t, y: mouse.y + (grab.y - mouse.y) * t };
  await page.mouse.move(mouse.x, mouse.y);
  await frame();
}
grab = center(await page.locator('.bin .st-card').boundingBox());
mouse = grab;
await page.mouse.move(grab.x, grab.y);
await page.mouse.down(); await frame();
await move(grab.x - 50, grab.y - 200, 1.0, { arc: 18 });
await hold(0.15);
await page.mouse.up();
await hold(0.45); // the neck snaps back
rec = false; // cut
await hold(0.65);

// Beat 3: old-logo.svg, a slow approach so the pill reaches for it, then in. Cmd+Z brings it back.
const c2 = center(cards[1], 0, 46);
await move(c2.x, c2.y, 0.5, { arc: -20 });
await page.mouse.down(); await frame();
rec = true;
await move(bin.x + 34, bin.y - 64, 0.6, { arc: 24 });
await move(bin.x + 4, bin.y - 22, 0.7, { fn: easeOut });
await hold(0.2);
await page.mouse.up();
await hold(1.3);
await move(bin.x + 100, bin.y + 34, 0.45, { fn: easeOut });
await page.evaluate(() => document.getElementById('keycap')?.classList.add('on'));
await hold(0.25);
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta');
await hold(0.8);
await page.evaluate(() => document.getElementById('keycap')?.classList.remove('on'));
await hold(0.7);

// End card: the install command, held.
await page.evaluate(() => document.body.classList.add('end'));
await hold(3);

await browser.close();
console.error('frames', f, 'seconds', (f / FPS).toFixed(2));
