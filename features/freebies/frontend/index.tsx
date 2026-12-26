import { ConfirmButton, DialogButton, Dropdown, Field, Msg, Section, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { claimable, DEFAULTS, getLog, HOURS, Item, onStore, saveSettings, settings, Settings, Status, steamId } from '../shared/store';
import { checkNow, claimByHand, isRunning, progress, reschedule, start, stop } from './check';
import { stopNotice } from './toast';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };
const cell: React.CSSProperties = { padding: '8px 10px', borderBottom: '1px solid var(--sph-line,#ffffff1a)', textAlign: 'start', verticalAlign: 'middle', height: 50, boxSizing: 'border-box' };
const head: React.CSSProperties = { ...cell, height: 'auto' };

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const openStore = (appid: number) => {
	try {
		(window as any).SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl/https://store.steampowered.com/app/${appid}/`);
	} catch {}
	// this window would cover the page that was just opened
	import('../../../frontend/suite/window').then((m) => m.closeSuite()).catch(() => {});
};

const TEXT: Record<Status, string> = { claimed: 'Claimed', owned: 'Already yours', found: 'Free now', pending: 'Pending', failed: 'Not added' };
const COLOR: Record<Status, string> = { claimed: 'var(--sph-good,#6dd36d)', owned: 'var(--sph-muted,#8f98a0)', found: 'var(--sph-accent,#1a9fff)', pending: 'var(--sph-mid,#f5c542)', failed: 'var(--sph-mid,#f5c542)' };

const Rows = ({ items, busy, on }: { items: Item[]; busy: boolean; on: boolean }) => (
	<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
		<thead>
			<tr style={{ color: 'var(--sph-muted,#8f98a0)' }}>
				<th style={head}>Name</th>
				<th style={{ ...head, width: 100 }}>Normal price</th>
				<th style={{ ...head, width: 110 }}>Date</th>
				<th style={{ ...head, width: 110 }}>Status</th>
				<th style={{ ...head, width: 110 }} />
			</tr>
		</thead>
		<tbody>
			{items.map((i) => {
				const canClaim = claimable(i);
				const ended = !i.live && (i.status === 'found' || i.status === 'failed');
				return (
					<tr key={i.appid}>
						<td style={cell}>
							<span style={{ color: 'var(--sph-strong,#fff)', cursor: 'pointer', overflowWrap: 'anywhere' }} title="Open its store page" onClick={() => openStore(i.appid)}>
								{i.name}
							</span>
							{i.dlc && <span style={{ opacity: 0.6 }}> · DLC</span>}
							{i.status === 'pending' && <div style={{ opacity: 0.7, fontSize: 12 }}>Steam accepted it. It shows as claimed once it is on your account.</div>}
							{i.status === 'failed' && i.why && !ended && <div style={{ opacity: 0.7, fontSize: 12 }}>{i.why}</div>}
						</td>
						<td style={cell}>{i.was || '—'}</td>
						<td style={{ ...cell, whiteSpace: 'nowrap' }}>{day(i.at)}</td>
						<td style={{ ...cell, whiteSpace: 'nowrap', color: ended ? 'var(--sph-muted,#8f98a0)' : COLOR[i.status] }}>{ended ? 'Offer ended' : TEXT[i.status]}</td>
						<td style={{ ...cell, textAlign: 'right' }}>
							{canClaim && (
								<DialogButton style={{ width: 90, minWidth: 0 }} disabled={busy || !on} onClick={() => claimByHand(i)}>
									Claim
								</DialogButton>
							)}
						</td>
					</tr>
				);
			})}
		</tbody>
	</table>
);

