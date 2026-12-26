// Right-click the download bar at the bottom of Steam: pause or resume everything, and what to do when all
// downloads are done. That choice is for the downloads you have now and is never saved: a PC that turns itself off
// days later because of a forgotten setting would be a nasty surprise.
import { ConfirmModal, findClassModule, Menu, MenuItem, MenuSeparator, showContextMenu, showModal } from 'millennium';
import { useEffect, useState } from 'react';
import { tr } from '../../../frontend/suite/i18n';
import { mainWindowDoc } from '../../../frontend/suite/pulse';
import { flushAll } from '../../../frontend/suite/state';
import { notice } from '../../../frontend/suite/notice';
import { current } from '../shared/settings';
import { completed, done, here, pending } from '../shared/queue';

const W = window as any;
const SETTLE = 20000; // the queue must stay done this long (Steam starts the next download a moment later)
const COUNTDOWN = 60; // seconds to change your mind
const GAME_WAIT = 15 * 60000; // a game still running this long after the downloads: the choice is dropped
const FORGET = 24 * 3600000; // a choice older than this is dropped
const MARK = 'data-slt-after';

export type After = 'nothing' | 'shutdown' | 'sleep' | 'exit';
const WORD: Record<After, string> = { nothing: 'Do nothing', shutdown: 'Shut down the PC', sleep: 'Put the PC to sleep', exit: 'Close Steam' };
const DOING: Record<After, string> = { nothing: '', shutdown: 'The PC shuts down', sleep: 'The PC goes to sleep', exit: 'Steam closes' };

/** Is a Steam game running? undefined = this Steam version doesn't say. */
function playing(): boolean | undefined {
	const r = W.SteamUIStore?.RunningApps;
	const n = r?.length ?? r?.size;
	return typeof n === 'number' ? n > 0 : undefined;
}

const call = (a: After): (() => void) | undefined => {
	// without knowing whether a game runs, the PC is never touched
	if (playing() === undefined) return undefined;
	const sys = W.SteamClient?.System;
	const user = W.SteamClient?.User;
	if (a === 'shutdown' && typeof sys?.ShutdownPC === 'function') return () => sys.ShutdownPC();
	if (a === 'sleep' && typeof sys?.SuspendPC === 'function') return () => sys.SuspendPC();
	if (a === 'exit' && typeof user?.StartShutdown === 'function') return () => user.StartShutdown(false);
	return undefined;
};

let after: After = 'nothing';
let chosenAt = 0;
/** apps the choice waits for: what was downloading or queued when it was made, and what joined since */
let wanted = new Set<number>();
/** those of them seen completed (an update planned for later doesn't take that back) */
let ready = new Set<number>();
let overview: any;
/** undefined = Steam has not told us its list yet: then nothing counts as done */
let items: any[] | undefined;
let regs: any[] = [];
let wait: any;
/** the countdown window; `live` turns false when we close it ourselves, so only you closing it drops the choice */
let modal: { live: boolean; shown: boolean; close?: () => void } | undefined;

function say(text: string) {
	const doc = mainWindowDoc();
	if (doc?.body) notice(doc, text, { id: 'slt-notice' });
}

function cancel() {
	clearTimeout(wait);
	wait = undefined;
	const m = modal;
	modal = undefined;
	if (!m) return;
	m.live = false;
	try {
		m.close?.();
	} catch {}
}

function drop() {
	after = 'nothing';
	wanted = new Set();
	ready = new Set();
	cancel();
	markBar();
}

function choose(a: After) {
	drop();
	if (a === 'nothing') return say('Nothing happens when downloads are done.');
	const ids = pending(overview, items);
	if (!ids.length) return say('Nothing is downloading right now.');
	after = a;
	chosenAt = Date.now();
	wanted = new Set(ids);
	markBar();
	say(tr(`${DOING[a]} when all downloads are done.`));
}

const isDone = () => after !== 'nothing' && done(overview, items, wanted, ready);

function check() {
	if (after === 'nothing') return;
	if (Date.now() - chosenAt > FORGET) return drop();
	const now = pending(overview, items);
	now.forEach((id) => {
		wanted.add(id);
		ready.delete(id);
	});
	completed(items).forEach((id) => ready.add(id));
	if (!isDone()) return cancel();
	if (!wait && !modal) wait = setTimeout(() => ask(Date.now()), SETTLE);
}

/** The countdown has its own window, so it is seen whatever Steam's main window shows (or when it is closed). The
 *  seconds are counted inside that window: if it can't be shown, or is closed, nothing happens. */
const Countdown = ({ a, mounted, end, closeModal }: { a: After; mounted: () => boolean; end: (go: boolean) => void; closeModal?: () => void }) => {
	const [left, setLeft] = useState(COUNTDOWN);
	useEffect(() => {
		if (!mounted()) return undefined;
		let t0 = Date.now();
		let last = t0;
		const t = setInterval(() => {
			// the PC slept during the countdown, when nobody could press Cancel: the full time starts again
			if (Date.now() - last > 10000) t0 = Date.now();
			last = Date.now();
			const n = COUNTDOWN - Math.floor((Date.now() - t0) / 1000);
			setLeft(Math.max(0, n));
			if (n > 0) return;
			clearInterval(t);
			end(true);
		}, 500);
		return () => clearInterval(t);
	}, []);
	const stop = () => {
		end(false);
		closeModal?.();
	};
	return (
		<ConfirmModal
			strTitle={tr('All downloads are done')}
			strDescription={tr(`${DOING[a]} in ${left} second${left === 1 ? '' : 's'}.`)}
			strOKButtonText={tr('Cancel')}
			bAlertDialog={true}
			onOK={stop}
			onCancel={stop}
			closeModal={stop}
		/>
	);
};

