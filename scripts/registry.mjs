// Writes the shadcn registry: node scripts/registry.mjs --out public/r
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const out = join(root, i > 0 ? process.argv[i + 1] : 'public/r');
mkdirSync(out, { recursive: true });

const files = [
  ['src/core.ts', 'components/soft-trash/core.ts', 'registry:lib'],
  ['src/react.tsx', 'components/soft-trash/soft-trash.tsx', 'registry:component'],
  ['src/soft-trash.css', 'components/soft-trash/soft-trash.css', 'registry:file'],
];
const item = {
  $schema: 'https://ui.shadcn.com/schema/registry-item.json',
  name: 'soft-trash',
  type: 'registry:component',
  title: 'Soft trash',
  description:
    'A trash pill with a real membrane. Drag a file in and it swallows it whole; undo spits it back out. Spring-point soft body drawn as one SVG path. https://soft-trash.vercel.app',
  dependencies: [],
  files: files.map(([path, target, type]) => ({ path, type, target, content: readFileSync(join(root, path), 'utf8') })),
};
writeFileSync(join(out, 'soft-trash.json'), JSON.stringify(item, null, 2) + '\n');
writeFileSync(
  join(out, 'registry.json'),
  JSON.stringify(
    {
      $schema: 'https://ui.shadcn.com/schema/registry.json',
      name: 'soft-trash',
      homepage: 'https://soft-trash.vercel.app',
      items: [{ ...item, files: item.files.map(({ content, ...f }) => f) }],
    },
    null,
    2,
  ) + '\n',
);
console.log('registry written to', out);
