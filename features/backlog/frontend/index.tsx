import { mine } from '../../../frontend/suite/account';
import { ColorRow, ConfirmButton, DialogButton, Dropdown, Field, Msg, Section, Tabs, TextField, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useReducer, useRef, useState } from 'react';
import {
	activeLook,
	counts,
	DEFAULT_SETTINGS,
	fmtDate,
	getBacklog,
	getSaveError,
	isLoadFailed,
	isDamaged,
	recoverFromDamage,
	settingsRetrying,
	settingsSessionOnly,
	getSettings,
	hasSharedLook,
	load,
	normalizeBacklog,
	refreshSharedLook,
	replaceBacklog,
	setStatus,
	Settings,
	statusLabel,
	Status,
	STATUSES,
	subscribe,
	svg,
	updateSettings,
} from '../shared/backlog';
import { DEFAULT_LOOK, defaultStatusColors, FILLS, Look, lookCss, normalizeLook, PRESETS, RADII, statusColors } from '../shared/theme';
import { gameName, openGame, removeCollections, startLibrary, syncCollections } from './library';
import { lengths } from './lengths';
import { LibGame, LIMITS, nextRows, pickRandom, poolGames, POOLS } from '../shared/next';
import { applyBulk, BulkUndo, clickSelect, fmtLength, sortRows, SORTS, sortsByLength, undoBulk } from '../shared/list';

// Settings page (Vaporkit settings window). Same building blocks and tab bar as the other Vaporkit features.

const opt = (data: any, label: string) => ({ data, label });
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };
const auto: React.CSSProperties = { width: 'auto' };
const Icon = ({ k, size = 14 }: { k: Parameters<typeof svg>[0]; size?: number }) => <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: svg(k, size) }} />;

/** Re-render when the backlog or settings change (from here or from the Library). */
function useStore() {
	const [, bump] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		const off = subscribe(bump);
		return () => {
			off();
		};
	}, []);
}

