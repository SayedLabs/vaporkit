// Optional low disk space notice. Off by default; when on, it is one cheap Steam call at start and every 6 hours.
import { diskKey, field, fmtBytes, rawFolders } from '../shared/data';
import { onWebPage } from '../../../frontend/suite/pulse';
import { cornerBottom } from '../../../frontend/suite/notice';
import { asObj, normalizeSettings, Settings } from '../shared/settings';
import { loadSharedTheme, scopedCss } from './look';

const W = window as any;
const HOUR = 3600 * 1000;
let started = false;
let warned = new Set<string>();
let retry: any; // one pending retry at most while the window is hidden

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Check now. Pass the settings when they are already known (e.g. just changed in the menu). */
export async function checkSpace(given?: Settings, remember = true) {
	const s = given ?? normalizeSettings(asObj(await backend.cleanerGetSettings()));
	if (!s.lowSpaceGB) return;
	const limit = s.lowSpaceGB * 1024 ** 3;
	// one entry per physical disk, even with several Steam folders on it
	const byDisk = new Map<string, { label: string; free: number }>();
	for (const f of await rawFolders()) {
		const cap = Number(field(f, 'Capacity')) || 0;
		const free = Number(field(f, 'FreeSpace')) || 0;
		const key = diskKey(f);
		if (cap > 0 && free < limit && !byDisk.has(key)) byDisk.set(key, { label: String(f.strDriveName || f.strFolderPath || 'Steam drive'), free });
	}
	// a disk that has enough space again may warn again later
	warned = new Set([...warned].filter((k) => byDisk.has(k)));
	// from the menu (remember = false) show every low disk, even ones already warned about
	const fresh = [...byDisk].filter(([k]) => !remember || !warned.has(k));
	if (!fresh.length) return;
	const doc = mainDocument();
	// a check from the menu runs with the web page already hidden behind the settings window
	if (!doc?.body || doc.visibilityState === 'hidden' || (remember && onWebPage())) {
		// Steam window minimised or closed to the tray, or a store/community page covers the notice:
		// nobody would see it, don't count it as seen; one retry in 5 min
		if (remember && !retry) retry = setTimeout(() => ((retry = undefined), run()), 5 * 60000);
		return;
	}
	const theme = (s.lookShared && (await loadSharedTheme('toast'))) || s.theme;
	doc.getElementById('slc-toast')?.remove();
	const el = doc.createElement('div');
	el.id = 'slc-toast';
	el.className = 'sph-ui slc';
	el.dataset.sphWin = 'cleaner';
	el.setAttribute('role', 'status');
	el.style.cssText =
		`position:fixed;right:18px;bottom:${cornerBottom(doc, 'slc-toast')}px;` +
		'z-index:99999;width:330px;box-sizing:border-box;background:var(--sph-float);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 8px 24px #000a;padding:12px 14px;cursor:pointer';
	el.innerHTML =
		`<style>${scopedCss(theme)}</style>` +
		`<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b style="color:var(--sph-strong);font-size:14px">Low disk space</b><button type="button" data-close="1" title="Close" aria-label="Close" style="margin-inline-start:auto;opacity:.7;padding:0 4px;background:none;border:0;color:inherit;font:inherit;cursor:pointer">✕</button></div>` +
		fresh
			.map(
				([, d]) =>
					`<div style="display:flex;gap:8px;padding:2px 0"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.label)}</span><b style="color:var(--sph-bad)">${fmtBytes(d.free)} free</b></div>`,
			)
			.join('') +
		`<div style="color:var(--sph-muted);font-size:12px;margin-top:8px">Click here, or open Vaporkit → Library Cleaner, to see what you can remove.</div>`;
	el.addEventListener('click', (e) => {
		el.remove();
		// the ✕ only closes it; anywhere else also opens the Library Cleaner page
		if ((e.target as HTMLElement | null)?.closest?.('[data-close]')) return;
		import('../../../frontend/suite/window').then((m) => m.openSuite('cleaner')).catch(() => {});
	});
	doc.body.appendChild(el);
	// a check started from the menu may be hidden behind it: don't count it as seen
	if (remember) fresh.forEach(([k]) => warned.add(k));
	setTimeout(() => el.remove(), 20000);
}

let timer: any;
const run = () => checkSpace().catch(() => {});

/** Turn the 6-hourly check on or off. When off (the default) nothing is kept running at all. */
let touched = false; // the user changed the setting in the menu: the start-up read must not override it
export function setAlerts(on: boolean) {
	touched = true;
	if (on && !timer) timer = setInterval(run, 6 * HOUR);
	if (!on && timer) {
		clearInterval(timer);
		timer = undefined;
	}
}

/** At Steam start: one small settings read after 30 s; only if the notice is on does anything stay scheduled. */
export function startAlerts() {
	if (started) return;
	started = true;
	setTimeout(() => {
		backend
			.cleanerAlertLevel()
			.then((gb: unknown) => {
				if (touched || !(Number(gb) > 0)) return; // notice off: nothing stays scheduled
				setAlerts(true);
				run();
			})
			.catch(() => {});
	}, 30000);
}
