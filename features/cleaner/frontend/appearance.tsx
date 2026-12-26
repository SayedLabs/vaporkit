import { ColorRow, ConfirmButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { Settings } from '../shared/settings';
import { DEFAULT_LOOK, FILLS, Look, normalizeLook, PRESETS, RADII, Theme } from '../shared/theme';

// "Colours & look": same controls and colour sets as the rest of Vaporkit.

const opt = (data: any, label: string) => ({ data, label });
const SWATCHES = ['#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];

const LookEditor = ({ look, set }: { look: Look; set: (l: Look) => void }) => {
	const custom = (n: Partial<Look>) => set(normalizeLook({ ...look, ...n, preset: 'custom' }));
	return (
		<div>
			<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
				<Dropdown rgOptions={PRESETS.map((p) => opt(p.id, p.label))} selectedOption={look.preset} onChange={(o: any) => set(normalizeLook({ ...look, preset: o.data }))} />
			</Field>
			<ColorRow label="Highlight colour (buttons, bars, links)" value={look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
			<ColorRow label="Background" value={look.bg} quick={DARKS} onChange={(v) => custom({ bg: v })} />
			<ColorRow label="Second background (for the gradient)" value={look.bg2} quick={[]} onChange={(v) => custom({ bg2: v })} />
			<ColorRow label="Text" value={look.text} quick={[]} onChange={(v) => custom({ text: v })} />
			<Field label="Background style" childrenLayout="below">
				<Dropdown rgOptions={FILLS.map(([id, label]) => opt(id, label))} selectedOption={look.fill} onChange={(o: any) => set({ ...look, fill: o.data })} />
			</Field>
			<Field label="Corners" childrenLayout="below">
				<Dropdown
					rgOptions={RADII.map(([id, label]) => opt(id, label))}
					selectedOption={RADII.some(([r]) => r === look.radius) ? look.radius : 3}
					onChange={(o: any) => set({ ...look, radius: o.data })}
				/>
			</Field>
			<Field label="Coloured outline" childrenLayout="inline">
				<Toggle value={look.border} onChange={(v) => set({ ...look, border: v })} />
			</Field>
		</div>
	);
};

/** A small copy of the real panel, drawn with the same variables. */
const Preview = () => (
	<div className="sph-ui slc" data-sph-win="cleaner" style={{ margin: '4px 0 10px' }}>
		<div className="slc-tiles">
			{[
				['Installed', '1.20 TB', '42 games'],
				['Can free', '486 GB', '9 games match'],
				['Free space', '312 GB', 'on 2 drives'],
			].map(([k, v, n]) => (
				<div key={k} className="slc-tile">
					<div className="slc-k">{k}</div>
					<div className="slc-v">{v}</div>
					<div className="slc-n">{n}</div>
				</div>
			))}
		</div>
		<div className="slc-box">
			<div className="slc-row" style={{ cursor: 'default' }}>
				<span className="slc-check on">✓</span>
				<div className="slc-name">
					<span className="slc-link">A big game</span>
					<span>Played 1.5 years ago · 32 h played</span>
				</div>
				<span className="slc-size">86.4 GB</span>
				<span className="slc-btns">
					<span className="slc-btn">Keep</span>
					<span className="slc-btn slc-danger">Uninstall</span>
				</span>
			</div>
		</div>
	</div>
);

export const AppearanceSettings = ({ s, update, shared, checking }: { s: Settings; update: (n: Settings) => void; shared?: Theme; checking?: boolean }) => {
	const look = s.theme.all;
	const setLook = (l: Look) => update({ ...s, theme: { ...s.theme, same: true, all: l } });
	const following = s.lookShared && !!shared;
	return (
		<div>
			<Field
				label="Same colours as the rest of Vaporkit"
				description={
					checking
						? 'Checking the Vaporkit colours…'
						: 'Uses the look from Vaporkit → Colours & look, so everything matches. Turn off to pick colours here.'
				}
				childrenLayout="inline"
			>
				<Toggle value={following} disabled={!shared} onChange={(v) => update({ ...s, lookShared: v })} />
			</Field>
			<Field label="Preview" childrenLayout="below">
				<Preview />
			</Field>
			{!following && (
				<>
					<LookEditor look={look} set={setLook} />
					<Field label="Maintenance" description="Put these colours back to how they came." childrenLayout="below"><div style={{ display: 'flex', gap: 8 }}>
						<ConfirmButton style={{ width: 'auto' }} onClick={() => setLook({ ...DEFAULT_LOOK })}>
							Reset this look
						</ConfirmButton>
					</div></Field>
				</>
			)}
		</div>
	);
};
