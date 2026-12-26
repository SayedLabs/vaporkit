// Size on Disk on a Library game page: one more stat in Steam's own row (after Achievements and Players).
//
// Plain DOM on purpose (see frontend/suite/gamestat.ts). The plugin this replaces drew its stat with React and
// asked Steam's translation function for the label; Steam's December 2026 client changed what that function
// returns, and the stat crashed on every game page.
import { currentAppId, makeStat, SHORTCUT_MIN, Shown as StatShown } from '../../../frontend/suite/gamestat';
import { mainWindowDoc, onPulse, pulseNow } from '../../../frontend/suite/pulse';
import { current, onSettings } from '../shared/settings';

const W = window as any;
const ID = 'sld-stat';
const REFRESH_MIN = 30000; // Steam's sizes are read again at most this often (on a page change)
const CHANGED_MIN = 5000; // ...or this often when Steam reports a new size (an install or update just finished)

interface SteamSize {
	total: number;
	dlc: number;
	workshop: number;
	shader: number;
	folder: string;
	label: string;
	drive: string;
}
interface FolderSize {
	size: number;
	files: number;
	partial: boolean;
}

// ---------------------------------------------------------------- Steam games: Steam's own numbers

let sizes = new Map<number, SteamSize>();
let fetchedAt = 0;
let fetching: Promise<void> | undefined;
const seenSize = new Map<number, number>();

/** Read Steam's sizes again (true when a read was started). */
function refreshSteam(minAge: number): boolean {
	if (fetching || Date.now() - fetchedAt < minAge) return false;
	fetching = (async () => {
		try {
			const folders: any[] = (await W.SteamClient?.InstallFolder?.GetInstallFolders?.()) ?? [];
			const m = new Map<number, SteamSize>();
			for (const f of folders) {
				for (const a of f?.vecApps ?? []) {
					const id = Number(a?.nAppID);
					if (!id) continue;
					m.set(id, {
						total: Number(a.nUsedSize ?? a.strUsedSize) || 0,
						dlc: Number(a.nDLCSize ?? a.strDLCSize) || 0,
						workshop: Number(a.nWorkshopSize ?? a.strWorkshopSize) || 0,
						shader: Number(a.nShaderSize ?? a.strShaderSize) || 0,
						folder: String(f.strFolderPath ?? ''),
						label: String(f.strUserLabel ?? ''),
						drive: String(f.strDriveName ?? ''),
					});
				}
			}
			sizes = m;
		} catch (e) {
			console.warn('[Vaporkit] Size on Disk: could not read install folders', e);
		} finally {
			fetchedAt = Date.now();
			fetching = undefined;
			pulseNow();
		}
	})();
	return true;
}

function overview(appid: number): any {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
}

// ---------------------------------------------------------------- non-Steam games: measure the folder

const folders = new Map<number, Promise<string | undefined>>();
const measured = new Map<number, FolderSize | null>(); // null = nothing to show
const measuring = new Set<number>();
const checkedThisVisit = new Set<number>();
const lastFolder = new Map<number, string>();

const clean = (p: string) => p.trim().replace(/^"|"$/g, '').replace(/[/\\]+$/, '');

/** The folder of a shortcut: its "Start in" folder, else the folder of its program. */
function shortcutFolder(appid: number): Promise<string | undefined> {
	let p = folders.get(appid);
	if (p) return p;
	p = new Promise<string | undefined>((resolve) => {
		let reg: any;
		let done = false;
		const finish = (v: string | undefined) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			try {
				reg?.unregister?.();
			} catch {}
			if (!v) folders.delete(appid); // try again on the next visit
			resolve(v);
		};
		const timer = setTimeout(() => finish(undefined), 5000);
		try {
			reg = W.SteamClient?.Apps?.RegisterForAppDetails?.(appid, (d: any) => {
				const start = clean(String(d?.strShortcutStartDir ?? ''));
				const exe = clean(String(d?.strShortcutExe ?? ''));
				if (start) return finish(start);
				if (exe) {
					const i = Math.max(exe.lastIndexOf('/'), exe.lastIndexOf('\\'));
					return finish(i > 2 ? exe.slice(0, i) : undefined);
				}
			});
			if (done) reg?.unregister?.();
		} catch {
			finish(undefined);
		}
	});
	folders.set(appid, p);
	return p;
}

