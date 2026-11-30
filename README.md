# Soft trash

A trash pill with a real membrane. Drag a file in and it swallows it whole: you can see the file's shape moving inside, then it digests and the pill says "Deleted · Undo". Undo spits the file back out with a little wobble.

**Live:** https://soft-trash.vercel.app

```bash
npx shadcn add https://soft-trash.vercel.app/r/soft-trash.json
```

Inspired by [@matteodotsui](https://x.com/matteodotsui)'s "Exploring the softer side of UI", the upload button that stretches like a membrane around a file. This is the same idea pointed at the other end of a file's life.

## How it works

- The membrane is a ring of 144 spring points. Each frame, every point gets a target on the outline of a smooth union of two signed distance fields: the pill (a stadium) and the card (a rotated rounded box).
- Targets come from marching out along each point's normal to the first exit of that field. The union only reaches a short way onto the card while you hover, so the pill reaches up and grabs the edge. Once you let go, the card lands where it fell, tilts into the well and slides to the middle as it digests. The pill gulps, stretches long and bulges gently above and below the card, one bump between flat sides, then deflates as the card goes down. The membrane never lifts more than about a third of the pill's height: pull a card out and it pops free of the lip instead of dragging the shell into a spike.
- The points chase their targets on damped springs with neighbour smoothing, on a fixed 240 Hz substep. So the outline lags, necks, stretches and wobbles. Nothing is keyframed.
- It is drawn as one closed Catmull-Rom SVG path, so the edges stay crisp at any zoom. There is no blur-and-contrast "goo" filter.
- The card you drag is cloned and drawn between the membrane's body and its milky front layer. The part of the card inside the membrane reads as inside.
- Dragging tracks the pointer 1:1, with a tilt from velocity. You can grab the card back out mid-swallow, or catch it mid-air on its way home.

## Use it (React)

```tsx
import { SoftTrash, useSoftTrash } from '@/components/soft-trash/soft-trash';

function Files({ files, removeFile }) {
  const trash = useSoftTrash({
    // Undo window closed: remove it for good.
    onCommit: (item) => removeFile(item.id),
  });
  return (
    <>
      {files.map((f) => (
        <div key={f.id} ref={trash.item(f.id, f.name)} className="card">{f.name}</div>
      ))}
      <SoftTrash trash={trash} />
    </>
  );
}
```

Keep a deleted item mounted (it is hidden) until `onCommit`, so undo has somewhere to fly back to.

## Use it (plain JS)

```ts
import { createSoftTrash } from './core';
import './soft-trash.css';

const trash = createSoftTrash(document.querySelector('#trash')!, {
  onCommit: (item) => item.el.remove(),
});
document.querySelectorAll('.card').forEach((el, i) => trash.attach(el as HTMLElement, { id: String(i) }));
```

## Options

| Option | Default | |
|---|---|---|
| `label` | `"Drop to delete"` | Pill label at rest |
| `armedLabel` | `"Release to delete"` | While a card hovers close enough to drop |
| `deletingLabel` | `"Deleting"` | While it swallows, followed by the card's label ("Deleting brief.pdf"), over the veiled card |
| `deletedLabel` / `undoLabel` | `"Deleted"` / `"Undo"` | After a swallow |
| `icon` | hand-drawn trash can | SVG markup; the default lid opens as a card nears |
| `undoTimeout` | `6000` | ms that undo stays available; `0` keeps it until the next delete |
| `undoShortcut` | `true` | Cmd/Ctrl+Z undoes while available |
| `reducedMotion` | `'auto'` | Follows `prefers-reduced-motion`: no membrane, plain fades |
| `onDelete`, `onRestore`, `onCommit`, `onPhase` | | Callbacks |

## Keyboard, touch, motion

- Attached items are focusable. Delete or Backspace throws the focused item in, and focus moves to the pill, where Enter or Space is Undo. Cmd/Ctrl+Z also undoes.
- Pointer events with `touch-action: none` on items, so it works with a finger.
- `prefers-reduced-motion: reduce` turns the membrane off: the item fades, the label changes, undo fades it back.
- A polite live region says "notes.md moved to trash. Undo available."
- No focus rings: keyboard focus shows as a lift on items and a tint on the pill.

## Theming

The pill is a thin white shell drawn as a stroke along the spring outline, lit from above, around a flat inset well. A swallowed card lies veiled under a milky front, casting a soft shadow on the floor of the well. While the trash holds something, the well darkens a step, and it clears on undo or commit. The moment a card is deleted, the pill flashes one soft red tint (`--st-flash`). Label size is `--st-label-size` (23px, about 40% of the pill). Colours are CSS variables on `.soft-trash`: `--st-shell` (thickness), `--st-shell-top/bottom`, `--st-well-top/bottom`, `--st-milk-top/bottom` (the layer over a swallowed card), `--st-full` (the filled tint), `--st-inset`, `--st-inside-shadow`, `--st-shadow` and `--st-accent`. It reads the Captain tokens (`--captain-ink`, `--captain-danger`, `--captain-font`) when they are present. A dark theme (graphite shell with a top rim light) applies under `.dark` or `[data-theme="dark"]`; the demo follows your system setting or `?theme=dark`.

## Caveats

- The pill sits in its own stacking context (`z-index: 20`) so a dragged card can pass over the page. An ancestor with `overflow: hidden` will clip the card while it is in flight.
- Cards are cloned with `cloneNode`. Live canvases and video inside a card show as their DOM, not their current frame.

## Develop

```bash
npm install
npm run dev
```

`npm run registry` writes `public/r/soft-trash.json` from the sources.

MIT © Jawad Jalal
