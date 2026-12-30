// Finds the right-hand column of a Library game page (Friends who play, Achievements, ...), in any Steam language.
// Shared by every Vaporkit card that sits there.
import { watchMouse } from './held';
import { findClassModule, playSectionClasses } from 'millennium';

const SIDE_TITLES = /^(friends who play|achievements|notes|screenshots|trading cards|dlc|additional content|workshop|community content|reviews?|your review|controller|ratings & playtime)$/i;

/** Bottom edge of Steam's play bar (Install/Play button, Last played...), 0 when the page isn't drawn yet. */
function playBarBottom(doc: Document): number {
	const cls = (playSectionClasses as any)?.PlayBar;
	let bottom = 0;
	if (cls) doc.querySelectorAll(`.${cls}`).forEach((e) => (bottom = Math.max(bottom, e.getBoundingClientRect().bottom)));
	return bottom;
}

/** The Vaporkit cards that sit in this column. */
export const SIDE_CARDS = '#pti-card.pc-side,#sqn-panel.qn-side,#sph-lib-card.lc-side,#sach-card,#sfc-card';
/** The order of those cards, whichever is ready first. */
const ORDER = ['sph-lib-card', 'sqn-panel', 'pti-card', 'sfc-card', 'sach-card'];

/** The element a card goes in front of (null = at the end of the column): cards at the top come before Steam's own
 *  panels and cards at the bottom after them, both in the order above. */
export function sideBefore(column: Element, id: string, bottom: boolean): Element | null {
	const kids = Array.from(column.children).filter((k) => k.id !== id);
	const mine = (k: Element) => k.matches(SIDE_CARDS);
	// our cards at that end of the column
	let from = 0;
	let to = 0;
	if (bottom) {
		from = to = kids.length;
		while (from > 0 && mine(kids[from - 1])) from--;
	} else while (to < kids.length && mine(kids[to])) to++;
	const rank = ORDER.indexOf(id);
	return kids.slice(from, to).find((k) => ORDER.indexOf(k.id) > rank) ?? kids[to] ?? null;
}

/** How far Steam's own panels stay from the column's edges (the same in every game, so the last one measured is kept). */
let steamInset = 0;

/** Measures it, or undefined while Steam has no panel there yet. Steam nests its panels: the first box that stays the
 *  same distance from both edges is the one you see. Our own cards say nothing about it. */
function measureInset(column: HTMLElement): number | undefined {
	const cs = getComputedStyle(column);
	// the theme lays the panels out itself and gives each its distance
	if (cs.display === 'contents') return 0;
	const c = column.getBoundingClientRect();
	const from = c.left + (parseFloat(cs.paddingLeft) || 0);
	const to = c.right - (parseFloat(cs.paddingRight) || 0);
	const same = (a: number, b: number) => a >= 4 && a <= 30 && Math.abs(a - b) <= 3;
	for (const panel of Array.from(column.children)) {
		if (panel.matches(SIDE_CARDS)) continue;
		// level by level: the heading often reaches from edge to edge and the box is next to it
		let level: Element[] = [panel];
		for (let i = 0; i < 5 && level.length; i++) {
			for (const e of level) {
				const r = e.getBoundingClientRect();
				if (r.width < 100 || r.height < 2) continue;
				const [l, t] = [r.left - from, to - r.right];
				if (same(l, t)) return (l + t) / 2;
				const p = getComputedStyle(e);
				const [pl, pr] = [l + (parseFloat(p.paddingLeft) || 0), t + (parseFloat(p.paddingRight) || 0)];
				if (same(pl, pr)) return (pl + pr) / 2;
			}
			level = level.flatMap((e) => Array.from(e.children)).slice(0, 12);
		}
	}
	return undefined;
}

