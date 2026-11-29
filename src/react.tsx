'use client';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import './soft-trash.css';
import { createSoftTrash, type SoftTrash as Engine, type SoftTrashOptions, type TrashPhase } from './core';

export type { SoftTrashOptions, TrashItem, TrashPhase } from './core';
export { softClock } from './core';

export interface SoftTrashHandle {
  /** Throw an item into the trash by id (keyboard, menus, scripts). */
  remove(id: string): void;
  /** Spit the last deleted item back out. */
  undo(): void;
  readonly phase: TrashPhase;
}

interface Registry {
  engine: Engine | null;
  els: Map<string, HTMLElement>;
  labels: Map<string, string | undefined>;
  detach: Map<string, () => void>;
}

/**
 * Wire items to a trash. `trash.item(id)` returns a ref for each draggable element.
 *
 *   const trash = useSoftTrash({ onCommit: (it) => removeFile(it.id) })
 *   <SoftTrash trash={trash} />
 *   {files.map(f => <Card key={f.id} ref={trash.item(f.id, f.name)} />)}
 */
export function useSoftTrash(options: SoftTrashOptions = {}) {
  const reg = useRef<Registry>({ engine: null, els: new Map(), labels: new Map(), detach: new Map() });
  const opts = useRef(options);
  opts.current = options;
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const [phase, setPhase] = useState<TrashPhase>('rest');

  const item = useCallback((id: string, label?: string) => {
    reg.current.labels.set(id, label);
    let fn = refs.current.get(id);
    if (!fn) {
      fn = (el: HTMLElement | null) => {
        const r = reg.current;
        r.detach.get(id)?.();
        r.detach.delete(id);
        if (el) {
          r.els.set(id, el);
          if (r.engine) r.detach.set(id, r.engine.attach(el, { id, label: r.labels.get(id) }));
        } else r.els.delete(id);
      };
      refs.current.set(id, fn);
    }
    return fn;
  }, []);

  const mount = useCallback((host: HTMLElement | null) => {
    const r = reg.current;
    if (r.engine) {
      r.detach.forEach((d) => d());
      r.detach.clear();
      r.engine.destroy();
      r.engine = null;
    }
    if (!host) return;
    const o = opts.current;
    r.engine = createSoftTrash(host, {
      ...o,
      onDelete: (it) => opts.current.onDelete?.(it),
      onRestore: (it) => opts.current.onRestore?.(it),
      onCommit: (it) => opts.current.onCommit?.(it),
      onPhase: (p) => { setPhase(p); opts.current.onPhase?.(p); },
    });
    r.els.forEach((el, id) => r.detach.set(id, r.engine!.attach(el, { id, label: r.labels.get(id) })));
  }, []);

  const remove = useCallback((id: string) => {
    const el = reg.current.els.get(id);
    if (el) reg.current.engine?.remove(el);
  }, []);
  const undo = useCallback(() => reg.current.engine?.undo(), []);

  return { item, mount, remove, undo, phase };
}

export type SoftTrashController = ReturnType<typeof useSoftTrash>;

export interface SoftTrashProps {
  trash: SoftTrashController;
  className?: string;
  style?: CSSProperties;
}

/** The pill. Its labels and timings come from the options given to `useSoftTrash`. */
export const SoftTrash = forwardRef<SoftTrashHandle, SoftTrashProps>(function SoftTrash({ trash, className, style }, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(ref, () => ({ remove: trash.remove, undo: trash.undo, get phase() { return trash.phase; } }), [trash]);
  useEffect(() => {
    trash.mount(host.current);
    return () => trash.mount(null);
  }, [trash.mount]);
  return <div ref={host} className={className} style={style} />;
});
