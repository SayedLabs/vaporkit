/**
 * Runs on Steam's store pages inside the client. It does two small things:
 *  - remembers your store country (read from the page's own settings), at most once per page load
 *  - on store.steampowered.com/account/history/#pti-import only: reads your purchase history
 *    and saves what you paid for each game, for "cost per hour". Nothing leaves your PC.
 */

import { normalizeSettings } from '../shared/settings';
import { applyTheme } from '../shared/theme';
import { asObj, decimalsOf, parseAmount } from '../shared/util';
import { moreRows } from '../../price/shared/history';
import { be } from '../../price/shared/net';

// Same look as the Insights window (the --sph-* colours from "Colours & look").
const STYLE = `
#pti-import{position:fixed;left:50%;top:90px;transform:translateX(-50%);z-index:99999;width:440px;max-width:calc(100vw - 32px);box-sizing:border-box;
background:var(--sph-float,#16202d);color:var(--sph-text,#c6d4df);border:1px solid var(--sph-line,#ffffff1a);border-radius:max(var(--sph-radius,3px),2px);box-shadow:0 10px 30px #000b;padding:18px 20px;font:13px "Motiva Sans",Arial,sans-serif;text-align:center}
#pti-import b{display:block;color:var(--sph-strong,#fff);font-size:15px;font-weight:600;margin-bottom:8px}
#pti-import .bar{height:6px;border-radius:3px;background:var(--sph-fill,#ffffff14);overflow:hidden;margin:12px 0 4px}
#pti-import .bar i{display:block;height:100%;width:0;background:var(--sph-accent,#67c1f5);transition:width .3s}
#pti-import button{margin-top:12px;background:var(--sph-fill,#ffffff14);color:var(--sph-strong,#fff);border:0;border-radius:max(var(--sph-radius-sm,4px),3px);box-shadow:inset 0 0 0 1px var(--sph-line,#ffffff1a);min-height:32px;padding:4px 14px;cursor:pointer;font:inherit}
#pti-import button:hover{background:var(--sph-hover,#ffffff26)}
`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export interface Purchase {
	/** date text as Steam shows it */
	d: string;
	/** game / package names in the purchase */
	n: string[];
	v: number;
	/** currency symbol as shown, e.g. "SR", "$", "€" */
	c: string;
	/** true for refunds */
	r?: boolean;
}

/** "SR 229.00", "$9.99", "9,99€", "₺1.234,56", "2.900 KD" -> { cur, v } */
function parseMoney(text: string): { cur: string; v: number } | undefined {
	const t = clean(text);
	const m = t.match(/\d[\d.,\s]*/);
	if (!m) return undefined;
	const cur = (t.slice(0, m.index) + ' ' + t.slice((m.index ?? 0) + m[0].length)).replace(/[+\-−\s]/g, '').slice(0, 6) || '¤';
	// the currency says how many decimals to expect (three for Kuwaiti dinar and the like)
	const v = parseAmount(m[0], decimalsOf(cur));
	if (v === undefined) return undefined;
	return { cur, v };
}

function readRow(tr: Element): Purchase | undefined {
	const type = clean(tr.querySelector('.wht_type')?.textContent).toLowerCase();
	if (type.includes('market') || type.includes('gift purchase') || type.includes('in-game') || type.includes('in game')) return undefined;
	const refund = type.includes('refund');
	if (!refund && !type.includes('purchase')) return undefined;
	const cell = tr.querySelector('.wht_items');
	if (!cell) return undefined;
	let names = Array.from(cell.children)
		.filter((c) => !/payment|wth_/i.test((c as HTMLElement).className))
		.map((c) => clean(c.textContent))
		.filter(Boolean);
	if (!names.length) names = [clean(cell.textContent)].filter(Boolean);
	if (!names.length || names.some((n) => /wallet credit|steam wallet/i.test(n))) return undefined;
	const totalEl = tr.querySelector('.wht_total');
	// the total cell may also hold a struck-out original price; the first price is what was charged
	const money = parseMoney(clean(totalEl?.firstChild?.textContent) || clean(totalEl?.textContent));
	if (!money) return undefined;
	return { d: clean(tr.querySelector('.wht_date')?.textContent), n: names.slice(0, 40), v: money.v, c: money.cur, r: refund || undefined };
}

