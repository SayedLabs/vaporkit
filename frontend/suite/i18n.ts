// Other languages for Vaporkit's own text.
//
// The features are written in English. When another language is chosen, its dictionary (lang/<code>.ts) is
// loaded and the English text inside Vaporkit's own boxes is replaced as it is drawn (a box added deep in a page may show English for a moment).
// With English nothing here runs and no dictionary is loaded. Steam's own text is never touched, and neither is
// what you typed (notes, search boxes) or the names of your games.
//
// A new language: copy lang/ar.ts, translate the right side, add it to LANGS.
import { tooOften } from './often';

export type Lang = 'en' | 'ar';
export const LANGS: { id: Lang; name: string; rtl?: boolean }[] = [
	{ id: 'en', name: 'English' },
	{ id: 'ar', name: 'العربية', rtl: true },
];
interface Pack {
	default: Record<string, string>;
	/** last touch on a finished sentence (plural forms after a number) */
	finish?: (s: string) => string;
	/** dates and hours as this language writes them */
	dates?: (s: string) => string;
}
const LOAD: Record<Exclude<Lang, 'en'>, () => Promise<Pack>> = {
	ar: () => import('./lang/ar'),
};
export const normalizeLang = (v: unknown): Lang => (LANGS.some((l) => l.id === v) ? (v as Lang) : 'en');

interface Pattern {
	/** has a \" · \" of its own */
	dot: boolean;
	re: RegExp;
	/** the longest fixed part: a quick test before the regular expression */
	lit: string;
	size: number;
	/** a heading with one value: "Most: {0}" */
	lead: boolean;
	/** begins with a value: that value must then be a number, or any sentence would do */
	open: boolean;
	/** the order the values have in the English text */
	slots: number[];
	out: string;
}

let lang: Lang = 'en';
let rtl = false;
let dict: Map<string, string> | undefined;
let patterns: Pattern[] = [];
let cache = new Map<string, string | null>();
let isName: (s: string) => boolean = () => false;
let finish: (s: string) => string = (s) => s;
let dates: (s: string) => string = (s) => s;
let epoch = 0;

const LRI = '\u2066';
const PDI = '\u2069';
const ARABIC = /[\u0600-\u06ff]/;
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function build(d: Record<string, string>) {
	dict = new Map();
	patterns = [];
	cache = new Map();
	for (const [en, out] of Object.entries(d)) {
		if (!/\{\d+\}/.test(en)) {
			dict.set(en, out);
			continue;
		}
		const parts = en.split(/\{\d+\}/);
		// "{0} day{1} ago": {1} is only the plural ending, and what stands before the counted word is a number
		const plural = (i: number) => /(second|minute|hour|day|week|month|year|game|picture|session|change|preset|part|file|region|report|purchase|collection|showcase)$/.test(parts[i]) && !/^[a-z]/i.test(parts[i + 1]);
		const slot = (i: number) =>
			plural(i) ? '(s|es|)' : /^ (second|minute|hour|day|week|month|year|game|picture|session|change)s?(?![a-z])/.test(parts[i + 1]) ? '(\\d[\\d.,]*)' : '([\\s\\S]*?)';
		patterns.push({
			re: new RegExp(`^${parts.map((p, i) => escRe(p) + (i < parts.length - 1 ? slot(i) : '')).join('')}$`),
			lit: parts.reduce((a, b) => (b.length > a.length ? b : a), ''),
			size: parts.join('').length,
			dot: en.includes('·'),
			open: en.startsWith('{0}'),
			lead: /^[A-Z][A-Za-z ]+: \{0\}\.?$/.test(en),
			slots: (en.match(/\{\d+\}/g) ?? []).map((x) => Number(x.slice(1, -1))),
			out,
		});
	}
	// the most exact one first: "{0} days ago" before "{0} ago"
	patterns.sort((a, b) => b.size - a.size);
}

