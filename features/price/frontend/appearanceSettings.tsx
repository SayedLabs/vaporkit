import { ColorRow, ConfirmButton, DialogButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { useState } from 'react';
import { Settings } from '../shared/settings';
import { DEFAULT_LOOK, FILLS, Look, normalizeLook, PRESETS, RADII, resolveLook, themeCss, vars, WEB_WINDOWS, WindowId, WINDOWS } from '../shared/theme';

// "Colours & look": one look for every window of the plugin, or a separate one per window.

const opt = (data: any, label: string) => ({ data, label });
const SWATCHES = ['#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];

// web: the window being edited is drawn on store pages, where "Steam (matches Steam)" means the store's navy
const LookEditor = ({ look, set, web }: { look: Look; set: (l: Look) => void; web: boolean }) => {
	// the colours as they are really shown; a custom look started from "Steam" starts from these
	const shown = resolveLook(look, web);
	const custom = (n: Partial<Look>) => set(normalizeLook({ ...shown, ...n, preset: 'custom' }));
	return (
		<div>
			<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
				<Dropdown
					rgOptions={PRESETS.map((p) => opt(p.id, p.label))}
					selectedOption={look.preset}
					onChange={(o: any) => set(normalizeLook({ ...(o.data === 'custom' ? shown : look), preset: o.data }))}
				/>
			</Field>
			<ColorRow label="Highlight colour (links, buttons, chart)" value={shown.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
			<ColorRow label="Background" value={shown.bg} quick={DARKS} onChange={(v) => custom({ bg: v })} />
			<ColorRow label="Second background (for the gradient)" value={shown.bg2} quick={[]} onChange={(v) => custom({ bg2: v })} />
			<ColorRow label="Text" value={shown.text} quick={[]} onChange={(v) => custom({ text: v })} />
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
		data-sph-preview=""
		style={{ background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)', color: 'var(--sph-text)', padding: '12px 14px', margin: '4px 0 10px', fontSize: 13 }}
	>
		<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
			<span style={{ color: 'var(--sph-strong)', textTransform: 'uppercase', letterSpacing: 0.3, fontSize: 14 }}>Preview</span>
			<span style={{ background: 'var(--sph-deal-bg)', color: 'var(--sph-deal)', padding: '2px 8px', borderRadius: 2, fontSize: 11, fontWeight: 'bold' }}>LOWEST EVER</span>
			<span style={{ marginInlineStart: 'auto', color: 'var(--sph-accent)', fontSize: 12 }}>A link ↗</span>
		</div>
		<div style={{ display: 'flex', gap: 8 }}>
			{[
				['Current price', '$29.99', '-50%'],
				['Metacritic', '94', ''],
				['Main story', '60h', ''],
			].map(([k, v, cut]) => (
				<div key={k} style={{ flex: 1, background: 'var(--sph-tile)', borderRadius: 'var(--sph-radius-sm)', padding: '8px 10px' }}>
					<div style={{ color: 'var(--sph-muted)', fontSize: 11, textTransform: 'uppercase' }}>{k}</div>
					<div style={{ color: 'var(--sph-strong)', fontSize: 17 }}>
						{k === 'Metacritic' && <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--sph-good)', marginInlineEnd: 6 }} />}
						{v}
						{cut && <span style={{ color: 'var(--sph-deal)', fontSize: 13, marginInlineStart: 4 }}>{cut}</span>}
					</div>
				</div>
			))}
		</div>
		<div style={{ display: 'flex', gap: 6, marginTop: 10, alignItems: 'center' }}>
			<span style={{ background: 'var(--sph-accent)', color: 'var(--sph-accent-ink)', padding: '3px 10px', borderRadius: 'var(--sph-radius-sm)', fontSize: 12 }}>Selected</span>
			<span style={{ background: 'var(--sph-accent-soft)', color: 'var(--sph-accent)', padding: '3px 10px', borderRadius: 'var(--sph-radius-sm)', fontSize: 12 }}>Button</span>
			<span style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--sph-fill)', overflow: 'hidden' }}>
				<i style={{ display: 'block', width: '62%', height: '100%', background: 'var(--sph-time1)' }} />
			</span>
			<span style={{ color: 'var(--sph-faint)', fontSize: 11 }}>small note</span>
		</div>
	</div>
);

export const AppearanceSettings = ({ s, update }: { s: Settings; update: (n: Settings) => void }) => {
	const t = s.theme;
	const [win, setWin] = useState<WindowId>('price');
	const setTheme = (n: Partial<Settings['theme']>) => update({ ...s, theme: { ...t, ...n } });
	const look = t.same ? t.all : t.win[win];
	const setLook = (l: Look) => (t.same ? setTheme({ all: l }) : setTheme({ win: { ...t.win, [win]: l } }));
	// the window shown in the preview, and whether it lives on store pages: this page runs inside the Steam client,
	// where "Steam (matches Steam)" would otherwise always show the Library's greys
	const shownWin: WindowId = t.same ? 'price' : win;
	const web = WEB_WINDOWS.includes(shownWin);
	return (
		<div>
			{/* the preview gets the colours of the place its window is drawn in (still zero specificity, so a Steam theme wins) */}
			<style>{`${themeCss(t)}:where(.sph-ui[data-sph-preview]){${vars(look, web)}}`}</style>
			<Field
				label="Same look for every window"
				description="On: the price box, ratings cards, stats page and alerts all share one look. Off: set each one separately."
				childrenLayout="inline"
			>
				<Toggle
					value={t.same}
					onChange={(v) => {
						// when splitting for the first time, start every window from the shared look
						// (only then: looks already set up per window are kept when the switch is turned on and off again)
						const untouched = WINDOWS.every(([id]) => (Object.keys(DEFAULT_LOOK) as (keyof Look)[]).every((k) => t.win[id]?.[k] === DEFAULT_LOOK[k]));
						if (!v && untouched) {
							const w = { ...t.win };
							for (const [id] of WINDOWS) w[id] = { ...t.all };
							setTheme({ same: false, win: w });
						} else setTheme({ same: v });
					}}
				/>
			</Field>
			{!t.same && (
				<Field label="Window to edit" childrenLayout="below">
					<Dropdown rgOptions={WINDOWS.map(([id, label]) => opt(id, label))} selectedOption={win} onChange={(o: any) => setWin(o.data)} />
				</Field>
			)}
			<Preview win={shownWin} />
			{look.preset === 'stock' && (
				<div style={{ opacity: 0.6, fontSize: 12, margin: '-4px 0 10px', lineHeight: 1.5 }}>
					{t.same
						? 'Shown as on store pages. In the Library, "Steam (matches Steam)" uses the Library\'s greys instead.'
						: web
							? 'Shown as on store pages (the store\'s navy).'
							: 'Shown as in the Steam window (the Library\'s greys).'}
				</div>
			)}
			<LookEditor look={look} set={setLook} web={web} />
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
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10, lineHeight: 1.5 }}>
				Store pages: reopen the page to see a change. Library: applies within a few seconds.
			</div>
		</div>
	);
};
