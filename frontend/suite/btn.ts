// One look for every button Vaporkit draws outside its settings pages (cards, its own windows, the overlay).
// The same shape and colours as `.vk-btn` in ui.tsx. Two sizes: 32 px in windows, 26 px inside cards and list rows.

/** `sel` is one selector (no commas), specific enough to win from the surface's own button rules. */
export const btnCss = (sel: string, small = false) => `
${sel}{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:${small ? 26 : 32}px;height:auto;margin:0;padding:${small ? '2px 10px' : '4px 14px'};border:0;border-radius:max(var(--sph-radius-sm),3px);background:var(--sph-fill);box-shadow:inset 0 0 0 1px var(--sph-line);color:var(--sph-strong);font-family:inherit;font-size:${small ? 12 : 13}px;font-weight:400;line-height:1.3;letter-spacing:0;text-transform:none;text-align:center;cursor:pointer;transition:background .12s}
${sel}:not(:disabled):hover{background:var(--sph-hover);color:var(--sph-strong)}
${sel}.pri,${sel}.on,${sel}.pri:not(:disabled):hover,${sel}.on:not(:disabled):hover{background:var(--sph-accent);box-shadow:none;color:var(--sph-accent-ink)}
${sel}.pri:not(:disabled):hover{filter:brightness(1.08)}
${sel}:disabled{opacity:.4;cursor:default}
${sel}:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}`;
