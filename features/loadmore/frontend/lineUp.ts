// Library Load More: keeps the end of the Activity feed level with the end of the right column.
//
// When a game's page opens, days Steam has already loaded are added while there is room beside the column. The day
// that would run past it is cut with a fade; the first press of Load more opens it. After that press the feed is the
// user's: it grows as far as they ask, and only a small empty space beside the column is still filled.
// Works on size changes only (ResizeObserver): nothing runs while the page stands still.
import { sideColumn } from '../../../frontend/suite/sidecol';

/** room a day needs to be worth showing (px) */
const ROOM = 160;
/** days added without a click, at most */
const AUTO = 40;
/** the biggest empty space left above the button (px): with too few days to fill the column, the community part moves up beside it instead */
const SPACE = 240;

export interface Feed {
	/** Steam's marker at the end of the feed, with our bar in it (undefined: everything loaded is shown) */
	spot?: HTMLElement;
	bar?: HTMLElement;
	/** Steam's own button under the feed */
	steam?: HTMLElement;
	/** loaded days that are not shown yet */
	left: number;
	/** show one more day */
	add: () => void;
}

interface State {
	app?: number;
	/** the user pressed the button: no more days or cuts by us */
	free: boolean;
	added: number;
	cut?: HTMLElement;
	/** the element that was pushed down, and its own margin */
	push?: { el: HTMLElement; own: number; by: number };
	column?: HTMLElement;
	watch: ResizeObserver;
	/** cards that are added to the column later */
	kids: MutationObserver;
	/** pushes in a row: a column that moves along with the push would never end */
	pushes: number;
	seen: WeakSet<Element>;
	read: () => Feed;
	timers: any[];
	frame?: number;
}
const states = new Map<HTMLElement, State>();

function uncut(st: State) {
	const d = st.cut;
	st.cut = undefined;
	if (!d) return;
	for (const p of ['max-height', 'overflow', '-webkit-mask-image']) d.style.removeProperty(p);
}
function unpush(st: State) {
	st.push?.el.style.removeProperty('margin-top');
	st.push = undefined;
}

/** End of what is in the column (the column itself can be stretched to the height of the page). */
function columnEnd(c: HTMLElement): number {
	let end = 0;
	for (const k of Array.from(c.children)) {
		const r = k.getBoundingClientRect();
		if (r.height > 0 && r.width > 0) end = Math.max(end, r.bottom);
	}
	return end;
}