/** Lengths of time and counts: 12h 30m, 45 min, 3.5 h. */
function units(s: string): string | undefined {
	if (lang !== 'ar') return undefined;
	const m = /^(\d[\d,.]*)\s?h(?:rs?|ours?)?(?:\s(\d+)\s?m(?:in)?)?$/.exec(s);
	if (m) return m[2] ? `${m[1]} س ${m[2]} د` : `${m[1]} س`;
	const n = /^(\d[\d,.]*)\s?m(?:in)?$/.exec(s);
	return n ? `${n[1]} د` : undefined;
}

/** A value inside an Arabic sentence that is not Arabic itself (-25%, $4.99, a game's name) keeps its own order. */
const hold = (v: string) => {
	if (!rtl || !v || ARABIC.test(v) || !/[^\d\s]/.test(v)) return v;
	// (a separator in front of it belongs to the sentence)
	const [, sep, rest] = /^(\s*(?:· )?)([\s\S]*)$/.exec(v)!;
	return rest ? sep + LRI + rest + PDI : v;
};

/** A date or an hour and nothing else, in the chosen language. */
function onlyDate(s: string): string | undefined {
	if (!/\d|^\s*[A-Z][a-z]+\s*$/.test(s)) return undefined;
	const d = dates(s);
	return d !== s && !/[A-Za-z]/.test(d) ? d : undefined;
}

/** A value that is not Vaporkit's own text: a date in the chosen language, anything else as it is. */
const value = (v: string) => (isName(v.trim()) ? undefined : onlyDate(v)) ?? hold(v);

function find(s: string, depth: number): string | undefined {
	const hit = dict!.get(s);
	if (hit !== undefined) return hit;
	const u = units(s);
	if (u) return u;
	// a value that is a game's name, or a very long text, is nobody's sentence
	if (s.length > 1200 || isName(s)) return undefined;
	// the heading of the column a table is sorted by
	const sorted = /^(.+) ([▾▴])$/.exec(s);
	const head0 = sorted && find(sorted[1], depth + 1);
	if (head0) return `${head0} ${sorted![2]}`;
	// parts next to each other ("34 left · 11h played") are read one by one, unless a sentence of ours has such a dot itself
	const parts = s.split(' · ');
	const sentence = (whole: boolean): string | undefined => {
		for (const p of patterns) {
			if (!whole && !p.dot) continue;
			if (p.size >= s.length + 1 || !s.includes(p.lit)) continue;
			const m = p.re.exec(s);
			if (!m) continue;
			// something like "{0} of {1}" must not catch any sentence that has the word in it
			if (p.size < 12 && !p.lead && !m.slice(1).every((v) => (p.open ? /^([^A-Za-z]*|[A-Z]{2,3} ?)\d/ : /\d/).test(v.trim()) || v.length < 2 || /^[A-Z]{3}$/.test(v) || dict!.has(v.trim()) || onlyDate(v))) continue;
			const val: Record<number, string> = {};
			p.slots.forEach((n, i) => {
				const v = m[i + 1];
				const t = v.trim();
				const tr = t && depth < 3 ? find(t, depth + 1) : undefined;
				val[n] = tr === undefined ? value(v) : v.replace(t, () => tr);
			});
			return p.out.replace(/\{(\d+)\}/g, (_, n) => val[n] ?? '');
		}
		return undefined;
	};
	const said = sentence(parts.length < 2 || depth > 2);
	if (said !== undefined || depth > 2) return said;
	// a day or a name with its value ("Dec 22: 1h 5m")
	if (parts.length > 1) {
		const done = parts.map((p) => (isName(p) ? undefined : find(p, depth + 1)));
		// (some are in the dictionary with the dot in front, as pages that show them on their own write them)
		parts.forEach((p, i) => {
			if (i && done[i] === undefined && !isName(p)) done[i] = find(`· ${p}`, depth + 1)?.replace(/^· /, '');
		});
		return done.some((x) => x !== undefined) ? done.map((x, i) => x ?? value(parts[i])).join(' · ') : sentence(true);
	}
	const pair = /^([^:]{1,60}|.*\d.*): (.+)$/.exec(s);
	// (a game can be called "Rising Storm 2: Vietnam": only a day, or a word of Vaporkit's own, may stand in front)
	const head = pair && (dict!.get(pair[1]) ?? onlyDate(pair[1]) ?? (units(pair[2]) && value(pair[1])));
	const rest = head && (find(pair![2], depth + 1) ?? value(pair![2]));
	return head ? `${head}: ${rest}` : undefined;
}