const PANEL_CSS = `
.slb-p .tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:2px 0 12px}
.slb-p .tile{all:unset;box-sizing:border-box;cursor:pointer;text-align:center;padding:12px 6px 10px;background:var(--sph-panel);border:var(--slb-edge);border-top:3px solid var(--c);border-radius:var(--sph-radius);color:var(--sph-text)}
.slb-p .tile:hover{background:var(--sph-hover)}
.slb-p .tile.on{outline:2px solid var(--c);outline-offset:-1px}
.slb-p .tile b{display:block;font-size:24px;line-height:1.1;color:var(--sph-strong)}
.slb-p .tile span{display:flex;align-items:center;justify-content:center;gap:5px;margin-top:4px;font-size:10.5px;letter-spacing:.3px;text-transform:uppercase;color:var(--sph-muted);white-space:nowrap;overflow:hidden}
.slb-p .tile span svg{color:var(--c)}
.slb-p .list{background:var(--sph-panel);border:var(--slb-edge);border-radius:var(--sph-radius);overflow:hidden}
.slb-p .row{display:grid;grid-template-columns:8px 1fr auto auto;align-items:center;gap:10px;padding:6px 8px 6px 12px;border-bottom:1px solid var(--sph-line);font-size:13px}
.slb-p .row:last-child{border-bottom:0}
.slb-p .row .dot{width:8px;height:8px;border-radius:50%;background:var(--c)}
.slb-p .row .nm{all:unset;cursor:pointer;color:var(--sph-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.slb-p .row .nm:hover{color:var(--sph-accent);text-decoration:underline}
.slb-p .row .dt{color:var(--sph-faint);font-size:11px;white-space:nowrap}
.slb-p .acts{display:grid;grid-template-columns:repeat(6,24px);gap:2px}
.slb-p .acts button{all:unset;box-sizing:border-box;width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:var(--sph-radius-sm);color:var(--c);cursor:pointer}
.slb-p .acts button:hover{background:var(--sph-hover)}
.slb-p .acts button.on{background:var(--c);color:var(--i,var(--slb-ink))}
.slb-p .acts button.x{--c:var(--sph-muted)}
.slb-p .list.sel .row{grid-template-columns:18px 8px 1fr auto auto;padding-inline-start:8px}
.slb-p .row.picked{background:var(--sph-hover)}
.slb-p .row .ck{all:unset;box-sizing:border-box;width:16px;height:16px;display:flex;align-items:center;justify-content:center;border:1.5px solid var(--sph-muted);border-radius:3px;cursor:pointer;color:var(--slb-ink)}
.slb-p .row .ck:hover{border-color:var(--sph-strong)}
.slb-p .row .ck.on{background:var(--sph-accent);border-color:var(--sph-accent)}
.slb-p .row .ck:disabled{opacity:.4;cursor:default}
.slb-p .tools{display:flex;gap:8px;align-items:center;margin-bottom:8px}
.slb-p .tools .grow{flex:1;min-width:0}
.slb-p .tools .grow>*{margin-bottom:0!important}
.slb-p .tools .srt{flex:none;width:220px}
.slb-p .info{font-size:12px;color:var(--sph-muted);margin:0 0 8px}
.slb-p .bulk{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:6px 8px;margin:0 0 8px;background:var(--sph-panel);border:var(--slb-edge);border-inline-start:3px solid var(--sph-accent);border-radius:var(--sph-radius);font-size:12.5px}
.slb-p .bulk .cnt{color:var(--sph-strong)}
.slb-p .acts.wide{display:flex;flex-wrap:wrap;gap:4px}
.slb-p .acts.wide button{width:auto;padding:0 8px;gap:5px;font-size:12px;color:var(--sph-text)}
.slb-p .acts.wide button svg{color:var(--c)}
.slb-p .txt{all:unset;cursor:pointer;color:var(--sph-accent);font-size:12px;padding:2px 4px;border-radius:var(--sph-radius-sm);display:inline-flex;align-items:center}
.slb-p .txt:hover{background:var(--sph-hover)}
.slb-p .txt.dim{color:var(--sph-muted);margin-inline-start:auto}
.slb-p .selall{display:flex;justify-content:flex-start;margin:0 0 4px}
.slb-p .empty{padding:18px;text-align:center;color:var(--sph-muted);font-size:13px;line-height:1.5}
.slb-p .bar{display:inline-grid;grid-template-columns:repeat(5,1fr);gap:4px;padding:4px;background:var(--sph-float);border:var(--slb-edge);border-radius:max(var(--sph-radius),2px);box-shadow:0 6px 18px #0008}
.slb-p .bar span{display:flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border-radius:var(--sph-radius-sm);font-size:12px;color:var(--sph-muted);white-space:nowrap}
.slb-p .bar span svg{color:var(--c)}
.slb-p .bar span.on{background:var(--c);color:var(--i,var(--slb-ink));font-weight:600}
.slb-p .bar span.on svg{color:var(--i,var(--slb-ink))}
.slb-p .stage{display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;margin:4px 0 10px;border-radius:var(--sph-radius);background:var(--sph-page);border:var(--slb-edge)}
.slb-p .stage .list{width:100%;box-sizing:border-box}
.slb-p .stage .bar{display:grid;width:100%;box-sizing:border-box}
.slb-p .stage .bar span{padding:0 6px}
.slb-p .nx-top{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:10px}
.slb-p .nx-pick{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px;margin-bottom:10px;text-align:center;background:var(--sph-panel);border:var(--slb-edge);border-radius:var(--sph-radius);color:var(--sph-muted)}
.slb-p .nx-pick img{width:min(300px,100%);aspect-ratio:460/215;object-fit:cover;border-radius:var(--sph-radius-sm);background:var(--sph-fill)}
.slb-p .nx-pick b{color:var(--sph-strong);font-size:16px}
.slb-p .nx-btns{display:flex;justify-content:center;gap:8px;margin-top:6px}
.slb-p .row.nx{grid-template-columns:8px minmax(0,1fr) auto 130px;padding:9px 12px}
.slb-p .row.nx .lf{text-align:end;color:var(--sph-strong);white-space:nowrap}
.slb-p{container-type:inline-size;width:100%;min-width:0}
.slb-p .covgrid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px 8px}
.slb-p .covgrid>div{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px}
.slb-p .covgrid>div>span{display:flex;align-items:center;gap:5px;white-space:nowrap}
@container (max-width:560px){
.slb-p .tiles,.slb-p .covgrid,.slb-p .stage .bar{grid-template-columns:repeat(6,1fr)}
.slb-p .tiles>*,.slb-p .covgrid>*,.slb-p .stage .bar>*{grid-column:span 2}
.slb-p .tiles>:nth-child(n+4),.slb-p .covgrid>:nth-child(n+4),.slb-p .stage .bar>:nth-child(n+4){grid-column:span 3}
.slb-p .row{grid-template-columns:8px minmax(0,1fr) auto;row-gap:2px}
.slb-p .row .dot{grid-row:1/span 2}
.slb-p .row .dt{grid-column:2;grid-row:2}
.slb-p .row .acts{grid-column:3;grid-row:1/span 2}
.slb-p .row.nx{grid-template-columns:8px minmax(0,1fr) auto}
.slb-p .row.nx .lf{grid-column:3;grid-row:1/span 2}
.slb-p .list.sel .row{grid-template-columns:18px 8px minmax(0,1fr) auto}
.slb-p .list.sel .row .ck{grid-row:1/span 2}
.slb-p .list.sel .row .dt{grid-column:3}
.slb-p .list.sel .row .acts{grid-column:4}
.slb-p .tools{flex-wrap:wrap}
.slb-p .tools .srt{width:100%}
}
`;

// ---------------------------------------------------------------- Backlog tab

const PAGE = 30;

