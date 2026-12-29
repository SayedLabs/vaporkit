// Export: CSV / JSON files saved by the backend in <account folder>/exports, or copied to the clipboard.
import { letGo } from '../../../frontend/suite/focus';
import { getSettings } from '../shared/settings';
import { ExportGame, ExportInput, daysTable, exportName, gamesTable, sessionsTable, toCSV, toJSON } from '../shared/export';
import { counts, getHistory, loadHistory, totalPlayed } from './tracker';
import { handItems, loadHand } from './manual';

const W = window as any;
const SHORTCUT = 1073741824;

const ov = (appid: number) => {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
};
const nameOf = (appid: number) => String(ov(appid)?.display_name ?? `App ${appid}`);

async function input(): Promise<ExportInput> {
	const s = await getSettings();
	const h = getHistory() ?? (await loadHistory());
	await loadHand();
	const ids = new Set<number>();
	try {
		for (const a of W.appStore?.allApps ?? []) if (Number(a?.minutes_playtime_forever) > 0 && counts(Number(a.appid), s)) ids.add(Number(a.appid));
	} catch {}
	for (const d of Object.values(h.days)) for (const id of Object.keys(d.g)) ids.add(Number(id));
	for (const e of handItems()) ids.add(e.appid);
	const games: ExportGame[] = [...ids].map((appid) => {
		const o = ov(appid);
		const steamGame = appid <= 0x7fffffff && Number(o?.app_type) !== SHORTCUT;
		return {
			appid,
			name: nameOf(appid),
			total: totalPlayed(appid, s.tracking),
			// Steam's own number only; non-Steam games have none
			steam: steamGame ? (Number(o?.minutes_playtime_forever) || 0) * 60 : undefined,
			last: Number(o?.rt_last_time_played) || 0,
		};
	});
	return { h, hand: handItems(), games, name: nameOf, now: Date.now() };
}

/** Save the files. Returns the paths saved ([] = nothing could be saved). */
export async function saveExport(kind: 'csv' | 'json'): Promise<string[]> {
	const x = await input();
	const files: [string, string][] =
		kind === 'json'
			? [[exportName('data', 'json', x.now), toJSON(x)]]
			: [
					[exportName('games', 'csv', x.now), toCSV(gamesTable(x))],
					[exportName('days', 'csv', x.now), toCSV(daysTable(x))],
					[exportName('sessions', 'csv', x.now), toCSV(sessionsTable(x))],
				];
	const out: string[] = [];
	for (const [name, text] of files) {
		const p = String((await backend.ptiExport(name, text).catch(() => '')) || '');
		if (p) out.push(p.replace(/\//g, '\\'));
	}
	return out;
}

/** Text for the clipboard: per-game totals as CSV (no BOM), or the whole JSON. */
export async function exportText(kind: 'csv' | 'json'): Promise<string> {
	const x = await input();
	return kind === 'json' ? toJSON(x) : toCSV(gamesTable(x), false);
}

/** Copy text: the clipboard API first, then the old copy command. */
export async function copyText(doc: Document, text: string): Promise<boolean> {
	try {
		const nav = doc.defaultView?.navigator ?? navigator;
		if (nav.clipboard?.writeText) {
			await nav.clipboard.writeText(text);
			return true;
		}
	} catch {}
	try {
		const ta = doc.createElement('textarea');
		ta.value = text;
		ta.setAttribute('readonly', '');
		ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
		doc.body.appendChild(ta);
		ta.select();
		const ok = doc.execCommand('copy');
		letGo(ta);
		ta.remove();
		return ok;
	} catch {
		return false;
	}
}

/** Show the exports folder in Explorer (if Steam allows it). */
export function openFolder(path: string): boolean {
	const dir = path.replace(/[\\/][^\\/]*$/, '');
	try {
		const fn = W.SteamClient?.System?.OpenLocalDirectoryInSystemExplorer;
		if (typeof fn === 'function') {
			fn(dir);
			return true;
		}
	} catch {}
	return false;
}
