// The Vaporkit button at the top right of the main Steam window, just left of your profile picture, and
// (only when turned on in the Overview) two more: Millennium settings and Millennium's plugins & themes panel.
// They look like Steam's own buttons there (the same classes are borrowed from Steam's button next to them).

import { findClassModule } from 'millennium';
import { contrast } from './fit';
import { onPulse } from './pulse';

const W = window as any;
const ID = 'sls-top';

const ICONS = {
	// Millennium settings: sliders
	mill: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
	// plugins & themes: puzzle piece
	lib: '<path d="M10 4a2 2 0 114 0v2h4v4h-2a2 2 0 100 4h2v4h-4v-2a2 2 0 10-4 0v2H6v-4h2a2 2 0 100-4H6V6h4z"/>',
	// suite: four tiles
	suite: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
};

const CSS = `
#${ID}{display:flex;align-items:center;gap:8px;margin:0 8px 0 0;-webkit-app-region:no-drag}
#${ID} .sls-tb{display:flex;align-items:center;justify-content:center;box-sizing:border-box;margin:0;padding:0;width:var(--vk-tb-w,32px);height:var(--vk-tb-h,24px);animation:none;cursor:pointer;color:var(--vk-tb,var(--sl-muted,#b8bcbf))}
#${ID} .sls-tb:hover{color:var(--vk-tb,var(--sl-strong,#fff))}
#${ID} .sls-tb[data-copied]:hover{filter:brightness(1.2)}
#${ID} .sls-tb svg{flex:none;width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
/* a theme moved the row: keep to its own distances, and share the room when the row is full */
#${ID}[data-moved]{margin:0;gap:inherit;flex-direction:inherit}
[data-vk-fit]>*{flex:1 1 0!important;min-width:0!important}
[data-vk-fit]>*>*{width:100%!important;min-width:0!important}
[data-vk-fit]>#${ID}{flex-grow:var(--vk-n,1)!important}
#${ID}[data-moved][data-full]>*{flex:1 1 0;min-width:0}
#${ID}[data-full] .sls-tb{width:100%}
`;

function mainDoc(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function button(doc: Document, sample: string, key: keyof typeof ICONS, tip: string, run: () => void) {
	const wrap = doc.createElement('div');
	wrap.className = 'tool-tip-source Focusable';
	const b = doc.createElement('div');
	// Steam's own button look, without the parts that belong to the announcements button
	b.className = `${sample} sls-tb`;
	b.setAttribute('role', 'button');
	b.tabIndex = 0;
	b.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		e.stopPropagation();
		b.click();
	});
	b.setAttribute('aria-label', tip);
	b.dataset.slsTip = tip; // our own tooltip (tip.ts): Steam drew the built-in one cut off
	b.dataset.sls = key;
	b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[key]}</svg>`;
	b.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		try {
			run();
		} catch (err) {
			console.warn('[Vaporkit] header button', key, err);
		}
	});
	wrap.appendChild(b);
	return wrap;
}

/**
 * The row of buttons at the top right (bell, friends, profile picture...). Steam renames its classes with updates
 * (December 2026 dropped "TitleBarControls"), so when the name is gone it is found by where it is: the parent
 * holding the most tooltip buttons in the top strip of the right half of the window.
 */
let foundRow: Element | undefined;

/** Every class name Steam uses for one of these (one name can stand in several of its style files). */
const known = new Map<string, string[]>();
function classesOf(...keys: string[]): string[] {
	const id = keys.join();
	let out = known.get(id);
	if (!out) {
		const all = new Set<string>();
		try {
			findClassModule((m: any) => {
				for (const k of keys) if (typeof m?.[k] === 'string') m[k].split(/\s+/).forEach((c: string) => /^[\w-]+$/.test(c) && all.add(c));
				return false;
			});
		} catch {}
		out = [...all];
		known.set(id, out);
	}
	return out;
}

/** The element among these that holds the most tooltip buttons (at least two). */
function busiest(tips: Element[]): Element | undefined {
	const counts = new Map<Element, number>();
	for (const t of tips) if (t.parentElement && !t.closest(`#${ID}`)) counts.set(t.parentElement, (counts.get(t.parentElement) ?? 0) + 1);
	let best: Element | undefined;
	let n = 1;
	for (const [p, c] of counts) if (c > n) (best = p), (n = c);
	return best;
}
const tipsIn = (e: Document | Element) => Array.from(e.querySelectorAll('.tool-tip-source')).filter((t) => t.getBoundingClientRect().width > 0);
function findControls(doc: Document): Element | null {
	const named = doc.querySelector('.TitleBarControls');
	if (named) return named;
	// found before and still in the window: no need to measure every button again
	if (foundRow?.isConnected && foundRow.ownerDocument === doc) {
		const r = foundRow.getBoundingClientRect();
		if (r.width > 0 && foundRow.querySelectorAll(':scope > .tool-tip-source').length >= 2) return foundRow;
	}
	const view = doc.defaultView;
	if (!view) return null;
	// by Steam's own name, wherever a theme puts it (some move it to a corner and sort the buttons into boxes)
	for (const c of classesOf('TitleBarControls'))
		for (const box of Array.from(doc.querySelectorAll(`.${c}`))) {
			const row = busiest(tipsIn(box));
			if (row) return (foundRow = row);
		}
	const row = busiest(
		tipsIn(doc).filter((t) => {
			const r = t.getBoundingClientRect();
			return r.top >= 0 && r.top <= 60 && r.left >= view.innerWidth / 2;
		}),
	);
	if (row) foundRow = row;
	return row ?? null;
}

