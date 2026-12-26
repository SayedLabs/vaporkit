// Finds the big header picture of a Library game page. Shared by every feature that puts something on it.
import { currentAppId, pagePlayBar } from './gamestat';

let hidKey = '';
let hidSince = 0;
let hidden = 0;
/** How much of the picture's bottom lies behind the play bar, in pixels (with some pictures its box reaches further
 *  down than what you see). Measured while the page settles, then kept: scrolling moves the two differently. */
export function heroHidden(doc: Document, hero: HTMLElement): number {
	const key = `${currentAppId()}:${doc.documentElement.clientWidth}`;
	if (key !== hidKey) {
		hidKey = key;
		hidSince = 0;
		hidden = 0;
	}
	if (hidSince && Date.now() - hidSince > 3000) return hidden;
	const bar = pagePlayBar(doc)?.getBoundingClientRect();
	if (!bar) return hidden;
	if (!hidSince) hidSince = Date.now();
	const h = hero.getBoundingClientRect();
	hidden = bar.top > h.top + h.height / 3 ? Math.max(0, Math.round(h.bottom - bar.top)) : 0;
	return hidden;
}

/** Where to put something you can click on the picture, best first. The picture sits in a scaled layer that Steam
 *  draws its logo box over, so anything inside it can be covered: the first parent outside that layer comes first. */
export function heroHosts(doc: Document, hero: HTMLElement): HTMLElement[] {
	let scaled: HTMLElement | null = null;
	for (let el: HTMLElement | null = hero, i = 0; el && el !== doc.body && i < 6; el = el.parentElement, i++) {
		const t = getComputedStyle(el).transform;
		// a plain matrix(1, 0, 0, 1, 0, 0) changes nothing: only a real scale or 3D layer counts
		if (t && t !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t)) scaled = el;
	}
	const hosts: HTMLElement[] = [];
	let host: HTMLElement | null = (scaled && scaled.parentElement !== doc.body ? scaled.parentElement : null) ?? hero;
	for (; host && host !== doc.body && hosts.length < 4; host = host.parentElement) hosts.push(host);
	return hosts;
}

/** Nothing of Steam's lies over the middle of it (also true when it is scrolled out of sight: nothing to test). */
export function onTop(doc: Document, el: Element): boolean {
	const view = doc.defaultView;
	const r = el.getBoundingClientRect();
	const x = r.left + r.width / 2;
	const y = r.top + r.height / 2;
	if (!view || x < 0 || y < 0 || x > view.innerWidth || y > view.innerHeight) return true;
	const hit = doc.elementFromPoint(x, y);
	return !!hit && el.contains(hit);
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
