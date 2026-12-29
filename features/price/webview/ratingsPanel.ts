// The "Ratings & playtime" card on a game's Steam store page.
import { asObject, loadRatings, loadSettings, RatingsData, Score } from '../shared/ratings/sources';
import { OFFLINE } from '../../../frontend/suite/online';
import { diag } from '../shared/diag';
import { ItemId, Settings } from '../shared/ratings/settings';
import { be, httpsUrl } from '../shared/net';

const BOX_ID = 'grh-card';

const CSS = `
#${BOX_ID}{--grh-bg:var(--sph-bg);--grh-line:var(--sph-line);--grh-dim:var(--sph-muted);--grh-text:var(--sph-text);--grh-accent:var(--sph-accent);
  background:var(--sph-panel);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),6px);
  padding:14px 14px 10px;margin:0 0 14px;color:var(--grh-text);font-family:"Motiva Sans",Arial,sans-serif;font-size:13px;box-shadow:0 6px 18px #0006;box-sizing:border-box}
#${BOX_ID} *{box-sizing:border-box}
#${BOX_ID} a{color:inherit;text-decoration:none}
#${BOX_ID} .grh-h{display:flex;align-items:center;gap:8px;margin-bottom:12px;font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:var(--grh-accent);font-weight:bold}
#${BOX_ID} .grh-h:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--grh-accent);box-shadow:0 0 8px var(--grh-accent)}
#${BOX_ID} .grh-h .grh-reload{margin-inline-start:auto;border:0;background:none;padding:0 2px;font-family:inherit;font-size:inherit;color:var(--grh-dim);letter-spacing:.3px;text-transform:none;font-weight:normal;cursor:pointer}
#${BOX_ID} .grh-h .grh-reload:hover{color:var(--sph-strong)}
#${BOX_ID} .grh-rings{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 6px;margin-bottom:12px}
#${BOX_ID} .grh-ring{display:flex;flex-direction:column;align-items:center;text-align:center;flex:1 0 62px;max-width:96px;padding:4px 2px;border-radius:8px;transition:background .15s}
#${BOX_ID} a.grh-ring:hover{background:var(--sph-fill)}
#${BOX_ID} .grh-ring svg{width:58px;height:58px;display:block}
#${BOX_ID} .grh-ring .grh-n{font-size:17px;font-weight:bold;fill:var(--sph-strong)}
#${BOX_ID} .grh-ring .grh-l{margin-top:5px;font-size:11px;color:var(--grh-text);line-height:1.2}
#${BOX_ID} .grh-ring .grh-s{font-size:10px;color:var(--grh-dim);line-height:1.2;margin-top:1px}
#${BOX_ID} .grh-time{border-top:1px solid var(--grh-line);padding-top:10px}
#${BOX_ID} .grh-time-h{display:flex;justify-content:space-between;align-items:baseline;font-size:11px;color:var(--grh-dim);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px}
#${BOX_ID} .grh-time-h a:hover{color:var(--sph-strong)}
#${BOX_ID} .grh-row{display:grid;grid-template-columns:96px 1fr auto;align-items:center;gap:8px;margin:0 0 7px}
#${BOX_ID} .grh-row .grh-k{font-size:12px;color:var(--grh-text);white-space:nowrap}
#${BOX_ID} .grh-bar{height:8px;border-radius:4px;background:var(--sph-fill);overflow:hidden}
#${BOX_ID} .grh-bar i{display:block;height:100%;border-radius:4px}
#${BOX_ID} .grh-row .grh-v{font-size:13px;color:var(--sph-strong);font-weight:bold;min-width:44px;text-align:end}
#${BOX_ID} .grh-foot{color:var(--sph-faint);font-size:10px;margin-top:6px}
#${BOX_ID} .grh-empty{color:var(--grh-dim);font-size:12px}
#${BOX_ID}.grh-compact{padding:9px 10px;border-radius:8px}
#${BOX_ID}.grh-compact .grh-h{margin-bottom:8px}
#${BOX_ID} .grh-pills{display:flex;flex-wrap:wrap;gap:6px}
#${BOX_ID} .grh-pill{display:inline-flex;align-items:center;gap:6px;background:var(--sph-fill);border:1px solid var(--sph-line);border-radius:999px;padding:3px 9px 3px 4px;font-size:12px;white-space:nowrap}
#${BOX_ID} a.grh-pill:hover{background:var(--sph-hover)}
#${BOX_ID} .grh-pill b{display:inline-block;min-width:26px;padding:1px 6px;border-radius:999px;color:var(--sph-bg);font-size:12px;text-align:center}
#${BOX_ID} .grh-pill.grh-t{padding-inline-start:9px}
#${BOX_ID} .grh-pill.grh-t em{font-style:normal;color:var(--grh-dim)}
#${BOX_ID} .grh-me{cursor:pointer}
#${BOX_ID} .grh-me:hover{background:var(--sph-fill)}
#${BOX_ID} .grh-pick{display:none;flex-wrap:wrap;gap:4px;align-items:center;margin:-4px 0 12px;padding:8px;background:var(--sph-tile);border-radius:6px}
#${BOX_ID} .grh-pick.on{display:flex}
#${BOX_ID} .grh-pick span{font-size:11px;color:var(--grh-dim);width:100%;margin-bottom:2px}
#${BOX_ID} .grh-pick button{flex:1 0 22px;min-width:22px;height:24px;border:0;border-radius:3px;background:var(--sph-line);color:var(--sph-strong);cursor:pointer;font-size:12px;padding:0}
#${BOX_ID} .grh-pick button:hover,#${BOX_ID} .grh-pick button.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${BOX_ID} .grh-pick button.grh-clr{flex:0 0 auto;padding:0 8px;background:transparent;color:var(--grh-dim)}
#${BOX_ID}.grh-steam{--grh-accent:var(--sph-faint);background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);box-shadow:none;padding:12px 16px 10px;margin:0 0 12px}
#${BOX_ID}.grh-steam .grh-h{font-size:10px;letter-spacing:1px;color:var(--sph-faint);margin-bottom:10px}
#${BOX_ID}.grh-steam .grh-h:before{display:none}
#${BOX_ID}.grh-steam .grh-ring .grh-n{fill:var(--sph-strong)}
#${BOX_ID}.grh-steam .grh-time{border-top:1px solid var(--sph-fill)}
#${BOX_ID}.grh-steam .grh-time-h{font-size:10px;color:var(--sph-faint)}
#${BOX_ID}.grh-steam .grh-time-h a{color:var(--sph-accent);text-transform:none;letter-spacing:0;font-size:11px}
#${BOX_ID}.grh-steam .grh-row .grh-k{color:var(--sph-text)}
`;

