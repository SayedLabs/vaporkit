// Reads what is installed straight from Steam (no network, no files): install folders, sizes, last played.
import { Settings } from './settings';

const W = window as any;
const GB = 1024 ** 3;
const TB = 1024 ** 4;
const DAY = 86400;

/** One Steam library folder. Several folders can sit on the same disk (see `disk`). */
export interface Folder {
	index: number;
	/** drive letter / user label */
	label: string;
	path: string;
	/** key of the physical disk, shared by folders on the same disk */
	disk: string;
	capacity: number;
	free: number;
	/** every Steam file in this folder (games, tools, DLC, Workshop) */
	steam: number;
}

export interface Game {
	appid: number;
	name: string;
	sortAs: string;
	/** game files only */
	base: number;
	/** DLC + Workshop + staged */
	extra: number;
	/** unix seconds, 0 = no date */
	last: number;
	/** unix seconds: last played, or installed when never played */
	since: number;
	minutes: number;
	folder: number;
	tool: boolean;
}

export interface Library {
	folders: Folder[];
	games: Game[];
	at: number;
}

// Tools, runtimes and redistributables that are needed by other games.
const TOOL_IDS = new Set([
	228980, // Steamworks Common Redistributables
	1070560,
	1391110,
	1628350,
	2180100, // Steam Linux Runtime
	858280,
	930400,
	961940,
	1054830,
	1113280,
	1245040,
	1420170,
	1493710,
	1580130,
	1887720,
	2230260,
	2348590,
	2805730,
	3658110, // Proton
	250820,
	1009850, // SteamVR
]);
// EAppType bits: Tool 4, Driver 128, Config 256
const TOOL_TYPES = 4 | 128 | 256;

