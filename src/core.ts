/*
 * Soft trash: a trash pill with a real membrane.
 *
 * The membrane is a ring of spring points. Every frame each point gets a target on the
 * outline of a smooth union of the pill (a stadium) and the card being dropped (a
 * rounded box). The points chase their targets on springs, so the outline lags, stretches,
 * necks and wobbles. It is drawn as one Catmull-Rom path: crisp edges, no blur filter.
 *
 * The card you drag is cloned and drawn between the membrane's back layer and its milky
 * front layer, so the part of the card inside the membrane reads as "inside".
 */

export interface SoftTrashOptions {
  /** Pill label at rest. */
  label?: string;
  /** SVG markup for the pill's icon. Defaults to a hand-drawn trash can with a lid that opens. */
  icon?: string;
  /** Label while a card hovers close enough to drop. */
  armedLabel?: string;
  /** Label while a card is being swallowed; the card's label follows it ("Deleting notes.md"). */
  deletingLabel?: string;
  /** Label after a card is swallowed. */
  deletedLabel?: string;
  /** The undo action. */
  undoLabel?: string;
  /** How long undo stays available, in ms. 0 keeps it until the next delete. */
  undoTimeout?: number;
  /** Cmd/Ctrl+Z undoes the last delete while it is available. */
  undoShortcut?: boolean;
  /** 'auto' follows prefers-reduced-motion. */
  reducedMotion?: boolean | 'auto';
  /** A card went into the trash. Undo is still possible. */
  onDelete?: (item: TrashItem) => void;
  /** Undo brought a card back. */
  onRestore?: (item: TrashItem) => void;
  /** The undo window closed (or another card was deleted). Remove the item for good. */
  onCommit?: (item: TrashItem) => void;
  /** Phase changes, for apps that mirror state. */
  onPhase?: (phase: TrashPhase) => void;
}

export interface TrashItemOptions {
  /** Your id for the item, handed back in callbacks. */
  id: string;
  /** Read out to screen readers: "notes.md moved to trash". */
  label?: string;
}

export interface TrashItem {
  id: string;
  label: string;
  el: HTMLElement;
}

export type TrashPhase = 'rest' | 'armed' | 'swallowing' | 'deleted';

export interface SoftTrash {
  /** Make an element draggable into the trash. Returns a detach function. */
  attach(el: HTMLElement, item: TrashItemOptions): () => void;
  /** Throw an attached element into the trash (keyboard, buttons, scripts). */
  remove(el: HTMLElement): void;
  /** Spit the last deleted item back out. */
  undo(): void;
  /** Current phase. */
  readonly phase: TrashPhase;
  /** Advance the simulation by dt seconds (manual clock only). */
  tick(dt: number): void;
  destroy(): void;
}

/* ------------------------------------------------------------------ clock */

type Ticker = (dt: number) => void;
const tickers = new Set<Ticker>();
let rafId = 0;
let lastT = 0;

/**
 * One shared clock. Set `softClock.manual = true` to step it yourself (films, tests):
 * nothing moves until you call `softClock.step(ms)`.
 */
export const softClock = {
  manual: false,
  step(ms: number) {
    const dt = ms / 1000;
    tickers.forEach((t) => t(dt));
  },
};

function loop(t: number) {
  rafId = 0;
  if (softClock.manual) return;
  const dt = lastT ? Math.min((t - lastT) / 1000, 1 / 20) : 1 / 60;
  lastT = t;
  tickers.forEach((tk) => tk(dt));
  if (tickers.size) rafId = requestAnimationFrame(loop);
}

function wake() {
  if (softClock.manual || rafId || typeof requestAnimationFrame === 'undefined') return;
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}

/* ------------------------------------------------------------------ maths */

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function smin(a: number, b: number, k: number) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Distance to a stadium centred at (cx, cy): half-length a of the spine, radius r. */
function sdStadium(px: number, py: number, cx: number, cy: number, a: number, r: number) {
  const dx = Math.max(Math.abs(px - cx) - a, 0);
  const dy = py - cy;
  return Math.sqrt(dx * dx + dy * dy) - r;
}

/** Distance to a rotated rounded box. */
function sdBox(px: number, py: number, cx: number, cy: number, hx: number, hy: number, rc: number, cos: number, sin: number) {
  const x = px - cx;
  const y = py - cy;
  const lx = Math.abs(x * cos + y * sin) - (hx - rc);
  const ly = Math.abs(-x * sin + y * cos) - (hy - rc);
  const ox = Math.max(lx, 0);
  const oy = Math.max(ly, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(lx, ly), 0) - rc;
}

/** cubic-bezier(0.23, 1, 0.32, 1), the house ease-out. */
function easeOut(t: number) {
  t = clamp(t, 0, 1);
  // Solve x(u) = t by Newton, then return y(u).
  const x1 = 0.23, y1 = 1, x2 = 0.32, y2 = 1;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u - t;
    const dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    u = clamp(u - x / dx, 0, 1);
  }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
}

/** A damped spring on one number. */
class Spring {
  v = 0;
  constructor(public x: number, public target = x, public k = 300, public z = 0.7) {}
  step(dt: number) {
    const c = 2 * this.z * Math.sqrt(this.k);
    this.v += (this.k * (this.target - this.x) - c * this.v) * dt;
    this.x += this.v * dt;
  }
  get settled() {
    return Math.abs(this.v) < 0.01 && Math.abs(this.target - this.x) < 0.01;
  }
  snap(x: number) {
    this.x = this.target = x;
    this.v = 0;
  }
}