function ask(since: number): void {
	wait = undefined;
	if (!isDone()) return;
	// never in the middle of a game: look again in a minute, for a while
	if (playing() !== false) {
		if (Date.now() - since > GAME_WAIT) return drop();
		wait = setTimeout(() => ask(since), 60000);
		return;
	}
	const me: NonNullable<typeof modal> = { live: true, shown: false };
	const end = (go: boolean): void => {
		if (!me.live) return;
		// a last look: a game was started, or a new download began
		const run = go && isDone() && playing() === false ? call(after) : undefined;
		drop();
		if (run)
			flushAll()
				.catch(() => {})
				.then(run);
	};
	// Steam draws the window a moment later, or not at all: then it is taken back and nothing happens
	const mounted = () => (me.shown = me.live && isDone());
	modal = me;
	try {
		// (Steam wants a window it belongs to, also when it gets its own)
		const h = showModal(<Countdown a={after} mounted={mounted} end={end} />, mainWindowDoc()?.defaultView ?? window, { strTitle: tr('Downloads'), popupWidth: 460, popupHeight: 220, bForcePopOut: true, fnOnClose: () => end(false) });
		me.close = () => h?.Close?.();
		setTimeout(() => {
			if (!me.live || me.shown) return;
			console.warn('[Vaporkit] Library Tweaks: the countdown did not appear, so nothing is done');
			drop();
		}, 8000);
	} catch (e) {
		console.warn('[Vaporkit] Library Tweaks: the countdown could not be shown, so nothing is done', e);
		drop();
	}
}

// ---------------------------------------------------------------- the menu

function openMenu(target: EventTarget) {
	const some = pending(overview, items).length > 0;
	const choices = (['shutdown', 'sleep', 'exit'] as After[]).filter((a) => call(a));
	const all = (on: boolean) => W.SteamClient?.Downloads?.EnableAllDownloads?.(on);
	showContextMenu(
		<Menu label={tr('Downloads')}>
			<MenuItem onClick={() => all(false)}>{tr('Pause all downloads')}</MenuItem>
			<MenuItem onClick={() => all(true)}>{tr('Resume all downloads')}</MenuItem>
			<MenuSeparator />
			{(['nothing', ...choices] as After[]).map((a) => (
				<MenuItem key={a} disabled={a !== 'nothing' && !some} onClick={() => choose(a)}>
					{`${after === a ? '✓ ' : ''}${tr(`When done: ${WORD[a]}`)}`}
				</MenuItem>
			))}
		</Menu>,
		target,
		{ bForcePopup: true },
	);
}

let bar: string | undefined;
let barAt = 0;
function barClass(): string {
	if (bar || Date.now() - barAt < 30000) return bar ?? '';
	barAt = Date.now();
	try {
		const v = (findClassModule((m: any) => typeof m?.DownloadStatusContent === 'string') as any)?.DownloadStatusContent;
		if (typeof v === 'string' && v) bar = `.${v.split(' ')[0]}`;
	} catch {}
	return bar ?? '';
}

/** While a choice waits, the download bar says so. */
function markBar(): void {
	const doc = mainWindowDoc();
	if (!doc?.head) return;
	const el = after !== 'nothing' && barClass() ? doc.querySelector(barClass()) : null;
	doc.querySelectorAll(`[${MARK}]`).forEach((x) => x !== el && x.removeAttribute(MARK));
	if (!el) return void doc.getElementById('slt-after-css')?.remove();
	const text = tr(`Then: ${WORD[after]}`);
	if (el.getAttribute(MARK) !== text) el.setAttribute(MARK, text);
	if (doc.getElementById('slt-after-css')) return;
	const st = doc.createElement('style');
	st.id = 'slt-after-css';
	st.textContent = `[${MARK}]::after{content:attr(${MARK});margin-inline-start:10px;font-size:11px;color:#1a9fff;white-space:nowrap}`;
	doc.head.appendChild(st);
}

const onContext = (e: MouseEvent) => {
	const c = current().downloadMenu && barClass();
	const el = c && (e.target as Element | null)?.closest?.(c);
	if (!el) return;
	e.preventDefault();
	e.stopPropagation();
	openMenu(el);
};

let hooked: Document | undefined;
export function tickDownloads() {
	if (!regs.length) return;
	if (after !== 'nothing') {
		check();
		markBar();
	}
	const doc = mainWindowDoc();
	if (!doc || doc === hooked) return;
	hooked?.removeEventListener('contextmenu', onContext, true);
	hooked = doc;
	doc.addEventListener('contextmenu', onContext, true);
}

export function startDownloads() {
	const d = W.SteamClient?.Downloads;
	if (regs.length || !d) return;
	regs = [
		d.RegisterForDownloadOverview?.((o: any) => {
			if (!here(o)) return;
			overview = o;
			check();
		}),
		d.RegisterForDownloadItems?.((_: boolean, list: any[]) => {
			// a report about another PC only says nothing about this one
			if (Array.isArray(list) && list.length && !list.some(here)) return;
			items = Array.isArray(list) ? list : undefined;
			check();
		}),
	].filter(Boolean);
}

/** The menu was switched off, or the whole feature: a choice made there is dropped too. */
export function stopDownloads() {
	drop();
	regs.forEach((r) => {
		try {
			r.unregister?.();
		} catch {}
	});
	regs = [];
	overview = undefined;
	items = undefined;
	hooked?.removeEventListener('contextmenu', onContext, true);
	hooked = undefined;
}
