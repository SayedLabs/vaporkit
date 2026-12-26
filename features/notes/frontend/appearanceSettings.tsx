import { ColorRow, ConfirmButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { Settings } from '../shared/settings';
import { effectiveTheme, hasSph } from './store';
import { DEFAULT_LOOK, FILLS, Look, normalizeLook, PRESETS, RADII, themeCss } from '../shared/theme';

// "Colours & look": same controls and colour sets as the other Vaporkit features.

const opt = (data: any, label: string) => ({ data, label });
// stock Steam Library colours first, then the older Steam-blue set
const SWATCHES = ['#1a9fff', '#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#23262e', '#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];


/** A small copy of the real panel, drawn with the same variables. */
const Preview = ({ tabs }: { tabs: string[] }) => (
	<div className="sph-ui" data-sph-win="notes" style={{ margin: '4px 0 10px', fontFamily: '"Motiva Sans",Arial,sans-serif' }}>
		<div style={{ fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: 'var(--sph-muted)', paddingBottom: 8, borderBottom: '1px solid var(--sph-line)', marginBottom: 10 }}>Notes</div>
		<div style={{ background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)', padding: 10 }}>
			<div style={{ display: tabs.length > 1 ? 'grid' : 'none', gridTemplateColumns: `repeat(${tabs.length},1fr)`, gap: 4, padding: 3, background: 'var(--sph-tile)', borderRadius: 'var(--sph-radius-sm)', marginBottom: 8 }}>
				{tabs.map((t, i) => (
					<span
						key={t}
						style={{
							textAlign: 'center',
							fontSize: tabs.length > 3 ? 11.5 : 12,
							whiteSpace: 'nowrap',
							overflow: 'hidden',
							lineHeight: '26px',
							borderRadius: 'var(--sph-radius-sm)',
							background: i === 0 ? 'var(--sph-accent)' : 'transparent',
							color: i === 0 ? 'var(--sph-accent-ink)' : 'var(--sph-muted)',
						}}
					>
						{t}
					</span>
				))}
			</div>
			<div style={{ border: '1px solid var(--sph-line)', borderRadius: 'var(--sph-radius-sm)', background: 'var(--sph-tile)', color: 'var(--sph-strong)', fontSize: 13, lineHeight: 1.5, padding: '8px 10px' }}>
				Chapter 3, after the bridge. Next: find the blue key.
			</div>
			<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, fontSize: 11, color: 'var(--sph-faint)' }}>
				<span>Saved</span>
				<span style={{ background: 'var(--sph-accent-soft)', color: 'var(--sph-accent)', borderRadius: 'var(--sph-radius-sm)', padding: '4px 12px' }}>Copy</span>
			</div>
		</div>
	</div>
);

export const AppearanceSettings = ({ s, set }: { s: Settings; set: (n: Settings) => void }) => {
	const look = s.theme.all;
	// picking colours here means "use these", not Steam Price History's
	const setLook = (l: Look) => set({ ...s, matchSph: false, theme: { ...s.theme, same: true, all: l } });
	const custom = (n: Partial<Look>) => setLook(normalizeLook({ ...look, ...n, preset: 'custom' }));
	return (
		<div>
			<style>{themeCss(effectiveTheme(s))}</style>
			<Preview tabs={s.tabs.filter((t) => t.on).map((t) => t.label)} />
			{hasSph() && (
				<Field label="Same colours as the rest of Vaporkit" description="Uses the look from Vaporkit → Colours & look, so everything matches. Turn off to pick colours here." childrenLayout="inline">
					<Toggle value={s.matchSph} onChange={(v) => set({ ...s, matchSph: v })} />
				</Field>
			)}
			{!(hasSph() && s.matchSph) && (
				<div>
			<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
				<Dropdown rgOptions={PRESETS.map((p) => opt(p.id, p.label))} selectedOption={look.preset} onChange={(o: any) => setLook(normalizeLook({ ...look, preset: o.data }))} />
			</Field>
			<ColorRow label="Highlight colour (tabs, buttons)" value={look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
			<ColorRow label="Background" value={look.bg} quick={DARKS} onChange={(v) => custom({ bg: v })} />
			<ColorRow label="Second background (for the gradient)" value={look.bg2} quick={[]} onChange={(v) => custom({ bg2: v })} />
			<ColorRow label="Text" value={look.text} quick={[]} onChange={(v) => custom({ text: v })} />
			<Field label="Background style" childrenLayout="below">
				<Dropdown rgOptions={FILLS.map(([id, label]) => opt(id, label))} selectedOption={look.fill} onChange={(o: any) => setLook({ ...look, fill: o.data })} />
			</Field>
			<Field label="Corners" childrenLayout="below">
				<Dropdown rgOptions={RADII.map(([id, label]) => opt(id, label))} selectedOption={RADII.some(([r]) => r === look.radius) ? look.radius : 3} onChange={(o: any) => setLook({ ...look, radius: o.data })} />
			</Field>
			<Field label="Coloured outline" childrenLayout="inline">
				<Toggle value={look.border} onChange={(v) => setLook({ ...look, border: v })} />
			</Field>
				<Field label="Maintenance" description="Put these colours back to how they came." childrenLayout="below"><ConfirmButton style={{ width: 'auto' }} onClick={() => setLook({ ...DEFAULT_LOOK })}>
					Reset this look
				</ConfirmButton></Field>
				</div>
			)}
		</div>
	);
};
