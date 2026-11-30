// Film on a stepped clock: node scripts/film.mjs [url] [outDir]
// Locked camera: a 16:9 CSS crop around the pill, screenshotted at deviceScaleFactor 1080/CH
// = 1920x1080 per frame. Sharp at any zoom (no screencast, which is CSS px).
// Logs the membrane's largest lift (share of pill height) and width, to check the crop and the reach cap.
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5180/?rec=1&film=1';
const out = process.argv[3] ?? 'out/film';
const FPS = 30;
const CH = Number(process.env.CH ?? 174);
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
const clip = { x: bin.x - CW / 2, y: bin.y - CH * 0.6, width: CW, height: CH };
await page.evaluate(({ c }) => {
  const s = document.body.style;
  s.setProperty('--cx', `${c.x + c.width / 2}px`);
  s.setProperty('--cy', `${c.y + c.height / 2}px`);
  s.setProperty('--cw', `${c.width}px`);
  s.setProperty('--ch', `${c.height}px`);
}, { c: clip });

let f = 0;
let endCard = false;
let rec = false; // pre-roll frames run the clock but are not saved
const worst = { lift: 0, liftAt: -1, w: 0, wAt: -1 };
const measure = () => page.evaluate(() => {
  const host = document.querySelector('.bin');
  const path = host.querySelector('.st-shell');
  const h = host.getBoundingClientRect(), p = path.getBoundingClientRect();
  const sw = parseFloat(getComputedStyle(host).getPropertyValue('--st-shell')) || 2.7;
  return { lift: (h.top - (p.top - sw)) / h.height, w: p.width + 2 * sw };
});
let mouse = { x: clip.x + CW - 40, y: clip.y + CH - 30 };
const frame = async () => {
  await page.evaluate((ms) => window.__step(ms), 1000 / FPS);
  if (!rec) return;
  if (!only || only.has(f)) await page.screenshot({ path: `${out}/${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 94, clip });
  if (!endCard) {
    const m = await measure();
    if (m.lift > worst.lift) { worst.lift = m.lift; worst.liftAt = f; }
    if (m.w > worst.w) { worst.w = m.w; worst.wAt = f; }
  }
  f++;
};
const hold = async (s) => { for (let i = 0, n = Math.round(s * FPS); i < n; i++) await frame(); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
// Move the real mouse along an eased path with a sideways arc; one frame per step.
// `to` (optional) re-reads the target each frame, for a button that moves while the pill resizes.
const move = async (x, y, s, { arc = 0, fn = ease, to = null } = {}) => {
  const x0 = mouse.x, y0 = mouse.y, n = Math.max(1, Math.round(s * FPS));
  for (let i = 1; i <= n; i++) {
    if (to) ({ x, y } = await to());
    const len = Math.hypot(x - x0, y - y0) || 1;
    const nx = -(y - y0) / len, ny = (x - x0) / len;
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
await hold(0.32);
rec = true; // frame 0: the swallow is already happening
await hold(0.5); // slides in and digests; the cursor heads for Undo as Deleted · Undo appears
const undoTo = async () => center(await box('.bin .st-undo'));
await move(0, 0, 0.5, { arc: 10, fn: easeOut, to: undoTo });
await hold(0.08);
await page.mouse.down(); await frame(); await page.mouse.up();
await hold(0.45); // spit-out and wobble
await hold(0.5); // the rest state reads: a clean pill, "Drop to delete"
rec = false; // cut: skip the idle pill while the card settles home
await hold(0.6);

// Beat 2: notes.md goes in, then gets pulled back out mid-swallow.
const c1 = center(cards[0], 0, 46);
await move(c1.x, c1.y, 0.55, { arc: 24 });
await page.mouse.down(); await frame();
rec = true;
await move(bin.x - 12, bin.y - 4, 0.65, { arc: 30 });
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
await move(grab.x - 50, grab.y - 200, 0.6, { arc: 18 });
await page.mouse.up();
await hold(0.12); // the lip snaps back
rec = false; // cut
await hold(1.1);

// Beat 3: old-logo.svg, a slow approach so the pill reaches for it, then in. Cmd+Z brings it back.
const c2 = center(cards[1], 0, 46);
await move(c2.x, c2.y, 0.5, { arc: -20 });
await page.mouse.down(); await frame();
await move(bin.x + 30, bin.y - 56, 0.75, { arc: 24 });
rec = true; // cut in with the card already over the lip
await move(bin.x + 4, bin.y - 22, 0.5, { fn: easeOut });
await hold(0.15);
await page.mouse.up();
await hold(0.85);
await page.evaluate(() => document.getElementById('keycap')?.classList.add('on'));
await move(bin.x + CW * 0.36, bin.y + CH * 0.28, 0.25, { fn: easeOut });
await hold(0.1);
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta');
await hold(0.62); // the spit-out pops free of the lip
await page.evaluate(() => document.getElementById('keycap')?.classList.remove('on'));

// End card: the install command, held.
await page.evaluate(() => document.body.classList.add('end'));
endCard = true;
await hold(2.5);

await browser.close();
console.error('crop', CW.toFixed(1), 'x', CH, 'css px; max lift', worst.lift.toFixed(3), '@', worst.liftAt, '; max width', worst.w.toFixed(1), '@', worst.wAt);
console.error('frames', f, 'seconds', (f / FPS).toFixed(2));