const BacklogTab = () => {
	useStore();
	const [filter, setFilter] = useState<Status | 'all'>('all');
	const [q, setQ] = useState('');
	const [shown, setShown] = useState(PAGE);
	const [sel, setSel] = useState<Set<string>>(() => new Set());
	const [anchor, setAnchor] = useState<string>();
	const [undo, setUndo] = useState<{ u?: BulkUndo; text: string }>();
	const [visible, setVisible] = useState(true);
	const box = useRef<HTMLDivElement>(null);
	const [, bumpLen] = useReducer((n: number) => n + 1, 0);
	const st = getSettings();
	const sort = st.sort;
	const byLength = sortsByLength(sort);
	// no lookups while the settings window is hidden or minimised
	useEffect(() => {
		const doc = box.current?.ownerDocument ?? document;
		const on = () => setVisible(doc.visibilityState !== 'hidden');
		on();
		doc.addEventListener('visibilitychange', on);
		return () => doc.removeEventListener('visibilitychange', on);
	}, []);
	// lengths arrive one by one: redraw at most every 300 ms
	useEffect(() => {
		let t: any;
		const off = lengths.subscribe(() => {
			if (!t) t = setTimeout(() => ((t = undefined), bumpLen()), 300);
		});
		return () => {
			off();
			clearTimeout(t);
		};
	}, []);
	const b = getBacklog();
	const c = counts();
	const total = Object.keys(b).length;
	const query = q.trim().toLowerCase();
	const rows = sortRows(
		Object.keys(b)
			.filter((k) => filter === 'all' || b[k].s === filter)
			.map((k) => ({ id: Number(k), e: b[k], name: b[k].n || gameName(Number(k)) || `App ${k}` }))
			.filter((r) => !query || r.name.toLowerCase().includes(query)),
		sort,
		(id) => lengths.get(id),
	);
	const order = rows.map((r) => String(r.id));
	const ids = order.join(',');
	// a length sort needs every game's length, not only the ones shown: look up what is missing
	// (only while this list is open, shown and sorted by length: leaving any of those stops the lookups)
	useEffect(() => {
		if (!byLength || !visible) return undefined;
		lengths.want(rows.map((r) => r.id));
		return () => lengths.stop();
	}, [byLength, ids, visible]);
	// only games in the list as shown can be selected (a filter or search change clears the rest)
	const picked = order.filter((k) => sel.has(k));
	const locked = isLoadFailed();
	const clearSel = () => {
		setSel(new Set());
		setAnchor(undefined);
	};
	const bulk = (s: Status | undefined) => {
		const { next, undo: u } = applyBulk(getBacklog(), picked, s, (k) => b[k]?.n || gameName(Number(k)), Date.now());
		clearSel();
		if (!u.changed) {
			setUndo(undefined);
			return;
		}
		replaceBacklog(next); // one save and one collections update for all of them
		const n = `${u.changed} game${u.changed === 1 ? '' : 's'}`;
		setUndo({ u, text: s ? `${n} set to ${statusLabel(s)}.` : `${n} removed from your backlog.` });
	};
	const pending = byLength ? lengths.pending() : 0;
	return (
		<div ref={box}>
			<div className="tiles">
				{STATUSES.map((s) => (
					<button
						key={s.id}
						className={`tile${filter === s.id ? ' on' : ''}`}
						style={{ ['--c' as any]: `var(--slb-${s.id})`, ['--i' as any]: `var(--slb-${s.id}-ink)` }}
						title={filter === s.id ? 'Show all games' : `Show only ${s.label}`}
						onClick={() => {
							setFilter(filter === s.id ? 'all' : s.id);
							setShown(PAGE);
							clearSel();
						}}
					>
						<b>{c[s.id]}</b>
						<span>
							<Icon k={s.id} size={12} />
							{s.label}
						</span>
					</button>
				))}
			</div>
			{total > 0 && (
				<div className="tools">
					<div className="grow">
						<TextField
							value={q}
							label="Search your backlog"
							onChange={(e: any) => {
								setQ(e?.target?.value ?? '');
								clearSel();
							}}
						/>
					</div>
					<div className="srt">
						<Dropdown
							rgOptions={SORTS.map((x) => opt(x.id, x.label))}
							selectedOption={sort}
							onChange={(o: any) => {
								updateSettings({ ...getSettings(), sort: o.data });
								setShown(PAGE);
							}}
						/>
					</div>
				</div>
			)}
			{byLength && rows.length > 0 && (pending > 0 || lengths.paused()) && (
				<div className="info">
					{lengths.paused()
						? 'Game lengths can not be loaded right now (HowLongToBeat times via Augmented Steam). Trying again by itself in a few minutes; games without a time are at the end.'
						: lengths.capped()
						? `${pending} game${pending === 1 ? '' : 's'} still without a length (they are at the end). `
						: `Loading game lengths… ${pending} left. Games without a time are at the end.`}
					{!lengths.paused() && lengths.capped() && (
						<button className="txt" onClick={() => lengths.more()}>
							Load more lengths
						</button>
					)}
				</div>
			)}
			{undo && !picked.length && (
				<div className="bulk">
					<span className="cnt">{undo.text}</span>
					{undo.u && (
						<button
							className="txt"
							onClick={() => {
								const r = undoBulk(getBacklog(), undo.u!);
								if (!r.restored) return setUndo({ text: 'Nothing to undo: those games changed since.' });
								replaceBacklog(r.next);
								setUndo(undefined);
							}}
						>
							Undo
						</button>
					)}
					<button className="txt dim" title="Hide this" onClick={() => setUndo(undefined)}>
						<Icon k="dropped" size={10} />
					</button>
				</div>
			)}
			{picked.length > 0 && (
				<div className="bulk">
					<span className="cnt">{picked.length} selected · set to</span>
					<span className="acts wide">
						{STATUSES.map((s) => (
							<button key={s.id} style={{ ['--c' as any]: `var(--slb-${s.id})`, ['--i' as any]: `var(--slb-${s.id}-ink)` }} title={`Set all ${picked.length} to ${s.label}`} onClick={() => bulk(s.id)}>
								<Icon k={s.id} size={12} />
								<span>{s.label}</span>
							</button>
						))}
						<button className="x" title={`Remove all ${picked.length} from your backlog`} onClick={() => bulk(undefined)}>
							<Icon k="clear" size={12} />
							<span>Remove</span>
						</button>
					</span>
					<button className="txt dim" onClick={clearSel}>
						Cancel
					</button>
				</div>
			)}
			{rows.length > 1 && !locked && (
				<div className="selall">
					<button
						className="txt"
						onClick={() => {
							if (picked.length === rows.length) clearSel();
							else setSel(new Set(order));
						}}
					>
						{picked.length === rows.length ? 'Select none' : `Select all ${rows.length}${filter === 'all' ? '' : ` ${statusLabel(filter)}`}${query ? ' found' : ''}`}
					</button>
				</div>
			)}
			<div className="list sel">
				{!rows.length && (
					<div className="empty">
						{isLoadFailed()
							? 'Your saved backlog could not be loaded. See the message above.'
							: total
							? 'No games match.'
							: `Your backlog is empty. Open any game in your Library and pick a status ${
									getSettings().place === 'underPlay' ? 'under its Play bar' : getSettings().place === 'off' ? '(turn the status buttons on in the Library tab first)' : 'on its header picture'
							  }: Want to play, Playing, Endless, Finished or Dropped.`}
					</div>
				)}
				{rows.slice(0, shown).map((r) => {
					const meta = STATUSES.find((s) => s.id === r.e.s)!;
					const k = String(r.id);
					const on = sel.has(k);
					const len = byLength ? lengths.get(r.id) : undefined;
					return (
						<div key={r.id} className={`row${on ? ' picked' : ''}`} style={{ ['--c' as any]: `var(--slb-${r.e.s})`, ['--i' as any]: `var(--slb-${r.e.s}-ink)` }}>
							<button
								className={`ck${on ? ' on' : ''}`}
								disabled={locked}
								title="Select (Shift-click to select a range)"
								aria-pressed={on}
								onMouseDown={(ev) => ev.shiftKey && ev.preventDefault()}
								onClick={(ev) => {
									const n = clickSelect(order, sel, anchor, k, ev.shiftKey);
									setSel(n.selected);
									setAnchor(n.anchor);
								}}
							>
								{on && <Icon k="finished" size={11} />}
							</button>
							<span className="dot" />
							<button className="nm" title="Open in Library" onClick={() => openGame(r.id)}>
								{r.name}
							</button>
							<span className="dt">
								{byLength && (len ? `${fmtLength(len)} · ` : len === null ? 'No time · ' : '')}
								{meta.past} {fmtDate(r.e.t)}
							</span>
							<span className="acts">
								{STATUSES.map((s) => (
									<button
										key={s.id}
										className={r.e.s === s.id ? 'on' : ''}
										style={{ ['--c' as any]: `var(--slb-${s.id})`, ['--i' as any]: `var(--slb-${s.id}-ink)` }}
										title={s.label}
										onClick={() => setStatus(r.id, s.id, r.e.n || gameName(r.id))}
									>
										<Icon k={s.id} size={12} />
									</button>
								))}
								<button className="x" title="Remove from backlog" onClick={() => setStatus(r.id, undefined)}>
									<Icon k="clear" size={12} />
								</button>
							</span>
						</div>
					);
				})}
			</div>
			{rows.length > shown && (
				<div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
					<DialogButton style={auto} onClick={() => setShown(shown + PAGE)}>
						Show more ({rows.length - shown} left)
					</DialogButton>
				</div>
			)}
			<div style={note}>
				Click a box to show only that status. Click a game to open it in the Library. Tick games (Shift-click for a range) to change many at once.
				{byLength && ' Lengths are HowLongToBeat main story times, via Augmented Steam.'}
			</div>
		</div>
	);
};

