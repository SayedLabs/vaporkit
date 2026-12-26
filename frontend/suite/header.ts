// The Vaporkit button at the top right of the main Steam window, just left of your profile picture, and
// (only when turned on in the Overview) two more: Millennium settings and Millennium's plugins & themes panel.
// They look like Steam's own buttons there (the same classes are borrowed from Steam's button next to them).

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
#${ID} .sls-tb{display:flex;align-items:center;justify-content:center;box-sizing:border-box;margin:0;padding:0;width:32px;height:24px;animation:none;cursor:pointer;color:var(--sl-muted,#b8bcbf)}
#${ID} .sls-tb:hover{color:var(--sl-strong,#fff)}
#${ID} .sls-tb svg{flex:none;width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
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
function findControls(doc: Document): Element | null {
	const named = doc.querySelector('.TitleBarControls');
	if (named) return named;
	// found before and still in the window: no need to measure every button again
	if (foundRow?.isConnected && foundRow.ownerDocument === doc) {
		const r = foundRow.getBoundingClientRect();
		if (r.width > 0 && r.top >= 0 && r.top <= 60 && foundRow.querySelectorAll(':scope > .tool-tip-source').length >= 2) return foundRow;
	}
	const view = doc.defaultView;
	if (!view) return null;
	const counts = new Map<Element, number>();
	for (const t of Array.from(doc.querySelectorAll('.tool-tip-source'))) {
		if (t.closest(`#${ID}`)) continue;
		const r = t.getBoundingClientRect();
		if (!r.width || r.top < 0 || r.top > 60 || r.left < view.innerWidth / 2) continue;
		const p = t.parentElement;
		if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
	}
	let best: Element | null = null;
	let n = 1;
	for (const [p, c] of counts) if (c > n) (best = p), (n = c);
	if (best) foundRow = best;
	return best;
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
	if (box && box.parentElement === controls && (!avatar || box.nextElementSibling === avatar) && box.dataset.mill === String(showMill)) return;
	box?.remove();
	// the plainest of Steam's buttons there: the bell carries extra classes (wider, moving), and their names say nothing
	const steam = Array.from(controls.querySelectorAll<HTMLElement>('.tool-tip-source > .Button, .tool-tip-source > div[role=button], .tool-tip-source > div')).filter((x) => !avatar?.contains(x) && x.classList.length > 0);
	// the element that really draws the button (the bell's sits inside a see-through wrapper); the narrowest one is icon-only, like ours
	const drawn = Array.from(controls.querySelectorAll<HTMLElement>('.tool-tip-source div, .tool-tip-source button')).filter((x) => {
		if (avatar?.contains(x) || x.closest(`#${ID}`) || !x.classList.length || x.offsetHeight < 20) return false;
		return !/^(transparent|rgba\(.*,\s*0\))$/.test(getComputedStyle(x).backgroundColor);
	});
	const plain = (x: HTMLElement, y: HTMLElement) => x.classList.length - y.classList.length || x.offsetWidth - y.offsetWidth;
	const sampleEl = drawn.sort(plain)[0] ?? steam.sort(plain)[0];
	const sample = sampleEl ? [...sampleEl.classList].filter((c) => !/announce|active|wave/i.test(c)).join(' ') : 'Button';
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
	if (avatar) controls.insertBefore(box, avatar);
	else controls.insertBefore(box, controls.firstChild);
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
}