let generation = 0; // "Measure again" makes answers to older calls worthless

async function measureShortcut(appid: number, force = false) {
	if (measuring.has(appid)) return;
	measuring.add(appid);
	const gen = generation;
	let pending = false;
	try {
		const folder = await shortcutFolder(appid);
		if (!folder) {
			measured.set(appid, null);
			return;
		}
		lastFolder.set(appid, folder);
		let r: any = await backend.dkMeasure(folder, force);
		// "Measure again" was clicked meanwhile: this answer is old; ask again on the next heartbeat
		if (gen !== generation) {
			if (currentAppId() === appid) checkedThisVisit.delete(appid);
			return;
		}
		if (typeof r === 'string') r = r ? JSON.parse(r) : undefined;
		// a big folder is walked in small steps (the backend is shared by every feature): ask again on the next
		// heartbeat while this game's page is still open; the size shown so far stays meanwhile
		if (r?.state === 'pending') {
			pending = true;
			if (currentAppId() === appid) checkedThisVisit.delete(appid);
			return;
		}
		measured.set(appid, r && Number(r.size) > 0 ? { size: Number(r.size), files: Number(r.files) || 0, partial: !!r.partial } : null);
	} catch (e) {
		console.warn('[Vaporkit] Size on Disk: could not measure', appid, e);
	} finally {
		measuring.delete(appid);
		// the next step of a big walk waits for the ordinary heartbeat (1.2 s), so the backend stays free meanwhile
		if (!pending) pulseNow();
	}
}

/** Settings page: measure every non-Steam game folder again on its next visit. */
export async function forgetFolders() {
	generation++;
	await backend.dkForget().catch(() => false);
	measured.clear();
	folders.clear();
	checkedThisVisit.clear();
	pulseNow();
}

// ---------------------------------------------------------------- formatting