// ---------------------------------------------------------------- What next tab

/** Your games (not software, videos or games added by hand), with the minutes played. */
function ownedGames(): Map<number, LibGame> {
	const out = new Map<number, LibGame>();
	try {
		for (const a of (window as any).appStore?.allApps ?? []) {
			const id = Number(a?.appid);
			if (!id || id > 0x7fffffff || a.app_type !== 1) continue;
			out.set(id, { id, name: String(a.display_name ?? `App ${id}`), played: Number(a.minutes_playtime_forever) || 0 });
		}
	} catch {}
	return out;
}

const NextTab = () => {
	useStore();
	const [owned] = useState(ownedGames);
	const [shown, setShown] = useState(PAGE);
	const [pickId, setPickId] = useState<number>();
	const [, bumpLen] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		let t: any;
		const off = lengths.subscribe(() => {
			if (!t) t = setTimeout(() => ((t = undefined), bumpLen()), 300);
		});
		return () => {
			off();
			clearTimeout(t);
		};
	}, []);
	const st = getSettings();
	const games = poolGames(st.nextPool, getBacklog(), owned);
	const ids = games.map((g) => g.id).join(',');
	// lengths are looked up only while this tab is open
	useEffect(() => {
		lengths.want(games.map((g) => g.id));
		return () => lengths.stop();
	}, [ids]);
	const rows = nextRows(games, (id) => lengths.get(id), st.nextMax);
	const pending = lengths.pending();
	const pick = pickId === undefined ? undefined : rows.find((r) => r.id === pickId);
	const left = (r: (typeof rows)[number]) =>
		r.left === undefined ? (r.len === null ? 'No time known' : 'Length not loaded yet') : r.left <= 0 ? 'Past its usual length' : `${fmtLength(r.left)} left`;
	const played = (r: (typeof rows)[number]) => (r.played > 0 ? `${fmtLength(r.played)} played` : 'Not started');
	return (
		<div>
			<div className="nx-top">
				<Dropdown
					rgOptions={POOLS.map((x) => opt(x.id, x.label))}
					selectedOption={st.nextPool}
					onChange={(o: any) => {
						updateSettings({ ...getSettings(), nextPool: o.data });
						setShown(PAGE);
						setPickId(undefined);
					}}
				/>
				<Dropdown
					rgOptions={LIMITS.map((x) => opt(x.h, x.label))}
					selectedOption={st.nextMax}
					onChange={(o: any) => {
						updateSettings({ ...getSettings(), nextMax: o.data });
						setShown(PAGE);
						setPickId(undefined);
					}}
				/>
			</div>
			<div className="nx-pick">
				{pick ? (
					<>
						<img src={`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${pick.id}/header.jpg`} key={pick.id} onError={(e) => ((e.target as HTMLElement).style.display = 'none')} />
						<b data-no-i18n="name">{pick.name}</b>
						<span>
							{left(pick)} · {played(pick)}
						</span>
					</>
				) : (
					<span>{rows.length ? `Can't decide? Let Vaporkit pick one of these ${rows.length} game${rows.length === 1 ? '' : 's'}.` : 'No games to pick from.'}</span>
				)}
				<div className="nx-btns">
					<DialogButton style={auto} disabled={!rows.length} onClick={() => setPickId(pickRandom(rows, pickId)?.id)}>
						{pick ? 'Pick another' : 'Pick for me'}
					</DialogButton>
					{pick && (
						<DialogButton style={auto} onClick={() => openGame(pick.id)}>
							Open in Library
						</DialogButton>
					)}
				</div>
			</div>
			{(pending > 0 || lengths.paused()) && (
				<div className="info">
					{lengths.paused()
						? 'Game lengths can not be loaded right now. Trying again by itself in a few minutes.'
						: lengths.capped()
						? `${pending} game${pending === 1 ? '' : 's'} still without a length. `
						: `Loading game lengths… ${pending} left.`}
					{!lengths.paused() && lengths.capped() && (
						<button className="txt" onClick={() => lengths.more()}>
							Load more lengths
						</button>
					)}
				</div>
			)}
			<div className="list">
				{!rows.length && (
					<div className="empty">
						{games.length && pending > 0
							? 'Game lengths are still being loaded.'
							: games.length
							? 'No game is known to fit in that time. Choose a longer time.'
							: !owned.size
							? 'Your library is not loaded yet. Open this tab again in a moment.'
							: st.nextPool === 'unplayed'
							? 'You have played every game in your library.'
							: 'No games here yet. Mark games "Want to play" on their Library page, or choose "Never played" above.'}
					</div>
				)}
				{rows.slice(0, shown).map((r) => {
					const s = getBacklog()[String(r.id)]?.s;
					return (
						<div key={r.id} className={`row nx${r.id === pickId ? ' picked' : ''}`} style={{ ['--c' as any]: s ? `var(--slb-${s})` : 'var(--sph-faint)' }}>
							<span className="dot" title={s ? statusLabel(s) : 'Not in your backlog'} />
							<button className="nm" title="Open in Library" onClick={() => openGame(r.id)}>
								{r.name}
							</button>
							<span className="dt">{played(r)}</span>
							<span className="lf">{left(r)}</span>
						</div>
					);
				})}
			</div>
			{rows.length > shown && (
				<div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
					<DialogButton style={auto} onClick={() => setShown(shown + PAGE)}>
						Show more ({rows.length - shown} left)
					</DialogButton>
				</div>
			)}
			<div style={note}>Time left is the HowLongToBeat main story time (via Augmented Steam) minus what you have played.</div>
		</div>
	);
};

