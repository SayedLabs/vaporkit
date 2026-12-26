// Adds up the Steam purchase history (store.steampowered.com/account/history), page by page.
// Same-origin requests with the store's own login. English page so the row types can be read.

export interface CurrencySpend {
	currency: string;
	purchases: number;
	gifts: number;
	ingame: number;
	refunds: number;
	wallet: number;
	market: number;
	count: number;
	byYear: Record<string, number>;
}

export interface Spending {
	at: number;
	rows: number;
	oldest?: string;
	list: CurrencySpend[];
}

export const spentOf = (c: CurrencySpend) => c.purchases + c.gifts + c.ingame - c.refunds;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "SR 229.00", "$9.99", "9,99€", "₺1.234,56", "-SR 1.00" -> { cur, v } */
export function parseMoney(text: string): { cur: string; v: number } | undefined {
	const t = clean(text);
	const m = t.match(/\d[\d.,\s]*/);
	if (!m) return undefined;
	let num = m[0].replace(/\s/g, '');
	num = num.replace(/[.,]$/, '');
	const dec = num.match(/[.,](\d{1,2})$/);
	let v: number;
	if (dec) {
		const whole = num.slice(0, num.length - dec[0].length).replace(/[.,]/g, '');
		v = Number(`${whole}.${dec[1]}`);
	} else v = Number(num.replace(/[.,]/g, ''));
	if (!Number.isFinite(v)) return undefined;
	const cur = (t.slice(0, m.index) + ' ' + t.slice((m.index ?? 0) + m[0].length)).replace(/[+\-−\s]/g, '').slice(0, 6) || '¤';
	return { cur, v };
}

function addRow(acc: Map<string, CurrencySpend>, tr: Element, state: { oldest?: string }) {
	const type = clean(tr.querySelector('.wht_type')?.textContent).toLowerCase();
	const items = clean(tr.querySelector('.wht_items')?.textContent).toLowerCase();
	const date = clean(tr.querySelector('.wht_date')?.textContent);
	const totalEl = tr.querySelector('.wht_total');
	// the total cell may also hold a struck-out original price; the first price is what was charged
	const total = parseMoney(clean(totalEl?.firstChild?.textContent) || clean(totalEl?.textContent));
	if (date) state.oldest = date;
	const year = date.match(/\b(19|20)\d{2}\b/)?.[0] ?? (date ? String(new Date().getFullYear()) : '?');
	const isMarket = type.includes('market');
	const money = isMarket ? parseMoney(clean(tr.querySelector('.wht_wallet_change')?.textContent)) : total;
	if (!money) return;
	let c = acc.get(money.cur);
	if (!c) acc.set(money.cur, (c = { currency: money.cur, purchases: 0, gifts: 0, ingame: 0, refunds: 0, wallet: 0, market: 0, count: 0, byYear: {} }));
	const v = money.v;
	let spent = 0;
	if (isMarket) {
		const sign = /^\s*[-−]/.test(clean(tr.querySelector('.wht_wallet_change')?.textContent)) ? -1 : 1;
		c.market += sign * v;
		return;
	}
	if (type.includes('refund')) {
		c.refunds += v;
		spent = -v;
	} else if (type.includes('gift purchase')) {
		c.gifts += v;
		spent = v;
	} else if (type.includes('in-game') || type.includes('in game')) {
		c.ingame += v;
		spent = v;
	} else if (type.includes('purchase')) {
		if (items.includes('wallet credit') || items.includes('steam wallet')) {
			c.wallet += v;
			return;
		}
		c.purchases += v;
		spent = v;
	} else return;
	c.count++;
	c.byYear[year] = (c.byYear[year] ?? 0) + spent;
}

export async function scanSpending(progress: (msg: string) => void): Promise<Spending> {
	const acc = new Map<string, CurrencySpend>();
	const state: { oldest?: string } = {};
	let rows = 0;
	const get = async (url: string, init?: RequestInit) => {
		for (let attempt = 0; ; attempt++) {
			const r = await fetch(url, { credentials: 'include', ...init });
			if (r.status === 429 && attempt < 3) {
				progress(`Steam asked to slow down, waiting ${20 * (attempt + 1)}s…`);
				await sleep(20000 * (attempt + 1));
				continue;
			}
			if (!r.ok) throw new Error(`Steam returned ${r.status}`);
			return r;
		}
	};
	const html = await (await get('/account/history/?l=english')).text();
	const doc = new DOMParser().parseFromString(html, 'text/html');
	const first = doc.querySelectorAll('tr.wallet_table_row');
	if (!doc.querySelector('.wallet_history_table, table.wallet_history_table') && !first.length) throw new Error('Not signed in to the Steam store.');
	first.forEach((tr) => addRow(acc, tr, state));
	rows += first.length;
	const sessionid = html.match(/g_sessionID\s*=\s*"([^"]+)"/)?.[1] ?? '';
	let cursor: Record<string, any> | null = null;
	try {
		const m = html.match(/g_historyCursor\s*=\s*(\{[^;]*?\})\s*;/);
		cursor = m ? JSON.parse(m[1]) : null;
	} catch {}
	for (let page = 2; cursor && sessionid && page <= 400; page++) {
		progress(`Reading purchase history… ${rows} transactions`);
		await sleep(300);
		const body = Object.entries(cursor)
			.map(([k, v]) => `cursor%5B${encodeURIComponent(k)}%5D=${encodeURIComponent(String(v))}`)
			.concat(`sessionid=${encodeURIComponent(sessionid)}`)
			.join('&');
		const j = await (await get('/account/AjaxLoadMoreHistory/?l=english', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body })).json();
		if (!j?.html || !/wallet_table_row/.test(j.html)) break;
		const d = new DOMParser().parseFromString(`<table><tbody>${j.html}</tbody></table>`, 'text/html');
		const trs = d.querySelectorAll('tr.wallet_table_row');
		trs.forEach((tr) => addRow(acc, tr, state));
		rows += trs.length;
		const next = j.cursor ?? null;
		if (next && JSON.stringify(next) === JSON.stringify(cursor)) break;
		cursor = next;
	}
	const list = [...acc.values()].filter((c) => c.count || c.market || c.wallet).sort((a, b) => b.count - a.count);
	return { at: Date.now(), rows, oldest: state.oldest, list };
}
