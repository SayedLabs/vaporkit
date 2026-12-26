import { Counted, DialogButton, Dropdown, SLIP } from '../../../frontend/suite/ui';
import { Dispatch, SetStateAction, useEffect, useMemo, useRef, useState } from 'react';
import { DAYS, Settings, SIZES, SORTS } from '../shared/settings';
import {
	activeFolder,
	browseFolder,
	canUninstall,
	disks,
	steamPerDisk,
	filterGames,
	fmtAgo,
	fmtBytes,
	fmtHours,
	Game,
	Hidden,
	Library,
	isBlocked,
	loadLibrary,
	openGame,
	size,
	watchFolders,
} from '../shared/data';
import { isRunning } from '../../../frontend/suite/restart';
import { clearFinished, startRemoval, summary as removalSummary, useJobs } from './removal';

export const PAGE = 25;
const GB = 1024 ** 3;
const opt = (data: any, label: string) => ({ data, label });

/** Selection and paging live in the page, so switching tabs keeps them. */
export interface View {
	sel: Set<number>;
	shown: number;
	sig: string;
}
export const EMPTY_VIEW: View = { sel: new Set(), shown: PAGE, sig: '' };

/** One copy of the library while the panel is open. */
export function useLibrary() {
	const [lib, setLib] = useState<Library>();
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	const req = useRef(0);
	const timer = useRef<any>(undefined);
	const load = () => {
		const id = ++req.current;
		setBusy(true);
		loadLibrary()
			.then((l) => {
				if (id !== req.current) return; // a newer refresh is on its way
				setLib(l);
				setError('');
			})
			.catch((e) => id === req.current && setError(String(e?.message ?? e)))
			.finally(() => id === req.current && setBusy(false));
	};
	useEffect(() => {
		load();
		// Steam tells us when something is installed, uninstalled or moved: refresh shortly after.
		const stop = watchFolders(() => {
			clearTimeout(timer.current);
			timer.current = setTimeout(load, 800);
		});
		return () => {
			stop();
			clearTimeout(timer.current);
			req.current++;
		};
	}, []);
	return { lib, error, busy, reload: load };
}

function emptyText(lib: Library, hidden: Hidden, s: Settings): string[] {
	if (!lib.games.length) return ['No installed games were found in your Steam library folders.'];
	const out = ['Nothing to clean up with these filters.'];
	if (s.minDays === -1 && hidden.recent) out.push(`${hidden.recent} ${hidden.recent === 1 ? 'game has' : 'games have'} been played. Pick a time instead of "Never played".`);
	else if (hidden.recent) out.push(`${hidden.recent} ${hidden.recent === 1 ? 'game was' : 'games were'} played or installed more recently. Try a shorter time.`);
	if (hidden.small) out.push(`${hidden.small} ${hidden.small === 1 ? 'game is' : 'games are'} smaller than ${s.minGB} GB. Try a smaller size.`);
	if (hidden.tools) out.push(`${hidden.tools} ${hidden.tools === 1 ? 'tool is' : 'tools are'} hidden (see Settings).`);
	if (hidden.folder) out.push(`${hidden.folder} more ${hidden.folder === 1 ? 'game is' : 'games are'} in other library folders.`);
	if (hidden.kept) out.push(`${hidden.kept} ${hidden.kept === 1 ? 'game is' : 'games are'} on your Keep list (see Settings).`);
	return out;
}

type Props = {
	s: Settings;
	update: (n: Settings) => void;
	lib?: Library;
	error: string;
	busy: boolean;
	reload: () => void;
	view: View;
	setView: Dispatch<SetStateAction<View>>;
};