/** The text in the chosen language; text that is not in the dictionary comes back as it is. */
export function tr(text: string): string {
	if (!dict || !text) return text;
	const known = cache.get(text);
	if (known !== undefined) return known ?? text;
	let out: string | undefined;
	const t = text.replace(/\s+/g, ' ').trim();
	if (t && /[A-Za-z]/.test(t)) {
		// several lines (tooltips): line by line, unless that leaves some of it in English
		const lines = text.includes('\n') ? text.split('\n') : [];
		const each = lines.filter((l) => l.trim()).length > 1 ? lines.map((l) => (l.trim() ? tr(l) : l)) : undefined;
		const r = each?.every((l, i) => !l.trim() || l !== lines[i]) ? undefined : find(t, 0);
		if (r !== undefined) out = (/^\s/.test(text) ? ' ' : '') + finish(r) + (/\s$/.test(text) ? ' ' : '');
		else if (each) out = each.join('\n');
	}
	if (out === undefined && !isName(t)) out = onlyDate(text);
	// a number with a sign, or a word that starts or ends with one ("hero?"): its order stays as it is
	if (out === undefined && rtl && (/\d/.test(t) ? /[^\d\s]/ : /^[^A-Za-z\s].*[A-Za-z]|[A-Za-z].*[^A-Za-z\s]$/).test(t) && !ARABIC.test(t) && !t.includes(LRI)) out = LRI + text + PDI;
	// "-50%" inside an Arabic sentence: the sign stays on its side
	else if (out !== undefined && rtl) out = out.replace(/(?<![\u2066\w-])[-−+]\d[\d.,]*%?/g, (m) => LRI + m + PDI);
	if (out === text) out = undefined;
	if (cache.size > 5000) cache.clear();
	cache.set(text, out ?? null);
	return out ?? text;
}

// ---------------------------------------------------------------- the boxes on screen

/** Every box Vaporkit adds. */
const ROOTS =
	'.sph-ui,.pp-ui,#sls-top,#sls-back,#sph-lib-card,#sqn-panel,#pti-card,#sach-card,#sfc-card,#slb-ctl,#slb-menu,#gift-history-library-badge,#pti-win,#sach-all,#sga-hero-btn,#sqn-pill,#sqn-pop,#sph-lib-card-pick,#sga-back,#sld-stat,#slp-stat,#sbp-row,.slt-save';
/** What you typed, names that are not Vaporkit's (games, achievements), and code. */
const SKIP = 'textarea,[contenteditable=true],.qn-view,[data-no-i18n],.gn,.ag-n,.ss-gn,style,script,code';
const ATTRS = ['title', 'placeholder', 'aria-label', 'data-sls-tip'];

/** node -> its English text and what was put there */
let texts = new WeakMap<Node, { en: string; out: string }>();
let attrs = new WeakMap<Element, Record<string, { en: string; out: string }>>();
const roots = new Map<Element, MutationObserver>();
const docs = new Map<Document, () => void>();

function doText(n: Node) {
	const now = n.nodeValue ?? '';
	const last = texts.get(n);
	if (!now.trim() || last?.out === now) return;
	if ((n.parentElement as Element | null)?.closest(SKIP)) return;
	const out = tr(now);
	if (out === now) return void texts.delete(n);
	// (the same English put back again and again by another script)
	if (last?.en === now && tooOften(n, 20, 5000)) return;
	texts.set(n, { en: now, out });
	n.nodeValue = out;
}