/** A short eased tween for UI (labels), under 300 ms, driven by the same clock. */
class Fade {
  from = 0;
  to = 0;
  t = 1;
  constructor(public value: number, public dur = 0.22) {
    this.from = this.to = value;
  }
  set(to: number) {
    if (to === this.to) return;
    this.from = this.value;
    this.to = to;
    this.t = 0;
  }
  step(dt: number) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.dur);
    this.value = this.from + (this.to - this.from) * easeOut(this.t);
  }
}

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

/* ------------------------------------------------------------------ icons */

const NS = 'http://www.w3.org/2000/svg';
const ICON_TRASH = `<svg class="st-icon st-icon-trash" viewBox="0 0 20 20" aria-hidden="true">
<g class="st-lid"><rect x="3.4" y="4.7" width="13.2" height="2.7" rx="1.35" fill="currentColor" stroke="none"/><path d="M8.3 4.7c0-1 .75-1.75 1.7-1.75s1.7.75 1.7 1.75"/></g>
<path d="M5.1 9.4c0-.3.2-.5.5-.5h8.8c.3 0 .5.2.5.5l-.7 6.4c-.12 1-.95 1.75-1.95 1.75H7.75c-1 0-1.83-.75-1.95-1.75z"/>
<path class="st-wave" d="M7.4 12.9c.85.75 1.75.75 2.6 0s1.75-.75 2.6 0"/></svg>`;
const ICON_UNDO = `<svg class="st-icon st-icon-undo" viewBox="0 0 20 20" aria-hidden="true">
<path d="M7.2 4.6L4 7.8l3.2 3.2"/><path d="M4.4 7.8h7.1a4.1 4.1 0 010 8.2H8.6"/></svg>`;

/* ------------------------------------------------------------------ engine */

type Mode = 'drag' | 'return' | 'swallow' | 'digest' | 'gone' | 'spit';

interface Card {
  el: HTMLElement;
  clone: HTMLElement;
  item: TrashItem;
  w: number;
  h: number;
  radius: number;
  x: Spring;
  y: Spring;
  rot: Spring;
  s: Spring;
  op: number;
  mode: Mode;
  t: number;
  grabX: number;
  grabY: number;
  pointerId: number;
  px: number; // pointer, local
  py: number;
  pvx: number; // pointer velocity, local px/s
  lastPT: number;
  sIn: number; // scale while inside
  launched: boolean;
  delW: number; // pill width for "Deleting <label>"
}

const N = 144; // membrane points
const EXT = 520; // half-size of the drawing area around the pill
const MARGIN = 10; // membrane padding around a card (the shell covers about half of it)

