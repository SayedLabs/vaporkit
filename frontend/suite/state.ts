// Which features are on, starting them (each one's code is only loaded when it is on), and the first-run setup.
import { Engine, Feat, FEATS, FeatKey, SUITE_ENGINES, SuiteEngine } from './registry';
import { flushWaiting } from './flush';
import { currentPrice, flushPrice, loadPrice, priceFileExisted, priceLoaded, setPrice } from '../../features/price/frontend/store';
import { current as factSettings } from '../../features/facts/shared/settings';
import { guardStart, guardUse } from './guard';
import { Lang, normalizeLang } from './i18n';
import type { Settings as PriceSettings } from '../../features/price/shared/settings';
import { current as tweaks } from '../../features/tweaks/shared/settings';

export interface SuiteSettings {
	v: 1;
	features: Record<SuiteEngine, boolean>;
	/** when the suite set itself up (first run) */
	setupAt: number;
	/** which old plugins' data was found at first run (shown on the Data page) */
	migrated: string[];
	/** the Vaporkit button next to the profile picture at the top of Steam */
	header: boolean;
	/** also show Millennium's own two buttons there (settings, plugins & themes); only with header on */
	millButtons: boolean;
	/** the language of Vaporkit's own text */
	lang: Lang;
	/** look for a new version of Vaporkit once a day, and say so */
	updates: boolean;
	/** a new user has not opened the window or chosen a feature yet: Vaporkit says where to do it */
	welcome?: boolean;
}

export interface OldInfo {
	on: boolean;
	file: boolean;
	data: boolean;
}

/** The old SayedLabs plugins Vaporkit replaces. Only these decide the first-run setup; the other keys in
 *  slOld() are other authors' plugins, which only make their feature wait while they are on. */
const OURS = ['price', 'ratings', 'gift', 'ach', 'play', 'backlog', 'notes', 'cleaner', 'loadmore'];

const ALL = (on: boolean) => Object.fromEntries(SUITE_ENGINES.map((k) => [k, on])) as Record<SuiteEngine, boolean>;

