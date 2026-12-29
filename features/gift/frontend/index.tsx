import { mine } from '../../../frontend/suite/account';
import { ConfirmButton, DialogButton, Field, Section, Toggle } from '../../../frontend/suite/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { asObject, giftDate, GiftRow, MAX_NOTE, mergeGifts, withNote } from '../shared/gifts';
import { refreshGifts, startLibraryBadge } from './libraryBadge';
import { diag, saveDiagnostics, startDiagnostics, timed } from './diag';
import { getScanState, onScanState, runBackgroundScan, ScanState } from './scanner';

type Merged = ReturnType<typeof mergeGifts>;

function formatDate(g: GiftRow) {
	return giftDate(g) || '—';
}

interface GiftData {
	merged: Merged;
	updated: number;
	manual: GiftRow[];
	notes: GiftRow[];
	/** typed names or notes that are on disk but could not be read: never saved over */
	unreadable: string[];
}

async function loadGifts(): Promise<GiftData> {
	const raw = asObject<Record<string, any>>(await timed('panel getGiftSources', mine(() => backend.getGiftSources()))) ?? {};
	const { updated_at, ...sources } = raw;
	const unreadable = ['manual', 'notes'].filter((k) => sources[k] === '!unreadable');
	for (const k of Object.keys(sources)) {
		try {
			sources[k] = asObject(sources[k]);
		} catch {
			sources[k] = null;
		}
	}
	return { merged: mergeGifts(sources), updated: Number(updated_at) || 0, manual: Array.isArray(sources.manual) ? sources.manual : [], notes: Array.isArray(sources.notes) ? sources.notes : [], unreadable };
}

/** Remember a sender name the user typed for a received gift. */
async function saveManualSender(manual: GiftRow[], gift: GiftRow, person: string) {
	const rest = manual.filter((m) => !(m.game === gift.game && m.ts === gift.ts));
	const name = person.trim();
	if (name) rest.push({ direction: 'received', game: gift.game, person: name, date: gift.date, ts: gift.ts, source: 'manual' });
	if ((await mine(() => backend.saveGiftSource('manual', JSON.stringify(rest)))) !== true) throw new Error('Could not save the sender name');
}

const shortError = (e: string) => e.replace(/https?:\/\/[^\s\]]+/g, (u) => u.split('?')[0].replace(/\/profiles\/\d+/, '/profiles/…'));

const LOCKED = 'What you typed before could not be read, so nothing is saved over it.';

/** Saves run one after another, each on top of what is on disk by then: two quick ones never lose the first. */
let saving: Promise<unknown> = Promise.resolve();
function saveTyped(kind: 'manual' | 'notes', write: (d: GiftData) => Promise<void>): Promise<void> {
	const p = saving.then(async () => {
		const d = await loadGifts();
		if (d.unreadable.includes(kind)) throw new Error(LOCKED);
		await write(d);
	});
	saving = p.catch(() => {});
	return p;
}
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

type SaveText = (g: GiftRow, text: string) => void;

/** A value you can click and type over. Enter or leaving the field saves, Escape keeps the old one. */
const EditText = ({ text, empty, title, placeholder, max, onSave }: { text: string; empty: string; title: string; placeholder: string; max?: number; onSave: (text: string) => void }) => {
	const [editing, setEditing] = useState(false);
	const [value, setValue] = useState(text);
	const done = useRef(true);
	const finish = (save: boolean) => {
		if (done.current) return; // closing the field also blurs it
		done.current = true;
		setEditing(false);
		if (save && value.trim() !== text) onSave(value);
	};
	if (editing)
		return (
			<form
				onSubmit={(e) => {
					e.preventDefault();
					finish(true);
				}}
				style={{ display: 'flex', gap: 4 }}
			>
				<input
					autoFocus
					value={value}
					onChange={(e) => setValue(e.target.value)}
					onBlur={() => finish(true)}
					onKeyDown={(e) => {
						if (e.key !== 'Escape') return;
						e.stopPropagation();
						finish(false);
					}}
					maxLength={max}
					placeholder={placeholder}
					style={{ width: '100%', minWidth: 0, background: 'var(--sph-bg,#23262e)', color: 'var(--sph-text,#dcdedf)', border: '1px solid var(--sph-accent,#1a9fff)', borderRadius: 2, padding: '2px 4px', fontSize: 13 }}
				/>
			</form>
		);
	return (
		<span
			onClick={() => {
				setValue(text);
				done.current = false;
				setEditing(true);
			}}
			title={title}
			style={{ cursor: 'pointer', borderBottom: '1px dashed #ffffff55', overflowWrap: 'anywhere' }}
		>
			{text ? <span data-no-i18n="text">{text}</span> : <span style={{ opacity: 0.6 }}>{empty}</span>}
		</span>
	);
};