const JOIN_CSS = `
#sph-joined{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);margin:16px 0 18px;overflow:hidden}
#sph-joined>#sph-price-box{background:none;border:0;border-radius:0;margin:0}
#sph-joined>#${BOX_ID}{background:none;border:0;border-radius:0;box-shadow:none;margin:0;padding:12px 16px 12px}
#sph-joined>#${BOX_ID}:last-child{border-top:1px solid var(--sph-line)}
#sph-joined>#${BOX_ID}:first-child{border-bottom:1px solid var(--sph-line)}
#sph-joined>#${BOX_ID} .grh-h{font-size:15px;letter-spacing:.3px;font-weight:normal;color:var(--sph-strong);margin-bottom:10px}
#sph-joined>#${BOX_ID} .grh-h:before{display:none}
#sph-joined>#${BOX_ID}:not(.grh-compact){display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);column-gap:28px;align-items:center}
#sph-joined>#${BOX_ID}:not(.grh-compact)>*{grid-column:1/-1}
#sph-joined>#${BOX_ID}:not(.grh-compact)>.grh-rings{grid-column:1;margin-bottom:0;background:var(--sph-tile);border-radius:var(--sph-radius-sm);padding:8px 6px}
#sph-joined>#${BOX_ID}:not(.grh-compact)>.grh-rings:last-of-type{grid-column:1/-1}
#sph-joined>#${BOX_ID}:not(.grh-compact)>.grh-rings~.grh-time{grid-column:2;border-top:0;padding-top:0}
#sph-joined>#${BOX_ID}:not(.grh-compact)>.grh-pick{order:5}
@media (max-width:700px){#sph-joined>#${BOX_ID}:not(.grh-compact){display:block}}
`;
export const SIDE_CSS = `
#sph-price-box.sph-side{margin-top:0 !important;border-top-right-radius:0 !important;border-right-color:transparent !important;position:relative}
#sph-price-box.sph-side:after{content:"";position:absolute;right:calc(-1 * var(--sph-side-bw,0px));top:var(--sph-side-h,0px);bottom:var(--sph-radius);width:0;border-right:var(--sph-border);pointer-events:none}
#${BOX_ID}.grh-side{margin-top:0 !important;position:relative;z-index:1;box-shadow:none !important;background:var(--sph-panel) !important;border:var(--sph-border) !important;border-left:0 !important;border-radius:0 var(--sph-radius) var(--sph-radius) 0 !important}
#${BOX_ID}.grh-side:before{content:"";position:absolute;left:0;top:var(--grh-side-h,100%);bottom:var(--sph-radius);width:0;border-left:var(--sph-border);pointer-events:none}
#sph-side-bridge{position:absolute;left:100%;box-sizing:border-box;background:var(--sph-panel);border-top:var(--sph-border);border-bottom:var(--sph-border);pointer-events:none}
`;