function align(feed: HTMLElement, st: State) {
	if (!feed.isConnected) return forget(feed);
	const doc = feed.ownerDocument;
	if (!st.column?.isConnected) st.column = sideColumn(doc, '', true)?.column;
	let col = st.column;
	// only a column that really stands beside the feed (in a narrow window Steam lets the feed's own box run on
	// under the floating column, with its content wrapped beside it: so not its right edge, but its middle counts)
	if (col) {
		const c = col.getBoundingClientRect();
		const r = feed.getBoundingClientRect();
		if (feed.contains(col) || c.left < r.left + r.width / 2 || c.top > r.bottom) col = st.column = undefined;
	}
	const f = st.read();
	const foot = f.bar ?? f.steam;
	const end = col && !col.contains(feed) ? columnEnd(col) : 0;
	if (!foot || !end || !foot.getBoundingClientRect().height) {
		uncut(st);
		unpush(st);
		return;
	}
	for (const k of [col!, ...Array.from(col!.children)]) {
		if (st.seen.has(k)) continue;
		if (k === col) st.kids.observe(k, { childList: true });
		st.seen.add(k);
		st.watch.observe(k);
	}
	if (st.push && st.push.el !== foot) unpush(st);
	const pushed = st.push?.by ?? 0;
	const footEnd = foot.getBoundingClientRect().bottom;
	const day = f.spot?.previousElementSibling as HTMLElement | null | undefined;
	if (st.cut && (st.cut !== day || st.free)) {
		uncut(st);
		return align(feed, st);
	}
	const hidden = st.cut ? st.cut.scrollHeight - st.cut.clientHeight : 0;
	/** how far the foot would end above (+) or below (-) the column's end, with nothing cut or pushed */
	const gap = end - (footEnd - pushed + hidden);
	if (gap < 0 && !st.free && day) {
		const h = day.getBoundingClientRect().height + hidden;
		let room = h + gap;
		if (room >= ROOM || st.added) {
			room = Math.round(Math.max(room, ROOM));
			unpush(st);
			if (room < h) {
				st.cut = day;
				const fade = Math.min(110, Math.round((h - room) * 2));
				day.style.setProperty('max-height', `${room}px`);
				day.style.setProperty('overflow', 'hidden');
				day.style.setProperty('-webkit-mask-image', `linear-gradient(#000 calc(100% - ${fade}px),transparent)`);
			} else uncut(st);
			return;
		}
	}
	uncut(st);
	if (!st.free && f.bar && f.left > 0 && gap >= ROOM && st.added < AUTO) {
		st.added++;
		f.add();
		return; // the new day changes the feed's size, which brings us back here
	}
	const by = gap > SPACE ? 0 : Math.max(0, Math.round(gap));
	if (Math.abs(by - pushed) < 2) {
		st.pushes = 0;
		return;
	}
	if (by > pushed && ++st.pushes > 20) return unpush(st);
	const own = st.push?.own ?? (parseFloat(getComputedStyle(foot).marginTop) || 0);
	if (!by) return unpush(st);
	st.push = { el: foot, own, by };
	foot.style.setProperty('margin-top', `${own + by}px`, 'important');
}

function soon(feed: HTMLElement, st: State) {
	const win = feed.ownerDocument.defaultView;
	if (!win || st.frame) return;
	st.frame = win.requestAnimationFrame(() => {
		st.frame = undefined;
		if (states.get(feed) !== st) return;
		try {
			align(feed, st);
		} catch {}
	});
}

/** Look after this feed (call it again whenever Steam draws a new end marker). */
export function lineUp(feed: HTMLElement, app: number | undefined, read: () => Feed) {
	for (const f of [...states.keys()]) if (!f.isConnected || !f.ownerDocument.defaultView || f.ownerDocument !== feed.ownerDocument) forget(f);
	let st = states.get(feed);
	if (st && st.app !== app) {
		forget(feed);
		st = undefined;
	}
	if (!st) {
		const Watch = ((feed.ownerDocument.defaultView as any)?.ResizeObserver ?? ResizeObserver) as typeof ResizeObserver;
		const made: State = { app, free: false, added: 0, pushes: 0, watch: new Watch(() => soon(feed, made)), kids: new MutationObserver(() => soon(feed, made)), seen: new WeakSet(), read, timers: [] };
		states.set(feed, (st = made));
		made.watch.observe(feed);
		// the right column can be drawn a little later than the feed
		made.timers = [400, 1500, 4000].map((ms) => setTimeout(() => soon(feed, made), ms));
	}
	st.read = read;
	soon(feed, st);
}

/** The button was pressed. True when a cut day was opened: that already is one more day. */
export function openCut(feed: HTMLElement | null): boolean {
	const st = feed ? states.get(feed) : undefined;
	if (!st) return false;
	const cut = !!st.cut;
	st.free = true;
	uncut(st);
	soon(feed!, st);
	return cut;
}

export const watched = (feed: HTMLElement) => states.has(feed);

/** Leave the feed as Steam draws it. */
export function forget(feed?: HTMLElement) {
	for (const [f, st] of [...states]) {
		if (feed && f !== feed) continue;
		st.watch.disconnect();
		st.kids.disconnect();
		st.timers.forEach(clearTimeout);
		uncut(st);
		unpush(st);
		states.delete(f);
	}
}