let suite: SuiteSettings | undefined;
let old: Record<string, OldInfo> = {};
/** which old plugins were on when Steam started: what runs is decided by this, never by a later re-read */
let bootOld: Record<string, OldInfo> = {};
let ready = false;
/** the suite file could not be read: run with what's in memory but never save over it */
let readOnly = false;
/** the last on/off change could not be written to the settings file */
let saveFailed = false;
/** which old plugins are on could not be found out yet: nothing runs meanwhile, and the question is asked again */
let oldUnknown = false;
/** first run with the old plugins unknown: the setup waits for the answer */
let setupWaits = false;
const started = new Set<Engine>();
const failed = new Map<Engine, string>();
/** left out of this session because Steam stopped last time: while it was used, or during the start (see guard.ts) */
const paused = new Map<Engine, 'used' | 'start'>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const onChange = (f: () => void) => {
	subs.add(f);
	return () => {
		subs.delete(f);
	};
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const parse = (v: unknown) => {
	if (typeof v !== 'string') return v && typeof v === 'object' ? v : undefined;
	try {
		return v ? JSON.parse(v) : undefined;
	} catch {
		return undefined;
	}
};

/** legacyMill: what a settings file without the millButtons flag means (a file from before the flag keeps all three buttons). */
function normalize(raw: any, legacyMill = !!raw): SuiteSettings {
	const f = raw?.features && typeof raw.features === 'object' ? raw.features : {};
	const features = ALL(true);
	// (a feature that is newer than the file starts on for someone who already uses Vaporkit)
	for (const k of SUITE_ENGINES) features[k] = f[k] !== false;
	return {
		v: 1,
		features,
		setupAt: Number(raw?.setupAt) || Date.now(),
		migrated: Array.isArray(raw?.migrated) ? raw.migrated.filter((x: unknown) => typeof x === 'string').slice(0, 20) : [],
		header: raw?.header !== false,
		millButtons: typeof raw?.millButtons === 'boolean' ? raw.millButtons : legacyMill,
		lang: normalizeLang(raw?.lang),
		updates: raw?.updates !== false,
		...(raw?.welcome === true ? { welcome: true } : {}),
	};
}

/** Lazy loaders: a feature's code is only parsed into use when this runs. */
const LOAD: Record<Engine, () => Promise<{ startFeature?: () => void; stopFeature?: () => void; start?: (o: { ratings?: boolean }) => void }>> = {
	price: () => import('../../features/price/frontend/index'),
	gift: () => import('../../features/gift/frontend/index'),
	ach: () => import('../../features/ach/frontend/index'),
	play: () => import('../../features/play/frontend/index'),
	backlog: () => import('../../features/backlog/frontend/index'),
	notes: () => import('../../features/notes/frontend/index'),
	cleaner: () => import('../../features/cleaner/frontend/index'),
	loadmore: () => import('../../features/loadmore/frontend/index'),
	grids: () => import('../../features/grids/frontend/index'),
	presets: () => import('../../features/presets/frontend/index'),
	disk: () => import('../../features/disk/frontend/index'),
	players: () => import('../../features/players/frontend/index'),
	facts: () => import('../../features/facts/frontend/index'),
	overlay: () => import('../../features/overlay/frontend/index'),
	bigpic: () => import('../../features/bigpic/frontend/index'),
	freebies: () => import('../../features/freebies/frontend/index'),
	tweaks: () => import('../../features/tweaks/frontend/index'),
};

/** The settings page module of an engine (same lazy chunk as the feature itself). */
export const loadEngine = (e: Engine) => LOAD[e]();

export const isReady = () => ready;
export const isReadOnly = () => readOnly;
export const saveHasFailed = () => saveFailed;
export const isOldUnknown = () => oldUnknown;
export const oldInfo = () => old;
export const bootOldInfo = () => bootOld;
export const suiteSettings = () => suite;
export const startError = (e: Engine) => failed.get(e);

/** True when the old separate plugin is still turned on in Millennium: the feature then waits, so nothing runs twice. */
export function blockedByOld(k: FeatKey, o: Record<string, OldInfo> = bootOld): boolean {
	const f = FEATS.find((x) => x.key === k)!;
	if (o[f.old]?.on) return true;
	return f.engine === 'price' && !!o.price?.on;
}

/** The name of the plugin it waits for. */
export const blockerName = (f: Feat, o: Record<string, OldInfo> = bootOld) => (o[f.old]?.on ? f.oldName : FEATS.find((x) => x.key === 'prices')!.oldName);

/** What the user chose (before the "old plugin still on" check). */
export function isOn(k: FeatKey, p: PriceSettings | undefined = currentPrice()): boolean {
	if ((SUITE_ENGINES as string[]).includes(k)) return !!suite?.features[k as SuiteEngine];
	if (!p) return false;
	if (k === 'regions') return p.modules.prices && !!p.sections.find((s) => s.id === 'regional')?.on;
	return !!p.modules[k as keyof PriceSettings['modules']];
}

export function engineWanted(e: Engine): boolean {
	if (e === 'price') {
		// only from settings that were really read (never from defaults)
		const p = currentPrice();
		return priceLoaded() && !!p && (p.modules.prices || p.modules.ratings || p.modules.stats || p.modules.wishlist);
	}
	return !!suite?.features[e];
}

/** On and allowed to run now. */
export const engineActive = (e: Engine) => ready && !readOnly && engineWanted(e) && !bootOld[e]?.on && !paused.has(e);

/** The feature that was used when Steam stopped (several can share one engine: this one is named first). */
let usedFeat: Feat | undefined;
/** The features that are on but left out of this session, and why. */
export const pausedFeats = () => FEATS.filter((f) => paused.has(f.engine) && isOn(f.key) && !blockedByOld(f.key)).map((f) => ({ f, why: paused.get(f.engine)! })).sort((a, b) => Number(b.f === usedFeat) - Number(a.f === usedFeat));
/** The features that are on but wait for another plugin to be turned off. */
export const waitingFeats = () => (ready && !oldUnknown ? FEATS.filter((f) => isOn(f.key) && blockedByOld(f.key)) : []);
/** Another plugin that shows the same as a part of ours, without a reason for the feature to wait. */
export const besides = (id: string): boolean => {
	const list: unknown = (old as Record<string, unknown>)._beside;
	return Array.isArray(list) && list.includes(id);
};
export const isPaused = (k: FeatKey) => paused.has(FEATS.find((f) => f.key === k)!.engine);
/** Start what was left out (one feature, or everything). */
export function resume(e?: Engine) {
	const list = e ? [e] : [...paused.keys()];
	list.forEach((x) => paused.delete(x));
	emit();
	list.forEach((x) => void startEngine(x));
}

/** Ratings & HLTB also waits for the old separate Game Ratings plugin. */
export const ratingsAllowed = () => !bootOld.ratings?.on;

/** For store pages (frontend:slPage): which store-page parts may run. Answered from memory, never the backend. */
export function pageFlags(): string {
	if (!ready) return '';
	const m = currentPrice()?.modules;
	// pm: the store parts that are on, from the settings in memory (the page never falls back to defaults)
	return JSON.stringify({ lang: suite?.lang, price: engineActive('price'), play: engineActive('play'), presets: engineActive('presets'), ratings: ratingsAllowed(), shots: engineActive('tweaks') && tweaks().saveShots, pm: m, facts: engineActive('facts') ? factSettings() : undefined });
}

async function startEngine(e: Engine) {
	if (started.has(e) || !engineActive(e)) return;
	started.add(e);
	try {
		const m = await LOAD[e]();
		if (m.startFeature) m.startFeature();
		else m.start?.({ ratings: ratingsAllowed() });
	} catch (err: any) {
		failed.set(e, String(err?.message ?? err));
		console.error('[Vaporkit] could not start', e, err);
	}
	emit();
}

/** Switched off: a feature that can stop itself (stopFeature) is taken off the screen at once; the others stop at the next Steam start. */
async function stopEngine(e: Engine) {
	if (!started.has(e) || engineWanted(e)) return;
	try {
		const m = await LOAD[e]();
		// switched on again while the code was loading: leave it running
		if (!m.stopFeature || !started.has(e) || engineWanted(e)) return;
		m.stopFeature();
		started.delete(e);
		failed.delete(e);
	} catch (err) {
		console.error('[Vaporkit] could not stop', e, err);
	}
	emit();
}

/** Off -> on starts the feature right away; on -> off stops it at once when it can, else at the next Steam start (only those count here). */
export const needsRestart = () => [...started].some((e) => !engineWanted(e));

async function saveSuite() {
	if (!suite || readOnly) return false;
	const ok = await backend.slSet(JSON.stringify(suite)).catch(() => false);
	saveFailed = ok !== true;
	return ok === true;
}

export async function setFeature(k: FeatKey, on: boolean) {
	if (!ready || readOnly) return; // nothing is changed before the saved settings are read
	if (on) guardUse(k);
	if ((SUITE_ENGINES as string[]).includes(k)) {
		if (!suite) return;
		suite = { ...suite, features: { ...suite.features, [k]: on } };
		emit();
		await saveSuite();
	} else {
		const p = currentPrice() ?? (await loadPrice());
		let n: PriceSettings;
		if (k === 'regions') {
			n = { ...p, sections: p.sections.map((s) => (s.id === 'regional' ? { ...s, on } : s)) };
			// the region compare lives inside the price box
			if (on) n.modules = { ...n.modules, prices: true };
		} else {
			n = { ...p, modules: { ...p.modules, [k]: on } };
		}
		setPrice(n);
		emit();
	}
	const f = FEATS.find((x) => x.key === k)!;
	// switched off and on by hand: that is a choice to start it
	if (!on && !engineWanted(f.engine)) paused.delete(f.engine);
	if (on) startEngine(f.engine);
	else stopEngine(f.engine);
	emit();
}

/** The button at the top of Steam on or off (applied at once by the caller). */
export async function setHeader(on: boolean) {
	if (!suite) return;
	suite = { ...suite, header: on };
	emit();
	await saveSuite();
	emit();
}

/** Millennium's own two buttons next to the Vaporkit button on or off. */
export async function setMillButtons(on: boolean) {
	if (!suite) return;
	suite = { ...suite, millButtons: on };
	emit();
	await saveSuite();
	emit();
}

/** The language of Vaporkit's own text. */
export async function setLang(lang: Lang) {
	if (!suite) return;
	suite = { ...suite, lang };
	emit();
	await saveSuite();
	emit();
}

/** Look for new versions of Vaporkit by itself, or only when asked. */
export async function setUpdates(on: boolean) {
	if (!suite) return;
	suite = { ...suite, updates: on };
	emit();
	await saveSuite();
	emit();
}

/** A new user found the window: the hint about it is not needed again. */
export async function welcomed() {
	if (!suite?.welcome) return;
	const { welcome: _, ...rest } = suite;
	suite = rest;
	emit();
	await saveSuite();
}

/** Turn a whole group (or everything) on or off. */
export async function setMany(keys: FeatKey[], on: boolean) {
	for (const k of keys) await setFeature(k, on);
}

/**
 * First run. Everything starts off, and a new user chooses what to turn on (see startWelcome). Someone coming from
 * the old separate SayedLabs plugins gets the features they had. Only after a damaged settings file, when nobody
 * knows what was on, everything is on as before.
 */
async function firstRun(): Promise<SuiteSettings> {
	// had the old plugin = its file is still in Millennium's plugins folder, or it is turned on.
	// A data folder alone says nothing (Vaporkit makes the same folders itself), and other authors' plugins
	// (Easy SteamGrid, Profile Presets, Size on Disk, Player Count) never count: blockedByOld() already makes
	// their feature wait while that plugin is on.
	const seen = (key: string) => OURS.includes(key) && !!(old[key]?.on || old[key]?.file);
	const migrated = OURS.filter(seen);
	const any = migrated.length > 0;
	const fresh = !any && !wasDamaged;
	const features = ALL(wasDamaged && !any);
	if (any) for (const k of SUITE_ENGINES) features[k] = seen(k);
	// the Price History family follows its own saved settings; with no Price History before, it starts off
	// (a settings file that is already there keeps everything but, for a new user, its on/off switches)
	const p0 = await loadPrice();
	if (any && !seen('price') && !priceFileExisted()) {
		const p = p0;
		const ratings = seen('ratings');
		setPrice({ ...p, modules: { prices: false, ratings, stats: false, wishlist: false } });
		await flushPrice();
	}
	// the store features are switches in Price History's own settings. Region compare has its own, so that turning
	// Price History on does not turn on a second feature. (Settings that could not be read are never replaced.)
	if (fresh && priceLoaded()) {
		setPrice({ ...p0, modules: { prices: false, ratings: false, stats: false, wishlist: false }, sections: p0.sections.map((s) => (s.id === 'regional' ? { ...s, on: false } : s)) });
		await flushPrice();
	}
	return { v: 1, features, setupAt: Date.now(), migrated, header: true, millButtons: false, lang: 'en', updates: true, ...(fresh ? { welcome: true } : {}) };
}

/** the settings file was damaged and had no good copy: set aside, everything on/off starts again */
let wasDamaged = false;
export const settingsWereDamaged = () => wasDamaged;

export async function boot() {
	const before = guardStart();
	const usedOne = FEATS.find((f) => f.key === before.used);
	if (before.atStart) for (const e of ['price', ...SUITE_ENGINES] as Engine[]) paused.set(e, 'start');
	else if (usedOne) paused.set((usedFeat = usedOne).engine, 'used');
	let raw: unknown = '';
	for (let i = 0; i < 4; i++) {
		raw = await backend.slGet().catch(() => 'ERR');
		if (raw !== 'ERR') break;
		await sleep(1500);
	}
	if (raw === 'ERR' && (await backend.slAside().catch(() => false)) === true) {
		raw = '';
		wasDamaged = true;
	}
	let o: any;
	for (let i = 0; i < 3 && !o; i++) {
		o = parse(await backend.slOld().catch(() => ''));
		if (!o) await sleep(1000);
	}
	// couldn't find out: treat every old plugin as still on, so nothing can run twice
	oldUnknown = !o;
	old = o ?? Object.fromEntries(['price', 'ratings', 'gift', 'ach', 'play', 'backlog', 'notes', 'cleaner', 'loadmore', 'grids', 'presets', 'disk', 'players', 'tweaks'].map((k) => [k, { on: true, file: true, data: true }]));
	bootOld = old;
	if (raw === 'ERR') {
		// can't read the file: start nothing (we don't know what you turned off) and never overwrite it
		readOnly = true;
		// (a file that is there but unreadable is an existing setup: keep its buttons for this session)
		suite = normalize(undefined, true);
	} else if (oldUnknown && (raw === '' || !parse(raw))) {
		// first run, but what was installed before is unknown: set nothing up until that is known
		readOnly = true;
		setupWaits = true;
		suite = normalize(undefined, false);
	} else if (raw === '' || !parse(raw)) {
		suite = await firstRun();
		await saveSuite();
	} else {
		suite = normalize(parse(raw));
	}
	await loadPrice();
	ready = true;
	emit();
	for (const e of ['price', ...SUITE_ENGINES] as Engine[]) startEngine(e);
	if (oldUnknown) retryOld();
}

/** The old plugins could not be checked at start: keep asking (soon at first, then once a minute) and start the features on the first answer. */
async function retryOld() {
	const waits = [5000, 10000, 45000];
	for (let i = 0; ; i++) {
		await sleep(waits[i] ?? 60000);
		if (!oldUnknown) return;
		const o = parse(await backend.slOld().catch(() => ''));
		if (o) return gotOld(o as Record<string, OldInfo>);
	}
}

/** The first good answer after a failed check at start: from now on it decides what runs, as it would have at start. */
async function gotOld(o: Record<string, OldInfo>) {
	if (!oldUnknown) return;
	oldUnknown = false;
	old = o;
	bootOld = o;
	if (setupWaits) {
		setupWaits = false;
		try {
			suite = await firstRun();
			readOnly = false;
			await saveSuite();
		} catch (err) {
			console.error('[Vaporkit] first-run setup failed', err);
		}
	}
	emit();
	for (const e of ['price', ...SUITE_ENGINES] as Engine[]) startEngine(e);
}

/** Re-read which old plugins are still on (the Data page and notices). */
export async function refreshOld() {
	const o = parse(await backend.slOld().catch(() => ''));
	if (o && oldUnknown) return gotOld(o as Record<string, OldInfo>);
	if (o) old = o as Record<string, OldInfo>;
	emit();
}

export async function flushAll() {
	await Promise.all([flushPrice(), flushWaiting()]);
}
