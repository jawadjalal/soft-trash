// Side-by-side still: node scripts/compare.mjs <out.jpg> <cell spec JSON>
// cells: [{src, label}] laid out two per row at natural size.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const rows = JSON.parse(process.argv[3]);
const html = `<html><body style="margin:0;background:${process.env.BG || '#fff'};font:600 28px 'Helvetica Neue',sans-serif;color:#222">
${rows.map((r) => `<div style="display:flex">${r.map((c) => `<div style="position:relative"><img src="file://${c.src}" style="display:block"><div style="position:absolute;left:24px;top:18px">${c.label}</div></div>`).join('')}</div>`).join('')}
</body></html>`;
writeFileSync('/tmp/compare.html', html);
const b = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 800, height: 400 } });
await p.goto('file:///tmp/compare.html');
await p.waitForLoadState('load');
await p.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 90 });
await b.close();
console.error('compare written');
