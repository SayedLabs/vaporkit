// A short note at the bottom of the main Steam window, in the suite's colours. One at a time per id.
import { currentPrice } from '../../features/price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../features/price/shared/theme';

export interface Notice {
	setText: (t: string) => void;
	close: () => void;
}

/** Height of the bar at the bottom of Steam (downloads, Friends & Chat): notices stay above it. */
const FOOTER = 62;

/** Where a notice in the bottom right corner goes: above the ones that are already there. */
export function cornerBottom(doc: Document, id: string): number {
	const others = Array.from(doc.querySelectorAll<HTMLElement>('#sph-toast,#slc-toast,#sfk-toast')).filter((n) => n.id !== id);
	const view = doc.defaultView;
	return others.reduce((b, n) => Math.max(b, (view?.innerHeight ?? 0) - n.getBoundingClientRect().top + 10), FOOTER + 14);
}

/** With an action it gets one button and stays longer. ms: how long it stays (0 = until closed). */
export function notice(doc: Document, text: string, o: { id: string; bad?: boolean; action?: { label: string; run: () => void }; ms?: number }): Notice {
	doc.getElementById(o.id)?.remove();
	// the suite's colours (Steam's own by default) reach it through the theme variables
	try {
		applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME);
	} catch {}
	// above the ones that are already there
	const view = doc.defaultView;
	const bottom = Array.from(doc.querySelectorAll<HTMLElement>('[data-vk-notice]')).reduce((b, n) => Math.max(b, (view?.innerHeight ?? 0) - n.getBoundingClientRect().top + 10), FOOTER + 14);
	const t = doc.createElement('div');
	t.dataset.vkNotice = '1';
	t.id = o.id;
	t.className = 'sph-ui';
	t.dataset.sphWin = 'library';
	t.setAttribute('role', 'status');
	const msg = doc.createElement('span');
	msg.textContent = text;
	t.appendChild(msg);
	t.style.cssText = `position:fixed;left:50%;bottom:${Math.round(bottom)}px;transform:translateX(-50%);z-index:9002;max-width:min(560px,90vw);padding:10px 16px;border-radius:var(--sph-radius,8px);
background:var(--sph-page,#23262e);border:1px solid var(--sph-line,rgba(255,255,255,.12));box-shadow:0 12px 32px #000a;font:13px/1.4 "Motiva Sans",Arial,sans-serif;
color:${o.bad ? 'var(--sph-bad,#ff7b7b)' : 'var(--sph-strong,#dcdedf)'};text-align:center`;
	if (o.action) {
		const { label, run } = o.action;
		const b = doc.createElement('button');
		b.type = 'button';
		b.textContent = label;
		b.style.cssText = `margin-inline-start:12px;min-height:26px;padding:2px 12px;border:0;border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff);font:inherit;cursor:pointer`;
		b.addEventListener('click', () => {
			t.remove();
			run();
		});
		t.appendChild(b);
	}
	doc.body.appendChild(t);
	const ms = o.ms ?? (o.action ? 12000 : o.bad ? 6000 : 4000);
	if (ms) setTimeout(() => t.remove(), ms);
	return { setText: (x) => (msg.textContent = x), close: () => t.remove() };
}
