// A new user has every feature off, so nothing in Steam looks different. One note says where to choose, in every
// Steam session until Vaporkit's window was opened or a feature was turned on.
import { FEATS } from './registry';
import { notice, Notice } from './notice';
import { onPulse, onWebPage, mainWindowDoc } from './pulse';
import { isOn, onChange, suiteSettings, welcomed } from './state';

export function startWelcome(open: () => void) {
	let shown: Notice | undefined;
	let stop: (() => void) | undefined;
	const sync = () => {
		if (suiteSettings()?.welcome && FEATS.some((f) => isOn(f.key))) void welcomed();
		if (!suiteSettings()?.welcome) {
			shown?.close();
			shown = undefined;
			stop?.();
			stop = undefined;
			return;
		}
		// (the first setup can come later than the start, when the check for older plugins had to be tried again)
		if (shown || stop) return;
		stop = onPulse(() => {
			const doc = mainWindowDoc();
			if (shown || !doc?.body || doc.visibilityState !== 'visible' || onWebPage() || doc.getElementById('sls-back')) return;
			shown = notice(doc, 'Vaporkit is ready. Choose the features you want.', { id: 'sls-welcome', ms: 60000, action: { label: 'Choose features', run: open } });
			stop?.();
			stop = undefined;
		});
	};
	onChange(sync);
	sync();
}