/** Our card titles take the colour and letter spacing of Steam's own titles there (a Steam theme can change both). */
function copyTitle(column: HTMLElement) {
	const doc = column.ownerDocument;
	for (const panel of Array.from(column.children)) {
		if (panel.matches(SIDE_CARDS)) continue;
		let e: Element | null = panel;
		for (let i = 0; e && i < 8; i++, e = e.firstElementChild) {
			if (!Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())) continue;
			const c = getComputedStyle(e);
			const size = parseFloat(c.fontSize);
			if (c.textTransform !== 'uppercase' || size < 12 || size > 18) break;
			doc.documentElement.style.setProperty('--vk-side-title', c.color);
			doc.documentElement.style.setProperty('--vk-side-space', c.letterSpacing);
			return;
		}
	}
}

/** A card is often there before Steam's panels: it gets their width as soon as one of them can be measured. */
function fitSide(card: HTMLElement, column: HTMLElement) {
	const n = Number(card.dataset.fit) || 0;
	if (n > 20) return; // measured, or Steam has nothing to measure on this page
	const inset = measureInset(column);
	card.dataset.fit = inset === undefined ? `${n + 1}` : '99';
	if (inset === undefined) return;
	steamInset = inset;
	copyTitle(column);
	card.style.margin = `0 ${inset}px 18px`;
}

/** Puts a card back where it belongs, when Steam added panels later. */
export function keepSidePlace(card: HTMLElement, bottom: boolean) {
	const column = card.parentElement;
	if (!column) return;
	fitSide(card, column);
	const before = sideBefore(column, card.id, bottom);
	if (card.nextElementSibling !== before) column.insertBefore(card, before);
}

/** Steam's own class name of the column, when its code still tells ('' = it doesn't). */
let steamClass: string | undefined;
function byClass(doc: Document): HTMLElement | undefined {
	if (steamClass === undefined) {
		try {
			steamClass = String((findClassModule((m: any) => m?.RightColumn && m.LeftColumn && m.ColumnContainer) as any)?.RightColumn ?? '');
		} catch {
			steamClass = '';
		}
	}
	if (!/^[\w-]+$/.test(steamClass)) return undefined;
	for (const e of Array.from(doc.querySelectorAll<HTMLElement>(`.${steamClass}`))) {
		if (e.getBoundingClientRect().width > 0) return e;
		// a theme that spreads the panels over the page: the column has no box of its own, its panels do
		// (what it is in can be spread the same way: the first real box around it says whether the page is shown)
		let box: Element | null = e;
		while (box && getComputedStyle(box).display === 'contents') box = box.parentElement;
		if (box !== e && box?.getBoundingClientRect().width) return e;
	}
	return undefined;
}

/** class of the column found on an earlier visit (same Steam build, same class; works in every language) */
let columnClass = '';

/** One look for every card in that column. The class names differ per card, the values never do. */
export const sideCardCss = (root: string, c: { title: string; link?: string; body: string; tile: string; value: string; label: string }) => `
${root} .${c.title}{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;line-height:18px;letter-spacing:var(--vk-side-space,.84px);text-transform:uppercase;color:var(--vk-side-title,#8b929a);font-weight:600;padding:0 0 8px;border-bottom:1px solid var(--sph-title-line,rgba(255,255,255,.1));margin-bottom:10px}
${c.link ? `${root} .${c.title} ${c.link}{color:var(--sph-accent);cursor:pointer;text-transform:none;letter-spacing:0;font-size:12px;font-weight:400;white-space:nowrap}
${root} .${c.title} ${c.link}:hover{text-decoration:underline}
` : ''}${root} .${c.body}{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:12px}
${root} .${c.tile}{background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:9px 6px;text-align:center;min-width:0}
${root} .${c.value}{font-size:16px;font-weight:600;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
${root} .${c.label}{margin-top:3px;font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
${root} :focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
/* a small Steam window: the column is about 190 px inside, so three tiles need smaller words */
${root} .${c.body}{container-type:inline-size}
@container (max-width:240px){
${root} .${c.tile}{padding:8px 2px}
${root} .${c.value}{font-size:14px}
${root} .${c.label}{font-size:11px;letter-spacing:0;text-transform:none;white-space:normal;line-height:14px}
}
`;