/** Written the way Steam's Properties › Installed Files writes it (1 GB = 1024 MB): "51.42 GB", "659.8 MB". */
export function fmtSize(b: number): string {
	const u = ['bytes', 'KB', 'MB', 'GB', 'TB'];
	let i = 0;
	let v = b;
	while (v >= 1024 && i < u.length - 1) {
		v /= 1024;
		i++;
	}
	if (i === 0) return `${Math.round(v)} bytes`;
	return `${i >= 3 ? v.toFixed(2) : i === 2 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

// ---------------------------------------------------------------- the stat element

type Shown = Omit<StatShown, 'aria'>;

function forSteam(appid: number): Shown | undefined {
	const o = overview(appid);
	const installed = o ? o.installed !== false : true;
	const s = sizes.get(appid);
	// Steam reports a different size than we have (installed, updated or uninstalled meanwhile): read again
	// (once per new value: should the two numbers never agree for some game, this must not read again and again)
	const now = Number(o?.size_on_disk) || 0;
	if (o && installed && now > 0 && (!s || s.total !== now) && seenSize.get(appid) !== now && refreshSteam(CHANGED_MIN)) seenSize.set(appid, now);
	// Steam reports nothing on disk (or not installed) for a game we still hold a size for: it was uninstalled
	// meanwhile; read again (once), so the old size does not stay
	if (o && s && (now === 0 || !installed) && seenSize.get(appid) !== 0 && refreshSteam(CHANGED_MIN)) seenSize.set(appid, 0);
	if (!installed || !s || s.total <= 0) return undefined;
	const opt = current();
	const extra = s.dlc + s.workshop + s.shader;
	const game = Math.max(0, s.total - extra);
	const total = opt.extras ? s.total : game;
	// as Steam names the drive: "games 1 (X:)", "Local Drive (C:)"
	const where = s.drive ? `${s.label || 'Local Drive'} (${s.drive})` : s.label || s.folder;
	const lines = [where ? `On ${where}` : '', `Game: ${fmtSize(game)}`];
	if (s.dlc > 0) lines.push(`DLC: ${fmtSize(s.dlc)}`);
	if (s.workshop > 0) lines.push(`Workshop: ${fmtSize(s.workshop)}`);
	if (s.shader > 0) lines.push(`Shaders: ${fmtSize(s.shader)}`);
	if (extra > 0 && !opt.extras) lines.push('DLC, Workshop and shaders are not counted (Size on Disk settings)');
	const open = W.SteamClient?.Apps?.OpenAppSettingsDialog;
	if (typeof open === 'function') lines.push('Click for Properties › Installed Files');
	return {
		value: fmtSize(total),
		tip: lines.filter(Boolean).join('\n'),
		click: typeof open === 'function' ? () => open.call(W.SteamClient.Apps, appid, 'localfiles') : undefined,
	};
}

function forShortcut(appid: number): Shown | undefined {
	if (!current().shortcuts) return undefined;
	// once per visit: the backend reuses its saved size while the folder is unchanged, so this is cheap
	if (!checkedThisVisit.has(appid)) {
		checkedThisVisit.add(appid);
		measureShortcut(appid);
	}
	const m = measured.get(appid);
	if (!m) return undefined;
	const path = lastFolder.get(appid) ?? '';
	const lines = [path ? `Folder: ${path}` : 'Non-Steam game', `${m.files.toLocaleString('en-US')} file${m.files === 1 ? '' : 's'}`];
	if (m.partial) lines.push('Very big folder: counting stopped early, the real size is larger');
	const openDir = W.SteamClient?.System?.OpenLocalDirectoryInSystemExplorer;
	if (path && typeof openDir === 'function') lines.push('Click to open the folder');
	return {
		value: (m.partial ? '> ' : '') + fmtSize(m.size),
		tip: lines.join('\n'),
		click: path && typeof openDir === 'function' ? () => openDir.call(W.SteamClient.System, path) : undefined,
	};
}
const ICON =
	'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	'<path d="M3 13h18v6a1 1 0 01-1 1H4a1 1 0 01-1-1zM3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13"/><path d="M7 16.5h.01M10.5 16.5h.01" stroke-width="2.2"/></svg>';

// after Player Count (order 1): the row reads Play time, Achievements, Players, Size on Disk
const draw = makeStat({ id: ID, label: 'Size on Disk', icon: ICON, order: 2, skip: '[data-size-on-disk]', name: 'Size on Disk' });

let lastApp = 0;
let settingsKey = '';

function tick() {
	const doc = mainWindowDoc();
	const appid = doc ? currentAppId() : undefined;
	if (!doc || !appid) {
		lastApp = 0;
		return draw(doc, undefined, undefined);
	}
	if (appid !== lastApp) {
		lastApp = appid;
		checkedThisVisit.delete(appid);
		// a shortcut's Start in folder may have been changed in its Properties meanwhile
		if (!measuring.has(appid)) folders.delete(appid);
		if (appid < SHORTCUT_MIN) refreshSteam(REFRESH_MIN);
	}
	const s = appid >= SHORTCUT_MIN ? forShortcut(appid) : forSteam(appid);
	draw(doc, appid, s && { ...s, aria: `Size on disk: ${s.value}` }, settingsKey);
}

let stops: (() => void)[] = [];

export function startStat() {
	if (stops.length) return;
	refreshSteam(0);
	settingsKey = JSON.stringify(current());
	stops = [
		onSettings(() => {
			settingsKey = JSON.stringify(current());
			pulseNow();
		}),
		onPulse(() => {
			try {
				tick();
			} catch (e) {
				console.warn('[Vaporkit] Size on Disk', e);
			}
		}),
	];
}

/** Switched off: stop drawing and measuring, and take the stat off the open game page (back to stock Steam). */
export function stopStat() {
	for (const f of stops) f();
	stops = [];
	lastApp = 0;
	mainWindowDoc()?.getElementById(ID)?.remove();
}
