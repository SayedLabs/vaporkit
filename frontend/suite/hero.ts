// Finds the big header picture of a Library game page. Shared by every feature that puts something on it.
import { currentAppId, pagePlayBar } from './gamestat';

let hidKey = '';
let hidApp = '';
let hidSince = 0;
let hidden = 0;
/** How much of the picture's bottom lies behind the play bar, in pixels (with some pictures its box reaches further
 *  down than what you see). Measured while the page settles, then kept: scrolling moves the two differently, so
 *  nothing is measured on a page that is scrolled down. */
export function heroHidden(doc: Document, hero: HTMLElement): number {
	const key = `${currentAppId()}:${doc.documentElement.clientWidth}`;
	if (key !== hidKey) {
		hidKey = key;
		hidSince = 0;
		// another width of the same page: the old number is close until it can be measured
		if (key.split(':')[0] !== hidApp) hidden = 0;
		hidApp = key.split(':')[0];
	}
	if (hidSince && Date.now() - hidSince > 3000) return hidden;
	for (let e = hero.parentElement; e; e = e.parentElement) if (e.scrollTop > 0) return hidden;
	const bar = pagePlayBar(doc)?.getBoundingClientRect();
	if (!bar) return hidden;
	if (!hidSince) hidSince = Date.now();
	const h = hero.getBoundingClientRect();
	hidden = bar.top > h.top + h.height / 3 ? Math.max(0, Math.round(h.bottom - bar.top)) : 0;
	return hidden;
}

/** Distance from an edge of `host` to the same edge of what you see of the picture, in pixels. */
export function heroEdge(doc: Document, hero: HTMLElement, host: Element, side: 'top' | 'bottom' | 'left' | 'right'): number {
	const h = host.getBoundingClientRect();
	const p = hero.getBoundingClientRect();
	const d = side === 'bottom' ? h.bottom - p.bottom + heroHidden(doc, hero) : side === 'right' ? h.right - p.right : p[side] - h[side];
	return Math.max(0, Math.round(d));
}

/** Bottom of Steam's collection names at the picture's top right corner (screen pixels), 0 when there are none. */
export function underNames(doc: Document, hero: HTMLElement): number {
	const names = doc.querySelector('.YK98R-ezaSU-')?.getBoundingClientRect();
	const pic = hero.getBoundingClientRect();
	return names?.height && names.top >= pic.top && names.bottom < pic.top + pic.height / 2 ? names.bottom : 0;
}

/** Nothing of Steam's lies over it (also true when it is scrolled out of sight: nothing to test). */
function onTop(doc: Document, el: Element): boolean {
	const view = doc.defaultView;
	const r = el.getBoundingClientRect();
	const y = r.top + r.height / 2;
	return [0.15, 0.5, 0.85].every((f) => {
		const x = r.left + r.width * f;
		if (!view || x < 0 || y < 0 || x > view.innerWidth || y > view.innerHeight) return true;
		const hit = doc.elementFromPoint(x, y);
		return !!hit && el.contains(hit);
	});
}

/**
 * Puts something you can click on the picture. The picture sits in a scaled layer, and Steam draws its logo box and the
 * collection names over it, so what is inside it can be covered: it goes on the first parent outside that layer, and
 * one further up while a real hit test finds something over it. `seat` gives it its place there.
 */
export function putOnHero(doc: Document, hero: HTMLElement, el: HTMLElement, seat: () => void) {
	let scaled: HTMLElement | null = null;
	for (let e: HTMLElement | null = hero, i = 0; e && e !== doc.body && i < 6; e = e.parentElement, i++) {
		const t = getComputedStyle(e).transform;
		// a plain matrix(1, 0, 0, 1, 0, 0) changes nothing: only a real scale or 3D layer counts
		if (t && t !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t)) scaled = e;
	}
	const first = (scaled && scaled.parentElement !== doc.body ? scaled.parentElement : null) ?? hero;
	const put = (h: HTMLElement) => {
		if (getComputedStyle(h).position === 'static') h.style.position = 'relative';
		h.appendChild(el);
		seat();
	};
	let host: HTMLElement | null = first;
	for (let i = 0; host && host !== doc.body && i < 4; i++, host = host.parentElement) {
		const was = host.style.position;
		put(host);
		if (onTop(doc, el)) return;
		el.remove();
		host.style.position = was;
	}
	put(first); // covered everywhere
}

/** The header picture's area (null unless it is really there). The picture can be Steam's own or one you chose yourself. */
export function heroContainer(doc: Document, appid: number): HTMLElement | null {
	const ok = (e: HTMLElement | null) => !!e && e !== doc.body && e !== doc.documentElement && e.getBoundingClientRect().height >= 100 && e.getBoundingClientRect().width >= 300;
	const known = doc.querySelector('.NZMJ6g2iVnFsOOp-lDmIP') as HTMLElement | null; // class of some Steam versions
	if (ok(known)) return known;
	// Steam's own: .../<appid>/library_hero.jpg, your own: /customimages/<appid>_hero.png
	const imgs = Array.from(doc.querySelectorAll(`img[src*="/${appid}/"],img[src*="/${appid}_"],img[src*="/${appid}."],img[src*="/${appid}p."]`)) as HTMLImageElement[];
	const wide = (i: HTMLImageElement) => i.getBoundingClientRect().width > 600;
	const named = imgs.filter((i) => /library_hero|_hero\b/.test(i.src));
	const hero = named.find(wide) ?? named[0] ?? imgs.find(wide);
	let el: HTMLElement | null = hero?.parentElement ?? null;
	for (let i = 0; el && i < 6 && el.getBoundingClientRect().height < 100; i++) el = el.parentElement;
	return ok(el) ? el : null;
}