/** The profile picture's slot in that row (the buttons go just left of it). */
function findAvatar(controls: Element): HTMLElement | null {
	const named = controls.querySelector('.AccountMenu')?.closest('.tool-tip-source') as HTMLElement | null;
	if (named) return named;
	const img = Array.from(controls.querySelectorAll('img')).find((i) => /avatar/i.test(i.src) || /avatar/i.test(i.className));
	let el: HTMLElement | null = img ?? null;
	while (el && el.parentElement !== controls) el = el.parentElement;
	return el;
}

/** Steam's button ours are modelled on, and how often the look was compared since (a theme's styles can come late). */
let model: HTMLElement | undefined;
let compared = 0;
/** What the last comparison saw: while that stays the same there is nothing to do. */
let sawLook = '';

const PAINT = ['backgroundColor', 'borderRadius'] as const;

/** Makes sure our buttons are really seen, whatever a theme does to the classes they borrow. */
function matchLook(doc: Document, box: HTMLElement) {
	const view = doc.defaultView;
	const mine = Array.from(box.querySelectorAll<HTMLElement>('.sls-tb'));
	if (!view || !mine.length) return;
	const seen = (e: HTMLElement) => {
		const r = e.getBoundingClientRect();
		const hit = r.width > 8 && r.height > 8 && doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
		return !!hit && (e.contains(hit) || hit.contains(e));
	};
	const hovered = (e?: HTMLElement) => !!e?.isConnected && e.matches(':hover');
	const art = model?.isConnected ? (model.querySelector('svg path') ?? model.querySelector('svg')) : null;
	/** everything the look depends on, only read: with a theme that has many ":has()" rules each style written and read
	 *  back costs some 40 ms, and this runs again and again */
	const looks = () => {
		const m = model?.isConnected ? view.getComputedStyle(model) : undefined;
		return JSON.stringify([
			m && [m.backgroundColor, m.backgroundImage, m.borderRadius, art && view.getComputedStyle(art).color, seen(model!)],
			mine.map((e) => {
				const c = view.getComputedStyle(e);
				return [e.className, c.backgroundColor, c.backgroundImage, c.borderRadius, c.color, seen(e)];
			}),
		]);
	};
	if (sawLook && (hovered(model) || mine.some(hovered) || looks() === sawLook)) return;
	if (model?.isConnected) {
		const m = view.getComputedStyle(model);
		const mr = model.getBoundingClientRect();
		const over = (e: HTMLElement) => {
			const r = e.getBoundingClientRect();
			return Math.min(r.right, mr.right) - Math.max(r.left, mr.left) > 4 && Math.min(r.bottom, mr.bottom) - Math.max(r.top, mr.top) > 4;
		};
		// hidden, or on top of Steam's button: those classes mean something else in this theme, so only their look is taken
		const lost = seen(model) && mine.some((e) => !seen(e) || over(e));
		// (compared, not trusted: a theme can style Steam's button by a name ours leaves out, or load after ours was drawn)
		const fix = hovered(model) ? [] : mine.filter((e) => !hovered(e));
		const want = PAINT.map((k) => m[k]);
		// all written, then all read, then all written: Steam's styles are worked out twice, not for every button
		if (lost) for (const e of mine) e.className = 'sls-tb';
		for (const e of fix) {
			// first without what was copied before: when the classes do it by themselves again, hovering works again too
			e.style.transition = 'none';
			for (const k of PAINT) e.style[k] = '';
		}
		const own = fix.map((e) => PAINT.map((k) => view.getComputedStyle(e)[k]));
		fix.forEach((e, i) => {
			PAINT.forEach((k, j) => {
				if (own[i][j] !== want[j]) e.style[k] = want[j];
			});
			e.toggleAttribute('data-copied', !!e.style.backgroundColor); // (its own hover colour can't show then)
		});
		if (fix.length) void view.getComputedStyle(fix[0]).backgroundColor;
		for (const e of fix) e.style.transition = '';
	}
	// an icon in the same tone as its button can't be seen
	const back = mine[0].style.backgroundColor || view.getComputedStyle(mine[0]).backgroundColor;
	const ink = contrast(view.getComputedStyle(mine[0]).color, back);
	if (box.style.getPropertyValue('--vk-tb') || (ink !== undefined && ink < 3)) {
		const s = art && view.getComputedStyle(art);
		// Steam's (or the theme's) own icon colour, unless it can't be seen at all; else whichever of black and white shows best
		const [black, white] = ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'];
		const plain = (contrast(white, back) ?? 0) >= 2.5 ? white : black;
		// (a see-through button says nothing about contrast: then the neighbour's colour is right as it is)
		const known = contrast(white, back) !== undefined;
		// a picture or gradient behind Steam's icon that ours doesn't have: its colour is made for that, not for the bar
		const painted = !known && !!model?.isConnected && view.getComputedStyle(model).backgroundImage !== view.getComputedStyle(mine[0]).backgroundImage;
		if (painted) box.style.removeProperty('--vk-tb');
		else if (s && (contrast(s.color, back) ?? 9) >= 2) box.style.setProperty('--vk-tb', s.color);
		else if (known) box.style.setProperty('--vk-tb', plain);
		else box.style.removeProperty('--vk-tb');
	}
	sawLook = looks();
}

