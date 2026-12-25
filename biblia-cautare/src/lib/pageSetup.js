// The printed page: size, margins, font. Shared by the sheet you write on and
// by the print dialog, so both cut the text into the same pages.

import { useSyncExternalStore } from 'react';
import { loadJSON, saveJSON } from './storage.js';

const PREFS_KEY = 'biblia:print';

export const MIN_PT = 10;
export const MAX_PT = 24;
const DEFAULT_PT = 14;
// Old preferences kept a named size.
const OLD_SIZES = { normal: 12, large: 14, xlarge: 16 };

// Page size and margins in mm: top, right, bottom, left.
export const PAGES = {
  A4: { w: 210, h: 297, margins: [18, 20, 20, 22], notes: 68 },
  A5: { w: 148, h: 210, margins: [13, 13, 15, 15], notes: 46 },
};

// Greek and Hebrew have fonts of their own (see @font-face "Print…" in
// index.css): Georgia, for one, has no polytonic Greek.
export const FONTS = {
  serif: { label: 'Cu serife', stack: "Literata, PrintGreekSerif, PrintHebrew, Georgia, Cambria, 'Times New Roman', 'Noto Serif', serif" },
  sans: { label: 'Fără serife', stack: "PrintGreekSans, PrintHebrew, 'Segoe UI', Roboto, 'Noto Sans', Arial, sans-serif" },
};
export const SPACING = { tight: { label: 'Strâns', value: 1.3 }, normal: { label: 'Normal', value: 1.5 }, loose: { label: 'Rar', value: 1.8 } };

const DEFAULTS = { pt: DEFAULT_PT, page: 'A4', font: 'serif', spacing: 'normal', justify: false, notes: false, pageNumbers: true };

export const clampPt = (n) => Math.min(MAX_PT, Math.max(MIN_PT, Math.round(n)));

function load() {
  const p = loadJSON(PREFS_KEY, null) || {};
  const flag = (k) => (typeof p[k] === 'boolean' ? p[k] : DEFAULTS[k]);
  return {
    pt: Number.isFinite(p.pt) ? clampPt(p.pt) : OLD_SIZES[p.size] ?? DEFAULTS.pt,
    page: PAGES[p.page] ? p.page : DEFAULTS.page,
    font: FONTS[p.font] ? p.font : DEFAULTS.font,
    spacing: SPACING[p.spacing] ? p.spacing : DEFAULTS.spacing,
    justify: flag('justify'),
    notes: flag('notes'),
    pageNumbers: flag('pageNumbers'),
  };
}

let prefs = null;
const listeners = new Set();
const get = () => (prefs ??= load());

export function setPagePrefs(patch) {
  prefs = { ...get(), ...patch };
  saveJSON(PREFS_KEY, prefs);
  listeners.forEach((fn) => fn());
}

export function usePagePrefs() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, get);
}

/** The page in mm: { w, h, top, right, bottom, left }. */
export function pageBox({ page, notes }) {
  const p = PAGES[page];
  const [top, right, bottom, left] = p.margins;
  return { w: p.w, h: p.h, top, right: notes ? p.notes : right, bottom, left };
}

/** Text style of the document, on screen and on paper. */
export const docStyle = (p) => ({ fontFamily: FONTS[p.font].stack, fontSize: `${p.pt}pt`, lineHeight: SPACING[p.spacing].value });

/**
 * @page: the paper size only; the margins are drawn by a frame table, because
 * in real page margins the browser prints its own header (date, title, address).
 * With page numbers only the BOTTOM margin belongs to the page.
 */
export function pageCss(p) {
  if (!p.pageNumbers) return `@page { size: ${p.page}; margin: 0; }`;
  return `@page {
  size: ${p.page};
  margin: 0 0 ${pageBox(p).bottom}mm 0;
  @bottom-center { content: counter(page) " / " counter(pages); font-family: ${FONTS[p.font].stack}; font-size: 8.5pt; color: #555; vertical-align: top; padding-top: 4mm; }
}`;
}
