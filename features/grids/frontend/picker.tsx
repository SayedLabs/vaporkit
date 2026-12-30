// The artwork picker: a window over Steam for one game.
// Left: the game, its SteamGridDB match and the four kinds of artwork. Middle: every picture SteamGridDB has.
// Right: a big preview of the one you picked, with Apply. Loaded only when opened.
import { onBackOnline } from '../../../frontend/suite/online';
import { trapTab } from '../../../frontend/suite/focus';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Kind, KindFilters, KINDS, kindInfo, Motion, NO_FILTERS, normalizeFilters, SavedFilters, Sort, Tag } from '../shared/settings';
import {
	appName, applyAsset, Asset, assets, customKinds, errorText, findGame, Game, getSettings, hasCustom, isManualMatch, lastChange, lastFailure, lastUndo, loadHistory, loadSettings, onChange, openExternal,
	PAGE_SIZE, resetToSteam, saveSettings, searchGames, setMatch, sgdbGameUrl, sortAssets, undo, redo,
	applyFile, iconMayNotShow, isExcluded, isShortcut, resetAll, setExcluded, undoRun, undoingRun,
} from './core';
import { autoArtwork } from './bulk';
import { liftMenus } from '../../../frontend/suite/menulayer';
import { currentPrice, loadPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';

const W = window as any;
const ID = 'sga';

function mainPopup(): any {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0');
	} catch {
		return undefined;
	}
}