function doAttr(el: Element, a: string) {
	const now = el.getAttribute(a);
	if (!now || el.closest('[data-no-i18n]')) return;
	const rec = attrs.get(el);
	if (rec?.[a]?.out === now) return;
	let out = tr(now);
	if (out === now) return;
	// (text boxes are left to right, for what is typed in them)
	if (rtl && a === 'placeholder' && el.tagName === 'INPUT' && ARABIC.test(out)) out = `\u2067${out}\u2069`;
	if (rec?.[a]?.en === now && tooOften(el, 20, 5000)) return;
	attrs.set(el, { ...rec, [a]: { en: now, out } });
	el.setAttribute(a, out);
}

function walk(node: Node) {
	if (node.nodeType === 3) return doText(node);
	if (node.nodeType !== 1) return;
	const el = node as Element;
	for (const a of ATTRS) if (el.hasAttribute(a)) doAttr(el, a);
	if (el.matches(SKIP)) return;
	for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
}

const OBSERVE = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS };

/** Translate a box now and whatever is drawn in it later. */
export function adopt(el: Element | null | undefined) {
	if (!dict || !el || roots.has(el)) return;
	// a box inside a box is already looked after
	for (let p = el.parentElement; p; p = p.parentElement) if (roots.has(p)) return;
	const View = el.ownerDocument.defaultView as any;
	const mo: MutationObserver = new (View?.MutationObserver ?? MutationObserver)((list: MutationRecord[]) => {
		for (const m of list) {
			if (m.type === 'characterData') doText(m.target);
			else if (m.type === 'attributes') doAttr(m.target as Element, m.attributeName!);
			else m.addedNodes.forEach(walk);
		}
	});
	roots.set(el, mo);
	style(el.ownerDocument);
	el.setAttribute('data-vk-lang', lang);
	if (rtl) el.setAttribute('dir', 'rtl');
	walk(el);
	mo.observe(el, OBSERVE);
}

function release(el: Element) {
	roots.get(el)?.disconnect();
	roots.delete(el);
}

const NAMES = '.ag-n,.ss-gn,[data-no-i18n=name],#pti-win .trow .nm span,#pti-win .vrow span,#pti-win td .gn span';

/** The classes of Steam's own on/off switch (not there on web pages). */
let toggleSel: string | undefined;
function toggles(): string {
	if (toggleSel === undefined) {
		toggleSel = '';
		try {
			// more than one of Steam's class lists has a switch: all of them are looked at
			const all: unknown[] = [];
			(window as any).MILLENNIUM_API?.findClassModule?.((x: any) => {
				if (x?.ToggleRail && x?.ToggleSwitch) all.push(x.Toggle, x.ToggleRail);
				return false;
			});
			toggleSel = [...new Set(all)].filter((c) => typeof c === 'string' && c).map((c) => `.${(c as string).split(' ')[0]}`).join();
		} catch {}
	}
	return toggleSel;
}

function style(doc: Document) {
	if (doc.getElementById('sls-lang-css') || !doc.head) return;
	const st = doc.createElement('style');
	st.id = 'sls-lang-css';
	// Arabic letters join: spacing between letters breaks the words apart. Drawings keep their left-to-right axis.
	st.textContent =
		`[data-vk-lang=ar],[data-vk-lang=ar] *{letter-spacing:0!important}` +
		`[data-vk-lang][dir=rtl] :is(svg,canvas,.chart,.heat,.sph-rg-bar,[data-ltr]){direction:ltr}` +
		// colours, links, folders and keys are typed left to right
		// Steam's switches: the knob is placed from the left, and Steam mirrors the whole switch in right-to-left windows
		(toggles() ? `[data-vk-lang][dir=rtl] :is(${toggles()}){direction:ltr;scale:none!important}` : '') +
		// names keep their own direction (the end is cut off, not the start) on the side everything else is on
		`[data-vk-lang][dir=rtl] :is(${NAMES}){direction:ltr;unicode-bidi:isolate;text-align:right}` +
		`[data-vk-lang][dir=rtl] .sa-d{text-align:right}` +
		// what you or a developer wrote takes the direction of its own first letter
		`[data-vk-lang][dir=rtl] [data-no-i18n=text]{unicode-bidi:plaintext;text-align:right}` +
		// arrows point the way the text runs
		`[data-vk-lang][dir=rtl] :is(#pti-win .nb,.sa-ga){transform:scaleX(-1)}` +
		`[data-vk-lang][dir=rtl] input{direction:ltr;unicode-bidi:plaintext;text-align:right}[data-vk-lang][dir=rtl] textarea{unicode-bidi:plaintext}`;
	doc.head.appendChild(st);
}

