// How the facts look: the same tiles in the Library and on store pages (only the box around them differs).
import type { FactId, Settings } from './settings';
import { Facts, lastDownload, Part } from './data';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Tile {
	id: FactId;
	/** the value; undefined = still loading */
	v?: string;
	k: string;
	tip: string;
	tone?: 'good' | 'mid' | 'bad';
	url?: string;
}

const dayText = (sec: number) => new Date(sec * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** "Today", "3 days ago", "2 months ago", "4 years ago" */
export function ago(sec: number, now = Date.now()): string {
	const d = Math.floor((now - sec * 1000) / 86400000);
	if (d < 1) return 'Today';
	if (d < 2) return 'Yesterday';
	if (d < 45) return `${d} days ago`;
	const m = Math.max(2, Math.round(d / 30.4));
	if (m < 24) return `${m} months ago`;
	return `${Math.max(2, Math.floor(d / 365.25))} years ago`;
}

const PROTON: Record<string, [string, Tile['tone'], string]> = {
	native: ['Native', 'good', 'Runs on Linux by itself'],
	platinum: ['Platinum', 'good', 'Runs perfectly out of the box'],
	gold: ['Gold', 'good', 'Runs perfectly after small changes'],
	silver: ['Silver', 'mid', 'Runs with small problems'],
	bronze: ['Bronze', 'mid', 'Runs, but often crashes or has problems'],
	borked: ['Borked', 'bad', "Doesn't start or can't be played"],
	pending: ['Pending', undefined, 'Not enough reports yet'],
};

/** The tiles to show. bought: unix seconds, 0 = unknown, undefined = not asked here (store pages). */
export function tiles(f: Facts | undefined, s: Settings, appid: number, bought: number | undefined): Tile[] {
	const out: Tile[] = [];
	const failed = (p: Part) => !!f?.errors.includes(p) && f[p] === undefined;
	const NO = "Couldn't be loaded just now. It is tried again in a few minutes.";
	if (s.on.reviews) {
		const r = f?.reviews;
		const n = r ? r.up + r.down : 0;
		const p = r ? Math.round((r.up / n) * 100) : 0;
		out.push({
			id: 'reviews',
			k: 'Recent reviews',
			v: failed('reviews') ? '—' : r === undefined ? undefined : r ? `${p}%` : 'None',
			tone: r ? (p >= 70 ? 'good' : p >= 40 ? 'mid' : 'bad') : undefined,
			tip: failed('reviews') ? NO : r ? `${p}% of ${n.toLocaleString('en-US')} reviews in the last 30 days are positive` : 'No reviews in the last 30 days',
			url: `https://store.steampowered.com/app/${appid}/#app_reviews_hash`,
		});
	}
	if (s.on.proton) {
		const r = f?.proton;
		const m = r ? PROTON[r.tier] : undefined;
		out.push({
			id: 'proton',
			k: 'ProtonDB',
			v: failed('proton') ? '—' : r === undefined ? undefined : m ? m[0] : 'No reports',
			tone: m?.[1],
			tip: failed('proton') ? NO : m ? `Linux and Steam Deck: ${m[2]}${r!.total ? `\n${r!.total.toLocaleString('en-US')} player report${r!.total === 1 ? '' : 's'} on ProtonDB` : ''}` : 'Nobody has reported this game on ProtonDB yet',
			url: `https://www.protondb.com/app/${appid}`,
		});
	}
	if (s.on.updated) {
		const t = f?.updated;
		const got = lastDownload(f);
		const here = got ? `\nLast download on this PC: ${dayText(got)}` : '';
		out.push({
			id: 'updated',
			k: 'Last update',
			v: failed('updated') ? '—' : t === undefined ? undefined : t ? ago(t) : 'Unknown',
			tip: (failed('updated') ? NO : t ? `Last announced update: ${dayText(t)}` : 'The developer has announced no updates on Steam. Updates without an announcement are not counted.') + here,
			url: `https://store.steampowered.com/news/app/${appid}`,
		});
	}
	if (s.on.bought && bought !== undefined)
		out.push({
			id: 'bought',
			k: 'Added on',
			v: bought ? dayText(bought) : 'Unknown',
			tip: bought ? `Added to your account ${ago(bought).toLowerCase()}` : "Steam doesn't say when this game was added",
		});
	return out;
}

export const tileCss = (root: string) => `
${root} .sf-grid{display:grid;grid-template-columns:repeat(var(--n,2),minmax(0,1fr));gap:8px}
${root} .sf-t{box-sizing:border-box;display:block;min-width:0;background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:9px 6px;text-align:center;color:inherit;text-decoration:none;cursor:default}
${root} a.sf-t{cursor:pointer}
${root} a.sf-t:hover{background:var(--sph-hover)}
${root} a.sf-t:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
${root} .sf-v{font-size:15px;font-weight:600;line-height:20px;color:var(--sph-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${root} .sf-v.good{color:var(--sph-good)}${root} .sf-v.mid{color:var(--sph-mid)}${root} .sf-v.bad{color:var(--sph-bad)}
${root} .sf-v.wait{opacity:.45}
${root} .sf-k{margin-top:3px;font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

/** The grid is always even: 4 facts in the Library are 2 x 2, everything else is one row. */
export function gridHtml(list: Tile[], links: boolean): string {
	const n = list.length === 4 ? 2 : list.length;
	return `<div class="sf-grid" style="--n:${n}">${list
		.map((t) => {
			const inner = `<div class="sf-v${t.tone ? ` ${t.tone}` : ''}${t.v === undefined ? ' wait' : ''}">${t.v === undefined ? '…' : esc(t.v)}</div><div class="sf-k">${esc(t.k)}</div>`;
			const tip = t.v === undefined ? 'Loading…' : t.tip;
			return links && t.url
				? `<a class="sf-t" href="${esc(t.url)}" data-url="${esc(t.url)}" target="_blank" rel="noopener" title="${esc(tip)}">${inner}</a>`
				: `<div class="sf-t" title="${esc(tip)}">${inner}</div>`;
		})
		.join('')}</div>`;
}
