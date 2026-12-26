// Tiny helpers for "who is signed in", kept apart so a profile page loads nothing more until you open Presets.
const W = window as any;

/** One of the page's own settings (#application_config data-*), parsed when it is JSON. */
export function appConfig(name: string): any {
	const el = document.getElementById('application_config');
	const raw = el?.getAttribute(`data-${name}`);
	if (!raw) return undefined;
	try {
		return JSON.parse(raw);
	} catch {
		return raw;
	}
}

/** SteamID64 of the signed-in account ('' when signed out). */
export function mySid(): string {
	const a = typeof W.g_steamID === 'string' ? W.g_steamID : '';
	if (/^\d{17}$/.test(a)) return a;
	const u = appConfig('userinfo');
	const b = u && typeof u === 'object' && u.logged_in !== false ? String(u.steamid ?? '') : '';
	return /^\d{17}$/.test(b) ? b : '';
}