/** The right-hand column of the library game page (Friends who play, Achievements, ...). */
export function sideColumn(doc: Document, selfId: string, byShape: boolean): { column: HTMLElement; inset: number } | undefined {
	const vw = doc.documentElement.clientWidth;
	// by Steam's own name for it: any language, and wherever a theme puts it
	let column = byClass(doc);
	// 0) any language, no measuring of the page: the column found before, or the one another Vaporkit card is in
	if (!column && columnClass) {
		const c = doc.querySelector(`.${columnClass}`) as HTMLElement | null;
		const r = c?.getBoundingClientRect();
		if (c && r && r.width > 0 && r.left > vw * 0.5) column = c;
	}
	if (!column) {
		const sib = Array.from(doc.querySelectorAll(SIDE_CARDS)).find((e) => e.id !== selfId)?.parentElement;
		if (sib && sib.getBoundingClientRect().width > 0) column = sib;
	}
	const climb = (start: HTMLElement) => {
		let el: HTMLElement | null = start;
		for (let i = 0; el && el.parentElement && i < 12; i++, el = el.parentElement) {
			const w = el.getBoundingClientRect().width;
			const pw = el.parentElement.getBoundingClientRect().width;
			if (w >= 220 && w <= 620 && pw > w * 1.5) return el;
		}
		return undefined;
	};
	// 1) by a panel title Steam shows there (English client)
	const bar = (playSectionClasses as any)?.PlayBar;
	const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
	for (let n = column ? null : walker.nextNode(); n && !column; n = walker.nextNode()) {
		const t = (n.textContent || '').trim();
		if (t.length > 24 || !SIDE_TITLES.test(t)) continue;
		const el = n.parentElement;
		// (the play bar has an "Achievements" too)
		if (!el || el.closest(SIDE_CARDS) || (bar && el.closest(`.${bar}`))) continue;
		const r = el.getBoundingClientRect();
		if (r.width === 0 || r.left < vw * 0.5) continue;
		column = climb(el);
	}
	// 2) by shape (any language): a narrow, tall block on the right, below the play bar (same rule as Notes and Playtime).
	// Measures many elements, so it is the last resort; the class it finds is remembered, so this runs about once.
	const top = !column && byShape ? playBarBottom(doc) : 0;
	if (!column && byShape && top) {
		let bestH = 0;
		doc.querySelectorAll('div').forEach((d) => {
			const r = d.getBoundingClientRect();
			if (r.width < 240 || r.width > 620 || r.height < 200 || r.left < vw * 0.55 || r.top < top - 5) return;
			const p = d.parentElement;
			if (!p || p.getBoundingClientRect().width < r.width * 1.5) return;
			if (r.height > bestH) {
				bestH = r.height;
				column = d as HTMLElement;
			}
		});
	}
	if (!column) return undefined;
	const cls = Array.from(column.classList).find((c) => /^[\w-]+$/.test(c));
	if (cls && doc.querySelectorAll(`.${cls}`).length === 1) columnClass = cls;
	// line up with Steam's own panels in the column
	steamInset = measureInset(column) ?? steamInset;
	return { column, inset: steamInset };
}

/** Enter and Space press what is not a real button (role="button" tabindex="0"). */
export function keyClicks(el: HTMLElement) {
	watchMouse(el.ownerDocument); // (these cards redraw by themselves: see whenFree)
	el.addEventListener('keydown', (e) => {
		const t = e.target as HTMLElement;
		if ((e.key !== 'Enter' && e.key !== ' ') || t.getAttribute('role') !== 'button' || t.tagName === 'BUTTON') return;
		e.preventDefault();
		e.stopPropagation();
		t.click();
	});
}