/** Look for new boxes (called after every heartbeat, and when a box starts to fade in). */
export function scan(doc: Document | undefined) {
	if (!dict) return;
	// boxes that are gone, and windows that were closed (their boxes still count as connected)
	const gone = (d: Document) => !d.defaultView || d.defaultView.closed;
	for (const el of [...roots.keys()]) if (!el.isConnected || gone(el.ownerDocument)) release(el);
	for (const [d, off] of [...docs])
		if (gone(d)) {
			docs.delete(d);
			try {
				off();
			} catch {}
		}
	if (!doc?.body) return;
	doc.querySelectorAll(ROOTS).forEach((el) => adopt(el));
}

/** Watch a window for boxes added to it. deep: anywhere in it (store pages, which have no heartbeat). */
export function watchDoc(doc: Document | undefined, deep = false) {
	if (!dict || !doc?.body || docs.has(doc)) return;
	const View = doc.defaultView as any;
	let queued = false;
	const mo: MutationObserver = new (View?.MutationObserver ?? MutationObserver)((list: MutationRecord[]) => {
		if (!deep) return scan(doc);
		// a busy web page: one look per frame, before it is painted, and only when something was added
		if (queued || !list.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1))) return;
		queued = true;
		View.requestAnimationFrame(() => {
			queued = false;
			scan(doc);
		});
	});
	mo.observe(doc.body, { childList: true, subtree: deep });
	// boxes added deep in a page fade in: the start of that is the moment they appear
	const onAnim = (e: Event) => {
		if (String((e as AnimationEvent).animationName).startsWith('sls-')) adopt((e.target as Element | null)?.closest?.(ROOTS));
	};
	doc.addEventListener('animationstart', onAnim, true);
	docs.set(doc, () => {
		mo.disconnect();
		doc.removeEventListener('animationstart', onAnim, true);
	});
	scan(doc);
}

/** Put the English text back everywhere. */
function restore() {
	for (const off of docs.values()) {
		try {
			off();
		} catch {}
	}
	docs.clear();
	const back = (n: Node) => {
		const t = texts.get(n);
		if (t && n.nodeValue === t.out) n.nodeValue = t.en;
		if (n.nodeType !== 1) return;
		const el = n as Element;
		const had = attrs.get(el) ?? {};
		// tip.ts moves a title the mouse was on to data-sls-tip
		if (had.title && el.getAttribute('data-sls-tip') === had.title.out) el.setAttribute('data-sls-tip', had.title.en);
		for (const [a, r] of Object.entries(had)) if (el.getAttribute(a) === r.out) el.setAttribute(a, r.en);
		for (let c = el.firstChild; c; c = c.nextSibling) back(c);
	};
	for (const el of [...roots.keys()]) {
		release(el);
		try {
			back(el);
			if (el.hasAttribute('data-vk-lang')) {
				el.removeAttribute('data-vk-lang');
				el.removeAttribute('dir');
			}
		} catch {}
	}
	texts = new WeakMap();
	attrs = new WeakMap();
}

export const currentLang = () => lang;
/** Vaporkit's text runs from right to left */
export const rtlText = () => rtl;

/** Switch language. names: tells whether a text is the name of a game (those stay as they are). */
export async function setLanguage(next: Lang, names?: (s: string) => boolean) {
	const mine = ++epoch;
	if (names) isName = names;
	if (next === lang) return;
	const d = next === 'en' ? undefined : await LOAD[next]();
	if (mine !== epoch) return;
	restore();
	lang = next;
	rtl = !!LANGS.find((l) => l.id === next)?.rtl;
	if (d) {
		build(d.default);
		finish = d.finish ?? ((s) => s);
		dates = d.dates ?? ((s) => s);
	} else {
		dict = undefined;
		patterns = [];
		cache.clear();
	}
}
