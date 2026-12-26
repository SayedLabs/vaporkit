// Header picture height: lets the big picture at the top of a game's page in the Library be taller than
// Steam makes it (more of the picture shows on wide screens). One style tag in the main window, nothing else.
// Steam's class names come from its own modules (found by name, so a Steam update that renames them is
// followed); if they can't be found, nothing changes.
import { findClassModule } from 'millennium';
import { getSettings, onChange } from './core';
import { mainWindowDoc, onPulse } from '../../../frontend/suite/pulse';

const CSS_ID = 'sga-hero-height';
/** most the header picture may be, per level (Steam's own is about 40% of the window width, capped) */
const HEIGHT: Record<1 | 2, string> = { 1: 'min(52vw, 720px)', 2: 'min(64vw, 960px)' };

let classes: { top?: string; img?: string; bg?: string } | undefined;
let lookedAt = 0;
function steamClasses() {
	if (classes?.top) return classes;
	// not found: look again only every 30 s (searching Steam's modules is not free)
	if (classes && Date.now() - lookedAt < 30000) return classes;
	lookedAt = Date.now();
	try {
		// TopCapsule, HeaderBackgroundImage (the picture's own box, capped at 320px by Steam) and ImgSrc all
		// live in one module (Steam client, Dec 2026)
		const mod = findClassModule((m: any) => m?.TopCapsule && m?.HeaderBackgroundImage) ?? findClassModule((m: any) => m?.TopCapsule);
		const m = mod as any;
		classes = { top: m?.TopCapsule as string | undefined, img: m?.ImgSrc as string | undefined, bg: m?.HeaderBackgroundImage as string | undefined };
	} catch {
		classes = {};
	}
	return classes;
}

function cssFor(level: 0 | 1 | 2): string {
	if (!level) return '';
	const c = steamClasses();
	if (!c.top) return '';
	const first = (cls: string) => `.${cls.split(' ')[0]}`;
	return `
${first(c.top)}{max-height:${HEIGHT[level]} !important;height:${HEIGHT[level]} !important}
${c.bg ? `${first(c.top)} ${first(c.bg)}{max-height:none !important}` : ''}
${c.img ? `${first(c.top)} .sga-hero-fill{height:100% !important}
${first(c.top)} ${first(c.img)}{height:100% !important;object-fit:cover !important}` : ''}
`;
}

/** The boxes right around the picture get a class. (A ":has(> picture)" rule would do it alone, but it is re-checked on every scroll.) */
function fill(doc: Document) {
	const c = steamClasses();
	if (!c.top || !c.img) return;
	doc.querySelectorAll(`.${c.top.split(' ')[0]} .${c.img.split(' ')[0]}`).forEach((n) => n.parentElement?.classList.add('sga-hero-fill'));
}

let applied = -1;
/** the whole feature was switched off: Steam's own height */
let stopped = false;
function tick() {
	const doc = mainWindowDoc();
	if (!doc?.head) return;
	const level = stopped ? 0 : getSettings().heroHeight;
	let el = doc.getElementById(CSS_ID) as HTMLStyleElement | null;
	if (!level) {
		el?.remove();
		applied = 0;
		return;
	}
	fill(doc);
	if (el && applied === level) return;
	const css = cssFor(level);
	if (!css) return;
	if (!el) {
		el = doc.createElement('style');
		el.id = CSS_ID;
		doc.head.appendChild(el);
	}
	el.textContent = css;
	applied = level;
}

let started = false;
export function startHero() {
	if (stopped) {
		stopped = false;
		applied = -1;
		tick();
	}
	if (started) return;
	started = true;
	onChange(() => {
		applied = -1;
		tick();
	});
	onPulse(tick);
	tick();
}

/** The whole feature is switched off: the style tag goes, the header picture is Steam's own height again. */
export function stopHero() {
	stopped = true;
	try {
		tick();
	} catch {}
}
