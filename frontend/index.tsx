// Vaporkit: Steam tools (store, library and account features) in one Millennium plugin.
// Only this small file runs at Steam start. Each feature's code is loaded the first time it is needed,
// and only when it is on: a feature that is off costs nothing but a few bytes on disk.
import { definePlugin } from 'millennium';
import { useEffect, useState } from 'react';
import { boot, isOn, isReady, onChange, pageFlags, setFeature, suiteSettings } from './suite/state';
import { startHeader, stopHeader } from './suite/header';
import { mainWindowDoc, onPulse } from './suite/pulse';
import { adopt, setLanguage, watchDoc } from './suite/i18n';
import { startWebPages } from './suite/webpages';
import { startUpdates } from './suite/update';
import { startWelcome } from './suite/welcome';
import { startProblems } from './suite/problems';
import { FEATS, iconSvg } from './suite/registry';
import { usePrice } from '../features/price/frontend/store';
import { sendPictureKey } from '../features/price/frontend/bridge';

// Store pages call these (MILLENNIUM_API.ffi(..., 'frontend:<name>')).
export { sphStart, sphTake } from '../features/price/frontend/bridge';
/** Which store-page parts may run, answered from memory at once ('' until the suite has started). */
export function slPage(): string {
	return pageFlags();
}

const openWindow = (page?: string) => import('./suite/window').then((m) => m.openSuite((page as any) ?? 'home'));

/** Show or hide the button(s) at the top of Steam to match the settings. */
function syncHeader() {
	if (suiteSettings()?.header === false) stopHeader();
	else startHeader(() => openWindow(), () => !!suiteSettings()?.millButtons);
}

let names: Set<string> | undefined;
let namesAt = 0;
/** Is this text the name of one of your games? Those are never translated. */
function isGameName(s: string): boolean {
	if (!names || Date.now() - namesAt > 600000) {
		namesAt = Date.now();
		try {
			names = new Set(((window as any).appStore?.allApps ?? []).map((a: any) => a.display_name));
		} catch {
			names = new Set();
		}
	}
	if (!names.size) names = undefined; // Steam's list is not there yet: ask again
	return !!names?.has(s);
}

function syncLang() {
	setLanguage(suiteSettings()?.lang ?? 'en', isGameName)
		.then(() => watchDoc(mainWindowDoc()))
		.catch((e) => console.error('[Vaporkit] language failed', e));
}

/** The small panel in Millennium's plugin list: a button for the full settings window plus quick switches. */
const Panel = () => {
	const [, tick] = useState(0);
	useEffect(() => onChange(() => tick((n) => n + 1)), []);
	usePrice();
	const box: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, marginTop: 14 };
	const item: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 6, background: 'rgba(255,255,255,.04)', cursor: 'pointer' };
	return (
		<div ref={(el) => adopt(el)}>
			<div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
				<button
					onClick={() => openWindow()}
					style={{ all: 'unset', cursor: 'pointer', padding: '10px 18px', borderRadius: 6, background: 'var(--sph-accent, #1a9fff)', color: 'var(--sph-accent-ink, #fff)', fontWeight: 600, fontSize: 14 }}
				>
					Open Vaporkit settings
				</button>
				<span style={{ opacity: 0.65, fontSize: 12 }}>The full settings window, with a page for every feature.</span>
			</div>
			{!isReady() ? (
				<div style={{ opacity: 0.6, marginTop: 14 }}>Starting…</div>
			) : (
				<div style={box}>
					{FEATS.map((f) => {
						const on = isOn(f.key);
						return (
							<div key={f.key} style={{ ...item, opacity: on ? 1 : 0.6 }} onClick={() => openWindow(f.key)} title={`${f.name}: open its settings`}>
								<span style={{ display: 'inline-flex', color: on ? 'var(--sph-accent, #1a9fff)' : 'inherit' }} dangerouslySetInnerHTML={{ __html: iconSvg(f.icon, 16) }} />
								<span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
								<input
									type="checkbox"
									checked={on}
									aria-label={`${f.name} on or off`}
									onClick={(e) => e.stopPropagation()}
									onChange={(e) => setFeature(f.key, e.target.checked)}
									style={{ cursor: 'pointer', accentColor: 'var(--sph-accent, #1a9fff)', width: 16, height: 16 }}
								/>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
};

const Icon = () => (
	<span
		style={{ display: 'inline-flex' }}
		dangerouslySetInnerHTML={{
			__html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
		}}
	/>
);

export default definePlugin(() => {
	try {
		startWebPages();
	} catch (e) {
		console.error('[Vaporkit] store pages', e);
	}
	void sendPictureKey();
	boot()
		.then(() => {
			// keeps the shared fixes for Steam's own windows (cover pop-up slideshow, tooltips) on even when
			// the header buttons and every library feature are off
			onPulse(() => {});
			syncLang();
			onChange(syncLang);
			syncHeader();
			onChange(syncHeader);
			startUpdates(() => openWindow('general'));
			startWelcome(() => openWindow());
			startProblems(() => openWindow());
		})
		.catch((e) => console.error('[Vaporkit] start failed', e));
	return {
		title: 'Vaporkit',
		icon: <Icon />,
		content: <Panel />,
	};
});
