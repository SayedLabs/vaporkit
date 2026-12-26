// The notice in the corner of the Steam window: "free to keep right now" with a Claim button per game, or "added to
// your account" when the user chose that. It waits until the window is really looked at; what still waits is marked
// in the saved list, so it survives a restart.
import { mainWindowDoc, onPulse, onWebPage } from '../../../frontend/suite/pulse';
import { cornerBottom } from '../../../frontend/suite/notice';
import { loadPrice } from '../../price/frontend/store';
import { applyTheme } from '../../price/shared/theme';
import { getLog, Item, mapLog, Status, steamId } from '../shared/store';

const ID = 'sfk-toast';
const SHOW = 25000;
const MAX_ROWS = 3;
let stopWait: (() => void) | undefined;
type Claim = (i: Item) => Promise<Status | undefined>;
/** An offer nobody clicked is shown again in the next Steam sessions, this many times in all. */
const SESSIONS = 3;
/** shown since Steam started */
const seen = new Set<string>();
const key = (user: string, i: Item) => `${user}/${i.appid}/${i.at}`;

const waiting = (user: string) => getLog(user).items.filter((i) => i.tell && !seen.has(key(user, i)) && (i.status === 'claimed' || (i.live && (i.status === 'found' || i.status === 'failed'))));

export function showNotice(user: string, claim: Claim) {
	if (!waiting(user).length || stopWait) return;
	let busy = false;
	const tryNow = async () => {
		if (busy) return;
		if (steamId() !== user) return stopNotice(); // another account signed in
		const doc = mainWindowDoc();
		// a store or community page is drawn over the notice
		if (!doc?.body || doc.visibilityState !== 'visible' || onWebPage()) return;
		// it would cover the Vaporkit window
		if (doc.getElementById('sls-back')) return;
		busy = true;
		const theme = (await loadPrice()).theme;
		if (!stopWait) return; // switched off meanwhile
		stopNotice();
		const items = waiting(user);
		if (!items.length) return;
		draw(doc, items, theme, user, claim);
	};
	stopWait = onPulse(tryNow);
}

export function stopNotice() {
	stopWait?.();
	stopWait = undefined;
	mainWindowDoc()?.getElementById(ID)?.remove();
}

function draw(doc: Document, items: Item[], theme: Parameters<typeof applyTheme>[1], user: string, claim: Claim) {
	const ids = new Set(items.map((i) => i.appid));
	for (const i of items) seen.add(key(user, i));
	mapLog(user, (i) => (ids.has(i.appid) ? { ...i, shown: (i.shown ?? 0) + 1, tell: (i.status !== 'claimed' && (i.shown ?? 0) + 1 < SESSIONS) || undefined } : i));
	const told = () => mapLog(user, (i) => (ids.has(i.appid) && i.tell ? { ...i, tell: undefined } : i));

	const el = doc.createElement('div');
	el.id = ID;
	applyTheme(doc, theme, el, 'toast');
	el.setAttribute('role', 'status');
	// above another Vaporkit notice, if one is showing
	el.style.cssText = `position:fixed;right:18px;bottom:${cornerBottom(doc, ID)}px;z-index:99999;width:330px;box-sizing:border-box;background:var(--sph-float);color:var(--sph-text);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 8px 24px #000a;font:13px "Motiva Sans",Arial,sans-serif;padding:12px 14px;cursor:pointer`;
	let timer: any;
	const leaveIn = (ms: number) => {
		clearTimeout(timer);
		timer = setTimeout(() => el.remove(), ms);
	};
	const add = (parent: HTMLElement, css: string, text = '', tag = 'div') => {
		const n = doc.createElement(tag);
		n.style.cssText = css;
		n.textContent = text;
		parent.appendChild(n);
		return n;
	};
	const allClaimed = items.every((i) => i.status === 'claimed');
	const head = add(el, 'display:flex;align-items:center;gap:8px;margin-bottom:8px');
	const title = add(head, 'flex:1;color:var(--sph-strong);font-size:14px;font-weight:700', allClaimed ? 'Added to your account for free' : 'Free to keep right now');
	const x = add(head, 'opacity:.6;padding:0 4px;background:none;border:0;color:inherit;font:inherit;cursor:pointer', '✕', 'button');
	x.title = 'Close';
	x.setAttribute('aria-label', 'Close');
	x.addEventListener('click', (e) => {
		e.stopPropagation();
		told();
		el.remove();
	});
	const side = 'flex:none;box-sizing:border-box;min-width:72px;min-height:26px;text-align:center;padding:2px 8px;border-radius:max(var(--sph-radius-sm,4px),3px);font:inherit;font-size:12px;border:0;';
	// offers first: they are what the user can act on
	for (const i of [...items].sort((a, b) => Number(a.status === 'claimed') - Number(b.status === 'claimed')).slice(0, MAX_ROWS)) {
		const row = add(el, 'display:flex;gap:8px;align-items:center;padding:3px 0');
		add(row, 'flex:1;min-width:0;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;line-height:1.3', i.name).title = i.name;
		if (i.was) add(row, 'color:var(--sph-muted);text-decoration:line-through;white-space:nowrap', i.was);
		const added = (n: HTMLElement, text = 'Added') => {
			n.style.cssText = side + 'background:var(--sph-deal-bg);color:var(--sph-deal)';
			n.textContent = text;
			if (text === 'Added') n.dataset.done = '1';
		};
		if (i.status === 'claimed') {
			added(add(row, ''));
			continue;
		}
		const b = add(row, side + 'background:var(--sph-accent);color:var(--sph-accent-ink);cursor:pointer', 'Claim', 'button') as HTMLButtonElement;
		b.addEventListener('click', async (e) => {
			e.stopPropagation();
			if (b.disabled) return;
			b.disabled = true;
			b.textContent = '…';
			clearTimeout(timer);
			const st = await claim(i).catch(() => undefined);
			if (st === 'claimed' || st === 'owned') {
				added(b);
				if (!el.querySelector('button:not([data-done]):not([aria-label])')) title.textContent = 'Added to your account for free';
			}
			else if (st === 'pending') added(b, 'Pending');
			else {
				b.disabled = false;
				b.textContent = 'Try again';
				b.title = 'It was not added. Click the notice to see why.';
			}
			leaveIn(10000);
		});
	}
	if (items.length > MAX_ROWS) add(el, 'opacity:.7;font-size:12px;margin-top:4px', `+${items.length - MAX_ROWS} more`);
	add(el, 'color:var(--sph-accent);font-size:12px;margin-top:8px', 'Click to see the list');
	el.addEventListener('click', () => {
		told();
		el.remove();
		import('../../../frontend/suite/window').then((m) => m.openSuite('freebies')).catch(() => {});
	});
	doc.body.appendChild(el);
	// the time only counts once somebody is at the window
	doc.addEventListener('pointermove', () => !timer && leaveIn(SHOW), { once: true });
}
