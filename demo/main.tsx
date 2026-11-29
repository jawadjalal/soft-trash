import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { SoftTrash, useSoftTrash, softClock } from '../src/index';
import './demo.css';

const params = new URLSearchParams(location.search);
const REC = params.has('rec');
const FILM = params.has('film') || REC;
const DARK = params.get('theme') === 'dark' || (!params.has('theme') && !REC && matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark', DARK);
const COPY = params.get('variant') === 'copy';
const ICON_COPY = `<svg class="st-icon" viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 4.6V4.4c0-.8-.6-1.4-1.4-1.4H4.4C3.6 3 3 3.6 3 4.4v7.2c0 .8.6 1.4 1.4 1.4h.2"/></svg>`;
if (REC) {
  softClock.manual = true;
  (window as unknown as { __step: (ms: number) => void }).__step = (ms: number) => softClock.step(ms);
}

interface FileDef { id: string; name: string; body: ReactNode }

const FILES: FileDef[] = [
  {
    id: 'notes',
    name: 'notes.md',
    body: (
      <div className="doc">
        <b>Friday</b>
        <p className="done"><i aria-hidden="true" />Ship the trash</p>
        <p><i aria-hidden="true" />Film it at 2x</p>
        <p className="dim"><i aria-hidden="true" />Sleep</p>
      </div>
    ),
  },
  {
    id: 'logo',
    name: 'old-logo.svg',
    body: (
      <div className="logo">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="20" />
          <path d="M21 13v17.5c0 3.2 1.8 4.9 4.8 4.9 1.3 0 2.5-.3 3.4-.8M15.8 20.2h13.4" />
        </svg>
        <span>trashly<sup>®</sup></span>
        <small>est. 2019</small>
      </div>
    ),
  },
  {
    id: 'code',
    name: 'trash.ts',
    body: (
      <pre className="code">
        <span className="k">const</span> bin ={'\n'}  <span className="f">useSoftTrash</span>(){'\n\n'}bin.<span className="f">undo</span>(){'\n'}<span className="c">// phew</span>
      </pre>
    ),
  },
];

function Cursor() {
  return (
    <div className="cursor" id="cursor" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M5.2 2.8l13.3 12.6-6.1.4-3.6 5.6L5.2 2.8z" />
      </svg>
    </div>
  );
}

function App() {
  const [gone, setGone] = useState<string[]>([]);
  const trash = useSoftTrash(COPY ? { label: 'Copy', armedLabel: 'Release to copy', deletedLabel: 'Copied', undoLabel: '', icon: ICON_COPY } : {
    onCommit: (it) => setGone((g) => [...g, it.id]),
  });
  const files = COPY ? [] : FILES.filter((f) => !gone.includes(f.id));
  return (
    <main className={FILM ? 'stage film' : 'stage'}>
      {!FILM && (
        <header className="top">
          <h1>Soft trash</h1>
          <p>Drag a file into the pill. It swallows it whole. Undo spits it back out.</p>
        </header>
      )}
      <section className="desk" aria-label="Files">
        {files.map((f) => (
          <figure className="file" key={f.id}>
            <div className="card" ref={trash.item(f.id, f.name)} aria-label={f.name} role="img">
              {f.body}
            </div>
            <figcaption>{f.name}</figcaption>
          </figure>
        ))}
        {COPY && (
          <pre className="block">
            <span className="c"># install</span>{'\n'}
            <span ref={trash.item('cmd', 'install command')} className="chip">npx shadcn add soft-trash</span>
          </pre>
        )}
        {!COPY && files.length === 0 && (
          <button className="reset" onClick={() => setGone([])}>bring them back</button>
        )}
      </section>
      <SoftTrash trash={trash} className="bin" />
      {!FILM && (
        <footer className="foot">
          <code>npx shadcn add https://soft-trash.vercel.app/r/soft-trash.json</code>
          <nav>
            <a href="https://github.com/jawadjalal/soft-trash">GitHub</a>
            <span>Delete key on a focused file. Cmd+Z to undo.</span>
          </nav>
        </footer>
      )}
      {REC && <Cursor />}
      {REC && (
        <div className="endcard" aria-hidden="true">
          <code>
            <span>npx shadcn add https://</span>
            <b>soft-trash.vercel.app</b>
            <span>/r/soft-trash.json</span>
          </code>
        </div>
      )}
      {REC && <div className="keycap" id="keycap" aria-hidden="true">⌘Z</div>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (REC) {
  const c = () => document.getElementById('cursor');
  window.addEventListener('pointermove', (e) => {
    const el = c();
    if (el) el.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  }, true);
  window.addEventListener('pointerdown', () => c()?.classList.add('down'), true);
  window.addEventListener('pointerup', () => c()?.classList.remove('down'), true);
}