// ---------------------------------------------------------------- Library tab

type MsgProps = { setMsg: (m: string) => void };
/** What to say after a settings change: saved, kept for this session only, or (file still being tried again) maybe not kept. */
const savedMsg = (ok: string) =>
	settingsRetrying()
		? 'Your saved settings could not be opened yet, so this change may not be kept. Try again in a moment.'
		: settingsSessionOnly()
			? 'Changed for this session only (it could not be saved).'
			: ok;

const LibraryTab = ({ setMsg }: MsgProps) => {
	useStore();
	const s = getSettings();
	const set = (n: Partial<Settings>) => {
		updateSettings({ ...s, ...n });
		setMsg(savedMsg('Saved. The Library updates right away.'));
	};
	const [busy, setBusy] = useState(false);
	const run = async (f: () => Promise<string>) => {
		setBusy(true);
		try {
			setMsg(await f());
		} catch (e: any) {
			setMsg('Could not do that: ' + String(e?.message ?? e));
		} finally {
			setBusy(false);
		}
	};
	return (
		<div>
			<Field
				label="Status buttons on the game page"
				description="Where the buttons sit on a game's page in the Library. Under the Play bar they are part of the page and always stay in place; on the header picture Steam can redraw them away now and then."
				childrenLayout="below"
			>
				<Dropdown
					rgOptions={[
						opt('underPlay', 'Under the Play bar (default)'),
						opt('topLeft', 'On header picture: top left'),
						opt('topRight', 'On header picture: top right'),
						opt('bottomLeft', 'On header picture: bottom left (may cover logo)'),
						opt('bottomRight', 'On header picture: bottom right'),
						opt('off', 'Off (hide them)'),
					]}
					selectedOption={s.place}
					onChange={(o: any) => set({ place: o.data })}
				/>
			</Field>
			<Field label="Button style" childrenLayout="below">
				<Dropdown
					rgOptions={[opt('bar', 'Five buttons side by side'), opt('pill', 'One small button that opens a menu')]}
					selectedOption={s.style}
					onChange={(o: any) => set({ style: o.data })}
				/>
			</Field>
			{s.style === 'bar' && (
				<Field label="Show words next to the icons" description="Off keeps the bar small: icons only, the name shows when you point at one." childrenLayout="inline">
					<Toggle value={s.labels} onChange={(v) => set({ labels: v })} />
				</Field>
			)}
			<Field label="Marks on game covers" description="Shows each game's status on its cover in the Library grid." childrenLayout="below">
				<Dropdown
					rgOptions={[opt('badge', 'Round badge (default)'), opt('frame', 'Coloured frame'), opt('both', 'Badge and frame'), opt('off', 'Off')]}
					selectedOption={s.covers}
					onChange={(o: any) => set({ covers: o.data })}
				/>
			</Field>
			{s.covers !== 'off' && (
				<Field label="Mark covers of games that are" childrenLayout="below">
					<div className="covgrid">
						{STATUSES.map((st) => (
							<div key={st.id}>
								<span style={{ color: `var(--slb-${st.id})` }}>
									<Icon k={st.id} size={12} />
									<span style={{ color: 'var(--sph-text)' }}>{st.label}</span>
								</span>
								<Toggle value={s.coverStatuses[st.id]} onChange={(v) => set({ coverStatuses: { ...s.coverStatuses, [st.id]: v } })} />
							</div>
						))}
					</div>
				</Field>
			)}
			<Field label="When I start a game, mark it Playing" description="Default: only if it was Want to play. Endless games stay Endless." childrenLayout="below">
				<Dropdown
					rgOptions={[
						opt('want', 'Only if it was Want to play'),
						opt('any', 'Unless Endless, Finished or Dropped'),
						opt('off', 'Never'),
					]}
					selectedOption={s.autoPlay}
					onChange={(o: any) => set({ autoPlay: o.data })}
				/>
			</Field>
			<Field
				label="Steam collections"
				description='Keeps one Steam collection per status ("Backlog · Playing" and so on), so you can filter your Library with Steam’s own tools. It only goes one way: change a status here, not by dragging games between those collections. Off by default because it changes your collections.'
				childrenLayout="inline"
			>
				<Toggle value={s.collections} onChange={(v) => set({ collections: v })} />
			</Field>
			<Field label="Collections" childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton style={auto} disabled={busy || !s.collections} onClick={() => run(syncCollections)}>
						Update collections now
					</DialogButton>
					<DialogButton style={auto} disabled={busy || isLoadFailed()} onClick={() => run(removeCollections)}>
						Remove backlog collections
					</DialogButton>
				</div>
			</Field>
			<Field label="Maintenance" childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					{isDamaged() && (
						<DialogButton
							style={auto}
							onClick={() =>
								run(async () => {
									const p = await recoverFromDamage();
									return p ? `The damaged file was saved as ${p}. You can start a new backlog now.` : 'Could not back up the damaged file, so nothing was changed.';
								})
							}
						>
							Back up the damaged file and start fresh
						</DialogButton>
					)}
					<DialogButton
						style={auto}
						onClick={() =>
							run(async () => {
								// if the saved file couldn't be read, back up the file itself, not the empty list in memory
								const p = isLoadFailed() ? await mine(() => backend.blBackupFile()) : await mine(() => backend.blBackup(JSON.stringify({ v: 1, games: getBacklog() })));
								return p ? `Backup saved: ${p}` : 'Could not save the backup.';
							})
						}
					>
						Save a backup
					</DialogButton>
					<ConfirmButton style={auto} onClick={() => set({ ...DEFAULT_SETTINGS, look: s.look, lookFrom: s.lookFrom, colors: s.colors, collectionIds: s.collectionIds, collectionApps: s.collectionApps, collectionsBy: s.collectionsBy, sort: s.sort })}>
						Reset settings
					</ConfirmButton>
					<ConfirmButton disabled={isLoadFailed()} style={auto} ask="Press again to clear" onClick={() =>
							run(async () => {
								const p = await mine(() => backend.blBackup(JSON.stringify({ v: 1, games: getBacklog() })));
								if (!p) return 'Nothing was cleared: the backup could not be saved first.';
								replaceBacklog(normalizeBacklog({}));
								return `All statuses cleared. A backup was saved first: ${p}`;
							})
						}>
						Clear all statuses
					</ConfirmButton>
				</div>
			</Field>
			<div style={note}>Your backlog is saved in the Steam folder: millennium-backlog-tracker/backlog.json. Backups go to its backups folder.</div>
		</div>
	);
};