const SettingsPage = () => {
	const [, tick] = useState(0);
	useEffect(() => onStore(() => tick((n) => n + 1)), []);
	const [msg, setMsg] = useState('');
	const [asking, setAsking] = useState(false);
	const s = settings();
	const p = progress();
	const user = steamId();
	const log = getLog(user);
	const on = isRunning();
	const update = (n: Settings) => {
		const again = n.hours !== s.hours;
		saveSettings(n);
		if (again) reschedule();
		if (!n.toast) stopNotice();
		setMsg(n.dlc !== s.dlc || n.mode !== s.mode ? 'Saved. Press Check now to use it right away.' : 'Saved.');
	};
	const last = log.at ? `Last check: ${when(log.at)}.` : 'Not checked yet.';
	const next = p.next && p.next > Date.now() ? ` Next: ${when(p.next)}.` : '';
	return (
		<div>
			<Field label="Check the store" description={p.running ? 'Checking…' : !on ? 'Turn this feature on to check.' : last + next} childrenLayout="below">
				<DialogButton style={{ width: 'auto', minWidth: 110, opacity: !on || p.running ? 0.45 : 1 }} disabled={!on || p.running} onClick={() => checkNow()}>
					{p.running ? 'Checking…' : 'Check now'}
				</DialogButton>
			</Field>
			{p.error && <div style={{ color: 'var(--sph-mid,#f5c542)', padding: '6px 0' }}>{p.error}</div>}

			<Section title={`Found so far (${log.items.length})`} />
			{log.items.length ? <Rows items={log.items} busy={p.running} on={on} /> : <div style={{ opacity: 0.7, padding: '8px 0' }}>Nothing yet. Paid games are given away only now and then.</div>}

			<div style={{ marginTop: 18 }}>
				<Field label="When a game is free to keep" childrenLayout="below">
					<Dropdown
						rgOptions={[
							{ data: 'tell', label: 'Tell me, I press Claim (default)' },
							{ data: 'claim', label: 'Add it to my account by itself' },
						]}
						selectedOption={asking ? 'claim' : s.mode}
						onChange={(o: any) => {
							// the other way needs a second, deliberate click under the warning
							setAsking(o.data === 'claim' && s.mode !== 'claim');
							if (o.data !== 'claim' && s.mode !== o.data) update({ ...s, mode: o.data });
						}}
					/>
				</Field>
				{(asking || s.mode === 'claim') && (
					<div style={{ color: 'var(--sph-mid,#f5c542)', padding: '6px 0' }}>
						Steam's Subscriber Agreement (section 4) does not allow scripts or bots to act for you, and Valve may restrict or close an account for it. Use this at your own risk.
						{asking && (
							<DialogButton
								style={{ width: 'auto', marginTop: 8 }}
								onClick={() => {
									setAsking(false);
									update({ ...s, mode: 'claim' });
								}}
							>
								I understand, turn it on
							</DialogButton>
						)}
					</div>
				)}
				<Field label="Check every" description="Only while Steam is running. Offers last at least a day." childrenLayout="below">
					<Dropdown rgOptions={HOURS.map((h) => ({ data: h, label: `${h} hours${h === DEFAULTS.hours ? ' (default)' : ''}` }))} selectedOption={s.hours} onChange={(o: any) => update({ ...s, hours: o.data })} />
				</Field>
				<Field label="Show a notice" description="A small notice in the corner of the Steam window when something was added or found." childrenLayout="inline">
					<Toggle value={s.toast} onChange={(v) => update({ ...s, toast: v })} />
				</Field>
				<Field label="Paid DLC too" description="Also DLC that is free to keep for a short time, only for games you own." childrenLayout="inline">
					<Toggle value={s.dlc} onChange={(v) => update({ ...s, dlc: v })} />
				</Field>
				<Field label="Maintenance" description="Put these settings back to how they came. The list above is kept." childrenLayout="below">
					<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULTS })}>
						Reset settings
					</ConfirmButton>
				</Field>
				<Msg text={msg} />
			</div>
			<div style={note}>
				Only paid products that are 100% off for a limited time and stay yours. Free-to-play games, demos and free weekends are never added. Nothing is ever bought: only Steam's own "Add to Account" for a price of zero is
				used. Games from a giveaway don't drop trading cards.
			</div>
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on. */
export function startFeature() {
	start();
}

/** Called when the feature is switched off: nothing is checked or claimed any more, at once. */
export function stopFeature() {
	stop();
}
