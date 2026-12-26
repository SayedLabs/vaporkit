// "Restart Steam" in the Steam menu asks first. The question has its own window, so it is also seen over a store page.
import { ConfirmModal, showModal } from 'millennium';
import { rtlText, tr } from '../../../frontend/suite/i18n';
import { notice } from '../../../frontend/suite/notice';
import { mainWindowDoc } from '../../../frontend/suite/pulse';
import { restartSteam, runningGame } from '../../../frontend/suite/restart';

let open: { close?: () => void } | undefined;

// Steam's question window is always left to right
const line = (t: string) => (rtlText() ? <div dir="rtl">{t}</div> : t);
const mark = (t: string) => (rtlText() ? `\u2067${t}\u2069` : t);
const Ask = ({ game, end }: { game?: string; end: (go: boolean) => void }) => (
	<ConfirmModal
		// (Steam keeps room for a close button at the right of the title: in Arabic that is where it starts)
		strTitle={rtlText() ? <div dir="rtl" style={{ marginRight: -26 }}>{tr('Restart Steam?')}</div> : 'Restart Steam?'}
		strDescription={line(game ? tr(`${game} is running and will be closed. Save your game first.`) : tr('Steam closes and opens again by itself.'))}
		strOKButtonText={mark(tr('Restart Steam'))}
		strCancelButtonText={mark(tr('Cancel'))}
		onOK={() => end(true)}
		onCancel={() => end(false)}
		closeModal={() => end(false)}
	/>
);

export function askRestart(): void {
	// Pressed again while it is still open: that one comes to the front. A new one would not show, because
	// Steam names the window by its title and the old one is still closing.
	if (open) {
		const w = (window as any).g_PopupManager?.GetExistingPopup?.(tr('Restart Steam'))?.m_popup;
		if (w && !w.closed) {
			w.SteamClient?.Window?.BringToFront?.();
			return;
		}
		open.close?.();
	}
	const me: NonNullable<typeof open> = {};
	open = me;
	let over = false;
	const end = (go: boolean): void => {
		if (over) return;
		over = true;
		if (open === me) open = undefined;
		me.close?.();
		if (go) restartSteam();
	};
	const doc = mainWindowDoc();
	try {
		const h = showModal(<Ask game={runningGame()} end={end} />, doc?.defaultView ?? window, { strTitle: tr('Restart Steam'), popupWidth: 460, popupHeight: 220, bForcePopOut: true, fnOnClose: () => end(false) });
		me.close = () => h?.Close?.();
	} catch (e) {
		console.warn('[Vaporkit] the restart question could not be shown', e);
		end(false);
		if (doc) notice(doc, tr('Restart Steam?'), { id: 'slt-ask', action: { label: tr('Restart Steam'), run: () => restartSteam() } });
	}
}
