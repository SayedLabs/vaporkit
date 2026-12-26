// Finds the big header picture of a Library game page. Shared by every feature that puts something on it.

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