export function createSoftTrash(host: HTMLElement, options: SoftTrashOptions = {}): SoftTrash {
  const opt = {
    label: 'Drop to delete',
    armedLabel: 'Release to delete',
    deletingLabel: 'Deleting',
    deletedLabel: 'Deleted',
    undoLabel: 'Undo',
    undoTimeout: 6000,
    undoShortcut: true,
    reducedMotion: 'auto' as boolean | 'auto',
    ...options,
  };
  const uid = Math.random().toString(36).slice(2, 8);
  const reduced = () =>
    opt.reducedMotion === 'auto'
      ? typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
      : !!opt.reducedMotion;

  /* ---- DOM ---- */
  host.classList.add('soft-trash');
  host.innerHTML = '';
  const svg = (cls: string) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', cls);
    s.setAttribute('viewBox', `${-EXT} ${-EXT} ${EXT * 2} ${EXT * 2}`);
    s.setAttribute('aria-hidden', 'true');
    s.style.width = s.style.height = `${EXT * 2}px`;
    return s;
  };
  const back = svg('st-layer st-back');
  back.innerHTML = `<defs>
<filter id="st-sh-${uid}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
<filter id="st-sh2-${uid}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.2"/></filter>
<linearGradient id="st-well-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-well-top"/><stop offset="1" class="st-well-bottom"/></linearGradient>
</defs>
<path class="st-shadow" filter="url(#st-sh-${uid})"/><path class="st-contact" filter="url(#st-sh2-${uid})"/><path class="st-well" fill="url(#st-well-${uid})"/><path class="st-fill"/><path class="st-flash"/>`;
  const carrier = document.createElement('div');
  carrier.className = 'st-carrier';
  const front = svg('st-layer st-front');
  front.innerHTML = `<defs>
<clipPath id="st-clip-${uid}"><path class="st-clip"/></clipPath>
<filter id="st-in-${uid}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
<linearGradient id="st-milk-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-milk-top"/><stop offset="1" class="st-milk-bottom"/></linearGradient>
<linearGradient id="st-shell-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-shell-top"/><stop offset="1" class="st-shell-bottom"/></linearGradient>
<linearGradient id="st-hair-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="st-hair-top"/><stop offset="1" class="st-hair-bottom"/></linearGradient>
</defs>
<path class="st-milk" fill="url(#st-milk-${uid})"/>
<g clip-path="url(#st-clip-${uid})"><path class="st-inset" filter="url(#st-in-${uid})"/></g>
<path class="st-hair" stroke="url(#st-hair-${uid})"/>
<path class="st-shell" stroke="url(#st-shell-${uid})"/>`;

  const face = document.createElement('button');
  face.type = 'button';
  face.className = 'st-face';
  const icon = opt.icon ?? ICON_TRASH;
  face.innerHTML = `<span class="st-row st-row-rest">${icon}<span class="st-text"></span></span>
<span class="st-row st-row-done"><span class="st-text st-done-text"></span><span class="st-undo">${ICON_UNDO}<span class="st-undo-text"></span></span></span>`;
  const live = document.createElement('span');
  live.className = 'st-live';
  live.setAttribute('aria-live', 'polite');
  host.append(back, carrier, front, face, live);

  const rowRest = face.querySelector<HTMLElement>('.st-row-rest')!;
  const rowDone = face.querySelector<HTMLElement>('.st-row-done')!;
  const restText = rowRest.querySelector<HTMLElement>('.st-text')!;
  const lid = face.querySelector<SVGGElement>('.st-lid');
  rowDone.querySelector('.st-done-text')!.textContent = opt.deletedLabel;
  rowDone.querySelector('.st-undo-text')!.textContent = opt.undoLabel;
  restText.textContent = opt.label;

  const q = (root: Element, s: string) => root.querySelector(s) as SVGPathElement;
  const pShadow = q(back, '.st-shadow');
  const pContact = q(back, '.st-contact');
  const pBody = q(back, '.st-well');
  const pFill = q(back, '.st-fill');
  const pFlash = q(back, '.st-flash');
  let flash = 0; // one red tint the moment a card is deleted
  const pClip = q(front, '.st-clip');
  const pMilk = q(front, '.st-milk');
  const pRim = q(front, '.st-inset');
  const pRimLow = q(front, '.st-hair');
  const pEdge = q(front, '.st-shell');

  /* ---- sizes ---- */
  const H = () => host.clientHeight || 56;
  let labelW = { rest: 0, armed: 0, done: 0 };
  const iconRow = (t: string) => `<span class="st-row">${icon}<span class="st-text">${esc(t)}</span></span>`;
  const textW = (html: string) => {
    const m = document.createElement('span');
    m.className = 'st-measure';
    host.append(m);
    m.innerHTML = html;
    const width = m.getBoundingClientRect().width;
    m.remove();
    return width;
  };
  const measure = () => {
    const w = textW;
    labelW = {
      rest: w(iconRow(opt.label)),
      armed: w(iconRow(opt.armedLabel)),
      done: w(`<span class="st-row st-row-done"><span class="st-text">${esc(opt.deletedLabel)}</span><span class="st-undo">${ICON_UNDO}<span class="st-undo-text">${esc(opt.undoLabel)}</span></span></span>`),
    };
  };
  const deletingText = (c: Card) => `${opt.deletingLabel} ${c.item.label}`.trim();
  measure();
  if (typeof document !== 'undefined' && document.fonts?.ready) document.fonts.ready.then(() => { measure(); kick(); });

  const padX = () => H() * 0.5;
  const shell = parseFloat(getComputedStyle(host).getPropertyValue('--st-shell')) || 2.7;
  const widthFor = (p: 'rest' | 'armed' | 'done') => Math.max(H() * 2.2, labelW[p] + padX() * 2);

  /* ---- state ---- */
  let phase: TrashPhase = 'rest';
  const pillW = new Spring(widthFor('rest'), widthFor('rest'), 260, 0.62);
  const squeeze = new Spring(0, 0, 210, 0.22); // gulp: + squeezes, - swells
  const lean = { x: new Spring(0, 0, 160, 0.6), y: new Spring(0, 0, 160, 0.6) };
  const prox = new Spring(0, 0, 300, 0.9);
  const engulf = new Spring(0, 0, 260, 0.95);
  const lidOpen = new Spring(0, 0, 420, 0.45);
  // Signature: the well darkens a step while the trash holds something, and clears when it is emptied.
  const full = new Spring(0, 0, 90, 1);
  const fRest = new Fade(1);
  const fDone = new Fade(0);
  const fFace = new Fade(1, 0.18);
  let active: Card | null = null;
  let last: Card | null = null; // deleted, undo-able
  let undoLeft = 0;
  let restLabel = opt.label;
  let sleeping = false;

  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const vx = new Float32Array(N);
  const vy = new Float32Array(N);
  const tx = new Float32Array(N);
  const ty = new Float32Array(N);

  const setPhase = (p: TrashPhase) => {
    if (p === phase) return;
    phase = p;
    host.dataset.phase = p;
    opt.onPhase?.(p);
  };
  host.dataset.phase = phase;

  /* ---- geometry helpers ---- */
  const hostBox = () => {
    const r = host.getBoundingClientRect();
    const k = host.offsetWidth ? r.width / host.offsetWidth : 1;
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, k: k || 1 };
  };
  const toLocal = (clientX: number, clientY: number) => {
    const b = hostBox();
    return { x: (clientX - b.cx) / b.k, y: (clientY - b.cy) / b.k };
  };
  const rectLocal = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const b = hostBox();
    return {
      x: (r.left + r.width / 2 - b.cx) / b.k,
      y: (r.top + r.height / 2 - b.cy) / b.k,
      w: r.width / b.k,
      h: r.height / b.k,
    };
  };

  /** How far the membrane may lift off the pill, as a share of its height. */
  const REACH_CAP = 0.34;
  /** A swallowed card is a little taller than the pill, so the pill bulges evenly above and below it. */
  const sInFor = (w: number, h: number) => Math.min(1, (H() * 1.15) / h, (widthFor('rest') * 0.5) / w);
  /** The membrane field: negative inside. */
  let fieldK = 12;
  let reach = 0;
  const cardShape = { on: false, x: 0, y: 0, hx: 0, hy: 0, rc: 0, cos: 1, sin: 0 };
  let stA = 0, stR = 0, stCX = 0, stCY = 0;
  const field = (x: number, y: number) => {
    const d = sdStadium(x, y, stCX, stCY, stA, stR);
    if (!cardShape.on) return d;
    let c = sdBox(x, y, cardShape.x, cardShape.y, cardShape.hx, cardShape.hy, cardShape.rc, cardShape.cos, cardShape.sin);
    c = smax(c, d - reach, 14);
    return smin(d, c, fieldK);
  };

  const computeTargets = () => {
    const h = H();
    const sq = squeeze.x;
    // The path is the centre line of the white shell, so the outer edge sits at h/2.
    stR = (h / 2 - shell) * (1 - sq * 0.55);
    const w = pillW.x * (1 + sq * 0.22) * (1 + prox.x * 0.035);
    stA = Math.max(0, w / 2 - stR);
    stR *= 1 + prox.x * 0.05;
    stCX = lean.x.x;
    stCY = lean.y.x;
    const L = 4 * stA + 2 * Math.PI * stR;
    for (let i = 0; i < N; i++) {
      let u = (i / N) * L;
      let sx: number, sy: number, nx: number, ny: number;
      if (u < 2 * stA) {
        sx = -stA + u; sy = 0; nx = 0; ny = -1;
      } else if ((u -= 2 * stA) < Math.PI * stR) {
        const th = -Math.PI / 2 + u / stR;
        sx = stA; sy = 0; nx = Math.cos(th); ny = Math.sin(th);
      } else if ((u -= Math.PI * stR) < 2 * stA) {
        sx = stA - u; sy = 0; nx = 0; ny = 1;
      } else {
        u -= 2 * stA;
        const th = Math.PI / 2 + u / stR;
        sx = -stA; sy = 0; nx = Math.cos(th); ny = Math.sin(th);
      }
      sx += stCX; sy += stCY;
      // March out from the spine to the first exit, then bisect.
      let d = stR * 0.6;
      const step = 3.5;
      let lo = 0;
      let hi = 0;
      const max = EXT - 20;
      for (; d < max; d += step) {
        if (field(sx + nx * d, sy + ny * d) > 0) { hi = d; break; }
        lo = d;
      }
      if (!hi) hi = max;
      for (let k = 0; k < 7; k++) {
        const m = (lo + hi) / 2;
        if (field(sx + nx * m, sy + ny * m) > 0) hi = m; else lo = m;
      }
      tx[i] = sx + nx * hi;
      ty[i] = sy + ny * hi;
    }
    // Two [1 2 1] passes: the membrane can't hold a corner sharper than it can bend.
    for (let pass = 0; pass < 2; pass++) {
      let fx = tx[0], fy = ty[0], prevx = tx[N - 1], prevy = ty[N - 1];
      for (let i = 0; i < N; i++) {
        const nx2 = i === N - 1 ? fx : tx[i + 1], ny2 = i === N - 1 ? fy : ty[i + 1];
        const cx = tx[i], cy = ty[i];
        tx[i] = (prevx + 2 * cx + nx2) / 4;
        ty[i] = (prevy + 2 * cy + ny2) / 4;
        prevx = cx; prevy = cy;
      }
    }
  };

  computeTargets();
  for (let i = 0; i < N; i++) { px[i] = tx[i]; py[i] = ty[i]; }

  /* ---- card helpers ---- */
  const cardFromEl = (el: HTMLElement, item: TrashItem): Card => {
    const r = rectLocal(el);
    const clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    clone.removeAttribute('tabindex');
    clone.setAttribute('aria-hidden', 'true');
    clone.classList.add('st-card');
    clone.style.width = `${r.w}px`;
    clone.style.height = `${r.h}px`;
    carrier.append(clone);
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 6;
    const c: Card = {
      el, clone, item, w: r.w, h: r.h, radius,
      x: new Spring(r.x, r.x, 220, 0.72),
      y: new Spring(r.y, r.y, 220, 0.72),
      rot: new Spring(0, 0, 260, 0.5),
      s: new Spring(1, 1, 320, 0.55),
      op: 1, mode: 'drag', t: 0, grabX: 0, grabY: 0, pointerId: -1,
      px: r.x, py: r.y, pvx: 0, lastPT: 0, sIn: 1, launched: false, delW: 0,
    };
    c.sIn = sInFor(r.w, r.h);
    clone.addEventListener('pointerdown', (e) => grabCard(c, e));
    el.style.visibility = 'hidden';
    el.dataset.st = 'away';
    return c;
  };

  const finish = (c: Card) => {
    c.clone.remove();
    c.el.style.visibility = '';
    delete c.el.dataset.st;
    if (active === c) active = null;
  };

  const commitLast = () => {
    if (!last) return;
    const c = last;
    last = null;
    c.clone.remove();
    opt.onCommit?.(c.item);
  };

  const say = (t: string) => {
    live.textContent = '';
    live.textContent = t;
  };

  /* ---- pointer ---- */
  let moveBound = false;
  const onMove = (e: PointerEvent) => {
    const c = active;
    if (!c || c.mode !== 'drag' || e.pointerId !== c.pointerId) return;
    const p = toLocal(e.clientX, e.clientY);
    const now = e.timeStamp / 1000;
    const dt = now - c.lastPT;
    if (dt > 0.001) {
      const v = (p.x - c.px) / dt;
      c.pvx = c.pvx * 0.6 + v * 0.4;
    }
    c.lastPT = now;
    c.px = p.x;
    c.py = p.y;
    kick();
  };
  const onUp = (e: PointerEvent) => {
    const c = active;
    if (!c || c.mode !== 'drag' || e.pointerId !== c.pointerId) return;
    unbind();
    release(c);
  };
  const bind = () => {
    if (moveBound) return;
    moveBound = true;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const unbind = () => {
    moveBound = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };

  const startDrag = (c: Card, e: PointerEvent) => {
    const p = toLocal(e.clientX, e.clientY);
    c.mode = 'drag';
    c.t = 0;
    c.pointerId = e.pointerId;
    c.grabX = p.x - c.x.x;
    c.grabY = p.y - c.y.x;
    c.px = p.x;
    c.py = p.y;
    c.pvx = 0;
    c.lastPT = e.timeStamp / 1000;
    c.launched = false;
    c.s.target = 1.035;
    c.s.k = 420;
    c.clone.classList.add('st-lifted');
    bind();
    kick();
  };

  const grabCard = (c: Card, e: PointerEvent) => {
    if (reduced()) return;
    if (c !== active) return;
    if (c.mode === 'digest' && c.t > 0.2) return; // too far gone
    if (c.mode === 'gone' || c.mode === 'drag') return;
    e.preventDefault();
    c.op = 1;
    engulf.target = 0;
    if (phase === 'swallowing') setPhase('rest');
    startDrag(c, e);
  };

  const attachHandlers = new Map<HTMLElement, () => void>();

  const attach = (el: HTMLElement, io: TrashItemOptions) => {
    const item: TrashItem = { id: io.id, label: io.label ?? el.getAttribute('aria-label') ?? el.textContent?.trim() ?? io.id, el };
    el.classList.add('st-item');
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    let down: { x: number; y: number; id: number } | null = null;
    const pd = (e: PointerEvent) => {
      if (e.button !== 0 || active) return;
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      window.addEventListener('pointermove', pm);
      window.addEventListener('pointerup', pu);
      window.addEventListener('pointercancel', pu);
    };
    const pm = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      pu(e);
      if (active || reduced()) return;
      commitLastIfNeeded();
      const c = cardFromEl(el, item);
      active = c;
      setPhase('rest');
      startDrag(c, e);
      // Catch up to where the pointer is now (no lag on the first frame).
      onMove(e);
    };
    const pu = (e: PointerEvent) => {
      if (down && e.pointerId !== down.id) return;
      down = null;
      window.removeEventListener('pointermove', pm);
      window.removeEventListener('pointerup', pu);
      window.removeEventListener('pointercancel', pu);
    };
    const kd = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove(el);
      }
    };
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', pd);
    el.addEventListener('keydown', kd);
    itemByEl.set(el, item);
    const detach = () => {
      el.removeEventListener('pointerdown', pd);
      el.removeEventListener('keydown', kd);
      el.classList.remove('st-item');
      itemByEl.delete(el);
      attachHandlers.delete(el);
    };
    attachHandlers.set(el, detach);
    return detach;
  };
  const itemByEl = new Map<HTMLElement, TrashItem>();

  const commitLastIfNeeded = () => {
    if (last) commitLast();
    undoLeft = 0;
  };

  /* ---- transitions ---- */
  const armedNow = (c: Card) => prox.target > 0.55 || gapOf(c) < 10;

  const release = (c: Card) => {
    c.clone.classList.remove('st-lifted');
    // Judge the drop where the pointer is now, even if no frame ran since the last move.
    c.x.snap(c.px - c.grabX);
    c.y.snap(c.py - c.grabY);
    if (armedNow(c)) swallow(c);
    else {
      c.mode = 'return';
      c.t = 0;
      const o = rectLocal(c.el);
      c.x.target = o.x; c.y.target = o.y;
      c.x.k = c.y.k = 200; c.x.z = c.y.z = 0.68;
      c.s.target = 1; c.rot.target = 0;
      setPhase('rest');
    }
    kick();
  };

  const swallow = (c: Card) => {
    c.mode = 'swallow';
    c.t = 0;
    c.delW = textW(iconRow(deletingText(c))) + padX() * 2;
    // It lands where it falls, a little to the side, and tilts into the well.
    const W = widthFor('rest');
    const side = Math.sign(c.x.x) || 1;
    c.x.target = clamp(c.x.x, -W * 0.26, W * 0.26);
    c.y.target = 0;
    c.x.k = c.y.k = 240; c.x.z = c.y.z = 0.66;
    c.sIn = sInFor(c.w, c.h);
    c.s.target = c.sIn; c.s.k = 260; c.s.z = 0.62;
    c.rot.target = -side * 4;
    squeeze.v += 2.6; // gulp
    engulf.target = 1;
    setPhase('swallowing');
  };

  const remove = (el: HTMLElement) => {
    if (active) return;
    const item = itemByEl.get(el);
    if (!item) return;
    commitLastIfNeeded();
    if (reduced()) {
      el.style.visibility = 'hidden';
      el.dataset.st = 'away';
      const c = { el, clone: document.createElement("div"), item } as unknown as Card;
      deleted(c);
      return;
    }
    const c = cardFromEl(el, item);
    active = c;
    // A small lift first, then into the pill.
    c.y.v = -260;
    c.rot.v = 120;
    swallow(c);
    kick();
  };

  const deleted = (c: Card) => {
    c.mode = 'gone';
    squeeze.v -= 1.2; // the last of it goes down
    flash = 1;
    engulf.snap(0);
    c.clone.style.display = 'none';
    if (active === c) active = null;
    // The rest label was hidden under the card: snap it off so it never ghosts under "Deleted".
    fRest.value = fRest.from = fRest.to = 0; fRest.t = 1;
    last = c;
    undoLeft = opt.undoTimeout;
    setPhase('deleted');
    say(`${c.item.label} moved to trash. Undo available.`);
    opt.onDelete?.(c.item);
    if (document.activeElement === c.el || !document.activeElement || document.activeElement === document.body) {
      face.focus({ preventScroll: true });
    }
    kick();
  };

  const undo = () => {
    if (!last || active) return;
    const c = last;
    last = null;
    undoLeft = 0;
    if (reduced() || !c.clone.isConnected) {
      c.el.style.visibility = '';
      delete c.el.dataset.st;
      c.clone.remove();
      setPhase('rest');
      say(`${c.item.label} restored.`);
      opt.onRestore?.(c.item);
      c.el.focus({ preventScroll: true });
      kick();
      return;
    }
    active = c;
    c.clone.style.display = '';
    c.mode = 'spit';
    c.t = 0;
    c.launched = false;
    c.x.snap(0); c.y.snap(0);
    c.s.snap(c.sIn * 0.45);
    c.s.target = c.sIn; c.s.k = 380; c.s.z = 0.5;
    c.rot.snap(0);
    c.op = 0;
    engulf.snap(1);
    squeeze.v -= 2.2; // swell
    setPhase('rest');
    say(`${c.item.label} restored.`);
    opt.onRestore?.(c.item);
    kick();
  };

  face.addEventListener('click', () => {
    if (phase === 'deleted') undo();
  });
  const onKey = (e: KeyboardEvent) => {
    if (!opt.undoShortcut || !last) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      undo();
    }
  };
  window.addEventListener('keydown', onKey);

  /* ---- step ---- */
  function gapOf(c: Card) {
    // Smallest stadium distance over the card's corners, edge midpoints and centre.
    const hw = (c.w * c.s.x) / 2;
    const hh = (c.h * c.s.x) / 2;
    const r = (c.rot.x * Math.PI) / 180;
    const co = Math.cos(r), si = Math.sin(r);
    let g = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const lx = a * hw, ly = b * hh;
      const x = c.x.x + lx * co - ly * si;
      const y = c.y.x + lx * si + ly * co;
      g = Math.min(g, sdStadium(x, y, 0, 0, Math.max(0, pillW.x / 2 - H() / 2), H() / 2));
    }
    return g;
  }

  const stepCard = (c: Card, dt: number) => {
    c.t += dt;
    if (c.mode === 'drag') {
      c.x.snap(c.px - c.grabX);
      c.y.snap(c.py - c.grabY);
      c.pvx *= Math.exp(-dt * 10);
      c.rot.target = clamp(c.pvx * 0.011, -11, 11);
      // The pill draws the card in: it shrinks as it nears, and over the pill it is already
      // its swallowed size, so the pill never balloons. Pulled back out, it grows as it leaves.
      const sInside = sInFor(c.w, c.h);
      const over = clamp(-gapOf(c) / (H() * 0.5), 0, 1);
      const sNear = 1.035 - 0.32 * prox.x;
      c.s.target = sNear + (sInside - sNear) * over;
    }
    if (c.mode === 'swallow' && (c.t > 0.55 || (c.t > 0.28 && Math.hypot(c.x.x - c.x.target, c.y.x) < 2.5))) {
      c.mode = 'digest';
      c.t = 0;
      c.x.target = 0; c.x.k = 70; c.x.z = 0.95; // slides along the well to the middle
      c.rot.target = 0; c.rot.k = 120; c.rot.z = 0.8;
      c.s.target = c.sIn * 0.3;
      c.s.k = 90; c.s.z = 0.95;
      squeeze.v += 2;
    }
    if (c.mode === 'digest') {
      c.op = clamp(1 - (c.t - 0.2) / 0.32, 0, 1);
      if (c.op <= 0) { deleted(c); return; }
    }
    if (c.mode === 'spit') {
      c.op = clamp(c.t / 0.12, 0, 1);
      if (!c.launched && c.t > 0.2) {
        c.launched = true;
        const o = rectLocal(c.el);
        c.x.target = o.x; c.y.target = o.y;
        c.x.k = c.y.k = 150; c.x.z = c.y.z = 0.58;
        c.y.v = -240;
        c.x.v = o.x * 0.5;
        c.s.target = 1; c.s.k = 300; c.s.z = 0.42;
        c.rot.v = o.x >= 0 ? 260 : -260;
        engulf.target = 0;
        engulf.k = 90;
        squeeze.v += 1.6;
      }
    }
    if (c.mode === 'return' || (c.mode === 'spit' && c.launched)) {
      // Keep chasing the slot even if the layout moved.
      const o = rectLocal(c.el);
      c.x.target = o.x; c.y.target = o.y;
      const settled = Math.hypot(c.x.x - o.x, c.y.x - o.y) < 0.6 && Math.hypot(c.x.v, c.y.v) < 8 &&
        Math.abs(c.s.x - 1) < 0.004 && Math.abs(c.rot.x) < 0.3 && c.t > 0.3;
      if (settled) { finish(c); engulf.k = 260; return; }
    }
    c.x.step(dt); c.y.step(dt); c.rot.step(dt); c.s.step(dt);
  };

  const render = () => {
    // Membrane path: closed Catmull-Rom through the points.
    let d = '';
    for (let i = 0; i < N; i++) {
      const i0 = (i - 1 + N) % N, i2 = (i + 1) % N, i3 = (i + 2) % N;
      if (i === 0) d += `M${px[i].toFixed(1)} ${py[i].toFixed(1)}`;
      const c1x = px[i] + (px[i2] - px[i0]) / 6, c1y = py[i] + (py[i2] - py[i0]) / 6;
      const c2x = px[i2] - (px[i3] - px[i]) / 6, c2y = py[i2] - (py[i3] - py[i]) / 6;
      d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${px[i2].toFixed(1)} ${py[i2].toFixed(1)}`;
    }
    d += 'Z';
    pShadow.setAttribute('d', d);
    pContact.setAttribute('d', d);
    pBody.setAttribute('d', d);
    pFill.setAttribute('d', d);
    pFill.style.opacity = clamp(full.x, 0, 1).toFixed(3);
    pFlash.setAttribute('d', d);
    pFlash.style.opacity = (flash * flash).toFixed(3);
    pClip.setAttribute('d', d);
    pMilk.setAttribute('d', d);
    pRim.setAttribute('d', d);
    pRimLow.setAttribute('d', d);
    pEdge.setAttribute('d', d);

    const c = active;
    if (c && c.mode !== 'gone') {
      const tr = `translate(${(c.x.x - c.w / 2).toFixed(2)}px, ${(c.y.x - c.h / 2).toFixed(2)}px) rotate(${c.rot.x.toFixed(2)}deg) scale(${c.s.x.toFixed(4)})`;
      c.clone.style.transform = tr;
      c.clone.style.opacity = c.op < 1 ? c.op.toFixed(3) : '';
    }

    // Face.
    const restO = fRest.value * fFace.value * (1 - fDone.value);
    const doneO = fDone.value * fFace.value * (1 - fRest.value);
    rowRest.style.opacity = restO.toFixed(3);
    rowRest.style.transform = `translateY(${((1 - fRest.value) * -4).toFixed(2)}px) scale(${(0.96 + 0.04 * fFace.value).toFixed(3)})`;
    rowDone.style.opacity = doneO.toFixed(3);
    rowDone.style.transform = `translateY(${((1 - fDone.value) * 4).toFixed(2)}px)`;
    rowRest.style.visibility = restO < 0.01 ? 'hidden' : '';
    rowDone.style.visibility = doneO < 0.01 ? 'hidden' : '';
    if (lid) lid.style.transform = `translate(0px, ${(-lidOpen.x * 1.6).toFixed(2)}px) rotate(${(-lidOpen.x * 16).toFixed(2)}deg)`;
    face.style.width = `${pillW.x.toFixed(1)}px`;
  };

  const SUB = 1 / 240;
  let acc = 0;

  const tick = (dtIn: number) => {
    const dt = Math.min(dtIn, 1 / 20);
    const c = active;

    // Proximity and the pill's response to the card.
    if (c && (c.mode === 'drag' || c.mode === 'return')) {
      const g = gapOf(c);
      prox.target = clamp(1 - (g - 4) / 70, 0, 1);
      const dx = c.x.x, dy = c.y.x;
      const len = Math.hypot(dx, dy) || 1;
      lean.x.target = (dx / len) * 5 * prox.target;
      lean.y.target = (dy / len) * 5 * prox.target;
    } else {
      prox.target = 0;
      lean.x.target = 0; lean.y.target = 0;
    }
    if (c && c.mode === 'drag') setPhase(prox.target > 0.55 ? 'armed' : 'rest');
    // How much the card covers the label (0..1).
    const cover = c && (c.mode === 'drag' || c.mode === 'return' || (c.mode === 'spit' && c.launched)) ? clamp(-gapOf(c) / (H() * 0.25), 0, 1) : 0;

    // Labels and width.
    const p = phase;
    const deleting = c && (c.mode === 'swallow' || c.mode === 'digest');
    // The label never goes quiet: while it swallows, it says what it is deleting, over the veiled card.
    restText.textContent = deleting ? deletingText(c) : p === 'armed' ? opt.armedLabel : opt.label;
    if (restLabel !== restText.textContent) restLabel = restText.textContent ?? '';
    pillW.target = widthFor(p === 'armed' ? 'armed' : p === 'deleted' ? 'done' : 'rest');
    fRest.set(p === 'deleted' ? 0 : 1);
    fDone.set(p === 'deleted' ? 1 : 0);
    const inside = c && (c.mode === 'swallow' || c.mode === 'digest' || (c.mode === 'spit' && !c.launched));
    // Holding a file, the pill stretches long (straight to its "Deleted · Undo" width), so the card is one
    // bump between flat sides, never a bean, and the width does not jump when the label arrives.
    if (inside) pillW.target = Math.max(pillW.target * 1.14, widthFor('done'), deleting ? c.delW : 0);
    full.target = inside || p === 'deleted' ? 1 : 0;
    c?.clone.classList.toggle('st-inside', !!inside);
    fFace.set(Math.round((1 - cover) * 20) / 20);
    lidOpen.target = p === 'armed' || p === 'swallowing' ? 1 : 0;
    host.style.setProperty('--st-armed', prox.x.toFixed(3));

    if (flash > 0) flash = Math.max(0, flash - dt / 0.55);
    if (undoLeft > 0 && opt.undoTimeout > 0) {
      undoLeft -= dt * 1000;
      if (undoLeft <= 0) {
        undoLeft = 0;
        commitLast();
        setPhase('rest');
      }
    }

    acc += dt;
    let n = 0;
    while (acc >= SUB && n < 12) {
      acc -= SUB;
      n++;
      const h = SUB;
      if (active) stepCard(active, h);
      pillW.step(h); squeeze.step(h); lean.x.step(h); lean.y.step(h); prox.step(h); engulf.step(h); lidOpen.step(h); full.step(h);
      fRest.step(h); fDone.step(h); fFace.step(h);
      if (n % 2 === 1) {
        // Card shape for the field (local, scaled).
        const a = active;
        if (a && a.mode !== 'gone' && a.op > 0.02) {
          const s = a.s.x;
          // Held: inside the pill (or nearly), so the membrane wraps it whole.
          const holding = a.mode === 'digest' || (a.mode === 'spit' && !a.launched) ||
            (a.mode === 'swallow' && Math.abs(a.y.x) < H() * 0.3 && a.s.x < a.sIn * 1.15);
          const m = holding ? 7 : MARGIN * clamp(s * 1.3, 0, 1);
          cardShape.on = true;
          cardShape.x = a.x.x; cardShape.y = a.y.x;
          cardShape.hx = (a.w * s) / 2 + m;
          cardShape.hy = (a.h * s) / 2 + m;
          const minH = Math.min(cardShape.hx, cardShape.hy);
          // Rounder while it leaves, so the neck reads as a drop, not a sock.
          const e = clamp(engulf.x, 0, 1);
          // Inside, the card reads through the membrane as one smooth arc, never its corners.
          const rcOut = Math.max(a.radius * s + m, minH * (a.mode === 'spit' && a.launched ? 0.75 : 0.45));
          // A held card keeps corners the field can contain (rc <= ~3.4m), so a tilted card never pokes through.
          cardShape.rc = holding ? Math.min(minH, m * 3.2) : Math.min(rcOut + (minH - rcOut) * e, minH);
          const r = (a.rot.x * Math.PI) / 180;
          cardShape.cos = Math.cos(r); cardShape.sin = Math.sin(r);
          // The membrane lifts at most about a third of the pill height: past that the card pops
          // free of the lip instead of dragging the shell into a spike.
          fieldK = 8 + prox.x * 22 + e * 14;
          // The smooth union adds up to fieldK/4 on top of the reach, so take that off the cap.
          // A held card is wrapped whole (its size is bounded by sInFor); a card on its way in or out is capped.
          const raw = 6 + prox.x * 30 + e * 600;
          reach = holding ? raw : Math.min(raw, Math.max(4, H() * REACH_CAP - fieldK / 4));
        } else {
          cardShape.on = false;
        }
        computeTargets();
      }
      // Membrane springs + neighbour smoothing.
      // visc damps neighbours moving apart: a bending stiffness that kills crinkles after a snap.
      const k = 760, cDamp = 2 * 0.4 * Math.sqrt(k), lap = 1600, visc = 90;
      for (let i = 0; i < N; i++) {
        const a = (i - 1 + N) % N, b = (i + 1) % N;
        const ax = k * (tx[i] - px[i]) + lap * ((px[a] + px[b]) / 2 - px[i]) - cDamp * vx[i] + visc * ((vx[a] + vx[b]) / 2 - vx[i]);
        const ay = k * (ty[i] - py[i]) + lap * ((py[a] + py[b]) / 2 - py[i]) - cDamp * vy[i] + visc * ((vy[a] + vy[b]) / 2 - vy[i]);
        vx[i] += ax * h;
        vy[i] += ay * h;
      }
      for (let i = 0; i < N; i++) { px[i] += vx[i] * h; py[i] += vy[i] * h; }
    }
    render();

    // Sleep when nothing moves.
    let still = flash === 0 && !active && pillW.settled && squeeze.settled && prox.settled && lidOpen.settled && full.settled && fRest.t >= 1 && fDone.t >= 1 && fFace.t >= 1;
    if (still) for (let i = 0; i < N; i++) if (Math.abs(vx[i]) + Math.abs(vy[i]) > 0.02 || Math.abs(px[i] - tx[i]) > 0.05) { still = false; break; }
    if (still && undoLeft <= 0) { tickers.delete(tick); sleeping = true; }
  };

  function kick() {
    if (sleeping || !tickers.has(tick)) {
      sleeping = false;
      tickers.add(tick);
    }
    wake();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => kick()) : null;
  ro?.observe(host);
  tickers.add(tick);
  render();
  wake();

  return {
    attach,
    remove,
    undo,
    get phase() { return phase; },
    tick: (dt: number) => tick(dt),
    destroy() {
      tickers.delete(tick);
      window.removeEventListener('keydown', onKey);
      unbind();
      ro?.disconnect();
      attachHandlers.forEach((d) => d());
      if (active) finish(active);
      commitLast();
      host.innerHTML = '';
      host.classList.remove('soft-trash');
    },
  };
}