const ICONS: Record<Kind, string> = {
	0: 'M7 3h10v18H7z',
	1: 'M2 6h20v12H2zM2 14l5-4 4 3 4-3 7 5',
	2: 'M4 8h16M4 12h10M4 16h13',
	3: 'M2 7h20v10H2z',
	4: 'M8 8h8v8H8zM4 4h16v16H4z',
};
const svg = (d: string, size = 16) =>
	`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const Ico = ({ d, size }: { d: string; size?: number }) => <span className="ico" dangerouslySetInnerHTML={{ __html: svg(d, size) }} />;

const CSS = `
#${ID}-back{position:fixed;inset:0;z-index:9001;-webkit-app-region:no-drag;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-family:"Motiva Sans",Arial,sans-serif;animation:${ID}-fade .14s ease-out}
@keyframes ${ID}-fade{from{opacity:0}to{opacity:1}}
#${ID}-win{--b:var(--sph-line,rgba(255,255,255,.09));--r:var(--sph-radius,8px);--rs:var(--sph-radius-sm,6px);width:min(1280px,calc(100vw - 40px));height:min(840px,calc(100vh - 40px));display:grid;grid-template-columns:264px minmax(0,1fr) 264px;
 background:var(--sph-page,#23262e);color:var(--sph-text,#dcdedf);border:1px solid var(--b);border-radius:max(var(--r),6px);box-shadow:0 24px 70px rgba(0,0,0,.65);overflow:hidden;font-size:13px;line-height:1.45}
#${ID}-win *{box-sizing:border-box}
#${ID}-win .ico{display:inline-flex;flex:none}
.${ID}-side{display:flex;flex-direction:column;min-height:0;background:rgba(0,0,0,.22);padding:18px 14px 14px;gap:14px}
.${ID}-side.l{border-inline-end:1px solid var(--b)}
.${ID}-side.r{border-inline-start:1px solid var(--b)}
.${ID}-cap{font-size:10.5px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:var(--sph-muted,#8f98a0);margin:0 4px 6px}
.${ID}-game{padding:0 4px}
.${ID}-game b{display:block;color:var(--sph-strong,#fff);font-size:17px;font-weight:600;line-height:1.25;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.${ID}-card{padding:10px 12px;border-radius:var(--r);background:var(--sph-panel,rgba(255,255,255,.04));border:1px solid var(--b)}
.${ID}-card .nm{color:var(--sph-strong,#fff);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${ID}-card .sub{color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-row2{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}
.${ID}-nav{display:flex;flex-direction:column;gap:2px}
.${ID}-nav button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;height:42px;padding:0 10px;border-radius:var(--rs);cursor:pointer;color:var(--sph-text,#dcdedf)}
.${ID}-nav button:hover{background:var(--sph-hover,rgba(255,255,255,.08))}
.${ID}-nav button[aria-current=page]{background:var(--sph-accent-soft,rgba(103,193,245,.14));color:var(--sph-strong,#fff)}
.${ID}-nav button[aria-current=page] .ico{color:var(--sph-accent,#1a9fff)}
.${ID}-nav .nm{flex:1}
.${ID}-tag{font-size:10.5px;padding:1px 7px;border-radius:999px;background:var(--sph-fill,rgba(255,255,255,.06));color:var(--sph-muted,#8f98a0)}
.${ID}-tag.on{background:color-mix(in srgb,var(--sph-accent,#1a9fff) 18%,transparent);color:var(--sph-accent,#1a9fff)}
.${ID}-grow{flex:1}
.${ID}-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:4px 12px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.08));box-shadow:inset 0 0 0 1px var(--b);color:var(--sph-strong,#fff);font-size:13px;line-height:1.3;text-align:center}
.${ID}-btn:hover{background:var(--sph-hover,rgba(255,255,255,.14))}
.${ID}-btn.pri{background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff);box-shadow:none}
.${ID}-btn.pri:hover{filter:brightness(1.08)}
.${ID}-btn[disabled]{opacity:.45;cursor:default;filter:none}
.${ID}-btn.w{width:100%}
.${ID}-btn:focus-visible,.${ID}-tile:focus-visible,.${ID}-nav button:focus-visible,.${ID}-seg button:focus-visible,.${ID}-x:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:2px}
.${ID}-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.${ID}-head{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--b);min-height:72px}
.${ID}-head h2{margin:0;color:var(--sph-strong,#fff);font-size:19px;font-weight:600}
.${ID}-head p{margin:1px 0 0;color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-x{all:unset;width:34px;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--sph-muted,#8f98a0);font-size:20px;flex:none}
.${ID}-x:hover{background:var(--sph-hover,rgba(255,255,255,.08));color:var(--sph-strong,#fff)}
.${ID}-bar{display:flex;align-items:center;gap:8px;padding:10px 20px;border-bottom:1px solid var(--b);flex-wrap:wrap}
.${ID}-seg{display:inline-flex;padding:3px;gap:3px;border-radius:var(--rs);background:var(--sph-tile,rgba(0,0,0,.25))}
.${ID}-seg button{all:unset;height:26px;padding:0 12px;border-radius:var(--rs);cursor:pointer;color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-seg button:hover{color:var(--sph-strong,#fff)}
.${ID}-seg button[aria-pressed=true]{background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff)}
.${ID}-sel{height:32px;padding:0 8px;border-radius:var(--rs);background:var(--sph-tile,rgba(0,0,0,.25));color:var(--sph-strong,#fff);border:1px solid var(--b);font-family:inherit;font-size:12.5px;outline:none}
.${ID}-sel option{background:var(--sph-bg,#1b222c);color:var(--sph-strong,#fff)}
.${ID}-btn.on{box-shadow:inset 0 0 0 1px var(--sph-accent,#1a9fff);font-weight:600}
.${ID}-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));align-items:end;background:var(--sph-fill,rgba(255,255,255,.03))}
.${ID}-filters label{display:flex;flex-direction:column;gap:4px;min-width:0}
.${ID}-filters label span{color:var(--sph-muted,#8f98a0);font-size:11px;letter-spacing:.4px;text-transform:uppercase}
.${ID}-filters .${ID}-sel,.${ID}-filters .${ID}-btn{width:100%}
.${ID}-filters .${ID}-reset{align-self:end}
.${ID}-sel:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:2px}
.${ID}-in{flex:1;min-width:0;height:36px;padding:0 12px;border-radius:var(--rs);background:var(--sph-tile,rgba(0,0,0,.25));color:var(--sph-strong,#fff);border:1px solid var(--b);font-family:inherit;font-size:14px;outline:none}
.${ID}-in:focus{border-color:var(--sph-accent,#1a9fff)}
.${ID}-count{margin-inline-start:auto;color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-scroll{flex:1;overflow:auto;padding:16px 20px 24px}
.${ID}-grid{display:grid;gap:12px}
.${ID}-tile{all:unset;box-sizing:border-box;position:relative;display:block;border-radius:var(--rs);overflow:hidden;cursor:pointer;background:var(--sph-tile,rgba(0,0,0,.3));border:2px solid transparent;transition:border-color .12s,transform .12s}
.${ID}-tile:hover{transform:translateY(-2px)}
.${ID}-tile[aria-selected=true]{border-color:var(--sph-accent,#1a9fff)}
.${ID}-tile img,.${ID}-tile video{display:block;width:100%;height:100%;object-fit:cover}
.${ID}-tile.logo img,.${ID}-tile.logo video,.${ID}-pv.logo img,.${ID}-pv.logo video{object-fit:contain;padding:8%}
.${ID}-checker{background-color:#1a1f27;background-image:linear-gradient(45deg,#232a34 25%,transparent 25%,transparent 75%,#232a34 75%),linear-gradient(45deg,#232a34 25%,transparent 25%,transparent 75%,#232a34 75%);background-size:16px 16px;background-position:0 0,8px 8px}
.${ID}-badge{position:absolute;top:6px;inset-inline-start:6px;font-size:10px;font-weight:600;letter-spacing:.5px;padding:1px 6px;border-radius:4px;background:rgba(0,0,0,.7);color:#fff;text-transform:uppercase}
.${ID}-badge.r{inset-inline-start:auto;inset-inline-end:6px}
.${ID}-meta{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;gap:6px;padding:14px 8px 6px;background:linear-gradient(transparent,rgba(0,0,0,.85));color:#fff;font-size:11px;opacity:0;transition:opacity .12s}
.${ID}-tile:hover .${ID}-meta,.${ID}-tile[aria-selected=true] .${ID}-meta{opacity:1}
.${ID}-meta span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${ID}-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;color:var(--sph-muted,#8f98a0);padding:60px 20px}
.${ID}-empty b{color:var(--sph-strong,#fff);font-size:15px}
.${ID}-skel{border-radius:var(--rs);background:linear-gradient(90deg,var(--sph-fill,rgba(255,255,255,.05)) 0%,var(--sph-hover,rgba(255,255,255,.1)) 50%,var(--sph-fill,rgba(255,255,255,.05)) 100%);background-size:200% 100%;animation:${ID}-sh 1.2s linear infinite}
@keyframes ${ID}-sh{from{background-position:200% 0}to{background-position:-200% 0}}
.${ID}-results{display:flex;flex-direction:column;gap:6px;margin-top:14px}
.${ID}-res{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:var(--rs);background:var(--sph-panel,rgba(255,255,255,.04));border:1px solid var(--b);cursor:pointer}
.${ID}-res:hover,.${ID}-res:focus-visible{border-color:color-mix(in srgb,var(--sph-accent,#1a9fff) 55%,transparent);outline:none}
.${ID}-res .nm{flex:1;min-width:0;color:var(--sph-strong,#fff);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${ID}-res .y{color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-pv{position:relative;width:100%;border-radius:var(--r);overflow:hidden;border:1px solid var(--b);background:var(--sph-tile,rgba(0,0,0,.3))}
.${ID}-pv img,.${ID}-pv video{display:block;width:100%;height:100%;object-fit:cover}
.${ID}-pvempty{display:flex;align-items:center;justify-content:center;text-align:center;padding:16px;color:var(--sph-muted,#8f98a0);font-size:12.5px}
.${ID}-facts{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:12.5px}
.${ID}-facts dt{color:var(--sph-muted,#8f98a0)}
.${ID}-facts dd{margin:0;color:var(--sph-strong,#fff);text-align:end;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${ID}-chk{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--sph-muted,#8f98a0);cursor:pointer}
.${ID}-chk input{accent-color:var(--sph-accent,#1a9fff);margin:0}
.${ID}-note{margin:4px 0 0;color:var(--sph-mid,#f5c542);font-size:12px}
.${ID}-msg{min-height:38px;padding:8px 10px;border-radius:var(--rs);font-size:12.5px;background:var(--sph-fill,rgba(255,255,255,.05));border:1px solid var(--b)}
.${ID}-msg.good{color:var(--sph-good,#6dd36d)}
.${ID}-msg.bad{color:var(--sph-bad,#ff7b7b)}
.${ID}-msg:empty{visibility:hidden}
.${ID}-more{display:flex;justify-content:center;padding:18px 0 4px;color:var(--sph-muted,#8f98a0);font-size:12px}
.${ID}-wide{padding:14px 20px 0}
.${ID}-wide .${ID}-pv{width:auto;height:200px;max-width:100%;margin:0 auto}
.${ID}-pvempty.${ID}-card{min-height:60px}
`;

type Status = { text: string; tone?: 'good' | 'bad' } | undefined;
type MatchState = { state: 'loading' } | { state: 'none' } | { state: 'error'; text: string } | { state: 'ok'; game: Game };

/** The reason behind a failed change, in words. */
function failText(head: string) {
	const f = lastFailure();
	if (f === 'history') return `${head} The change history couldn't be read or saved, so nothing is changed (that keeps every change undoable). Restart Steam to try again.`;
	if (f === 'download') return `${head} The picture couldn't be downloaded. Try again, or try another picture.`;
	if (f === 'backup') return `${head} A copy of the current artwork couldn't be kept, so it was left as it was.`;
	if (f === 'missing') return `${head} The saved copy of that artwork is gone, so it was left as it was.`;
	if (f === 'restore') return `${head} Steam refused it, and the old artwork couldn't be put back. Undo can try again.`;
	if (f === 'noicon') return `${head} Steam has no icon file for this game to replace, so a custom icon can't show.`;
	if (f === 'icon') return `${head} The icon couldn't be written into Steam's files. Your icon was left as it was.`;
	return `${head} Steam refused it. Your artwork was left as it was.`;
}

/** A picture made at most max px wide and high, as PNG base64 (for icons). */
function shrink(dataUrl: string, max: number): Promise<string> {
	return new Promise((ok, no) => {
		const img = new Image();
		img.onload = () => {
			const r = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
			const c = document.createElement('canvas');
			c.width = Math.max(1, Math.round(img.naturalWidth * r));
			c.height = Math.max(1, Math.round(img.naturalHeight * r));
			const g = c.getContext('2d');
			if (!g) return no(new Error('canvas'));
			g.drawImage(img, 0, 0, c.width, c.height);
			ok(c.toDataURL('image/png').replace(/^data:[^,]*,/, ''));
		};
		img.onerror = () => no(new Error('image'));
		img.src = dataUrl;
	});
}

const fmtDate = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Moving pictures' thumbnails are videos: a tile only loads its video while it is on screen, and plays it while you point at it. */
const nearSubs = new WeakMap<Element, (near: boolean) => void>();
let nearIO: IntersectionObserver | undefined;
function watchNear(el: Element, root: Element | null, f: (near: boolean) => void) {
	if (!nearIO || (nearIO as any).__root !== root) {
		nearIO?.disconnect();
		const IO = (el.ownerDocument.defaultView as any).IntersectionObserver;
		nearIO = new IO((es: IntersectionObserverEntry[]) => es.forEach((e) => nearSubs.get(e.target)?.(e.isIntersecting)), { root, rootMargin: '300px' });
		(nearIO as any).__root = root;
	}
	nearSubs.set(el, f);
	nearIO!.observe(el);
	return () => {
		nearSubs.delete(el);
		nearIO?.unobserve(el);
	};
}

const isVideo = (a: Asset) => /\.webm(\?|$)/i.test(a.thumb);

function Video({ src, playing, autoPlay }: { src: string; playing: boolean; autoPlay?: boolean }) {
	const ref = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		const v = ref.current;
		if (!v) return;
		if (playing) v.play().catch(() => {});
		else v.pause();
	}, [playing]);
	// let go of the video decoder when the tile goes away
	useEffect(
		() => () => {
			const v = ref.current;
			if (v) {
				v.removeAttribute('src');
				v.load();
			}
		},
		[],
	);
	return <video ref={ref} src={src} muted loop playsInline preload="metadata" autoPlay={autoPlay} />;
}

/** The big preview: the full picture for still art, the moving thumbnail for animated art. */
function Big({ a }: { a: Asset }) {
	if (isVideo(a)) return <Video key={a.id} src={a.thumb} playing autoPlay />;
	return <img key={a.id} src={a.animated ? a.thumb : a.url} decoding="async" alt="" />;
}

const Tile = memo(function Tile({
	a, selected, ratio, logo, root, onPick, onApply,
}: { a: Asset; selected: boolean; ratio: number; logo: boolean; root: HTMLElement | null; onPick: (a: Asset) => void; onApply: (a: Asset) => void }) {
	const [hover, setHover] = useState(false);
	const [near, setNear] = useState(!isVideo(a));
	const ref = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (!isVideo(a) || !ref.current) return undefined;
		return watchNear(ref.current, root, setNear);
	}, [a.id, root]);
	return (
		<button
			ref={ref}
			role="option"
			aria-selected={selected}
			className={`${ID}-tile${logo ? ` logo ${ID}-checker` : ''}`}
			style={{ aspectRatio: String(ratio) }}
			onClick={() => onPick(a)}
			onDoubleClick={() => onApply(a)}
			onMouseEnter={() => setHover(true)}
			onMouseLeave={() => setHover(false)}
			title="Click to preview, double-click to apply"
		>
			{isVideo(a) ? near && <Video src={a.thumb} playing={hover} /> : <img src={a.thumb} loading="lazy" decoding="async" alt="" />}
			{a.animated && <span className={`${ID}-badge`}>Animated</span>}
			<span className={`${ID}-meta`}>
				<span>{a.author || 'Unknown artist'}</span>
				{a.upvotes > 0 && <span title={`${a.upvotes} likes on SteamGridDB`}>♥ {a.upvotes}</span>}
			</span>
		</button>
	);
});

/** Esc: closes the innermost thing first (a search, then the window). */
let escInner: (() => boolean) | undefined;

function Picker({ appid, initialKind, onClose }: { appid: number; initialKind: Kind; onClose: () => void }) {
	const [, tick] = useState(0);
	const [kind, setKind] = useState<Kind>(initialKind);
	const [match, setMatchState] = useState<MatchState>({ state: 'loading' });
	const [searching, setSearching] = useState(false);
	// Filters are kept (in settings.json) until changed or reset: the same ones are there next time, for every
	// game. Style, size and file type are kept per kind (each kind has its own lists).
	const saved = useMemo(() => getSettings().filters, []);
	const kf0 = saved.kinds[String(initialKind)];
	const [motion, setMotion] = useState<Motion>(saved.motion);
	const [style, setStyle] = useState(kf0?.style ?? '');
	const [size, setSize] = useState(kf0?.size ?? '');
	const [mime, setMime] = useState(kf0?.mime ?? '');
	// undefined = follow the settings (Show/Hide there)
	const [nsfw, setNsfw] = useState<Tag | undefined>(saved.nsfw || undefined);
	const [humor, setHumor] = useState<Tag | undefined>(saved.humor || undefined);
	const [epilepsy, setEpilepsy] = useState<Tag | undefined>(saved.epilepsy || undefined);
	// the "Filters" row starts open when one of its filters is set, so a kept filter is never hidden
	const [showFilters, setShowFilters] = useState(!!(kf0?.size || kf0?.mime || saved.nsfw || saved.humor || saved.epilepsy));
	const [sort, setSort] = useState<Sort>(getSettings().sort);
	const [list, setList] = useState<Asset[]>([]);
	const [total, setTotal] = useState<number>();
	const [more, setMore] = useState(false);
	const [loading, setLoading] = useState(false);
	const [err, setErr] = useState('');
	const [sel, setSel] = useState<Asset>();
	const [status, setStatus] = useState<Status>();
	const [working, setWorking] = useState(false);
	const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
	const name = useMemo(() => appName(appid), [appid]);
	const info = kindInfo(kind);
	const s = getSettings();
	const runId = useRef(0);
	const pageRef = useRef(0);
	const busyRef = useRef(false);
	const sentinel = useRef<HTMLDivElement>(null);

	useEffect(() => onChange(() => tick((n) => n + 1)), []);
	useEffect(() => {
		loadHistory();
		// read again each time: art may have been changed with Steam's own menu meanwhile
		customKinds(true).then(() => tick((n) => n + 1));
	}, []);
	useEffect(() => {
		if (!s.animated && motion === 'animated') setMotion('all');
	}, [s.animated]);

	const findMatch = () => {
		setMatchState({ state: 'loading' });
		findGame(appid)
			.then((g) => setMatchState(g ? { state: 'ok', game: g } : { state: 'none' }))
			.catch((e) => setMatchState({ state: 'error', text: errorText(e) }));
	};
	useEffect(findMatch, [appid]);
	useEffect(() => {
		if (match.state === 'none') setSearching(true);
	}, [match.state]);
	useEffect(() => {
		escInner = searching && match.state === 'ok' ? () => (setSearching(false), true) : undefined;
		return () => {
			escInner = undefined;
		};
	}, [searching, match.state]);

	const gameId = match.state === 'ok' ? match.game.id : 0;
	const query = { motion, style, size, mime, nsfw, humor, epilepsy };
	const tagOf = (t: Tag | undefined, on: boolean): Tag => t ?? (on ? 'show' : 'hide');
	const filterCount = (size ? 1 : 0) + (mime ? 1 : 0) + [nsfw, humor, epilepsy].filter((t, i) => t !== undefined && t !== ([s.nsfw, s.humor, s.epilepsy][i] ? 'show' : 'hide')).length;
	const resetFilters = () => {
		// every kind's kept filters go too, not only this kind's
		saveSettings({ ...getSettings(), filters: { ...NO_FILTERS, kinds: {} } });
		setMotion('all');
		setStyle('');
		setSize('');
		setMime('');
		setNsfw(undefined);
		setHumor(undefined);
		setEpilepsy(undefined);
	};
	// keep the filters: written at once (switching kind right after must not lose it), only when they changed
	useEffect(() => {
		const cur = getSettings().filters;
		const kinds = { ...cur.kinds };
		const k: KindFilters = { style, size, mime };
		if (style || size || mime) kinds[String(kind)] = k;
		else delete kinds[String(kind)];
		const next: SavedFilters = normalizeFilters({ motion, nsfw: nsfw ?? '', humor: humor ?? '', epilepsy: epilepsy ?? '', kinds });
		if (JSON.stringify(next) !== JSON.stringify(cur)) saveSettings({ ...getSettings(), filters: next });
	}, [kind, motion, style, size, mime, nsfw, humor, epilepsy]);
	// moving pictures are never JPEG
	useEffect(() => {
		if (motion === 'animated' && mime === 'image/jpeg') setMime('');
	}, [motion, mime]);

	const loadPage = (page: number) => {
		if (!gameId) return;
		const id = runId.current;
		busyRef.current = true;
		setLoading(true);
		assets(gameId, kind, page, query)
			.then((r) => {
				if (id !== runId.current) return;
				setList((l) => {
					if (!page) return r.list;
					const seen = new Set(l.map((x) => x.id));
					return [...l, ...r.list.filter((x) => !seen.has(x.id))];
				});
				if (r.total !== undefined) setTotal(r.total);
				pageRef.current = page;
				setMore(r.list.length >= PAGE_SIZE && (r.total === undefined || (page + 1) * PAGE_SIZE < r.total));
			})
			.catch((e) => {
				if (id !== runId.current) return;
				setErr(errorText(e));
				// stop here; "Try again" asks for this page once more
				setMore(false);
			})
			.finally(() => {
				if (id !== runId.current) return;
				busyRef.current = false;
				setLoading(false);
			});
	};

	// first page whenever the game, kind or filters change
	useEffect(() => {
		if (!gameId) return;
		runId.current++;
		setList([]);
		setTotal(undefined);
		setSel(undefined);
		setErr('');
		setMore(false);
		scrollEl?.scrollTo?.(0, 0);
		loadPage(0);
	}, [gameId, kind, motion, style, size, mime, nsfw, humor, epilepsy, s.animated, s.nsfw, s.humor, s.epilepsy]);

	// the connection is back: what failed without it is asked for again
	// (always with the kind and filters of that moment, which can have changed while offline)
	const retry = useRef<() => void>(() => {});
	retry.current = () => {
		if (match.state === 'error') findMatch();
		else if (err && gameId) {
			setErr('');
			loadPage(list.length ? pageRef.current + 1 : 0);
		}
	};
	useEffect(() => onBackOnline(() => retry.current()), []);

	// next page when the end of the list scrolls into view
	useEffect(() => {
		const el = sentinel.current;
		if (!el || !more || !scrollEl) return undefined;
		const IO = (el.ownerDocument.defaultView as any).IntersectionObserver;
		const io = new IO(
			(es: IntersectionObserverEntry[]) => {
				if (es.some((e) => e.isIntersecting) && !busyRef.current) loadPage(pageRef.current + 1);
			},
			{ root: scrollEl, rootMargin: '400px' },
		);
		io.observe(el);
		return () => io.disconnect();
	}, [more, scrollEl, gameId, kind, motion, style, size, mime, nsfw, humor, epilepsy, list.length]);

	const shown = useMemo(() => sortAssets(list, sort), [list, sort]);

	const pick = useCallback((a: Asset) => {
		setSel(a);
		setStatus(undefined);
	}, []);
	const workingRef = useRef(false);
	const apply = useCallback(
		async (a: Asset) => {
			if (workingRef.current) return;
			workingRef.current = true;
			setWorking(true);
			setSel(a);
			setStatus({ text: 'Downloading and applying…' });
			let ok = false;
			try {
				ok = await applyAsset(appid, kind, a);
			} catch {}
			workingRef.current = false;
			setWorking(false);
			setStatus(ok ? { text: kind === 4 ? 'Icon changed. Some places show it only after Steam restarts.' : `${kindInfo(kind).name} changed. Steam shows it right away.`, tone: 'good' } : { text: failText("Couldn't change it."), tone: 'bad' });
		},
		[appid, kind],
	);
	const guarded = async (f: () => Promise<boolean>, good: string, bad: string) => {
		if (workingRef.current) return;
		workingRef.current = true;
		setWorking(true);
		let ok = false;
		try {
			ok = await f();
		} catch {}
		workingRef.current = false;
		setWorking(false);
		setStatus(ok ? { text: good, tone: 'good' } : { text: failText(bad), tone: 'bad' });
	};
	const undoable = lastChange(appid, kind);
	const redoable = lastUndo(appid, kind);
	const kname = info.name.toLowerCase();
	const doUndo = () =>
		undoable &&
		guarded(
			() => undo(undoable),
			undoable.to === 'failed' ? `Put back the ${kname} from before ${fmtDate(undoable.at)}.` : `Put back the ${kname} from before ${fmtDate(undoable.at)}. Redo brings the new one back.`,
			"Couldn't undo.",
		);
	const doRedo = () =>
		redoable &&
		guarded(() => redo(redoable), `The ${kname} you undid is back.`, "Couldn't redo.");
	const doReset = () => guarded(() => resetToSteam(appid, kind), `Back to Steam's own ${info.name.toLowerCase()}. Undo brings yours back.`, "Couldn't change it back.");
	// whole game: Auto artwork and All to Steam are each one run, so "Undo all" takes the whole step back
	const [lastRun, setLastRun] = useState<{ run: number; what: string }>();
	const doAuto = async () => {
		if (workingRef.current) return;
		workingRef.current = true;
		setWorking(true);
		setStatus({ text: 'Finding the best pictures on SteamGridDB…' });
		const r = await autoArtwork(appid).catch((): undefined => undefined);
		workingRef.current = false;
		setWorking(false);
		if (!r) return setStatus({ text: "Couldn't do it.", tone: 'bad' });
		if (r.changed) setLastRun({ run: r.run, what: 'Auto artwork' });
		if (r.error && !r.changed) return setStatus({ text: r.error, tone: 'bad' });
		setStatus(
			r.changed
				? { text: `Changed ${r.changed} picture${r.changed === 1 ? '' : 's'}${r.failed ? ` (${r.failed} couldn't be changed)` : ''}. Undo all takes them back.`, tone: r.failed ? 'bad' : 'good' }
				: { text: 'SteamGridDB has nothing to use for the kinds chosen under Whole collections.', tone: 'bad' },
		);
	};
	const doResetAll = async () => {
		if (workingRef.current) return;
		workingRef.current = true;
		setWorking(true);
		const r = await resetAll(appid).catch((): undefined => undefined);
		workingRef.current = false;
		setWorking(false);
		if (!r) return setStatus({ text: "Couldn't do it.", tone: 'bad' });
		if (r.busy) return setStatus({ text: 'Busy with another run. Try again when it is done.', tone: 'bad' });
		if (r.changed) setLastRun({ run: r.run, what: 'All to Steam' });
		setStatus(r.changed ? { text: `Back to Steam's own artwork (${r.changed}). Undo all brings yours back.`, tone: r.failed ? 'bad' : 'good' } : { text: r.failed ? "Couldn't change it back." : 'It already uses Steam\'s own artwork.', tone: r.failed ? 'bad' : undefined });
	};
	const doUndoAll = async () => {
		if (!lastRun || workingRef.current) return;
		workingRef.current = true;
		setWorking(true);
		const n = await undoRun(lastRun.run).catch(() => 0);
		workingRef.current = false;
		setWorking(false);
		setLastRun(undefined);
		setStatus(n ? { text: `Undid ${lastRun.what} (${n}).`, tone: 'good' } : { text: "Couldn't undo it.", tone: 'bad' });
	};
	// a picture from your PC, for the kind shown
	const fileRef = useRef<HTMLInputElement>(null);
	const onFile = (f: File | undefined) => {
		if (!f) return;
		if (f.size > 40 * 1024 * 1024) return setStatus({ text: 'That picture is too big.', tone: 'bad' });
		const k = kind;
		const rd = new FileReader();
		rd.onload = async () => {
			let b64 = String(rd.result ?? '').replace(/^data:[^,]*,/, '');
			// what the file really is (its name or type can say otherwise)
			let ext: 'png' | 'jpg' | undefined = b64.startsWith('iVBORw0KGgo') ? 'png' : b64.startsWith('/9j/') ? 'jpg' : undefined;
			if (!ext) return setStatus({ text: 'Pick a PNG or JPEG picture.', tone: 'bad' });
			// icons: made 256 px at most (Steam shows them small; a big file would only slow things down)
			if (k === 4) {
				const small = await shrink(String(rd.result), 256).catch((): undefined => undefined);
				if (!small) return setStatus({ text: "Couldn't read that picture.", tone: 'bad' });
				b64 = small;
				ext = 'png';
			}
			guarded(() => applyFile(appid, k, b64, ext!), `${kindInfo(k).name} changed to your picture. Undo brings the old one back.`, "Couldn't change it.");
		};
		rd.onerror = () => setStatus({ text: "Couldn't read that file.", tone: 'bad' });
		rd.readAsDataURL(f);
	};
	const changeSort = (v: Sort) => {
		setSort(v);
		saveSettings({ ...getSettings(), sort: v });
	};
	const switchKind = (k: Kind) => {
		setKind(k);
		// each kind has its own style, size and file type: bring back the ones kept for it
		const f = getSettings().filters.kinds[String(k)];
		setStyle(f?.style ?? '');
		setSize(f?.size ?? '');
		setMime(f?.mime ?? '');
		setSearching(false);
		setStatus(undefined);
	};

	const custom = hasCustom(appid, kind);
	const wide = kind === 1 || kind === 3;
	const cols = kind === 4 ? 'repeat(auto-fill,minmax(96px,1fr))' : kind === 0 ? 'repeat(auto-fill,minmax(132px,1fr))' : kind === 2 ? 'repeat(auto-fill,minmax(190px,1fr))' : kind === 1 ? 'repeat(auto-fill,minmax(300px,1fr))' : 'repeat(auto-fill,minmax(230px,1fr))';
	const countText = loading && !list.length ? 'Loading…' : total !== undefined ? `${list.length} of ${total}` : `${list.length}${more ? '+' : ''}`;
	const motions: [Motion, string][] = s.animated
		? [
				['all', 'All'],
				['static', 'Still'],
				['animated', 'Animated'],
			]
		: [['all', 'All']];

	return (
		<div id={`${ID}-win`} className="sph-ui" data-sph-win="library" role="dialog" aria-modal="true" aria-label={`Artwork for ${name}`} onClick={(e) => e.stopPropagation()}>
			{/* ---------- left: the game and what to change ---------- */}
			<aside className={`${ID}-side l`}>
				<div className={`${ID}-game`}>
					<div className={`${ID}-cap`} style={{ margin: '0 0 4px' }}>
						Artwork for
					</div>
					<b title={name}>{name}</b>
				</div>
				<div>
					<div className={`${ID}-cap`}>SteamGridDB match</div>
					<div className={`${ID}-card`}>
						{match.state === 'loading' && <div className="sub">Finding this game…</div>}
						{match.state === 'none' && <div className="sub">Not found automatically. Search for it by name.</div>}
						{match.state === 'error' && <div className="sub" style={{ color: 'var(--sph-bad,#ff7b7b)' }}>{match.text}</div>}
						{match.state === 'ok' && (
							<>
								<div className="nm" title={match.game.name}>
									{match.game.name}
								</div>
								<div className="sub">
									{[match.game.year ?? 'Year unknown', match.game.verified && 'verified', isManualMatch(appid) && 'chosen by you'].filter(Boolean).join(' · ')}
								</div>
							</>
						)}
						<div className={`${ID}-row2`}>
							<button className={`${ID}-btn`} onClick={() => setSearching(true)} disabled={match.state === 'loading'}>
								{match.state === 'ok' ? 'Wrong game?' : 'Search'}
							</button>
							{isManualMatch(appid) ? (
								<button
									className={`${ID}-btn`}
									title="Forget your choice and find the game automatically again"
									onClick={async () => {
										await setMatch(appid, null);
										findMatch();
									}}
								>
									Automatic
								</button>
							) : (
								<button className={`${ID}-btn`} disabled={match.state !== 'ok'} title="Open this game on SteamGridDB in your browser" onClick={() => match.state === 'ok' && openExternal(sgdbGameUrl(match.game))}>
									SteamGridDB
								</button>
							)}
						</div>
					</div>
				</div>
				<div>
					<div className={`${ID}-cap`}>Artwork</div>
					<nav className={`${ID}-nav`}>
						{KINDS.map((k) => (
							<button key={k.kind} aria-current={kind === k.kind && !searching ? 'page' : undefined} onClick={() => switchKind(k.kind)} title={k.where}>
								<Ico d={ICONS[k.kind]} />
								<span className="nm">{k.name}</span>
								<span className={`${ID}-tag${hasCustom(appid, k.kind) ? ' on' : ''}`}>{hasCustom(appid, k.kind) ? 'Custom' : 'Steam'}</span>
							</button>
						))}
					</nav>
				</div>
				<div className={`${ID}-grow`} />
				<div>
					<div className={`${ID}-cap`}>Whole game</div>
					<div style={{ display: 'grid', gap: 6 }}>
						<div style={{ display: 'grid', gridTemplateColumns: getSettings().pickerAuto ? '1fr 1fr' : '1fr', gap: 6 }}>
							{getSettings().pickerAuto && (
								<button className={`${ID}-btn w`} disabled={working || match.state !== 'ok'} onClick={doAuto} title="SteamGridDB's best picture for every kind chosen under Whole collections → What to change">
									Auto artwork
								</button>
							)}
							<button className={`${ID}-btn w`} disabled={working || !KINDS.some((k) => hasCustom(appid, k.kind))} onClick={doResetAll} title="Every custom picture of this game back to Steam's own (kept, so Undo all brings them back)">
								All to Steam
							</button>
						</div>
						{lastRun && !undoingRun() && (
							<button className={`${ID}-btn w`} disabled={working} onClick={doUndoAll} title={`Take back the whole ${lastRun.what} step`}>
								Undo all ({lastRun.what})
							</button>
						)}
					</div>
					<label className={`${ID}-chk`} title={getSettings().pickerAuto ? 'Whole collections runs leave this game alone. Auto artwork here still works.' : 'Whole collections runs leave this game alone.'}>
						<input type="checkbox" checked={isExcluded(appid)} onChange={(e) => void setExcluded(appid, e.target.checked)} />
						Skip in collection runs
					</label>
				</div>
				<div>
					<div className={`${ID}-cap`}>{info.name}</div>
					<div style={{ display: 'grid', gap: 6 }}>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
							<button className={`${ID}-btn w`} disabled={!undoable || working} onClick={doUndo} title={undoable ? `Undo the change from ${fmtDate(undoable.at)}` : 'Nothing to undo yet'}>
								Undo
							</button>
							<button className={`${ID}-btn w`} disabled={!redoable || working} onClick={doRedo} title={redoable ? 'Bring back what you undid' : 'Nothing to redo'}>
								Redo
							</button>
						</div>
						<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
							<button className={`${ID}-btn w`} disabled={working} onClick={() => fileRef.current?.click()} title={`Use a PNG or JPEG picture from your PC as the ${info.name.toLowerCase()}`}>
								From my PC…
							</button>
							<button className={`${ID}-btn w`} disabled={!custom || working} onClick={doReset} title="Remove the custom picture and show Steam's own (kept, so Undo brings it back)">
								Use Steam's
							</button>
						</div>
						<input
							ref={fileRef}
							type="file"
							accept="image/png,image/jpeg"
							style={{ display: 'none' }}
							onChange={(e) => {
								onFile(e.target.files?.[0]);
								e.target.value = '';
							}}
						/>
					</div>
				</div>
			</aside>

			{/* ---------- middle: every picture (or the game search) ---------- */}
			<main className={`${ID}-main`}>
				<header className={`${ID}-head`}>
					<div style={{ flex: 1, minWidth: 0 }}>
						<h2>{searching ? 'Find the right game' : info.name}</h2>
						<p>{searching ? 'Type the name. Pick a result to use its artwork for this game.' : info.where}</p>
						{!searching && kind === 4 && (
							<p className={`${ID}-note`}>
								{isShortcut(appid)
									? "For a non-Steam game, Use Steam's leaves it with no icon (the one it had before isn't known)."
									: `${iconMayNotShow(appid) ? 'Steam shows no icon for this game, so a custom one may not show either. ' : ''}A Steam update of the game can bring Steam's own icon back.`}
							</p>
						)}
					</div>
					<button className={`${ID}-x`} aria-label="Close" title="Close (Esc)" onClick={onClose}>
						×
					</button>
				</header>
				{searching ? (
					<GameSearch
						initial={name}
						canCancel={match.state === 'ok'}
						onCancel={() => setSearching(false)}
						onPick={async (g) => {
							await setMatch(appid, g);
							setMatchState({ state: 'ok', game: g });
							setSearching(false);
							setStatus({ text: `Now using ${g.name} on SteamGridDB for this game.`, tone: 'good' });
						}}
					/>
				) : (
					<>
						<div className={`${ID}-bar`}>
							<div className={`${ID}-seg`} role="group" aria-label="Still or moving">
								{motions.map(([m, l]) => (
									<button key={m} aria-pressed={motion === m} onClick={() => setMotion(m)}>
										{l}
									</button>
								))}
							</div>
							<select className={`${ID}-sel`} value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Style">
								<option value="">Every style</option>
								{info.styles.map(([id, l]) => (
									<option key={id} value={id}>
										{l}
									</option>
								))}
							</select>
							<select className={`${ID}-sel`} value={sort} onChange={(e) => changeSort(e.target.value as Sort)} aria-label="Order">
								<option value="score">Best first (SteamGridDB)</option>
								<option value="new">{more ? 'Newest first (of those loaded)' : 'Newest first'}</option>
							</select>
							<button className={`${ID}-btn${filterCount ? ' on' : ''}`} aria-expanded={showFilters} aria-controls={`${ID}-filters`} onClick={() => setShowFilters(!showFilters)}>
								{filterCount ? `Filters (${filterCount})` : 'Filters'}
							</button>
							<span className={`${ID}-count`}>{countText}</span>
						</div>
						{showFilters && (
							<div className={`${ID}-bar ${ID}-filters`} id={`${ID}-filters`}>
								{info.sizes.length > 0 && (
									<label>
										<span>Size</span>
										<select className={`${ID}-sel`} value={size} onChange={(e) => setSize(e.target.value)}>
											<option value="">Every size</option>
											{info.sizes.map(([v, l]) => (
												<option key={v} value={v}>
													{l}
												</option>
											))}
										</select>
									</label>
								)}
								<label>
									<span>File</span>
									<select className={`${ID}-sel`} value={mime} onChange={(e) => setMime(e.target.value)}>
										<option value="">Every type</option>
										{info.mimes.map(([v, l]) => (
											<option key={v} value={v} disabled={motion === 'animated' && v === 'image/jpeg'}>
												{l}
											</option>
										))}
									</select>
								</label>
								{([
									['Adult', tagOf(nsfw, s.nsfw), setNsfw],
									['Joke', tagOf(humor, s.humor), setHumor],
									['Flashing', tagOf(epilepsy, s.epilepsy), setEpilepsy],
								] as [string, Tag, (t: Tag) => void][]).map(([l, v, set]) => (
									<label key={l}>
										<span>{l}</span>
										<select className={`${ID}-sel`} value={v} onChange={(e) => set(e.target.value as Tag)}>
											<option value="hide">Hide</option>
											<option value="show">Show</option>
											<option value="only">Only these</option>
										</select>
									</label>
								))}
								<button className={`${ID}-btn ${ID}-reset`} disabled={!filterCount && !style && motion === 'all'} onClick={resetFilters} title="Clears the filters of every kind">
									Reset filters
								</button>
							</div>
						)}
						{wide && sel && (
							<div className={`${ID}-wide`}>
								<div className={`${ID}-pv`} style={{ aspectRatio: String(info.ratio) }}>
									<Big a={sel} />
								</div>
							</div>
						)}
						<div className={`${ID}-scroll`} ref={setScrollEl}>
							{match.state === 'loading' || (loading && !list.length) ? (
								<div className={`${ID}-grid`} style={{ gridTemplateColumns: cols }}>
									{Array.from({ length: 12 }, (_, i) => (
										<div key={i} className={`${ID}-skel`} style={{ aspectRatio: String(info.ratio) }} />
									))}
								</div>
							) : match.state === 'error' ? (
								<div className={`${ID}-empty`}>
									<b>SteamGridDB isn't ready</b>
									<span>{match.text}</span>
									<button className={`${ID}-btn`} onClick={findMatch}>
										Try again
									</button>
								</div>
							) : match.state === 'none' ? (
								<div className={`${ID}-empty`}>
									<b>Which game is this?</b>
									<span>Search for it by name to see its artwork.</span>
								</div>
							) : err && !list.length ? (
								<div className={`${ID}-empty`}>
									<b>Nothing to show</b>
									<span>{err}</span>
									<button className={`${ID}-btn`} onClick={() => (setErr(''), loadPage(0))}>
										Try again
									</button>
								</div>
							) : !shown.length ? (
								<div className={`${ID}-empty`}>
									<b>No {info.name.toLowerCase()} found</b>
									<span>{style || motion !== 'all' || filterCount ? 'Fewer filters may find some.' : 'SteamGridDB has none for this game yet. If it is the wrong game, use "Wrong game?" on the left.'}</span>
									{(style || motion !== 'all' || filterCount > 0) && (
										<button className={`${ID}-btn`} onClick={resetFilters}>
											Reset filters
										</button>
									)}
								</div>
							) : (
								<>
									<div className={`${ID}-grid`} style={{ gridTemplateColumns: cols }} role="listbox" aria-label={`${info.name} pictures`}>
										{shown.map((a) => (
											<Tile key={a.id} a={a} selected={sel?.id === a.id} ratio={info.ratio} logo={kind === 2} root={scrollEl} onPick={pick} onApply={apply} />
										))}
									</div>
									<div ref={sentinel} className={`${ID}-more`}>
										{loading ? (
											'Loading more…'
										) : err ? (
											<span>
												{err}{' '}
												<button className={`${ID}-btn`} onClick={() => (setErr(''), loadPage(pageRef.current + 1))}>
													Try again
												</button>
											</span>
										) : more ? (
											''
										) : (
											`That's all: ${shown.length}.`
										)}
									</div>
								</>
							)}
						</div>
					</>
				)}
			</main>

			{/* ---------- right: preview and apply ---------- */}
			<aside className={`${ID}-side r`}>
				<div>
					<div className={`${ID}-cap`}>Preview</div>
					{wide && sel ? (
						<div className={`${ID}-pvempty ${ID}-card`}>Shown large above the pictures.</div>
					) : (
						<div className={`${ID}-pv${kind === 2 ? ` logo ${ID}-checker` : ''}`} style={{ aspectRatio: String(wide ? info.ratio : kind === 0 ? 2 / 3 : info.ratio), maxHeight: 360 }}>
							{sel ? <Big a={sel} /> : <div className={`${ID}-pvempty`} style={{ height: '100%' }}>Pick a picture to see it here.</div>}
						</div>
					)}
				</div>
				{sel && (
					<dl className={`${ID}-facts`}>
						<dt>Size</dt>
						<dd>{sel.width && sel.height ? `${sel.width} × ${sel.height}` : '—'}</dd>
						<dt>Style</dt>
						<dd>{info.styles.find(([id]) => id === sel.style)?.[1] ?? (sel.style || '—')}</dd>
						<dt>Type</dt>
						<dd>{sel.animated ? 'Animated' : 'Still'}</dd>
						<dt>Artist</dt>
						<dd title={sel.author}>{sel.author || '—'}</dd>
						{sel.upvotes + sel.downvotes > 0 && (
							<>
								<dt>Votes</dt>
								<dd>
									♥ {sel.upvotes} · ✕ {sel.downvotes}
								</dd>
							</>
						)}
					</dl>
				)}
				<div className={`${ID}-grow`} />
				<div className={`${ID}-msg${status?.tone ? ` ${status.tone}` : ''}`} role="status">
					{status?.text ?? ''}
				</div>
				<div style={{ display: 'grid', gap: 6 }}>
					<button className={`${ID}-btn pri w`} disabled={!sel || working || searching} onClick={() => sel && apply(sel)}>
						{working ? 'Working…' : `Apply as ${info.name.toLowerCase()}`}
					</button>
					<button className={`${ID}-btn w`} disabled={!sel} onClick={() => sel && openExternal(sel.url)}>
						Open full size
					</button>
				</div>
			</aside>
		</div>
	);
}

/** Search SteamGridDB by game name (not by number). */
function GameSearch({ initial, onPick, onCancel, canCancel }: { initial: string; onPick: (g: Game) => void; onCancel: () => void; canCancel: boolean }) {
	const [q, setQ] = useState(initial);
	const [res, setRes] = useState<Game[]>();
	const [err, setErr] = useState('');
	const [busy, setBusy] = useState(false);
	const inp = useRef<HTMLInputElement>(null);
	const run = useRef(0);
	const go = (term: string) => {
		const id = ++run.current;
		if (!term.trim()) {
			setRes(undefined);
			setErr('');
			setBusy(false); // (a search still running no longer counts, so it won't say it is done)
			return;
		}
		setBusy(true);
		setErr('');
		searchGames(term)
			.then((r) => id === run.current && setRes(r))
			.catch((e) => id === run.current && setErr(errorText(e)))
			.finally(() => id === run.current && setBusy(false));
	};
	// search as you type (after a short pause)
	useEffect(() => {
		const t = setTimeout(() => go(q), 350);
		return () => clearTimeout(t);
	}, [q]);
	useEffect(() => {
		inp.current?.focus();
		inp.current?.select();
	}, []);
	return (
		<div className={`${ID}-scroll`}>
			<div style={{ display: 'flex', gap: 8 }}>
				<input
					ref={inp}
					className={`${ID}-in`}
					value={q}
					placeholder="Game name"
					onChange={(e) => setQ(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === 'Enter') go(q);
					}}
				/>
				{canCancel && (
					<button className={`${ID}-btn`} style={{ height: 36 }} onClick={onCancel}>
						Cancel
					</button>
				)}
			</div>
			<div className={`${ID}-results`}>
				{busy && !res && <div className={`${ID}-pvempty`}>Searching…</div>}
				{err && <div className={`${ID}-pvempty`} style={{ color: 'var(--sph-bad,#ff7b7b)' }}>{err}</div>}
				{res && !res.length && !busy && <div className={`${ID}-pvempty`}>No game with that name. Try fewer words, or the original title.</div>}
				{res?.map((g) => (
					<button key={g.id} className={`${ID}-res`} onClick={() => onPick(g)}>
						<span className="nm">{g.name}</span>
						<span className="y">{g.year ?? ''}</span>
						{g.verified && <span className={`${ID}-tag on`}>Verified</span>}
					</button>
				))}
			</div>
		</div>
	);
}

// ---------------------------------------------------------------- open / close

let root: any;
let cleanup: (() => void) | undefined;
let gen = 0;
let noMenus: (() => void) | undefined;

export function closePicker() {
	gen++;
	try {
		cleanup?.();
	} catch {}
	cleanup = undefined;
	try {
		root?.unmount();
	} catch {}
	root = undefined;
	escInner = undefined;
	nearIO?.disconnect();
	nearIO = undefined;
	noMenus?.();
	noMenus = undefined;
	(mainPopup()?.m_popup?.document as Document | undefined)?.getElementById(`${ID}-back`)?.remove();
}

/** Open the picker for a game, over the main Steam window. */
export async function openPicker(appid: number, kind: Kind = 0) {
	const popup = mainPopup();
	const doc = popup?.m_popup?.document as Document | undefined;
	if (!doc?.body || !appid) return false;
	closePicker();
	const my = ++gen;
	// the dark backdrop shows at once, the window a moment later
	const back = doc.createElement('div');
	back.id = `${ID}-back`;
	noMenus = liftMenus(doc);
	back.addEventListener('mousedown', (e) => {
		if (e.target === back) closePicker();
	});
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	doc.body.appendChild(back);
	const onKey = (e: KeyboardEvent) => {
		if (e.key !== 'Escape') return;
		// an open dropdown's list takes Esc itself (it never gets here in Steam); a focused, closed one must not stop it
		const t = e.target as HTMLElement | null;
		if (t?.tagName === 'SELECT') {
			let open = false;
			try {
				open = t.matches(':open');
			} catch {}
			if (open) return;
		}
		e.stopPropagation();
		if (escInner?.()) return;
		closePicker();
	};
	doc.addEventListener('keydown', onKey, true);
	const freeTab = trapTab(back);
	cleanup = () => {
		doc.removeEventListener('keydown', onKey, true);
		freeTab();
	};
	await Promise.all([loadSettings(), loadPrice().catch((): undefined => undefined)]);
	if (my !== gen) return false; // closed or opened again meanwhile
	applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME);
	root = W.SP_REACTDOM.createRoot(back);
	root.render(<Picker appid={appid} initialKind={kind} onClose={closePicker} />);
	try {
		popup.m_popup.focus();
	} catch {}
	return true;
}