const num = (v: unknown) => {
	const n = Number(v);
	return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Steam sends sizes as numbers named nUsedSize, nCapacity... (Dec 2026); older builds sent text named strUsedSize... */
export const field = (o: any, name: string): unknown => o?.['n' + name] ?? o?.['str' + name];

export const hasSteamApi = () => typeof W.SteamClient?.InstallFolder?.GetInstallFolders === 'function';

/** Raw install folders (cheap: one Steam call). */
export async function rawFolders(): Promise<any[]> {
	if (!hasSteamApi()) throw new Error('This Steam version does not share its install folders.');
	const f = await W.SteamClient.InstallFolder.GetInstallFolders();
	return Array.isArray(f) ? f.filter((x) => x && x.bIsMounted !== false) : [];
}

// no drive name (some systems): capacity + folder path is stable (free space is not) and never merges two disks
export const diskKey = (f: any) => String(f.strDriveName || '').toUpperCase() || `${field(f, 'Capacity')}|${f.strFolderPath}`;

export async function loadLibrary(): Promise<Library> {
	const raw = await rawFolders();
	const folders: Folder[] = [];
	const games: Game[] = [];
	const seen = new Set<number>();
	for (const f of raw) {
		const d: Folder = {
			index: Number(f.nFolderIndex) || 0,
			label: String(f.strUserLabel || f.strDriveName || f.strFolderPath || 'Steam folder'),
			path: String(f.strFolderPath || ''),
			disk: diskKey(f),
			capacity: num(field(f, 'Capacity')),
			free: num(field(f, 'FreeSpace')),
			steam: 0,
		};
		for (const a of f.vecApps ?? []) {
			const appid = Number(a?.nAppID);
			if (!appid || seen.has(appid)) continue;
			seen.add(appid);
			let ov: any;
			try {
				ov = W.appStore?.GetAppOverviewByAppID?.(appid);
			} catch {}
			const minutes = num(ov?.minutes_playtime_forever);
			const listed = num(a.rtLastPlayed);
			// for a game that was never started, Steam's folder list gives the day it was installed as "last played"
			const installed = num(ov?.rt_last_time_played_or_installed);
			const last = num(ov?.rt_last_time_played) || (ov && !minutes && listed === installed ? 0 : listed);
			// per-game size: nUsedSize (nAppSize is the whole folder's total on current Steam)
			const base = num(field(a, 'UsedSize'));
			const extra = num(field(a, 'DLCSize')) + num(field(a, 'WorkshopSize')) + num(field(a, 'StagedSize'));
			const type = Number(ov?.app_type) || 0;
			const name = String(a.strAppName || ov?.display_name || `App ${appid}`);
			games.push({
				appid,
				name,
				sortAs: String(a.strSortAs || ov?.sort_as || name),
				base,
				extra,
				last,
				since: last || installed,
				minutes,
				folder: d.index,
				tool: TOOL_IDS.has(appid) || (type & TOOL_TYPES) !== 0,
			});
			d.steam += base + extra;
		}
		folders.push(d);
	}
	// Two folders with the same label (e.g. two on C:): add the folder path so they can be told apart.
	const count = new Map<string, number>();
	for (const d of folders) count.set(d.label, (count.get(d.label) ?? 0) + 1);
	for (const d of folders) if ((count.get(d.label) ?? 0) > 1 && d.path) d.label = d.path;
	return { folders, games, at: Date.now() };
}

/** Free space counted once per physical disk; folders with unknown size (network, odd mounts) are left out. */
export function disks(folders: { disk: string; free: number; capacity: number }[]) {
	const m = new Map<string, { free: number; capacity: number }>();
	for (const f of folders) if (f.capacity > 0 && !m.has(f.disk)) m.set(f.disk, { free: f.free, capacity: f.capacity });
	return [...m.values()];
}

/** Steam files on each disk (all folders on it), so a meter's grey part is only non-Steam files. */
export function steamPerDisk(folders: Folder[]) {
	const m = new Map<string, number>();
	for (const f of folders) m.set(f.disk, (m.get(f.disk) ?? 0) + f.steam);
	return m;
}

export const size = (g: Game, s: Settings) => g.base + (s.extras ? g.extra : 0);
export const neverPlayed = (g: Game) => g.last === 0 && g.minutes === 0;

/** whole days since the game was last played (or installed, if never played); -1 when unknown */
export const idleDays = (g: Game, now = Date.now() / 1000) => (g.since ? Math.max(0, Math.floor((now - g.since) / DAY)) : -1);

/** Bigger and longer-unplayed games come first. Never played counts as at least 1 year, an unknown date as 3 years. */
export const score = (g: Game, s: Settings) => {
	const d = idleDays(g);
	const idle = neverPlayed(g) ? Math.max(d, 365) : d < 0 ? 1095 : d;
	return (size(g, s) / GB) * (1 + Math.min(idle, 1095) / 180);
};

/** The drive filter that really applies (a saved folder that is gone counts as "all"). */
export const activeFolder = (lib: Library, s: Settings) => (s.drive !== 'all' && lib.folders.some((d) => String(d.index) === s.drive) ? s.drive : 'all');

export type Hidden = { kept: number; tools: number; folder: number; small: number; recent: number };

export function filterGames(lib: Library, s: Settings): { list: Game[]; hidden: Hidden } {
	const keep = new Set(s.keep);
	const minBytes = s.minGB * GB;
	const folder = activeFolder(lib, s);
	const hidden: Hidden = { kept: 0, tools: 0, folder: 0, small: 0, recent: 0 };
	const list = lib.games.filter((g) => {
		if (keep.has(g.appid)) return !++hidden.kept;
		if (s.hideTools && g.tool) return !++hidden.tools;
		if (size(g, s) < minBytes) return !++hidden.small;
		if (s.minDays === -1 && !neverPlayed(g)) return !++hidden.recent;
		if (s.minDays > 0) {
			const d = idleDays(g);
			if (d >= 0 && d < s.minDays) return !++hidden.recent;
		}
		// checked last, so "in other folders" only counts games that would otherwise be listed
		if (folder !== 'all' && String(g.folder) !== folder) return !++hidden.folder;
		return true;
	});
	const name = (a: Game, b: Game) => a.sortAs.localeCompare(b.sortAs, 'en', { numeric: true, sensitivity: 'base' }) || a.appid - b.appid;
	const by: Record<string, (a: Game, b: Game) => number> = {
		size: (a, b) => size(b, s) - size(a, s) || name(a, b),
		idle: (a, b) => (a.since || 0) - (b.since || 0) || name(a, b),
		score: (a, b) => score(b, s) - score(a, s) || name(a, b),
		name,
	};
	list.sort(by[s.sort] ?? by.score);
	return { list, hidden };
}

export function fmtBytes(b: number): string {
	if (b >= TB) return `${(b / TB).toFixed(2)} TB`;
	if (b >= 100 * GB) return `${Math.round(b / GB)} GB`;
	if (b >= GB) return `${(b / GB).toFixed(1)} GB`;
	return `${Math.max(0, Math.round(b / 1024 ** 2))} MB`;
}

export function fmtAgo(g: Game): string {
	const d = idleDays(g);
	if (neverPlayed(g)) return d >= 0 ? `Never played · installed ${ago(d)}` : 'Never played';
	if (g.last === 0) return 'Last played: date unknown';
	return d < 0 ? 'Last played: date unknown' : `Played ${ago(d)}`;
}

function ago(d: number): string {
	if (d < 1) return 'today';
	if (d < 2) return 'yesterday';
	if (d < 30) return `${d} days ago`;
	if (d < 335) {
		const m = Math.max(1, Math.round(d / 30.4));
		return `${m} month${m === 1 ? '' : 's'} ago`;
	}
	const y = Math.max(1, Math.round((d / 365) * 2) / 2);
	return `${y} year${y === 1 ? '' : 's'} ago`;
}

export const fmtHours = (min: number) => (min <= 0 ? '' : min < 60 ? `${min} min played` : `${Math.round(min / 60).toLocaleString('en-US')} h played`);

/** The games Steam has files of right now, per library folder that can be read. */
export async function installedIn(): Promise<Map<number, Set<number>>> {
	const m = new Map<number, Set<number>>();
	for (const f of await rawFolders()) if (Array.isArray(f.vecApps)) m.set(Number(f.nFolderIndex) || 0, new Set(f.vecApps.map((a: any) => Number(a?.nAppID))));
	return m;
}

/** Does Steam's Library itself still show this game as installed? (undefined = it doesn't say) */
export function showsInstalled(appid: number): boolean | undefined {
	try {
		const ov = W.appStore?.GetAppOverviewByAppID?.(appid);
		return ov ? !!ov.local_per_client_data?.installed : undefined;
	} catch {
		return undefined;
	}
}
/** Locked by Steam Families or parental controls: Steam would refuse. */
export function isBlocked(appid: number): boolean {
	try {
		return !!W.appStore?.GetAppOverviewByAppID?.(appid)?.BIsAppBlocked?.();
	} catch {
		return false;
	}
}

/** Can Steam be asked to uninstall from here? */
export const canUninstall = () => typeof W.SteamClient?.Installs?.OpenUninstallWizard === 'function';

/** Tells Steam to uninstall these games, the way its own Uninstall dialog does after "Uninstall" is pressed there.
 *  Nothing asks again after this: the page has already asked. */
export function removeNow(appids: number[]): boolean {
	if (!appids.length || !canUninstall()) return false;
	try {
		// Steam since December 2026: (apps, remote client, confirmed); '0' = this PC
		W.SteamClient.Installs.OpenUninstallWizard(appids, '0', true);
		return true;
	} catch (e) {
		console.error('[Vaporkit] uninstall failed', e);
		return false;
	}
}

export const openGame = (appid: number) => W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);
export const browseFolder = (index: number) => W.SteamClient?.InstallFolder?.BrowseFilesInFolder?.(index);

/** Calls back whenever Steam reports a change in an install folder (install, uninstall, move). */
export function watchFolders(cb: () => void): () => void {
	try {
		const h = W.SteamClient?.InstallFolder?.RegisterForInstallFolderChanges?.(() => cb());
		return () => {
			try {
				h?.unregister?.();
			} catch {}
		};
	} catch {
		return () => {};
	}
}
