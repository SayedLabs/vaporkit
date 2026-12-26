// Shared types + parsing helpers. Used by the webview script (to read Steam
// pages) and by the frontend (to merge and display the results).

/** Millennium turns JSON strings returned from Lua into objects; accept both. */
export function asObject<T = any>(v: unknown): T {
	return (typeof v === 'string' ? JSON.parse(v) : v) as T;
}

/** One date style everywhere: the user's own locale, day + short month + year. Rows from a source that only kept
 *  a text date are read back and shown the same way when possible. */
export function giftDate(g: { ts?: number; date?: string }): string {
	const t = g.ts ?? (g.date ? parseDate(g.date) : undefined);
	if (t === undefined || !Number.isFinite(t)) return g.date || '';
	return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export type Direction = 'received' | 'sent';

export interface GiftRow {
	direction: Direction;
	game: string;
	person?: string;
	date: string;
	ts?: number;
	status?: string;
	source: string;
	/** your own note on this gift */
	note?: string;
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Text of an element with a space between every text node, so table cells don't run together. */
function spacedText(el: Node): string {
	const parts: string[] = [];
	const walk = (n: Node) => {
		if (n.nodeType === 3) parts.push(n.nodeValue ?? '');
		else n.childNodes.forEach(walk);
	};
	walk(el);
	return clean(parts.join(' '));
}

export function parseDate(text: string): number | undefined {
	const t = clean(text)
		.replace(/@/g, ' ')
		.replace(/(\d)(st|nd|rd|th)\b/g, '$1');
	// Chrome guesses 2001 for dates with no year, so only parse directly when a year is present.
	let ms = /\d{4}/.test(t) ? Date.parse(t) : NaN;
	if (isNaN(ms)) {
		// "20 Nov, 2026" style
		const m = t.match(/(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/);
		if (m) ms = Date.parse(`${m[2]} ${m[1]}, ${m[3]}`);
	}
	if (isNaN(ms)) {
		// "Nov 20" or "20 Nov" with no year means the most recent such date
		const year = new Date().getFullYear();
		const a = t.match(/\b(\d{1,2})\s+([A-Za-z]{3,})\b(?!,?\s*\d{4})/);
		const b = t.match(/\b([A-Za-z]{3,})\.?\s+(\d{1,2})(?!\d)/);
		const md = a ? `${a[2]} ${a[1]}` : b ? `${b[1]} ${b[2]}` : undefined;
		if (md) {
			ms = Date.parse(`${md}, ${year}`);
			if (!isNaN(ms) && ms > Date.now() + 86400000) ms = Date.parse(`${md}, ${year - 1}`);
		}
	}
	return isNaN(ms) ? undefined : ms;
}

const PERSON_RE = /(?:gift(?:ed)?\s+(?:sent\s+)?to|sent\s+to|recipient:?|received\s+(?:a\s+)?gift\s+from|gift\s+from|gifted\s+by|from:)\s*([^\n]+?)\s*$/i;

function personFromText(text: string): string | undefined {
	const m = clean(text).match(PERSON_RE);
	return m ? clean(m[1]).replace(/[.。]$/, '') : undefined;
}

function profileLinkName(el: Element): string | undefined {
	const a = el.querySelector('a[href*="/id/"], a[href*="/profiles/"]');
	return a ? clean(a.textContent) || undefined : undefined;
}

/** store.steampowered.com/account/licenses/ — games received as gifts (no sender here). */
export function parseLicenses(doc: Document): GiftRow[] {
	const out: GiftRow[] = [];
	doc.querySelectorAll('table.account_table tr').forEach((tr) => {
		const tds = tr.querySelectorAll('td');
		if (tds.length < 3) return;
		const method = clean(tds[tds.length - 1].textContent);
		if (!/gift/i.test(method)) return;
		const nameCell = tds[1].cloneNode(true) as Element;
		nameCell.querySelectorAll('.free_license_remove_link, a, button').forEach((n) => n.remove());
		const date = clean(tds[0].textContent);
		out.push({ direction: 'received', game: clean(nameCell.textContent), date, ts: parseDate(date), source: 'licenses' });
	});
	return out;
}

/** store.steampowered.com/account/history/ — purchase history, includes gift purchases. */
export function parsePurchaseHistory(doc: Document): GiftRow[] {
	const out: GiftRow[] = [];
	doc.querySelectorAll('tr.wallet_table_row').forEach((tr) => {
		const type = clean(tr.querySelector('.wht_type')?.textContent);
		const itemsEl = tr.querySelector('.wht_items');
		const itemsText = itemsEl ? spacedText(itemsEl) : '';
		// a gift is named by Steam in the type column ("Gift Purchase") or by a "Gift sent to …" line under the
		// items: never by the item's own name (a game called "The Gift" is an ordinary purchase)
		const payLines = itemsEl ? Array.from(itemsEl.querySelectorAll('.wth_payment')).map((p) => spacedText(p)) : [];
		if (!/gift/i.test(type) && !payLines.some((t) => /\bgift(?:ed)?\s+(?:sent\s+)?to\b|\bgift\s+from\b|\bgifted\s+by\b/i.test(t))) return;
		if (/wallet|card/i.test(type) && !/purchase/i.test(type)) return;
		const received = /received|redeem/i.test(type) && !/purchase/i.test(type);
		const date = clean(tr.querySelector('.wht_date')?.textContent);

		// The recipient is the profile link inside the "Gift sent to" line.
		let person = itemsEl ? profileLinkName(itemsEl) : undefined;
		if (!person) {
			const giftLine = itemsEl?.querySelector('.wth_payment');
			person = personFromText(giftLine ? spacedText(giftLine) : '') ?? personFromText(type);
		}

		// Game names are the plain item lines (not the payment/gift line).
		const names: string[] = [];
		if (itemsEl) {
			const blocks = itemsEl.querySelectorAll(':scope > div:not(.wth_payment)');
			(blocks.length ? Array.from(blocks) : [itemsEl]).forEach((b) => {
				const t = spacedText(b);
				if (t && !PERSON_RE.test(t) && !/^(gift|sent|recipient)/i.test(t)) names.push(t);
			});
		}
		// First item is the game; extra lines are bundle contents / DLC.
		const game = names[0] || clean(itemsText);
		out.push({
			direction: received ? 'received' : 'sent',
			game,
			person,
			date,
			ts: parseDate(date),
			status: type,
			source: 'history',
		});
	});
	return out;
}

/** steamcommunity.com/my/inventoryhistory/ — item history, may mention gift senders/recipients. */
export function parseInventoryHistory(doc: Document): GiftRow[] {
	const out: GiftRow[] = [];
	doc.querySelectorAll('.tradehistoryrow').forEach((row) => {
		const descEl = row.querySelector('.tradehistory_event_description');
		const desc = descEl ? spacedText(descEl) : '';
		if (!/gift/i.test(desc)) return;
		if (/purchased a gift/i.test(desc)) return; // your own purchase step; the "sent to" row follows
		const received = /receiv|from|accepted a gift/i.test(desc) && !/\bto\b/i.test(desc);
		const dateEl = row.querySelector('.tradehistory_date');
		const date = dateEl ? spacedText(dateEl) : '';
		const person = (descEl && profileLinkName(descEl)) ?? personFromText(desc);
		const items = Array.from(row.querySelectorAll('.history_item_name')).map((n) => clean(n.textContent)).filter(Boolean);
		out.push({
			direction: received ? 'received' : 'sent',
			game: items.join(', ') || desc,
			person,
			date,
			ts: parseDate(date),
			status: desc,
			source: 'inventoryhistory',
		});
	});
	return out;
}

const DATE_IN_TEXT = /\b(\d{1,2}\s+[A-Za-z]{3,}\.?,?\s+\d{4}|[A-Za-z]{3,}\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/;

/** steamcommunity.com/my/inventory/#gift_history — "View Gift History" (sent gifts + status). */
export function parseGiftHistory(root: ParentNode): GiftRow[] {
	const out: GiftRow[] = [];
	// Current layout: <div class="sent_gift"> ... <div class="gift_item_details"><b>Game</b> ...
	// <div class="gift_status_area"> Sent to <a href=".../profiles/...">name</a> on 22 Sep</div>
	const cards = root.querySelectorAll('.sent_gift, .received_gift, .pending_gift');
	cards.forEach((card) => {
		try {
			const area = card.querySelector('.gift_status_area');
			const areaText = spacedText(area ?? card);
			const game = clean(card.querySelector('.gift_item_details b, .gift_item_details')?.textContent).replace(/\s+Gift$/i, '');
			if (!game) return;
			const dm = areaText.match(/\bon\s+(\d{1,2}\s+[A-Za-z]{3,}\.?(?:,?\s*\d{4})?|[A-Za-z]{3,}\.?\s+\d{1,2}(?:,?\s*\d{4})?)/i);
			const date = dm ? clean(dm[1]) : '';
			const person = profileLinkName(area ?? card) ?? personFromText(areaText);
			const cls = (card as Element).className ?? '';
			const received = /received/.test(cls) || /AddGiftSenderAsFriend/.test((card as Element).innerHTML ?? '') || /\b(from|received)\b/i.test(areaText);
			const status = clean(card.querySelector('.redeemed_gift_status, .gift_status, .pending_gift_status')?.textContent) || undefined;
			out.push({ direction: received ? 'received' : 'sent', game, person, date, ts: date ? parseDate(date) : undefined, status, source: 'gifthistory' });
		} catch {}
	});
	if (out.length) return out;
	const rows = root.querySelectorAll('.gift_history_row, .gifthistory_row, .gift_history_entry, tr, .pending_gift, .gift_row');
	rows.forEach((row) => {
		const text = spacedText(row);
		const dm = text.match(DATE_IN_TEXT);
		if (!text || !dm) return;
		const person = profileLinkName(row) ?? personFromText(text);
		const nameEl = row.querySelector('.gift_name, .gifthistory_name, .item_name, .name, b, strong, h2, h3');
		const status = ['unredeemed', 'redeemed', 'accepted', 'declined', 'rejected', 'refunded', 'pending', 'sent']
			.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));
		const html = (row as Element).innerHTML ?? '';
		const received = /AddGiftSenderAsFriend/.test(html) || (/\b(from|received)\b/i.test(text) && !/\b(sent to|gifted to)\b/i.test(text));
		out.push({
			direction: received ? 'received' : 'sent',
			game: clean(nameEl?.textContent) || text.replace(dm[0], '').slice(0, 120),
			person,
			date: dm[0],
			ts: parseDate(dm[0]),
			status,
			source: 'gifthistory',
		});
	});
	return out;
}

// letters, digits and their marks of every script (so names in Chinese, Japanese, Cyrillic... keep their own key)
// (symbols go before the compatibility step too: it would turn the trade mark sign into the letters "TM")
const strip = (t: string) => t.replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
const norm = (s: unknown) => strip(strip(String(s ?? '')).normalize('NFKC').toLowerCase());
const NEAR = 3 * 86400000;
const MAX_ROWS_PER_SOURCE = 5000;

/** Merge all sources into two de-duplicated, date-sorted lists. Linear time. */
export function mergeGifts(sources: Record<string, GiftRow[] | null | undefined>) {
	const all: GiftRow[] = [];
	for (const [k, v] of Object.entries(sources)) {
		if (k === 'manual' || k === 'notes') continue; // names typed by hand are put on top of the scanned rows below
		if (Array.isArray(v)) for (let i = 0; i < v.length && i < MAX_ROWS_PER_SOURCE; i++) if (v[i] && typeof v[i] === 'object') all.push(v[i]);
	}
	// Rows that know the other person go first so they win when merging.
	all.sort((a, b) => Number(!!b.person) - Number(!!a.person));
	const result: Record<Direction, GiftRow[]> = { received: [], sent: [] };
	const buckets: Record<Direction, Map<string, GiftRow[]>> = { received: new Map(), sent: new Map() };
	for (const g of all) {
		const dir: Direction = g.direction === 'sent' ? 'sent' : 'received';
		const key = norm(String(g.game ?? ''));
		const bucket = buckets[dir].get(key) ?? [];
		// Same game around the same date is the same gift, unless the other person differs
		// (e.g. one game bought twice and sent to two friends on the same day).
		const dup = bucket.find(
			(x) =>
				(x.ts === undefined || g.ts === undefined || Math.abs(x.ts - g.ts) < NEAR) &&
				(!x.person || !g.person || norm(x.person) === norm(g.person)),
		);
		if (dup) {
			dup.person ??= g.person;
			dup.status ??= g.status;
			if (dup.ts === undefined && g.ts !== undefined) {
				dup.ts = g.ts;
				dup.date = g.date;
			}
			continue;
		}
		const row = { ...g, direction: dir };
		bucket.push(row);
		buckets[dir].set(key, bucket);
		result[dir].push(row);
	}
	mergeFuzzy(result.sent);
	mergeFuzzy(result.received);
	attachNotificationSenders(result.received);
	applyManualSenders(result.received, sources.manual);
	applyNotes(result, sources.notes);
	for (const k of ['received', 'sent'] as Direction[]) result[k].sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
	return result;
}

/** Same person, same day, and one name is a prefix of the other ("Dinkum" vs "Dinkum (post 1.0)"): same gift. */
function mergeFuzzy(list: GiftRow[]) {
	const DAY = 86400000;
	const drop = new Set<GiftRow>();
	const byPerson = new Map<string, GiftRow[]>();
	for (const g of list) {
		if (!g.person || g.ts === undefined) continue;
		const k = norm(g.person);
		const arr = byPerson.get(k) ?? [];
		arr.push(g);
		byPerson.set(k, arr);
	}
	for (const arr of byPerson.values()) {
		for (let i = 0; i < arr.length; i++) {
			const a = arr[i];
			if (drop.has(a)) continue;
			const ak = norm(a.game);
			for (let j = i + 1; j < arr.length; j++) {
				const b = arr[j];
				if (drop.has(b) || Math.abs((a.ts as number) - (b.ts as number)) > 2 * DAY) continue;
				const bk = norm(b.game);
				if (ak.length < 3 || bk.length < 3 || !(ak.startsWith(bk) || bk.startsWith(ak))) continue;
				// Keep the shorter (cleaner) name.
				if (bk.length < ak.length) a.game = b.game;
				a.status ??= b.status;
				drop.add(b);
			}
		}
	}
	for (let i = list.length - 1; i >= 0; i--) if (drop.has(list[i])) list.splice(i, 1);
}

/**
 * Gift notifications know the sender but their game name may differ from the
 * license name, so match them to unnamed received gifts by date (and name when possible).
 */
function attachNotificationSenders(received: GiftRow[]) {
	const notes = received.filter((g) => g.source === 'notifications' && g.person && g.ts !== undefined);
	if (!notes.length) return;
	const used = new Set<GiftRow>();
	const DAY = 86400000;
	for (const g of received) {
		if (g.person || g.source === 'notifications' || g.ts === undefined) continue;
		const near = notes.filter((n) => !used.has(n) && Math.abs((n.ts as number) - (g.ts as number)) < 2 * DAY);
		if (!near.length) continue;
		const gk = norm(g.game);
		const byName = near.find((n) => {
			const nk = norm(n.game);
			return nk.length >= 3 && gk.length >= 3 && (nk.startsWith(gk) || gk.startsWith(nk) || nk.includes(gk) || gk.includes(nk));
		});
		const pick = byName ?? (near.length === 1 && !norm(near[0].game) ? near[0] : undefined);
		if (!pick) continue;
		g.person = pick.person;
		used.add(pick);
	}
	// Drop notification rows that were attached to a license row.
	for (let i = received.length - 1; i >= 0; i--) if (used.has(received[i])) received.splice(i, 1);
}

/**
 * A sender typed by hand replaces the name on the gift it was typed for (same game, same or near date).
 * It becomes a row of its own only when no scanned gift matches (e.g. after Clear).
 */
function applyManualSenders(received: GiftRow[], manual: GiftRow[] | null | undefined) {
	if (!Array.isArray(manual) || !manual.length) return;
	const byGame = new Map<string, GiftRow[]>();
	for (const g of received) {
		const k = norm(g.game);
		const arr = byGame.get(k);
		if (arr) arr.push(g);
		else byGame.set(k, [g]);
	}
	const used = new Set<GiftRow>();
	for (let i = 0; i < manual.length && i < MAX_ROWS_PER_SOURCE; i++) {
		const m = manual[i];
		if (!m || typeof m !== 'object' || !m.person || m.direction === 'sent') continue;
		const free = (byGame.get(norm(m.game)) ?? []).filter((g) => !used.has(g));
		const row =
			free.find((g) => g.ts === m.ts) ??
			free.find((g) => g.ts === undefined || m.ts === undefined || Math.abs(g.ts - m.ts) < NEAR);
		if (row) {
			row.person = m.person;
			used.add(row);
		} else {
			const own: GiftRow = { ...m, direction: 'received', source: 'manual' };
			used.add(own);
			received.push(own);
		}
	}
}

/** Longest note kept on a gift. */
export const MAX_NOTE = 300;

/**
 * Put your notes on the gifts they were written for (same list, game, person and date). A note whose gift
 * isn't in the lists now (after Clear) stays saved and comes back with the next scan.
 */
function applyNotes(result: Record<Direction, GiftRow[]>, notes: GiftRow[] | null | undefined) {
	if (!Array.isArray(notes)) return;
	for (let i = 0; i < notes.length && i < MAX_ROWS_PER_SOURCE; i++) {
		const n = notes[i];
		if (!n || typeof n !== 'object' || !n.note) continue;
		const row = findGift(result[n.direction === 'sent' ? 'sent' : 'received'], n);
		if (row) row.note = String(n.note).slice(0, MAX_NOTE);
	}
}

/** The row a note belongs to: same game; then the same date (or a near one), and the same person where several fit. */
function findGift(rows: GiftRow[], n: GiftRow): GiftRow | undefined {
	const same = rows.filter((g) => !g.note && norm(g.game) === norm(n.game));
	const person = (g: GiftRow) => !!n.person && !!g.person && norm(g.person) === norm(n.person);
	const near = (g: GiftRow) => g.ts === undefined || n.ts === undefined || Math.abs(g.ts - n.ts) < NEAR;
	return same.find((g) => g.ts === n.ts && person(g)) ?? same.find((g) => near(g) && person(g)) ?? same.find((g) => g.ts === n.ts && (!n.person || !g.person || n.direction !== 'sent')) ?? same.find((g) => near(g) && (!n.person || !g.person || n.direction !== 'sent'));
}

/** The saved notes with this gift's note changed ('' removes it). */
export function withNote(notes: GiftRow[], gift: GiftRow, text: string): GiftRow[] {
	const dir = gift.direction;
	const mine = notes.filter((n) => n?.note && (n.direction === 'sent' ? 'sent' : 'received') === dir && String(n.note).slice(0, MAX_NOTE) === gift.note && findGift([{ ...gift, note: undefined }], n));
	// the same words may stand on another gift of this game: the exact one first
	const who = (n: GiftRow) => norm(n.person ?? '') === norm(gift.person ?? '');
	const old = gift.note ? mine.find((n) => n.ts === gift.ts && who(n)) ?? mine.find((n) => n.ts === gift.ts) ?? mine.find(who) ?? mine[0] : undefined;
	const rest = notes.filter((n) => n && n !== old);
	const note = text.trim().slice(0, MAX_NOTE);
	if (note) rest.push({ direction: dir, game: gift.game, person: gift.person, date: gift.date, ts: gift.ts, source: 'notes', note });
	return rest;
}

/** Fast lookup of received gifts by game name. */
export function buildGameIndex(rows: GiftRow[]) {
	const map = new Map<string, GiftRow>();
	for (const g of rows) {
		const k = norm(g.game);
		if (k && !map.has(k)) map.set(k, g);
	}
	return { map, norm };
}