/** A full row (a theme gave it a fixed width, and may move more buttons in later): everything in it gets a little smaller. */
function shareRow(row: HTMLElement, box: HTMLElement) {
	if (!box.dataset.moved) return;
	const w = String(row.clientWidth);
	if (row.dataset.vkFit) {
		if (row.dataset.vkFit === w) return;
		// another width: it may have room again
		delete row.dataset.vkFit;
		delete box.dataset.full;
	}
	if (row.scrollWidth <= row.clientWidth + 1 || !/^row/.test(getComputedStyle(row).flexDirection)) return;
	row.dataset.vkFit = w;
	box.dataset.full = '1';
}

function place(open: () => void, mill: boolean) {
	const doc = mainDoc();
	const controls = doc && findControls(doc);
	if (!doc || !controls) return;
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	const avatar = findAvatar(controls);
	let box = doc.getElementById(ID);
	// a Steam theme can show Millennium's two buttons itself (it marks that with an element with id "sl-mill"); then they are not added twice
	const showMill = mill && !doc.getElementById('sl-mill');
	if (box && box.parentElement === controls && (!avatar || box.nextElementSibling === avatar) && box.dataset.mill === String(showMill) && model?.isConnected !== false) {
		// often at first (a theme's styles can come late), then now and then (a theme setting can change them)
		if (++compared < 12 || compared % 10 === 0) matchLook(doc, box);
		shareRow(controls as HTMLElement, box);
		return;
	}
	box?.remove();
	// the plainest of Steam's buttons there: the bell carries extra classes (wider, moving), and their names say nothing
	const steam = Array.from(controls.querySelectorAll<HTMLElement>('.tool-tip-source > .Button, .tool-tip-source > div[role=button], .tool-tip-source > div')).filter((x) => !avatar?.contains(x) && x.classList.length > 0);
	// the element that really draws the button (the bell's sits inside a see-through wrapper); the narrowest one is icon-only, like ours
	const drawn = Array.from(controls.querySelectorAll<HTMLElement>('.tool-tip-source div, .tool-tip-source button')).filter((x) => {
		if (avatar?.contains(x) || x.closest(`#${ID}`) || !x.classList.length || x.offsetHeight < 20) return false;
		return !/^(transparent|rgba\(.*,\s*0\))$/.test(getComputedStyle(x).backgroundColor);
	});
	const plain = (x: HTMLElement, y: HTMLElement) => x.classList.length - y.classList.length || x.offsetWidth - y.offsetWidth;
	// names that stand for one certain button: a theme can hide or move just that one
	const own = new Set(classesOf('AnnouncementsButton', 'NotificationsButton', 'GamepadUIToggle', 'FriendsButton'));
	const sampleEl = drawn.sort(plain)[0] ?? steam.sort(plain)[0];
	const sample = sampleEl ? [...sampleEl.classList].filter((c) => !/announce|active|wave/i.test(c) && !own.has(c)).join(' ') : 'Button';
	const api = W.MILLENNIUM_API;
	box = doc.createElement('div');
	box.id = ID;
	box.dataset.mill = String(showMill);
	if (showMill) {
		box.append(
			button(doc, sample, 'mill', 'Millennium settings', openMillennium),
			button(doc, sample, 'lib', 'Millennium plugins & themes', () => {
				try {
					Promise.resolve(api.openQuickAccess()).catch(() => W.SteamClient?.URL?.ExecuteSteamURL?.('steam://millennium/sidebar'));
				} catch {
					W.SteamClient?.URL?.ExecuteSteamURL?.('steam://millennium/sidebar');
				}
			}),
		);
	}
	box.append(button(doc, sample, 'suite', 'Vaporkit settings', open));
	const at = controls.getBoundingClientRect();
	const moved = at.top > 60;
	if (moved) box.dataset.moved = '1';
	if ((controls as HTMLElement).dataset.vkFit) box.dataset.full = '1'; // (drawn again in a row that was full)
	box.style.setProperty('--vk-n', String(box.childElementCount));
	// a theme with bigger (or smaller) buttons
	if (sampleEl && Math.abs(sampleEl.offsetHeight - 24) > 4 && sampleEl.offsetHeight <= 60 && sampleEl.offsetWidth >= 20 && sampleEl.offsetWidth <= 80) {
		box.style.setProperty('--vk-tb-w', `${sampleEl.offsetWidth}px`);
		box.style.setProperty('--vk-tb-h', `${sampleEl.offsetHeight}px`);
	}
	if (avatar) controls.insertBefore(box, avatar);
	else controls.insertBefore(box, moved ? null : controls.firstChild);
	model = sampleEl;
	compared = 0;
	sawLook = '';
	matchLook(doc, box);
	shareRow(controls as HTMLElement, box);
}

/** Millennium's settings page in the main window (also from the Store, where Navigation.Navigate goes nowhere). */
function openMillennium() {
	try {
		const w = W.SteamUIStore?.WindowStore?.MainWindowInstance;
		if (typeof w?.Navigate === 'function') return w.Navigate('/millennium/settings');
	} catch {}
	W.MILLENNIUM_API?.Navigation?.Navigate?.('/millennium/settings');
}

let timer: (() => void) | undefined;
let opener: () => void = () => {};
let withMill: () => boolean = () => false;

/** Safe to call again: a changed setting (Millennium's buttons on or off) is drawn at once. */
export function startHeader(open: () => void, millButtons: () => boolean = () => false) {
	opener = open;
	withMill = millButtons;
	const run = () => {
		try {
			place(opener, withMill());
		} catch {}
	};
	run();
	if (timer) return;
	// Steam re-draws its title bar now and then (and the window can be closed and opened again)
	timer = onPulse(run);
}

export function stopHeader() {
	timer?.();
	timer = undefined;
	const doc = mainDoc();
	doc?.getElementById(ID)?.remove();
	doc?.querySelectorAll('[data-vk-fit]').forEach((e) => e.removeAttribute('data-vk-fit'));
}