const PersonCell = ({ g, onSave }: { g: GiftRow; onSave?: SaveText }) =>
	onSave ? (
		<EditText text={g.person ? String(g.person) : ''} empty="Unknown (click to add)" title="Click to type who sent this gift" placeholder="Who sent it?" onSave={(t) => onSave(g, t)} />
	) : (
		<>{g.person ? String(g.person) : <span style={{ opacity: 0.6 }}>Unknown</span>}</>
	);

const cell: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--sph-line,#ffffff1a)', textAlign: 'start', verticalAlign: 'top' };

const PAGE = 50;

const GiftTable = ({ rows, personLabel, onSavePerson, onSaveNote }: { rows: GiftRow[]; personLabel: string; onSavePerson?: SaveText; onSaveNote: SaveText }) => {
	const [shown, setShown] = useState(PAGE);
	if (!rows.length) return <div style={{ opacity: 0.7, padding: '8px 0' }}>No data yet. Run a scan first.</div>;
	const visible = rows.slice(0, shown);
	return (
		<>
			<table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 13 }}>
				<thead>
					<tr style={{ color: 'var(--sph-muted,#8f98a0)' }}>
						<th style={{ ...cell, width: '32%' }}>Game</th>
						<th style={{ ...cell, width: '24%' }}>{personLabel}</th>
						<th style={{ ...cell, width: '28%' }}>Note</th>
						<th style={{ ...cell, width: '16%' }}>Date</th>
					</tr>
				</thead>
				<tbody>
					{visible.map((g, i) => (
						<tr key={`${g.game}|${g.ts}|${g.person}|${i}`}>
							<td style={cell}>{String(g.game ?? '')}</td>
							<td style={cell}>
								<PersonCell g={g} onSave={onSavePerson} />
							</td>
							<td style={cell}>
								<EditText text={g.note ?? ''} empty="Add a note" title="Click to write a note on this gift" placeholder="Birthday gift, thank them…" max={MAX_NOTE} onSave={(t) => onSaveNote(g, t)} />
							</td>
							<td style={{ ...cell, whiteSpace: 'nowrap' }}>{String(formatDate(g) ?? '')}</td>
						</tr>
					))}
				</tbody>
			</table>
			{rows.length > shown && (
				<DialogButton onClick={() => setShown(shown + PAGE)} style={{ width: 'auto', marginTop: 8 }}>
					Show more ({rows.length - shown} left)
				</DialogButton>
			)}
		</>
	);
};

