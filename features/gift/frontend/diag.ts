// Startup diagnostics, kept in memory (last 400 lines). They are written to
// <Steam>/millennium-gift-history/debug/frontend_status.html only while "Save troubleshooting files" is on
// (the backend refuses otherwise), when the Gift History page opens or a scan ends.
import { mine } from '../../../frontend/suite/account';

const T0 = Date.now();
const lines: string[] = [];

export function diag(msg: string) {
	try {
		lines.push(`${((Date.now() - T0) / 1000).toFixed(1)}s ${msg}`);
		if (lines.length > 400) lines.splice(0, lines.length - 400);
	} catch {}
}

/** Write the lines collected so far to the debug file. */
export async function saveDiagnostics() {
	try {
		await mine(() => backend.saveGiftDebug('frontend_status', lines.join('\n')));
	} catch {}
}

function describe(e: any) {
	try {
		return String(e?.stack || e?.message || e).slice(0, 600);
	} catch {
		return '?';
	}
}

async function snapshot(label: string) {
	try {
		const W = window as any;
		const popups = (() => {
			try {
				return Array.from(W.g_PopupManager?.GetPopups?.() || [], (p: any) => p).map((p: any) => p?.m_strName || p?.m_strTitle || '?').join(' | ');
			} catch (e) {
				return 'err ' + describe(e);
			}
		})();
		diag(
			`[${label}] openQuickAccess=${typeof W.MILLENNIUM_API?.openQuickAccess} panels=${Object.keys(W.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS || {}).join(',')} ` +
				`mainWindow=${!!W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')} popups=${popups}`,
		);
	} catch {}
}

export function startDiagnostics() {
	try {
		diag('frontend module loaded');
		window.addEventListener('millennium-main-window-ready', () => diag('event millennium-main-window-ready'));
		window.addEventListener('millennium-quick-access-ready', () => diag('event millennium-quick-access-ready'));
		window.addEventListener('millennium-plugin-crash', (e: any) => diag(`event plugin-crash ${JSON.stringify(e?.detail)}`));
		for (const t of [5000, 30000, 120000]) setTimeout(() => snapshot(`${t / 1000}s`), t);
	} catch {}
}

export async function timed<T>(name: string, p: Promise<T>): Promise<T> {
	const t = Date.now();
	diag(`${name} start`);
	try {
		const r = await p;
		diag(`${name} done in ${Date.now() - t}ms`);
		return r;
	} catch (e) {
		diag(`${name} failed in ${Date.now() - t}ms: ${describe(e)}`);
		throw e;
	}
}