// ---------------------------------------------------------------- Colours & look tab (same editor as Steam Price History)

// stock Steam Library colours first, then the older Steam-blue set
const SWATCHES = ['#1a9fff', '#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#23262e', '#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];

const LookEditor = ({ look, set }: { look: Look; set: (l: Look) => void }) => {
	const custom = (n: Partial<Look>) => set(normalizeLook({ ...look, ...n, preset: 'custom' }));
	return (
		<div>
			<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
				<Dropdown rgOptions={PRESETS.map((p) => opt(p.id, p.label))} selectedOption={look.preset} onChange={(o: any) => set(normalizeLook({ ...look, preset: o.data }))} />
			</Field>
			<ColorRow label="Highlight colour (selected tab, links)" value={look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
			<ColorRow label="Background" value={look.bg} quick={DARKS} onChange={(v) => custom({ bg: v })} />
			<ColorRow label="Second background (for the gradient)" value={look.bg2} quick={[]} onChange={(v) => custom({ bg2: v })} />
			<ColorRow label="Text" value={look.text} quick={[]} onChange={(v) => custom({ text: v })} />
			<Field label="Background style" childrenLayout="below">
				<Dropdown rgOptions={FILLS.map(([id, label]) => opt(id, label))} selectedOption={look.fill} onChange={(o: any) => set({ ...look, fill: o.data })} />
			</Field>
			<Field label="Corners" childrenLayout="below">
				<Dropdown rgOptions={RADII.map(([id, label]) => opt(id, label))} selectedOption={RADII.some(([r]) => r === look.radius) ? look.radius : 3} onChange={(o: any) => set({ ...look, radius: o.data })} />
			</Field>
			<Field label="Coloured outline" childrenLayout="inline">
				<Toggle value={look.border} onChange={(v) => set({ ...look, border: v })} />
			</Field>
		</div>
	);
};

const Preview = () => (
	<div className="stage">
		<div className="bar">
			{STATUSES.map((s, i) => (
				<span key={s.id} className={i === 1 ? 'on' : ''} style={{ ['--c' as any]: `var(--slb-${s.id})`, ['--i' as any]: `var(--slb-${s.id}-ink)` }}>
					<Icon k={s.id} />
					{s.label}
				</span>
			))}
		</div>
		<div className="list">
			{STATUSES.filter((s) => s.id === 'playing' || s.id === 'endless').map((s) => (
				<div key={s.id} className="row" style={{ ['--c' as any]: `var(--slb-${s.id})`, ['--i' as any]: `var(--slb-${s.id}-ink)` }}>
					<span className="dot" />
					<span className="nm">{s.id === 'playing' ? 'Your game' : 'Another game'}</span>
					<span className="dt">{s.past} 3 Nov 2026</span>
					<span className="acts">
						{STATUSES.map((x) => (
							<span key={x.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: 'var(--sph-radius-sm)', color: x.id === s.id ? `var(--slb-${x.id}-ink,var(--slb-ink))` : `var(--slb-${x.id})`, background: x.id === s.id ? `var(--slb-${x.id})` : 'none' }}>
								<Icon k={x.id} size={12} />
							</span>
						))}
						<span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, color: 'var(--sph-muted)' }}>
							<Icon k="clear" size={12} />
						</span>
					</span>
				</div>
			))}
		</div>
	</div>
);

