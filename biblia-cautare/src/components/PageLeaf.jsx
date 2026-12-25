// A sheet of paper being turned, shared by the open Bible and the sermon sheet.

import { forwardRef } from 'react';

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The turning leaf: vertical strips hinged to each other, each rotated a little
 * more than the one before, so the paper bends instead of swinging like a door.
 */
export const Leaf = forwardRef(function Leaf({ width, left, strips, front, back }, ref) {
  const w = width / strips;
  let inner = null;
  for (let i = strips - 1; i >= 0; i--) {
    inner = (
      <div className="bk-strip" data-strip={i} style={{ left: i ? w : 0, width: w }}>
        <div className="bk-face" style={{ left: -0.5, width: w + 1 }}>
          <div className="bk-face-page" style={{ width, left: 0.5 - i * w }}>{front}</div>
          <div className="bk-shade" />
        </div>
        <div className="bk-face bk-face-back" style={{ left: -0.5, width: w + 1 }}>
          <div className="bk-face-page" style={{ width, left: 0.5 - (width - (i + 1) * w) }}>{back}</div>
          <div className="bk-shade" />
        </div>
        {inner}
      </div>
    );
  }
  return (
    <div ref={ref} className="bk-leaf" aria-hidden="true" style={{ left }}>
      {inner}
    </div>
  );
});

const LAG = 0.32; // how far the spine lags behind the lifted edge

/** Poses the leaf at `p` (0 = lying on the right, 1 = turned over to the left). */
export function paintLeaf(leaf, p) {
  const strips = [...leaf.querySelectorAll('[data-strip]')];
  const n = strips.length;
  const angles = strips.map((_, i) => 180 * clamp(p * (1 + LAG) - LAG * (1 - i / (n - 1)), 0, 1));
  const tilt = angles.map((a) => Math.sin((a * Math.PI) / 180));
  // Shade blends from one strip to the next (otherwise bands show).
  const between = (i, j) => (tilt[i] + (tilt[j] ?? tilt[i])) / 2;
  const shade = (el, dir, from, to) => {
    el.style.background = `linear-gradient(to ${dir}, rgb(var(--fold) / ${from.toFixed(3)}), rgb(var(--fold) / ${to.toFixed(3)}))`;
  };
  strips.forEach((el, i) => {
    el.style.transform = `rotateY(${((angles[i - 1] ?? 0) - angles[i]).toFixed(2)}deg)`;
    const near = between(i, i - 1);
    const far = between(i, i + 1);
    shade(el.children[0].lastChild, 'right', near * 0.3, far * 0.3);
    shade(el.children[1].lastChild, 'left', near * 0.18, far * 0.18);
  });
  // The shadow cast on the pages below while the leaf passes over them.
  const lifted = Math.sin(p * Math.PI);
  const book = leaf.parentElement;
  const cast = (side, v) => {
    const el = book.querySelector(`[data-cast="${side}"]`);
    if (el) el.style.opacity = v.toFixed(3);
  };
  cast('right', p < 1 ? lifted * (1 - p * 0.6) : 0);
  cast('left', p > 0 ? lifted * (0.4 + p * 0.6) : 0);
}
