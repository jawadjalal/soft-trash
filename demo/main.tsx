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
    id: 'brief',
    name: 'brief.pdf',
    body: (
      <div className="file-doc">
        <i className="fold" aria-hidden="true" />
        <b>Q3 brief</b>
        <span className="ln" /><span className="ln" /><span className="ln short" />
        <span className="ln" /><span className="ln short" />
        <em className="tag pdf">PDF</em>
      </div>
    ),
  },
  {
    id: 'photo',
    name: 'photo.jpg',
    body: (
      <div className="file-img">
        <svg viewBox="0 0 112 104" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bcd0e4" /><stop offset="1" stopColor="#e9eff5" /></linearGradient>
            <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9fb4c9" /><stop offset="1" stopColor="#c7d5e2" /></linearGradient>
          </defs>
          <rect width="112" height="104" fill="url(#sky)" />
          <circle cx="78" cy="30" r="11" fill="#f6f8fb" />
          <path d="M0 70 L26 42 L44 58 L64 34 L92 62 L112 48 V104 H0Z" fill="#7d93aa" />
          <path d="M0 78 L30 60 L52 72 L80 56 L112 74 V104 H0Z" fill="#5f7690" />
          <rect y="84" width="112" height="20" fill="url(#lake)" />
        </svg>
        <span className="cap">photo.jpg<em className="tag jpg">JPG</em></span>
      </div>
    ),
  },
  {
    id: 'logo',
    name: 'logo.fig',
    body: (
      <div className="file-fig">
        <div className="canvas" aria-hidden="true">
          <span className="frame"><i className="dot" /><i className="bar" /><i className="bar short" /></span>
        </div>
        <span className="cap">logo.fig<em className="tag fig">FIG</em></span>
      </div>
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
  const trash = useSoftTrash(COPY ? { label: 'Copy', armedLabel: 'Drop to copy', deletedLabel: 'Copied', undoLabel: '', icon: ICON_COPY } : {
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
