import { effectiveLook } from '../../../frontend/suite/look';
import { ColorRow, ConfirmButton, DialogButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { useState } from 'react';
import { Settings } from '../shared/settings';
import { DEFAULT_LOOK, FILLS, Look, normalizeLook, PRESETS, RADII, themeCss, WindowId, WINDOWS } from '../shared/theme';

// "Colours & look": one look for every window of the plugin, or a separate one per window.

const opt = (data: any, label: string) => ({ data, label });
// stock Steam Library colours first, then the older Steam-blue set
const SWATCHES = ['#1a9fff', '#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#23262e', '#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];

const LookEditor = ({ look, set }: { look: Look; set: (l: Look) => void }) => {
	const custom = (n: Partial<Look>) => set(normalizeLook({ ...look, ...n, preset: 'custom' }));
	return (
		<div>
			<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
				<Dropdown
					rgOptions={PRESETS.map((p) => opt(p.id, p.label))}
					selectedOption={look.preset}
					onChange={(o: any) => set(normalizeLook({ ...look, preset: o.data }))}
				/>
			</Field>
			<ColorRow label="Highlight colour (links, buttons, progress bars)" value={look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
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

const Preview = ({ win }: { win: WindowId }) => (
	<div
		className="sph-ui"
		data-sph-win={win}
		style={{ background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)', color: 'var(--sph-text)', padding: '12px 14px', margin: '4px 0 10px', fontSize: 13 }}
	>
		<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
			<span style={{ color: 'var(--sph-strong)', fontSize: 13, fontWeight: 600 }}>Achievement helper</span>
			<span style={{ marginInlineStart: 'auto', color: 'var(--sph-accent)', fontSize: 12 }}>All games</span>
		</div>
		<div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
			{[
				['23/50', 'Unlocked'],
				['46%', 'Complete'],
				['27', 'Left'],
			].map(([v, k]) => (
				<div key={k} style={{ background: 'var(--sph-fill)', borderRadius: 'var(--sph-radius-sm)', padding: '8px 6px', textAlign: 'center' }}>
					<div style={{ color: 'var(--sph-strong)', fontSize: 17, fontWeight: 'bold' }}>{v}</div>
					<div style={{ color: 'var(--sph-muted)', fontSize: 10, textTransform: 'uppercase', marginTop: 3 }}>{k}</div>
				</div>
			))}
		</div>
		<div style={{ height: 6, borderRadius: 3, background: 'var(--sph-fill)', overflow: 'hidden', marginTop: 8 }}>
			<i style={{ display: 'block', width: '46%', height: '100%', background: 'var(--sph-accent)' }} />
		</div>
		<div style={{ display: 'grid', gridTemplateColumns: '34px 1fr auto', gap: 10, alignItems: 'center', marginTop: 10, padding: '5px 6px', borderRadius: 'var(--sph-radius-sm)', background: 'var(--sph-fill)' }}>
			<span style={{ width: 34, height: 34, borderRadius: 'var(--sph-radius-sm)', background: 'var(--sph-tile)' }} />
			<div>
				<div style={{ color: 'var(--sph-strong)', fontSize: 12 }}>Master of the Arena</div>
				<div style={{ color: 'var(--sph-muted)', fontSize: 11 }}>Win 100 matches</div>
			</div>
			<div style={{ textAlign: 'right' }}>
				<div style={{ color: 'var(--sph-mid)', fontWeight: 'bold' }}>2.4%</div>
				<div style={{ color: 'var(--sph-faint)', fontSize: 9, textTransform: 'uppercase' }}>Ultra rare</div>
			</div>
		</div>
		<div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6, marginTop: 10 }}>
			{['Steam guides', 'SteamHunters', 'YouTube'].map((l) => (
				<span key={l} style={{ background: 'var(--sph-fill)', boxShadow: 'inset 0 0 0 1px var(--sph-line)', color: 'var(--sph-strong)', padding: '6px 0', borderRadius: 'var(--sph-radius-sm)', fontSize: 12, textAlign: 'center' }}>
					{l}
				</span>
			))}
		</div>
	</div>
);

export const AppearanceSettings = ({ s, update }: { s: Settings; update: (n: Settings) => void }) => {
	const t = s.theme;
	const [win, setWin] = useState<WindowId>('achcard');
	const setTheme = (n: Partial<Settings['theme']>) => update({ ...s, theme: { ...t, ...n } });
	const look = t.same ? t.all : t.win[win];
	const setLook = (l: Look) => (t.same ? setTheme({ all: l }) : setTheme({ win: { ...t.win, [win]: l } }));
	return (
		<div>
			<style>{themeCss(effectiveLook(t))}</style>
			<Field
				label="Same colours as the rest of Vaporkit"
				description="Uses the look from Vaporkit → Colours & look, so everything matches. Turn off to pick colours here."
				childrenLayout="inline"
			>
				<Toggle value={t.suite} onChange={(v) => setTheme({ suite: v })} />
			</Field>
			{!t.suite && (
				<>
			<Field
				label="Same look for every window"
				description="On: the game page card and the All games window share one look. Off: set each one separately."
				childrenLayout="inline"
			>
				<Toggle
					value={t.same}
					onChange={(v) => {
						// when splitting for the first time, start every window from the shared look
						if (!v) {
							const w = { ...t.win };
							for (const [id] of WINDOWS) w[id] = { ...t.all };
							setTheme({ same: false, win: w });
						} else setTheme({ same: true });
					}}
				/>
			</Field>
			{!t.same && (
				<Field label="Window to edit" childrenLayout="below">
					<Dropdown rgOptions={WINDOWS.map(([id, label]) => opt(id, label))} selectedOption={win} onChange={(o: any) => setWin(o.data)} />
				</Field>
			)}
				</>
			)}
			<Field label="Preview" childrenLayout="below">
				<Preview win={t.same ? 'achcard' : win} />
			</Field>
			{!t.suite && (
				<>
			<LookEditor look={look} set={setLook} />
			<Field label="Maintenance" description="Put these colours back to how they came." childrenLayout="below"><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
				<ConfirmButton style={{ width: 'auto' }} onClick={() => setLook({ ...DEFAULT_LOOK })}>
					Reset this look
				</ConfirmButton>
				{!t.same && (
					<DialogButton
						style={{ width: 'auto' }}
						onClick={() => {
							const w = { ...t.win };
							for (const [id] of WINDOWS) w[id] = { ...look };
							setTheme({ win: w });
						}}
					>
						Copy this look to all windows
					</DialogButton>
				)}
			</div></Field>
				</>
			)}
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10, lineHeight: 1.5 }}>
				Same colour sets as the rest of Vaporkit, so everything can match. Changes show within a second.
			</div>
		</div>
	);
};
