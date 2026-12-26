// A save button on every picture of a game's Community Hub: the full-size picture goes to your Downloads folder.
// (Steam's own download from these pages leaves a nameless .tmp file behind, so the backend fetches the picture.)
import { be } from '../../price/shared/net';
import { tr } from '../../../frontend/suite/i18n';

/** The original of a Community picture, as backend/tweaks.lua accepts it. */
const PICTURE = /^https:\/\/(images\.steamusercontent\.com|steamuserimages-a\.akamaihd\.net)\/ugc\/\d+\/[\da-f]+\/?(?=\?|$)/i;

const DONE = 'slt-save';
const ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>';
const TICK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l5 5L19 7"/></svg>';

function add(row: Element) {
	if (row.querySelector(`.${DONE}`)) return;
	const src = row.closest('.apphub_Card')?.querySelector<HTMLImageElement>('.apphub_CardContentMain img')?.src;
	// (a video's preview or any other picture is not one the backend saves)
	if (!src || !PICTURE.test(src)) return;
	const a = document.createElement('a');
	a.className = `btn_grey_grey btn_small_thin ico_hover ${DONE}`;
	a.setAttribute('role', 'button');
	a.tabIndex = 0;
	a.title = 'Save picture';
	a.setAttribute('aria-label', 'Save picture');
	a.style.cursor = 'pointer';
	a.innerHTML = `<span style="display:inline-flex;align-items:center;vertical-align:middle">${ICON}</span>`;
	let busy = false;
	const save = (e: Event) => {
		// the card itself opens the picture's page
		e.preventDefault();
		e.stopPropagation();
		if (busy) return;
		busy = true;
		const show = (icon: string, text: string, color = '') => {
			a.firstElementChild!.innerHTML = icon;
			a.title = text;
			a.setAttribute('aria-label', text);
			a.style.color = color;
		};
		a.style.opacity = '.5';
		// without the size part of the address Steam sends the original
		(be as any)
			.twSavePicture(PICTURE.exec(src)![0])
			.then((r: unknown) => {
				const v = (typeof r === 'string' ? JSON.parse(r) : r) as { saved?: string } | null;
				if (!v?.saved) throw new Error('not saved');
				show(TICK, `${tr('Saved:')} ${v.saved}`, '#a4d007');
			})
			.catch(() => show(ICON, tr('The picture could not be saved. Click to try again.'), '#ff7b7b'))
			.finally(() => {
				busy = false;
				a.style.opacity = '';
			});
	};
	a.addEventListener('click', save);
	a.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && save(e));
	row.appendChild(a);
}

export default function main() {
	const scan = () => document.querySelectorAll('.apphub_CardRatingButtons').forEach(add);
	scan();
	let queued = false;
	// more cards are added while you scroll
	new MutationObserver(() => {
		if (queued) return;
		queued = true;
		setTimeout(() => {
			queued = false;
			scan();
		}, 150);
	}).observe(document.getElementById('AppHubContent') ?? document.body, { childList: true, subtree: true });
}