async function importHistory() {
	const st = document.createElement('style');
	st.textContent = STYLE;
	document.head.appendChild(st);
	const box = document.createElement('div');
	box.id = 'pti-import';
	box.dataset.busy = '1';
	try {
		const set = normalizeSettings(asObj(await be.ptiRead('settings')));
		applyTheme(document, set.theme, box, 'insights');
	} catch {}
	box.innerHTML = '<b>Playtime Insights</b><div class="msg">Reading your purchase history…</div><div class="bar"><i></i></div>';
	document.body.appendChild(box);
	const msg = box.querySelector('.msg') as HTMLElement;
	const bar = box.querySelector('.bar i') as HTMLElement;
	const done = (text: string) => {
		delete box.dataset.busy;
		msg.textContent = text;
		bar.style.width = '100%';
		const b = document.createElement('button');
		b.textContent = 'Close';
		b.onclick = () => box.remove();
		box.appendChild(b);
	};
	const get = async (url: string, init?: RequestInit) => {
		for (let attempt = 0; ; attempt++) {
			const r = await fetch(url, { credentials: 'include', ...init });
			if (r.status === 429 && attempt < 3) {
				msg.textContent = `Steam asked to slow down, waiting ${20 * (attempt + 1)}s…`;
				await sleep(20000 * (attempt + 1));
				continue;
			}
			if (!r.ok) throw new Error(`Steam returned ${r.status}`);
			return r;
		}
	};
	try {
		const list: Purchase[] = [];
		const html = await (await get('/account/history/?l=english')).text();
		const doc = new DOMParser().parseFromString(html, 'text/html');
		const first = doc.querySelectorAll('tr.wallet_table_row');
		if (!doc.querySelector('.wallet_history_table') && !first.length) throw new Error('Sign in to the Steam store first.');
		first.forEach((tr) => {
			const p = readRow(tr);
			if (p) list.push(p);
		});
		const sessionid = html.match(/g_sessionID\s*=\s*"([^"]+)"/)?.[1] ?? '';
		let cursor: Record<string, any> | null = null;
		try {
			const m = html.match(/g_historyCursor\s*=\s*(\{[^;]*?\})\s*;/);
			cursor = m ? JSON.parse(m[1]) : null;
		} catch {}
		let rows = first.length;
		for (let page = 2; cursor && sessionid && page <= 400; page++) {
			msg.textContent = `Reading your purchase history… ${rows} rows`;
			bar.style.width = `${Math.min(92, page * 4)}%`;
			await sleep(300);
			const body = Object.entries(cursor)
				.map(([k, v]) => `cursor%5B${encodeURIComponent(k)}%5D=${encodeURIComponent(String(v))}`)
				.concat(`sessionid=${encodeURIComponent(sessionid)}`)
				.join('&');
			const j = await (await get('/account/AjaxLoadMoreHistory/?l=english', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body })).json();
			const more = moreRows(j);
			if (!/wallet_table_row/.test(more)) break;
			const d = new DOMParser().parseFromString(`<table><tbody>${more}</tbody></table>`, 'text/html');
			const trs = d.querySelectorAll('tr.wallet_table_row');
			trs.forEach((tr) => {
				const p = readRow(tr);
				if (p) list.push(p);
			});
			rows += trs.length;
			const next = j.cursor ?? null;
			if (next && JSON.stringify(next) === JSON.stringify(cursor)) break;
			cursor = next;
		}
		const saved = await be.ptiWrite('purchases', JSON.stringify({ at: Date.now(), list }), false).catch(() => false);
		if (saved !== true) throw new Error('it couldn’t be saved. Restart Steam and try again.');
		done(`Done: ${list.length} purchases read. Go back to Steam: cost per hour now uses what you paid.`);
	} catch (e: any) {
		done(`Could not read the purchase history: ${String(e?.message ?? e)}`);
	}
}

async function rememberCountry() {
	try {
		const cfg = document.getElementById('application_config')?.getAttribute('data-config');
		const cc = cfg ? String(JSON.parse(cfg)?.COUNTRY ?? '').toUpperCase() : '';
		if (!/^[A-Z]{2}$/.test(cc)) return;
		const raw = await be.ptiRead('country');
		let saved: any = raw;
		try {
			if (typeof raw === 'string') saved = raw ? JSON.parse(raw) : undefined;
		} catch {
			saved = undefined;
		}
		if ((saved as any)?.cc === cc) return;
		// right after Steam starts, the plugin may not know the account folder yet: try again for a minute
		for (let i = 0; i < 12; i++) {
			if ((await be.ptiWrite('country', JSON.stringify({ cc, at: Date.now() }), false).catch(() => false)) === true) return;
			await sleep(5000);
		}
	} catch {}
}

function whenReady(fn: () => void) {
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
	else fn();
}

export default async function main() {
	if (location.hostname !== 'store.steampowered.com') return;
	whenReady(() => {
		rememberCountry();
		const run = () => {
			// the hash carries a time, so asking again always starts a new read
			if (/^\/account\/history/.test(location.pathname) && location.hash.startsWith('#pti-import')) {
				const old = document.getElementById('pti-import');
				if (old?.dataset.busy) return;
				old?.remove();
				importHistory();
			}
		};
		run();
		window.addEventListener('hashchange', run);
	});
}
