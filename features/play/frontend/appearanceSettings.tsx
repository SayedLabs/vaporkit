import { effectiveLook } from '../../../frontend/suite/look';
import { ColorRow, ConfirmButton, DialogButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useRef, useState } from 'react';
import { Settings } from '../shared/settings';
import { DEFAULT_LOOK, applyTheme, FILLS, Look, normalizeLook, PRESETS, RADII, WindowId, WINDOWS } from '../shared/theme';

// "Colours & look": same editor and colour sets as the other Vaporkit features.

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
			<ColorRow label="Highlight colour (links, buttons, chart)" value={look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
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

const Preview = ({ win, follow }: { win: WindowId; follow: boolean }) => (
	<div
		className="sph-ui"
		data-pti=""
		data-sph-win={win}
		{...(follow ? {} : { 'data-sph-own': '' })}
		style={{ background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)', color: 'var(--sph-text)', padding: '12px 14px', margin: '4px 0 10px', fontSize: 13 }}
	>
		<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
			<span style={{ color: 'var(--sph-strong)', fontSize: 13, fontWeight: 600 }}>Your playtime</span>
			<span style={{ marginInlineStart: 'auto', color: 'var(--sph-accent)', fontSize: 12 }}>Insights</span>
		</div>
		<div style={{ display: 'flex', gap: 8 }}>
			{[
				['This week', '6h 40m'],
				['Total', '212h'],
				['Per hour', '$0.28'],
			].map(([k, v]) => (
				<div key={k} style={{ flex: 1, background: 'var(--sph-fill)', borderRadius: 'var(--sph-radius-sm)', padding: '8px 10px', textAlign: 'center' }}>
					<div style={{ color: 'var(--sph-strong)', fontSize: 17, fontWeight: 600 }}>{v}</div>
					<div style={{ color: 'var(--sph-muted)', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 3 }}>{k}</div>
				</div>
			))}
		</div>
		<div style={{ display: 'flex', gap: 6, marginTop: 10, alignItems: 'center' }}>
			<span style={{ background: 'var(--sph-accent)', color: 'var(--sph-accent-ink)', padding: '3px 10px', borderRadius: 'var(--sph-radius-sm)', fontSize: 12 }}>Week</span>
			<span style={{ background: 'var(--sph-fill)', color: 'var(--sph-muted)', padding: '3px 10px', borderRadius: 'var(--sph-radius-sm)', fontSize: 12 }}>Month</span>
			<span style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--sph-fill)', overflow: 'hidden' }}>
				<i style={{ display: 'block', width: '62%', height: '100%', background: 'var(--sph-accent)' }} />
			</span>
			<span style={{ color: 'var(--sph-good)', fontSize: 11 }}>▲ 12%</span>
		</div>
	</div>
);

export const AppearanceSettings = ({ s, update }: { s: Settings; update: (n: Settings) => void }) => {
	const t = s.theme;
	const [win, setWin] = useState<WindowId>('insights');
	const setTheme = (n: Partial<Settings['theme']>) => update({ ...s, theme: { ...t, ...n } });
	const look = t.same ? t.all : t.win[win];
	const setLook = (l: Look) => (t.same ? setTheme({ all: l }) : setTheme({ win: { ...t.win, [win]: l } }));
	// the preview's colours: same style tag as the real windows, first in <head> of the settings window
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const d = box.current?.ownerDocument;
		if (d) applyTheme(d, effectiveLook(t));
	}, [t]);
	return (
		<div ref={box}>
			<Field
				label="Let my Steam theme recolour this"
				description="On: a Steam theme can change these colours. Off: always the colours chosen here."
				childrenLayout="inline"
			>
				<Toggle value={t.follow} onChange={(v) => setTheme({ follow: v })} />
			</Field>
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
				description="On: the Insights window and the library card share one look. Off: set each one separately."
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
				<Preview win={t.same ? 'insights' : win} follow={t.follow} />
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
				Changes apply right away. The colour sets are the same across Vaporkit, so you can give everything one look.
			</div>
		</div>
	);
};