export const Cleaner = ({ s, update, lib, error, busy, reload, view, setView }: Props) => {
	const { list, hidden } = useMemo(() => (lib ? filterGames(lib, s) : { list: [] as Game[], hidden: {} as Hidden }), [lib, s]);
	// only changes to WHICH games match start a fresh selection (sorting just reorders)
	const sig = `${s.minDays}|${s.minGB}|${s.drive}|${s.hideTools}`;

	// New filters: start again from the top with nothing selected.
	// Otherwise forget selected games that are gone (uninstalled or kept), and after re-sorting
	// show enough rows that every selected game stays on screen (never selected out of sight).
	useEffect(() => {
		const ids = new Set(list.map((g) => g.appid));
		setView((v) => {
			if (v.sig !== sig) return { sel: new Set(), shown: PAGE, sig };
			const sel = [...v.sel].some((id) => !ids.has(id)) ? new Set([...v.sel].filter((id) => ids.has(id))) : v.sel;
			let last = -1;
			list.forEach((g, i) => sel.has(g.appid) && (last = i));
			const shown = Math.max(v.shown, last + 1);
			return sel === v.sel && shown === v.shown ? v : { ...v, sel, shown };
		});
	}, [sig, list]);
	// tile and drive numbers depend only on the library and settings, not on clicks
	const sum = useMemo(() => {
		if (!lib) return undefined;
		const folder = activeFolder(lib, s);
		// with one library folder picked, all three tiles describe that folder only
		const inFolder = (i: number) => folder === 'all' || String(i) === folder;
		const games = lib.games.filter((g) => !(s.hideTools && g.tool) && inFolder(g.folder));
		const dk = disks(lib.folders.filter((d) => inFolder(d.index)));
		return {
			folder,
			games,
			total: games.reduce((n, g) => n + size(g, s), 0),
			can: list.reduce((n, g) => n + size(g, s), 0),
			dk,
			perDisk: steamPerDisk(lib.folders),
			free: dk.reduce((n, d) => n + d.free, 0),
		};
	}, [lib, s, list]);
	const [note, setNote] = useState('');
	/** games waiting for a yes */
	const [ask, setAsk] = useState<Game[]>();
	const jobs = useJobs();
	const working = useMemo(() => new Map(jobs.filter((j) => j.phase !== 'kept').map((j) => [j.appid, j.phase])), [jobs]);
	// a removed game leaves the list at once, even if Steam's own notice about it comes late
	const gone = jobs.filter((j) => j.phase === 'removed').length;
	useEffect(() => {
		if (gone) reload();
	}, [gone]);
	const yes = useRef<HTMLDivElement>(null);
	// the question takes the keyboard, on "Cancel" (never on the button that removes)
	useEffect(() => {
		if (ask) yes.current?.querySelector('button')?.focus();
	}, [ask]);
	const asked = useRef(0);
	/** why Steam can't remove one of these now */
	const refusal = (games: Game[]) => {
		const running = games.find((g) => isRunning(g.appid));
		if (running) return `${running.name} is running. Close it first.`;
		const blocked = games.find((g) => isBlocked(g.appid));
		return blocked ? `${blocked.name} is locked by parental controls, so Steam won't uninstall it.` : '';
	};
	const remove = (games: Game[]) => {
		if (!canUninstall()) return setNote("This Steam version doesn't let Vaporkit uninstall games. Uninstall them from your Library.");
		const no = refusal(games);
		if (no) return setNote(no);
		setNote('');
		asked.current = Date.now();
		setAsk(games);
	};
	// the list or the filters changed under the question: it is about something else now
	useEffect(() => setAsk(undefined), [sig, s.keep, view.sel]);
	// a result was read by whoever leaves the page
	useEffect(() => clearFinished, []);
	const confirmed = () => {
		if (Date.now() - asked.current < SLIP) return; // the second half of a double click
		const games = ask ?? [];
		setAsk(undefined);
		// (a game can have been started while the question was open)
		const no = refusal(games);
		if (no) return setNote(no);
		if (!startRemoval(games.map((g) => ({ appid: g.appid, name: g.name, bytes: size(g, s), folder: g.folder })))) return setNote("This Steam version doesn't let Vaporkit uninstall games. Uninstall them from your Library.");
		setSel(new Set([...view.sel].filter((id) => !games.some((g) => g.appid === id))));
	};

	if (error && !lib)
		return (
			<div className="slc-box slc-empty">
				Could not read your Steam library: {error}
				<div style={{ marginTop: 10 }}>
					<button className="slc-btn slc-wide" onClick={reload}>
						Try again
					</button>
				</div>
			</div>
		);
	if (!lib || !sum) return <div className="slc-box slc-empty">Reading your Steam library…</div>;

	const { folder, games, total, can, dk, perDisk, free } = sum;
	const shown = view.shown;
	const visible = list.slice(0, shown);
	const free4 = visible.filter((g) => !working.has(g.appid));
	const picked = list.filter((g) => view.sel.has(g.appid) && !working.has(g.appid));
	const pickedBytes = picked.reduce((n, g) => n + size(g, s), 0);
	const allOn = free4.length > 0 && free4.every((g) => view.sel.has(g.appid));

	const setSel = (sel: Set<number>) => setView((v) => ({ ...v, sel }));
	const toggle = (id: number) =>
		setView((v) => {
			const n = new Set(v.sel);
			n.has(id) ? n.delete(id) : n.add(id);
			return { ...v, sel: n };
		});
	const keep = (g: Game) => update({ ...s, keep: [...s.keep, g.appid] });
	const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

	return (
		<div>
			<div className="slc-tiles">
				<div className="slc-tile">
					<div className="slc-k">Installed</div>
					<div className="slc-v">{fmtBytes(total)}</div>
					<div className="slc-n">{plural(games.length, 'game', 'games')}</div>
				</div>
				<div className="slc-tile">
					<div className="slc-k">Can free</div>
					<div className="slc-v">{fmtBytes(can)}</div>
					<div className="slc-n">{plural(list.length, 'game', 'games')} match</div>
				</div>
				<div className="slc-tile">
					<div className="slc-k">Free space</div>
					<div className="slc-v">{dk.length ? fmtBytes(free) : '—'}</div>
					<div className="slc-n">{dk.length ? `on ${plural(dk.length, 'drive', 'drives')}` : 'size unknown'}</div>
				</div>
			</div>

			<div className="slc-box">
				{lib.folders.map((d) => {
					const cap = d.capacity || 1;
					const g = Math.min(100, (d.steam / cap) * 100);
					// grey = disk space used by anything that is not Steam (other Steam folders on the same disk are not "other")
					// Steam files in other library folders on the same disk get their own (dimmer) part
					const sib = Math.max(0, Math.min(100 - g, (((perDisk.get(d.disk) ?? d.steam) - d.steam) / cap) * 100));
					const other = Math.max(0, Math.min(100 - g - sib, ((cap - d.free - (perDisk.get(d.disk) ?? d.steam)) / cap) * 100));
					const low = d.capacity > 0 && (s.lowSpaceGB ? d.free < s.lowSpaceGB * GB : d.free / d.capacity < 0.1);
					return (
						<div key={d.index} className="slc-drive">
							<div className="slc-drive-top">
								<button className="slc-link" title={`Open folder: ${d.path}`} onClick={() => browseFolder(d.index)}>
									{d.label}
								</button>
								<span>
									Steam {fmtBytes(d.steam)}
									{d.capacity > 0 && (
										<>
											{' · '}
											<span className={low ? 'slc-lowtxt' : ''}>{fmtBytes(d.free)} free</span> of {fmtBytes(d.capacity)}
										</>
									)}
								</span>
							</div>
							{d.capacity > 0 && (
								<div
									className={`slc-meter${low ? ' low' : ''}`}
									title={sib ? 'Steam files here · Steam files in other folders on this disk · other files · free space' : 'Steam files · other files · free space'}
								>
									<i className="g" style={{ width: `${g}%` }} />
									{sib > 0 && <i className="s" style={{ width: `${sib}%` }} />}
									<i className="o" style={{ width: `${other}%` }} />
								</div>
							)}
						</div>
					);
				})}
			</div>

			<div className="slc-filters">
				<div>
					<label>Not played for</label>
					<Dropdown rgOptions={DAYS.map(([v, l]) => opt(v, l))} selectedOption={s.minDays} onChange={(o: any) => update({ ...s, minDays: o.data })} />
				</div>
				<div>
					<label>Size</label>
					<Dropdown rgOptions={SIZES.map(([v, l]) => opt(v, l))} selectedOption={s.minGB} onChange={(o: any) => update({ ...s, minGB: o.data })} />
				</div>
				<div>
					<label>Sort by</label>
					<Dropdown rgOptions={SORTS.map(([v, l]) => opt(v, l))} selectedOption={s.sort} onChange={(o: any) => update({ ...s, sort: o.data })} />
				</div>
				<div>
					<label>Library folder</label>
					<Dropdown
						rgOptions={[opt('all', 'All folders'), ...lib.folders.map((d) => opt(String(d.index), d.label))]}
						selectedOption={folder}
						onChange={(o: any) => update({ ...s, drive: o.data })}
					/>
				</div>
			</div>

			<div className="slc-box">
				<div className="slc-head">
					<button
						className={`slc-check${allOn ? ' on' : picked.length ? ' part' : ''}`}
						role="checkbox"
						aria-checked={allOn ? true : picked.length ? 'mixed' : false}
						aria-label={allOn ? 'Select none' : 'Select all shown games'}
						title={allOn ? 'Select none' : free4.length === 1 ? 'Select the game shown' : `Select the ${free4.length} games shown`}
						disabled={!free4.length}
						onClick={() => setSel(allOn ? new Set() : new Set([...view.sel, ...free4.map((g) => g.appid)]))}
					>
						{allOn ? '✓' : '–'}
					</button>
					<span>
						{picked.length ? (
							<>
								<b>{picked.length}</b> selected · <b>{fmtBytes(pickedBytes)}</b>
							</>
						) : (
							<>
								<Counted n={list.length} text={list.length === 1 ? 'game' : 'games'} /> · <b>{fmtBytes(can)}</b>
							</>
						)}
					</span>
					<button className="slc-btn" disabled={busy} onClick={reload}>
						Refresh
					</button>
				</div>
				{!list.length && (
					<div className="slc-empty">
						{emptyText(lib, hidden, s).map((t, i) => (
							<div key={i}>{t}</div>
						))}
					</div>
				)}
				{visible.map((g) => {
					const on = view.sel.has(g.appid);
					const hours = fmtHours(g.minutes);
					const going = working.get(g.appid);
					return (
						<div key={g.appid} className={`slc-row${going ? ' going' : on ? ' sel' : ''}`} aria-busy={going ? true : undefined} onClick={() => !going && toggle(g.appid)}>
							<button
								className={`slc-check${on ? ' on' : ''}`}
								role="checkbox"
								aria-checked={on}
								aria-label={`Select: ${g.name}`}
								disabled={!!going}
								onClick={(e) => {
									e.stopPropagation();
									toggle(g.appid);
								}}
							>
								✓
							</button>
							<div className="slc-name">
								<button
									className="slc-link"
									title="Open in Library"
									onClick={(e) => {
										e.stopPropagation();
										openGame(g.appid);
									}}
								>
									{g.name}
								</button>
								<span>
									{fmtAgo(g)}
									{hours ? ` · ${hours}` : ''}
								</span>
							</div>
							<span className="slc-size" title={s.extras && g.extra ? `Game ${fmtBytes(g.base)} + DLC/Workshop ${fmtBytes(g.extra)}` : undefined}>
								{fmtBytes(size(g, s))}
							</span>
							{going ? (
								<span className="slc-going">
									<i />
									{going === 'slow' ? 'Still removing…' : 'Removing…'}
								</span>
							) : (
								<span className="slc-btns" onClick={(e) => e.stopPropagation()}>
									<button className="slc-btn" title="Never list this game again (undo in Settings)" onClick={() => keep(g)}>
										Keep
									</button>
									<button className="slc-btn slc-danger" title="Remove this game from this PC" onClick={() => remove([g])}>
										Uninstall
									</button>
								</span>
							)}
						</div>
					);
				})}
				{list.length > shown && (
					<button className="slc-more" onClick={() => setView((v) => ({ ...v, shown: v.shown + PAGE }))}>
						Show {Math.min(PAGE, list.length - shown)} more{list.length - shown > PAGE ? ` (${list.length - shown} left)` : ''}
					</button>
				)}
			</div>

			<div className="slc-note">You can install a removed game again at any time. Steam Cloud saves stay online; saves kept only in the game's folder are removed with it.</div>

			{(ask || jobs.length > 0 || picked.length > 0 || note || error) && (
				<div className="slc-foot">
					{(note || error) && (
						<div className="slc-result bad" role="alert">
							<span>{note || `Refresh failed: ${error}`}</span>
						</div>
					)}
					{jobs.length > 0 && <Result />}
					{ask ? (
						<div
							key="ask"
							className="slc-ask"
							ref={yes}
							role="alertdialog"
							aria-label="Uninstall"
							onKeyDown={(e) => {
								if (e.key !== 'Escape') return;
								e.stopPropagation();
								setAsk(undefined);
							}}
						>
							<div>
								<b>{ask.length === 1 ? `Uninstall ${ask[0].name}?` : `Uninstall ${ask.length} games?`}</b>
								<span>{`This frees ${fmtBytes(ask.reduce((n, g) => n + size(g, s), 0))} on this PC.`}</span>
								{ask.length > 1 && <span data-no-i18n="">{ask.map((g) => g.name).join(', ')}</span>}
							</div>
							<DialogButton onClick={() => setAsk(undefined)}>Cancel</DialogButton>
							<button className="vk-btn slc-yes" type="button" onClick={confirmed}>
								Uninstall
							</button>
						</div>
					) : (
						picked.length > 0 && (
							<div key="sel" className="slc-ask">
								<div>
									<b>{`${picked.length} selected`}</b>
									<span>{fmtBytes(pickedBytes)}</span>
								</div>
								<DialogButton onClick={() => setSel(new Set())}>Clear selection</DialogButton>
								<button className="vk-btn slc-yes" type="button" onClick={() => remove(picked)}>
									Uninstall selected
								</button>
							</div>
						)
					)}
				</div>
			)}
		</div>
	);
};

/** How the last uninstall is going, or how it ended. Stays until it is closed. */
const Result = () => {
	const r = removalSummary(useJobs());
	if (!r.text) return null;
	return (
		<div className={`slc-result${r.bad ? ' bad' : r.busy ? ' busy' : ' ok'}`} role="status">
			{r.busy ? <i /> : <svg viewBox="0 0 16 16" aria-hidden="true">{r.bad ? <path d="M8 4v5M8 11.6v.1" /> : <path d="M3.5 8.5l3 3 6-7" />}</svg>}
			<span>{r.text}</span>
			{!r.busy && (
				<button className="slc-btn slc-wide" onClick={clearFinished}>
					Close
				</button>
			)}
		</div>
	);
};