const GiftHistoryPage = () => {
	const [data, setData] = useState<GiftData>();
	const [error, setError] = useState<string>();
	/** a change that was not saved (shown in its own words; `error` is only for a history that can't be read) */
	const [saveError, setSaveError] = useState<string>();
	const lastUpdated = useRef(0);

	const refresh = useCallback(() => {
		loadGifts()
			.then((d) => {
				if (d.updated !== lastUpdated.current) {
					lastUpdated.current = d.updated;
					refreshGifts(true);
				}
				setData(d);
				setError(undefined);
			})
			.catch((e) => setError(String(e)));
	}, []);

	useEffect(() => {
		refresh();
		saveDiagnostics(); // the troubleshooting file is only written from this page
	}, [refresh]);

	const [scan, setScan] = useState<ScanState>(getScanState());
	useEffect(() => {
		let savedCount = Object.keys(getScanState().counts ?? {}).length;
		let wasRunning = getScanState().running;
		const off = onScanState((st) => {
			setScan(st);
			// Reload only when a source was saved or the scan ended, not on every page's step text.
			const n = Object.keys(st.counts ?? {}).length;
			if (n !== savedCount || (wasRunning && !st.running)) refresh();
			if (wasRunning && !st.running) saveDiagnostics();
			savedCount = n;
			wasRunning = st.running;
		});
		return () => {
			off();
		};
	}, [refresh]);

	const clear = async () => {
		const ok = (await mine(() => backend.clearGiftSources()).catch(() => false)) === true;
		setSaveError(ok ? undefined : 'Could not clear the gift lists.');
		refresh();
		refreshGifts(true);
	};

	// "Save troubleshooting files": off unless turned on here (the backend keeps it and refuses to save otherwise)
	const [debugOn, setDebugOn] = useState(false);
	useEffect(() => {
		backend
			.getGiftDebug()
			.then((v) => setDebugOn(v === true))
			.catch(() => {});
	}, []);
	const setDebug = async (on: boolean) => {
		setDebugOn(on);
		const ok = (await backend.setGiftDebug(on).catch(() => false)) === true;
		if (!ok) {
			setDebugOn(!on);
			setSaveError("Couldn't save that setting.");
			return;
		}
		setSaveError(undefined);
		if (on) saveDiagnostics();
	};

	const savePerson = async (g: GiftRow, name: string) => {
		try {
			await saveTyped('manual', (d) => saveManualSender(d.manual, g, name));
		} catch (e) {
			setSaveError(said(e));
			return;
		}
		setSaveError(undefined);
		refresh();
		refreshGifts(true);
	};

	const saveNote = async (g: GiftRow, text: string) => {
		if (text.trim() === (g.note ?? '')) return;
		try {
			await saveTyped('notes', async (d) => {
				if ((await mine(() => backend.saveGiftSource('notes', JSON.stringify(withNote(d.notes, g, text))))) !== true) throw new Error('Could not save the note');
			});
		} catch (e) {
			setSaveError(said(e));
			return;
		}
		setSaveError(undefined);
		refresh();
	};

	const received = data?.merged.received ?? [];
	const sent = data?.merged.sent ?? [];

	return (
		<div>
			<Field
				label="Scan gift history"
				description={
					scan.running
						? scan.step
						: data?.updated
							? `Last updated: ${new Date(data.updated * 1000).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
							: 'Press "Start scan". Your gift history is read in the background (it can take a minute). You can keep using Steam.'
				}
				childrenLayout="below"
			>
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton onClick={() => runBackgroundScan()} disabled={scan.running} style={{ width: 'auto', minWidth: 110 }}>
						{scan.running ? 'Scanning...' : 'Start scan'}
					</DialogButton>
					<ConfirmButton ask="Press again to clear" onClick={() => void clear()} disabled={scan.running} title="Deletes the scanned gift lists on this PC. Sender names and notes you typed are kept, and a new scan brings the lists back.">
						Clear
					</ConfirmButton>
				</div>
			</Field>

			{data?.unreadable.map((k) => (
				<div key={k} style={{ color: 'var(--sph-mid,#ffb86b)', padding: 8 }}>
					{k === 'notes' ? 'Your gift notes could not be read, so new ones are not saved over them.' : 'The sender names you typed could not be read, so new ones are not saved over them.'} To start again, delete this file in the Steam folder and open this page again:{' '}
					<code>millennium-gift-history\{k}.json</code>
				</div>
			))}
			{error && <div style={{ color: 'var(--sph-bad,#ff7b7b)', padding: 8 }}>Your gift history could not be read. Close this window, open it again and retry.</div>}
			{saveError && <div style={{ color: 'var(--sph-bad,#ff7b7b)', padding: 8 }}>{saveError}</div>}
			{!scan.running && scan.error && <div style={{ color: 'var(--sph-mid,#ffb86b)', padding: 8, overflowWrap: 'anywhere' }}>Scan problem: {shortError(scan.error)}</div>}

			<Section title={`Gifts I received (${received.length})`} />
			<GiftTable rows={received} personLabel="From" onSavePerson={savePerson} onSaveNote={saveNote} />

			<Section title={`Gifts I sent (${sent.length})`} />
			<GiftTable rows={sent} personLabel="To" onSaveNote={saveNote} />

			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 14 }}>
				Steam doesn't say who sent most gifts you received. Click "Unknown" to type the name yourself; it's kept when you scan again or press Clear. So are your notes, which stay on this PC.
			</div>

			<div style={{ marginTop: 14 }}>
				<Field
					label="Save troubleshooting files"
					description="Only for finding out why a scan misses gifts. While on, a copy of a Steam page that could not be read (licenses, inventory history, gift history) and a short start-up log are saved on this PC in the Steam folder, millennium-gift-history\debug. They can contain account details, so look before sharing them. Your purchase history page is never saved. Turning this off deletes those files."
					childrenLayout="inline"
				>
					<Toggle value={debugOn} onChange={setDebug} />
				</Field>
			</div>
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = GiftHistoryPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	startDiagnostics();
	diag('feature started');
	// Never let this feature slow Steam's own startup: wait well past it.
	setTimeout(() => {
		try {
			diag('starting library badge');
			startLibraryBadge();
		} catch (e) {
			diag('library badge failed to start: ' + String(e));
		}
	}, 20000);
}