/** Quick picks for the status colours: the five defaults (dark and light looks) and a few more. */
const STATUS_SWATCHES = ['#67c1f5', '#6dd36d', '#c58bff', '#f5c542', '#ff6b6b', '#ff9d4d', '#ff7ac8', '#4fd1c5', '#e8e8e8', '#8a94a6'];

/** One colour per status: the same colour editor as the look above, a Default button per colour, and Reset all. */
const StatusColors = ({ setMsg }: MsgProps) => {
	const s = getSettings();
	const now = statusColors(activeLook(), s.colors);
	const base = defaultStatusColors(activeLook());
	const save = (colors: Settings['colors']) => {
		updateSettings({ ...getSettings(), colors });
		setMsg(savedMsg('Saved. The Library updates right away.'));
	};
	const changed = STATUSES.some((st) => s.colors[st.id]);
	return (
		<div>
			{STATUSES.map((st) => (
				<ColorRow
					key={st.id}
					label={
						<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
							<span style={{ color: now[st.id], display: 'inline-flex' }}>
								<Icon k={st.id} size={13} />
							</span>
							{st.label}
						</span>
					}
					value={now[st.id]}
					quick={STATUS_SWATCHES}
					onChange={(v) => {
						const next = { ...getSettings().colors };
						// picking the default colour again is the same as Default: it then follows the look (dark or light)
						if (v.toLowerCase() === base[st.id]) delete next[st.id];
						else next[st.id] = v.toLowerCase();
						save(next);
					}}
					onReset={
						s.colors[st.id]
							? () => {
									const next = { ...getSettings().colors };
									delete next[st.id];
									save(next);
							  }
							: undefined
					}
				/>
			))}
			<div style={{ display: 'flex', gap: 8 }}>
				<DialogButton style={auto} disabled={!changed} onClick={() => save({})}>
					Reset all status colours
				</DialogButton>
			</div>
		</div>
	);
};