/**
 * "Connected side by side": the price box (left column) and the ratings card (right sidebar)
 * become one L-shaped panel: same top edge, no gap, one continuous background.
 * Everything is measured on the live page. Falls back to two normal boxes when the page is
 * too narrow or the price box is missing. Each new outcome is written to data/diag_side.json.
 */
export function startSideJoin(card: HTMLElement, log: (msg: string) => void = () => {}) {
	let timer: any;
	let moved = false;
	let lastLog = '';
	const say = (msg: string) => {
		if (msg !== lastLog) log((lastLog = msg));
	};
	const rr = (r: DOMRect) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
	const clear = (price: HTMLElement | null) => {
		document.getElementById('sph-side-bridge')?.remove();
		card.classList.remove('grh-side');
		for (const k of ['marginTop', 'marginLeft', 'paddingLeft', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat'] as const) card.style[k] = '';
		if (price) {
			price.classList.remove('sph-side');
			for (const k of ['marginTop', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'borderBottomRightRadius'] as const) price.style[k] = '';
		}
	};
	/** ancestors (below the shared parent) that would cut off anything sticking out sideways */
	const clippers = (el: HTMLElement, stop: Element | null) => {
		const out: HTMLElement[] = [];
		for (let a = el.parentElement; a && a !== stop && a !== document.body; a = a.parentElement) {
			const o = getComputedStyle(a);
			if (o.overflowX !== 'visible' || /paint|strict|content/.test(o.contain)) out.push(a);
		}
		return out;
	};
	/** where the card stands when there are two columns */
	const home = { parent: card.parentElement, next: card.nextSibling };
	/** a theme can put Steam's two columns under each other: the sidebar then ends up far from the price box */
	const stacked = (price: HTMLElement) => {
		const l = (price.closest('.leftcol') ?? document.querySelector('.leftcol.game_description_column'))?.getBoundingClientRect();
		const r = home.parent?.getBoundingClientRect();
		if (!l || !r || l.width < 50 || r.width < 50) return false;
		return Math.min(l.right, r.right) - Math.max(l.left, r.left) > Math.min(l.width, r.width) / 2;
	};
	/** under each other: both in one panel, like the "one panel" setting. Side by side again: back where it was. */
	const oneColumn = (price: HTMLElement): boolean => {
		const wrap = document.getElementById('sph-joined');
		if (stacked(price)) {
			if (card.parentElement !== wrap || !wrap) {
				clear(price);
				const spot = joinSpot(false);
				spot?.parent.insertBefore(card, spot.before);
			}
			return true;
		}
		if (wrap && home.parent && card.parentElement === wrap) {
			home.parent.insertBefore(card, home.next?.parentNode === home.parent ? home.next : home.parent.firstChild);
			wrap.replaceWith(price);
		}
		return false;
	};
	const sync = () => {
		if (!card.isConnected) return;
		const price = document.getElementById('sph-price-box');
		if (!price) {
			clear(null);
			return say('no price box');
		}
		if (!moved) {
			// same starting height as the sidebar: the top of the left column
			const left = price.closest('.leftcol') ?? document.querySelector('.page_content .leftcol, .leftcol.game_description_column');
			if (left && left.firstElementChild !== price) left.insertBefore(price, left.firstChild);
			moved = true;
			watch(price);
		}
		if (oneColumn(price)) return say('one column: joined under the price box');
		clear(price);
		price.classList.add('sph-side');
		card.classList.add('grh-side');
		let p = price.getBoundingClientRect();
		let c = card.getBoundingClientRect();
		// page zoom: rect pixels per CSS pixel
		const k = price.offsetWidth > 0 ? p.width / price.offsetWidth : 1;
		const gap = (c.left - p.right) / k;
		const dy = (p.top - c.top) / k;
		if (gap < -1 || gap > 80 || Math.abs(dy) > 400 || p.width < 50 || c.width < 50) {
			clear(price);
			return say(`not joined: gap=${gap.toFixed(1)} dy=${dy.toFixed(1)} scale=${k.toFixed(3)} price ${rr(p)} card ${rr(c)}`);
		}
		if (dy > 0.5) card.style.marginTop = `${dy}px`;
		else if (dy < -0.5) price.style.marginTop = `${-dy}px`;
		const bw = parseFloat(getComputedStyle(price).borderRightWidth) || 0;
		let shared: Element | null = card.parentElement;
		while (shared && !shared.contains(price)) shared = shared.parentElement;
		const cClip = clippers(card, shared);
		const pClip = clippers(price, shared);
		let how = 'card';
		if (cClip.length && !pClip.length) how = 'bridge';
		else if (cClip.length) {
			for (const a of cClip) a.style.overflow = 'visible';
			how = 'card+unclip';
		}
		p = price.getBoundingClientRect();
		c = card.getBoundingClientRect();
		if (how === 'bridge') {
			// a filler that belongs to the price box and covers the space between the two
			const br = document.createElement('div');
			br.id = 'sph-side-bridge';
			const bt = parseFloat(getComputedStyle(price).borderTopWidth) || 0;
			br.style.top = `${-bt}px`;
			br.style.left = `${price.clientWidth}px`;
			br.style.width = `${Math.max(0, gap) + bw + 0.5}px`;
			br.style.height = `${c.height / k}px`;
			price.appendChild(br);
		} else {
			const pad = parseFloat(getComputedStyle(card).paddingLeft) || 0;
			card.style.marginLeft = `${-(Math.max(0, gap) + bw)}px`;
			card.style.paddingLeft = `${pad + Math.max(0, gap) + bw}px`;
			c = card.getBoundingClientRect();
		}
		price.style.setProperty('--sph-side-h', `${Math.max(0, (c.bottom - p.top) / k - bw)}px`);
		price.style.setProperty('--sph-side-bw', `${bw}px`);
		card.style.setProperty('--grh-side-h', p.bottom >= c.bottom ? '100%' : `${Math.max(0, (p.bottom - c.top) / k - bw)}px`);
		// if the card is taller than the price box (price box collapsed), the corner flips
		if (c.bottom > p.bottom + 1) price.style.borderBottomRightRadius = '0';
		// one continuous background across all pieces
		const L = Math.min(p.left, c.left);
		const T = Math.min(p.top, c.top);
		const W = (Math.max(p.right, c.right) - L) / k;
		const H = (Math.max(p.bottom, c.bottom) - T) / k;
		const paint = (el: HTMLElement) => {
			const r = el.getBoundingClientRect();
			// "important" so it also beats the card's own background rule
			el.style.setProperty('background-size', `${W}px ${H}px`, 'important');
			el.style.setProperty('background-position', `${(L - r.left) / k}px ${(T - r.top) / k}px`, 'important');
			el.style.setProperty('background-repeat', 'no-repeat', 'important');
		};
		paint(price);
		paint(card);
		const br = document.getElementById('sph-side-bridge');
		if (br) paint(br);
		const c2 = card.getBoundingClientRect();
		say(`joined via ${how}: gap=${gap.toFixed(1)} dy=${dy.toFixed(1)} scale=${k.toFixed(3)} price ${rr(p)} card ${rr(c2)} left-gap-now=${((c2.left - p.right) / k).toFixed(1)} clipC=[${cClip.map((a) => a.className).join('|')}] clipP=[${pClip.map((a) => a.className).join('|')}] shared=${(shared as HTMLElement)?.className}`);
	};
	const safe = () => {
		timer = undefined;
		try {
			sync();
		} catch (e: any) {
			say(`error: ${e?.stack ?? e}`);
		}
		mo.takeRecords(); // our own changes don't count
	};
	const later = () => {
		if (timer === undefined) timer = setTimeout(safe, 30);
	};
	const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : undefined;
	const mo = new MutationObserver(later);
	const watch = (price: HTMLElement) => {
		ro?.observe(price);
		if (price.parentElement) mo.observe(price.parentElement, { childList: true });
		mo.observe(price, { childList: true });
	};
	ro?.observe(card);
	if (card.parentElement) mo.observe(card.parentElement, { childList: true });
	window.addEventListener('resize', later);
	// the price box and other plugins' boxes arrive a little later; keep it in step afterwards
	for (const ms of [0, 300, 800, 1500, 3000, 6000, 10000]) setTimeout(later, ms);
}

const COLORS = { good: 'var(--sph-good)', mixed: 'var(--sph-mid)', bad: 'var(--sph-bad)', neutral: 'var(--sph-neutral)' };
const HLTB_COLORS = ['var(--sph-time1)', 'var(--sph-time2)', 'var(--sph-time3)'];

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function tone(score: number, s: Settings) {
	if (!s.colors) return COLORS.neutral;
	return score >= 75 ? COLORS.good : score >= 50 ? COLORS.mixed : COLORS.bad;
}

function fmtTime(min: number | undefined, exact: boolean) {
	if (!min) return '—';
	if (!exact) return `${Math.max(1, Math.round(min / 60))}h`;
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

type RatingItem = { id: ItemId; name: string; short: string; shown: string; sc: Score };

/** The player's own score for this game (1-10), saved in <Steam>/millennium-price-history/data/my_ratings.json */
let mine: number | undefined;
async function loadMine(appid: number) {
	try {
		const all = asObject<Record<string, number>>(await be.dataRead('my_ratings')) ?? {};
		mine = Number(all?.[appid]) || undefined;
	} catch {
		mine = undefined;
	}
}
/** Throws (and writes nothing) when the saved scores can't be read, or when the write didn't happen. */
async function saveMine(appid: number, v: number | undefined) {
	const r = await be.dataRead('my_ratings');
	const all = r === '' || r == null ? {} : r === 'ERR' ? undefined : asObject<Record<string, number>>(r);
	if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error('saved scores unreadable');
	if (v) all[appid] = v;
	else delete all[appid];
	const ok = await be.dataWrite('my_ratings', JSON.stringify(all)).catch(() => false);
	if (ok !== true) throw new Error("couldn't save the score");
	mine = v;
}

function ratingItems(d: RatingsData, s: Settings): RatingItem[] {
	const out: RatingItem[] = [];
	for (const it of s.items) {
		if (!it.on) continue;
		if (it.id === 'mine') {
			out.push(
				mine
					? { id: 'mine', name: 'Your score', short: 'You', shown: String(mine), sc: { score: mine * 10, label: 'click to change' } }
					: { id: 'mine', name: 'Your score', short: 'Rate it', shown: '+', sc: { score: 0, label: 'click to rate' } },
			);
			continue;
		}
		const sc = (d as any)[it.id] as Score | undefined;
		if (!sc) continue;
		if (it.id === 'metacritic') out.push({ id: it.id, name: 'Metacritic', short: 'MC', shown: String(sc.score), sc });
		if (it.id === 'metauser') out.push({ id: it.id, name: 'User score', short: 'MC users', shown: (sc.score / 10).toFixed(1), sc });
		if (it.id === 'opencritic') out.push({ id: it.id, name: 'OpenCritic', short: 'OC', shown: String(sc.score), sc });
		if (it.id === 'steam') out.push({ id: it.id, name: 'Steam', short: 'Steam', shown: `${sc.score}%`, sc });
	}
	return out;
}

function timeItems(d: RatingsData, s: Settings) {
	const h = d.hltb;
	if (!h) return [];
	const map: Partial<Record<ItemId, [string, number | undefined]>> = {
		hltbStory: ['Main story', h.story],
		hltbExtras: ['Main + extras', h.extras],
		hltbComplete: ['Completionist', h.complete],
	};
	return s.items.filter((it) => it.on && map[it.id] && map[it.id]![1]).map((it) => ({ id: it.id, label: map[it.id]![0], min: map[it.id]![1]! }));
}

function link(url: string | undefined, s: Settings, cls: string, inner: string, title = '') {
	const t = title ? ` title="${esc(title)}"` : '';
	url = httpsUrl(url); // (a copy cached by an older version wasn't checked)
	return url && s.links ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener"${t}>${inner}</a>` : `<div class="${cls}"${t}>${inner}</div>`;
}

function ring(r: RatingItem, s: Settings) {
	const C = 2 * Math.PI * 24;
	const col = tone(r.sc.score, s);
	const sub = r.sc.label ?? (r.sc.count ? `${r.sc.count.toLocaleString('en-US')} reviews` : '');
	const svg =
		`<svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" style="stroke:var(--sph-line)" stroke-width="5"/>` +
		`<circle cx="29" cy="29" r="24" fill="none" style="stroke:${col}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((C * Math.min(100, r.sc.score)) / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 29 29)"/>` +
		`<text class="grh-n" x="29" y="35" text-anchor="middle">${esc(r.shown)}</text></svg>`;
	if (r.id === 'mine') return `<div class="grh-ring grh-me" role="button" tabindex="0" title="Your own score">${svg}<div class="grh-l">${esc(r.name)}</div><div class="grh-s">${esc(r.sc.label)}</div></div>`;
	return link(r.sc.url, s, 'grh-ring', `${svg}<div class="grh-l">${esc(r.name)}</div>${sub ? `<div class="grh-s">${esc(sub)}</div>` : ''}`, sub);
}

function hltbUrl(d: RatingsData) {
	const u = httpsUrl(d.hltb?.url);
	if (u) return u;
	const name = document.getElementById('appHubAppName')?.textContent?.trim();
	return name ? `https://howlongtobeat.com/?q=${encodeURIComponent(name)}` : 'https://howlongtobeat.com/';
}

function renderRings(d: RatingsData, s: Settings) {
	const rs = ratingItems(d, s);
	const ts = timeItems(d, s);
	let html = `<div class="grh-h">Ratings &amp; playtime<button type="button" class="grh-reload" title="Load again" aria-label="Load again">↻</button></div>`;
	if (rs.length) html += `<div class="grh-rings">${rs.map((r) => ring(r, s)).join('')}</div>`;
	if (ts.length) {
		const max = Math.max(...ts.map((t) => t.min));
		html +=
			`<div class="grh-time"${rs.length ? '' : ' style="border-top:0;padding-top:0"'}><div class="grh-time-h"><span>How long to beat</span>${s.links ? `<a href="${esc(hltbUrl(d))}" target="_blank" rel="noopener">HowLongToBeat ↗</a>` : ''}</div>` +
			ts
				.map((t, i) => {
					const col = HLTB_COLORS[['hltbStory', 'hltbExtras', 'hltbComplete'].indexOf(t.id)] ?? HLTB_COLORS[i % 3];
					return `<div class="grh-row"><span class="grh-k">${esc(t.label)}</span><div class="grh-bar"><i style="width:${Math.max(4, (t.min / max) * 100).toFixed(1)}%;background:${col}"></i></div><span class="grh-v">${esc(fmtTime(t.min, s.exactTimes))}</span></div>`;
				})
				.join('') +
			`</div>`;
	}
	if (!rs.length && !ts.length) html += `<div class="grh-empty">No ratings or playtimes found for this game.</div>`;
	return html;
}

function renderCompact(d: RatingsData, s: Settings) {
	const rs = ratingItems(d, s);
	const ts = timeItems(d, s);
	const pills = [
		...rs.map((r) =>
			r.id === 'mine'
				? `<span class="grh-pill grh-me" role="button" tabindex="0" title="Your own score"><b style="background:${mine ? tone(r.sc.score, s) : 'var(--sph-hover)'}">${esc(r.shown)}</b>${esc(r.short)}</span>`
				: link(r.sc.url, s, 'grh-pill', `<b style="background:${tone(r.sc.score, s)}">${esc(r.shown)}</b>${esc(r.short)}`, r.sc.label ?? r.name)),
		...ts.map((t) => link(hltbUrl(d), s, 'grh-pill grh-t', `⏱ ${esc(fmtTime(t.min, s.exactTimes))} <em>${esc(t.label.toLowerCase())}</em>`, `HowLongToBeat: ${t.label}`)),
	];
	return (
		`<div class="grh-h">Ratings &amp; playtime<button type="button" class="grh-reload" title="Load again" aria-label="Load again">↻</button></div>` +
		(pills.length ? `<div class="grh-pills">${pills.join('')}</div>` : `<div class="grh-empty">No ratings or playtimes found for this game.</div>`)
	);
}

/** One panel around the price box, with the ratings card inside it. */
function joinSpot(top: boolean): { parent: Element; before: Node | null } | undefined {
	const price = document.getElementById('sph-price-box');
	if (!price?.parentElement) return undefined;
	let wrap = document.getElementById('sph-joined');
	if (!wrap) {
		wrap = document.createElement('div');
		wrap.id = 'sph-joined';
		wrap.classList.add('sph-ui');
		wrap.dataset.sphWin = 'price';
		price.parentElement.insertBefore(wrap, price);
		wrap.appendChild(price);
	}
	return { parent: wrap, before: top ? price : null };
}

function findSpot(placement: Settings['placement']): { parent: Element; before: Node | null } | undefined {
	if (placement === 'header') {
		const reviews = document.querySelector('#game_highlights .user_reviews, .glance_ctn .user_reviews');
		if (reviews?.parentElement) return { parent: reviews.parentElement, before: reviews.nextSibling };
		const glance = document.querySelector('.glance_ctn');
		if (glance) return { parent: glance, before: null };
	}
	if (placement === 'achievements') {
		const ach = document.getElementById('achievement_block');
		if (ach?.parentElement && ach.closest('.game_meta_data')) return { parent: ach.parentElement, before: ach.nextSibling };
		// no achievements on this game: put it at the top of the sidebar instead
		const side = document.querySelector('.rightcol.game_meta_data, .game_meta_data');
		if (side && document.readyState !== 'loading') return { parent: side, before: side.firstChild };
		return undefined;
	}
	if (placement === 'description') {
		const about = document.getElementById('aboutThisGame');
		const block = about?.closest('.game_page_autocollapse_ctn') ?? about;
		if (block?.parentElement) return { parent: block.parentElement, before: block };
	}
	if (placement === 'joinSide') {
		const top = document.querySelector('.rightcol.game_meta_data, .game_meta_data');
		if (top) return { parent: top, before: top.firstChild };
	}
	// next to the "HLTB for Steam" plugin's box when it is there
	const hltb = document.getElementById('hltb-store-data');
	if (hltb?.parentElement) return { parent: hltb.parentElement, before: hltb.nextSibling };
	const side = document.querySelector('.rightcol.game_meta_data, .game_meta_data');
	if (side) return { parent: side, before: side.firstChild };
	const right = document.querySelector('.page_content .rightcol');
	if (right) return { parent: right, before: right.firstChild };
	return undefined;
}

async function waitForSpot(placement: Settings['placement']) {
	if (placement === 'joinBottom' || placement === 'joinTop') {
		// the price box appears a moment after the page loads; without it, use the sidebar
		for (let i = 0; i < 24; i++) {
			const spot = joinSpot(placement === 'joinTop');
			if (spot) return spot;
			await new Promise((r) => setTimeout(r, 250));
		}
		placement = 'sidebar';
	}
	// give the "HLTB for Steam" plugin a moment to add its box, so ours sits right under it
	if (placement === 'sidebar') for (let i = 0; i < 8 && !document.getElementById('hltb-store-data'); i++) await new Promise((r) => setTimeout(r, 250));
	for (let i = 0; i < 40; i++) {
		const spot = findSpot(placement);
		if (spot) return spot;
		await new Promise((r) => setTimeout(r, 250));
	}
	return undefined;
}

function wireMine(box: HTMLElement, appid: number, rerender: () => void) {
	const me = box.querySelector('.grh-me');
	if (!me) return;
	const pick = document.createElement('div');
	pick.className = 'grh-pick';
	pick.innerHTML =
		`<span>Your score for this game (only you can see it)</span>` +
		Array.from({ length: 10 }, (_, i) => `<button data-v="${i + 1}" class="${mine === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('') +
		(mine ? `<button class="grh-clr" data-v="0">Clear</button>` : '');
	const after = me.closest('.grh-rings, .grh-pills') ?? me;
	after.parentElement?.insertBefore(pick, after.nextSibling);
	me.addEventListener('click', () => pick.classList.toggle('on'));
	me.addEventListener('keydown', (e) => {
		const k = (e as KeyboardEvent).key;
		if (k !== 'Enter' && k !== ' ') return;
		e.preventDefault();
		pick.classList.toggle('on');
	});
	pick.addEventListener('click', async (e) => {
		const v = (e.target as HTMLElement).closest('button')?.dataset.v;
		if (v === undefined) return;
		try {
			await saveMine(appid, Number(v) || undefined);
		} catch {
			// not saved: keep the picker open and say so (the ring still shows the old score)
			const msg = pick.querySelector('span');
			if (msg) {
				msg.textContent = "Couldn't save your score. Try again.";
				msg.style.color = 'var(--sph-bad)';
			}
			return;
		}
		rerender();
	});
}

export async function mountRatingsPanel(appid: number) {
	if (document.getElementById(BOX_ID)) return;
	const settings = await loadSettings();
	if (!settings.items.some((i) => i.on)) return;
	const spot = await waitForSpot(settings.placement);
	if (!spot || document.getElementById(BOX_ID)) return;

	if (!document.getElementById(`${BOX_ID}-css`)) {
		const style = document.createElement('style');
		style.id = `${BOX_ID}-css`;
		style.textContent = CSS + JOIN_CSS + SIDE_CSS;
		document.head.appendChild(style);
	}
	const box = document.createElement('div');
	box.id = BOX_ID;
	box.classList.add('sph-ui');
	const side = settings.placement === 'joinSide';
	box.dataset.sphWin = spot.parent.id === 'sph-joined' || side ? 'price' : 'ratings';
	// The header column is narrow, so it always uses the compact look.
	const compact = settings.look === 'compact' || settings.placement === 'header';
	if (compact) box.classList.add('grh-compact');
	if (settings.look === 'steam') box.classList.add('grh-steam');
	if (settings.placement === 'header') box.style.margin = '10px 0 0';
	box.innerHTML = `<div class="grh-h">Ratings &amp; playtime</div><div class="grh-empty">Loading…</div>`;
	spot.parent.insertBefore(box, spot.before);
	if (side) startSideJoin(box, (m) => diag('side', m));

	const load = async (force: boolean) => {
		try {
			const data = await loadRatings(appid, settings.cacheHours, force, (part) => {
				// fill in as sources answer
				if (!box.querySelector('.grh-pick.on')) {
					box.innerHTML = compact ? renderCompact(part, settings) : renderRings(part, settings);
					wireMine(box, appid, () => load(false));
				}
			});
			// without a connection every source says the same: once is enough
			const offline = data.errors.length > 0 && data.errors.every((x) => x.endsWith(OFFLINE));
			const errs = offline ? `<div class="grh-foot">${OFFLINE}</div>` : data.errors.length ? `<div class="grh-foot">Some sources did not answer: ${esc(data.errors.join(' · '))}</div>` : '';
			if (settings.items.some((i) => i.id === 'mine' && i.on)) await loadMine(appid);
			box.innerHTML = (compact ? renderCompact(data, settings) : renderRings(data, settings)) + errs;
			wireMine(box, appid, () => load(false));
		} catch (e: any) {
			box.innerHTML = `<div class="grh-h">Ratings &amp; playtime<button type="button" class="grh-reload" title="Load again" aria-label="Load again">↻</button></div><div class="grh-empty">Could not load ratings: ${esc(e?.message ?? e)}</div>`;
		}
		box.querySelector('.grh-reload')?.addEventListener('click', () => {
			box.querySelector('.grh-reload')!.textContent = '…';
			load(true);
		});
	};
	load(false);
}
