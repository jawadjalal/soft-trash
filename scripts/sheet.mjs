// Contact sheet: node scripts/sheet.mjs <framesDir> <out.jpg> [cols] [everyN]
import { chromium } from '@playwright/test';
import { readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2]);
const out = process.argv[3];
const cols = Number(process.argv[4] ?? 4);
const every = Number(process.argv[5] ?? 1);
const fps = 30;
const files = readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().filter((_, i) => i % every === 0);
const html = `<html><body style="margin:0;background:#fff;font:12px ui-monospace,monospace">
<div style="display:grid;grid-template-columns:repeat(${cols},400px);gap:6px;padding:6px">
${files.map((f) => `<div><div>${f} · ${(parseInt(f, 10) / fps).toFixed(2)}s</div><img src="file://${dir}/${f}" style="width:400px;height:225px;display:block"></div>`).join('')}
</div></body></html>`;
writeFileSync(`${dir}/../sheet.html`, html);
const b = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: cols * 406 + 6, height: 400 } });
await p.goto(`file://${dir}/../sheet.html`);
await p.waitForLoadState('load');
await p.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 82 });
await b.close();
console.error('sheet', files.length);