const LookTab = ({ setMsg }: MsgProps) => {
	useStore();
	const s = getSettings();
	const shared = hasSharedLook();
	useEffect(() => {
		refreshSharedLook();
	}, []);
	const setLook = (l: Look) => {
		updateSettings({ ...s, look: l, lookFrom: 'own' });
		setMsg(savedMsg('Saved.'));
	};
	return (
		<div>
			<Field
				label="Colours"
				description={
					shared
						? 'Match uses the colours from Vaporkit → Colours & look, so every part of Vaporkit looks the same.'
						: 'No Vaporkit colours were found yet (Colours & look), so this part uses its own.'
				}
				childrenLayout="below"
			>
				<Dropdown
					rgOptions={shared ? [opt('shared', 'Match the Vaporkit colours (default)'), opt('own', 'Use my own colours here')] : [opt('own', 'Use my own colours here')]}
					selectedOption={shared ? s.lookFrom : 'own'}
					onChange={(o: any) => {
						updateSettings({ ...s, lookFrom: o.data });
						setMsg(savedMsg('Saved.'));
					}}
				/>
			</Field>
			<Preview />
			<Section title="Status colours" />
			<div style={{ ...note, marginTop: 0 }}>The colour of each status on the buttons, in the menu, in your list and on game covers.</div>
			<StatusColors setMsg={setMsg} />
			{s.lookFrom === 'own' || !shared ? (
				<>
					<LookEditor look={s.look} set={setLook} />
					<Field label="Maintenance" description="Put these colours back to how they came." childrenLayout="below"><div style={{ display: 'flex', gap: 8 }}>
						<ConfirmButton style={auto} onClick={() => setLook({ ...DEFAULT_LOOK })}>
							Reset this look
						</ConfirmButton>
					</div></Field>
				</>
			) : null}
			<div style={note}>
				Default status colours: Want to play blue, Playing green, Endless purple, Finished gold, Dropped red (a little darker on light looks).
							</div>
		</div>
	);
};

// ---------------------------------------------------------------- page

type Tab = 'backlog' | 'next' | 'library' | 'look';
const TABS: [Tab, string][] = [
	['backlog', 'My backlog'],
	['next', 'What next'],
	['library', 'Library'],
	['look', 'Colours & look'],
];

const SettingsPage = () => {
	useStore();
	const [ready, setReady] = useState(false);
	const [tab, setTab] = useState<Tab>('backlog');
	const [msg, setMsg] = useState('');
	const root = useRef<HTMLDivElement>(null);
	// the settings file opened after all: an older "could not be saved" line no longer holds
	const sessionOnly = settingsSessionOnly();
	const wasSessionOnly = useRef(sessionOnly);
	useEffect(() => {
		if (wasSessionOnly.current && !sessionOnly) setMsg('');
		wasSessionOnly.current = sessionOnly;
	}, [sessionOnly]);
	useEffect(() => {
		load()
			.catch(() => {})
			.finally(() => setReady(true));
	}, []);
	const css = lookCss(activeLook(), getSettings().colors) + PANEL_CSS;
	useEffect(() => {
		// first in <head>, like the Library styles, so a Steam theme can still override the colours here
		const doc = root.current?.ownerDocument;
		if (!doc) return;
		let st = doc.getElementById('slb-panel-style') as HTMLStyleElement | null;
		if (!st) {
			st = doc.createElement('style');
			st.id = 'slb-panel-style';
			doc.head.insertBefore(st, doc.head.firstChild);
		}
		if (st.textContent !== css) st.textContent = css;
	});
	if (!ready) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	return (
		<div ref={root} className="slb-p sph-ui" data-sph-win="backlog" style={{ color: 'inherit' }}>
			<Tabs tabs={TABS} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{getSaveError() && (
				<div style={{ color: 'var(--sph-bad)', background: 'var(--sph-fill)', border: '1px solid var(--sph-bad)', borderRadius: 'var(--sph-radius)', padding: '8px 10px', marginBottom: 10, lineHeight: 1.4, fontSize: 13 }}>
					{getSaveError()}
				</div>
			)}
			{tab === 'backlog' && <BacklogTab />}
			{tab === 'next' && <NextTab />}
			{tab === 'library' && <LibraryTab setMsg={setMsg} />}
			{tab === 'look' && <LookTab setMsg={setMsg} />}
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	// the Library part starts a little later, so it never slows Steam's start-up
	setTimeout(() => {
		startLibrary().catch(() => {});
	}, 3000);
}
