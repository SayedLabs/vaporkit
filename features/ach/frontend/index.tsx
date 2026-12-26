import { ConfirmButton, DialogButton, Dropdown, Field, Msg, OrderList, Tabs, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useRef, useState } from 'react';
import { GROUP_SORTS } from '../shared/groups';
import { POINTS_HELP } from '../shared/points';
import { DEFAULT_SETTINGS, LINKS, loadSettings, normalizeSettings, onSettings, PLACEMENTS, saveSettings, SECTIONS, Settings, settingsUnread } from '../shared/settings';
import { AppearanceSettings } from './appearanceSettings';
import { startCard } from './card';
import { openAllGames } from './allGames';

// Settings page. The card lives on library game pages (card.ts); the All games window is allGames.ts.
// Same layout and controls as the other Vaporkit features (Steam Price History).

const opt = (data: any, label: string) => ({ data, label });
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--sph-line,#ffffff12)' };
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };

type PageProps = { s: Settings; update: (n: Settings) => void };

const SectionList = ({ s, update }: PageProps) => (
	<OrderList items={s.sections} onChange={(sections) => update({ ...s, sections })} name={(it) => SECTIONS.find((x) => x.id === it.id)!.label} />
);

const CardSettings = ({ s, update }: PageProps) => (
	<div>
		<Field label="Where to show the card" description="On each game's page in your Library (not for games without achievements)." childrenLayout="below">
			<Dropdown rgOptions={PLACEMENTS.map(([id, l]) => opt(id, l))} selectedOption={s.placement} onChange={(o: any) => update({ ...s, placement: o.data })} />
		</Field>
		<Field label="What to show, and in what order" description="Turn items on or off and move them with the arrows." childrenLayout="below">
			<SectionList s={s} update={update} />
		</Field>
		<Field label="Achievements in each list" childrenLayout="below">
			<Dropdown rgOptions={[3, 5, 8].map((n) => opt(n, String(n)))} selectedOption={s.rows} onChange={(o: any) => update({ ...s, rows: o.data })} />
		</Field>
		<Field label="Hidden achievements" description="Secret ones you haven't unlocked yet." childrenLayout="below">
			<Dropdown
				rgOptions={[opt('hide', 'Keep secret'), opt('hover', 'Blur until hover'), opt('show', 'Always show')]}
				selectedOption={s.hidden}
				onChange={(o: any) => update({ ...s, hidden: o.data })}
			/>
		</Field>
		<Field label="Clicking an achievement" childrenLayout="below">
			<Dropdown
				rgOptions={[opt('steamGuides', 'Search Steam guides'), opt('youtube', 'Search YouTube'), opt('google', 'Search Google'), opt('none', 'Nothing')]}
				selectedOption={s.click}
				onChange={(o: any) => update({ ...s, click: o.data })}
			/>
		</Field>
		<Field label="Guide links" description='Shown in the "Guide links" part of the card.' childrenLayout="below">
			<div>
				{LINKS.map((l) => (
					<div key={l.id} style={row}>
						<Toggle value={s.links[l.id]} onChange={(v) => update({ ...s, links: { ...s.links, [l.id]: v } })} />
						<span style={{ flex: 1, opacity: s.links[l.id] ? 1 : 0.5 }}>{l.label}</span>
					</div>
				))}
			</div>
		</Field>
		<Field label="Open links in" childrenLayout="below">
			<Dropdown
				rgOptions={[opt('steam', 'Steam browser'), opt('browser', 'My web browser')]}
				selectedOption={s.openIn}
				onChange={(o: any) => update({ ...s, openIn: o.data })}
			/>
		</Field>
		<Field label="Colour rare achievements" description="Under 5% of players: gold. Under 15%: highlight colour." childrenLayout="inline">
			<Toggle value={s.rarityColors} onChange={(v) => update({ ...s, rarityColors: v })} />
		</Field>
		<Field label="Points" description={`Shown on the card and in All games. ${POINTS_HELP}`} childrenLayout="inline">
			<Toggle value={s.points} onChange={(v) => update({ ...s, points: v })} />
		</Field>
		<Field
			label="Order inside a base game or DLC group"
			description={'"Base game and DLC" shows each DLC with its own progress (when Steam groups the game\'s achievements). Click a group to open it. You can also click the order at the top of that part.'}
			childrenLayout="below"
		>
			<Dropdown rgOptions={GROUP_SORTS.map(([id, l]) => opt(id, l))} selectedOption={s.groupSort} onChange={(o: any) => update({ ...s, groupSort: o.data })} />
		</Field>
		<Field label="Settings on this tab" description="Put them back to how they came." childrenLayout="below">
			<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULT_SETTINGS, theme: s.theme })}>
				Reset this tab
			</ConfirmButton>
		</Field>
		<div style={note}>Everything comes from your Steam client (the same data as Steam's own Achievements page). Achievement Helper makes no web requests of its own.</div>
	</div>
);

const AllGamesSettings = () => (
	<div>
		<Field
			label="All games"
			description="Your games with achievements: how far you are, how many are left, your perfect games. Filter by Almost done, In progress, Not started or Perfect."
			childrenLayout="below"
		>
			<DialogButton style={{ width: 'auto' }} onClick={() => openAllGames()}>
				Open All games
			</DialogButton>
		</Field>
		<div style={note}>
			Also opens from "All games" at the top of the card on any game page. The window appears in the main Steam window; close this settings window to see it. The first time, Steam is asked for the games it hasn't loaded yet in a few batches (the same request the Library makes), and the result is remembered for next time.
		</div>
	</div>
);

type Tab = 'card' | 'all' | 'look';
const TABS: [Tab, string][] = [
	['card', 'Card'],
	['all', 'All games'],
	['look', 'Colours & look'],
];

const SettingsPage = () => {
	const [s, setS] = useState<Settings>();
	const [tab, setTab] = useState<Tab>('card');
	const [msg, setMsg] = useState('');
	// true while this page's own change is being announced (saveSettings tells every listener at once)
	const saving = useRef(false);

	useEffect(() => {
		loadSettings().then(setS);
		// settings read again from disk (after a failed first read) replace what the page shows
		const off = onSettings((n) => {
			// not the change this page just made (the file was read after all): its "saved" line no longer applies
			if (!saving.current) setMsg('');
			setS(n);
		});
		return () => {
			off();
		};
	}, []);

	const update = (n: Settings) => {
		const v = normalizeSettings(n);
		setS(v);
		saving.current = true;
		try {
			saveSettings(v);
		} finally {
			saving.current = false;
		}
		setMsg(settingsUnread() ? 'Your saved settings could not be opened yet, so this change was not saved. Try again in a moment.' : 'Saved. Game pages update within a second.');
	};

	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	return (
		<div>
			{/* equal-width tabs in one row: the settings panel is narrow */}
			<Tabs tabs={TABS} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{tab === 'card' && <CardSettings s={s} update={update} />}
			{tab === 'all' && <AllGamesSettings />}
			{tab === 'look' && <AppearanceSettings s={s} update={update} />}
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	startCard().catch(() => {});
}
