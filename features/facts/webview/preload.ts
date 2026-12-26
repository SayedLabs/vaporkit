// Game Facts on a store game page: one row of tiles in the right column, under the Ratings card.
import { loadFacts, Part, PARTS } from '../shared/data';
import type { Settings } from '../shared/settings';
import { gridHtml, tileCss, tiles } from '../shared/view';
import { loadSettings } from '../../price/shared/sources';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';

const ID = 'sfc-store';
const CSS = `
#${ID}{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);box-sizing:border-box;background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:12px 16px;margin:0 0 12px;font-size:12px;line-height:1.35}
#${ID} .sf-h{font-size:10px;letter-spacing:1px;text-transform:uppercase;font-weight:bold;color:var(--sph-faint);margin-bottom:10px}
${tileCss(`#${ID}`)}
#${ID} .sf-t{padding:8px 4px}
#${ID} .sf-v{font-size:13.5px;line-height:17px}
#${ID} :is(.sf-v,.sf-k){white-space:normal;overflow-wrap:anywhere;letter-spacing:0}`;

export default async function main(s: Settings) {
	const m = location.pathname.match(/^\/app\/(\d+)/);
	if (!m || !s?.store) return;
	const appid = Number(m[1]);
	const parts = PARTS.filter((p) => s.on[p as Part]);
	if (!parts.length) return;
	if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
	const col = document.querySelector('.rightcol.game_meta_data');
	if (!col || document.getElementById(ID)) return;
	const theme = await loadSettings()
		.then((x) => x.theme)
		.catch(() => DEFAULT_THEME);
	const st = document.createElement('style');
	st.textContent = CSS;
	document.head.appendChild(st);
	const box = document.createElement('div');
	box.id = ID;
	applyTheme(document, theme, box, 'ratings');
	const draw = (f?: Parameters<typeof tiles>[0]) => {
		box.innerHTML = `<div class="sf-h">Game facts</div>${gridHtml(tiles(f, s, appid, undefined), s.links)}`;
	};
	draw();
	// under the Ratings card when it is in this column; it can arrive a little later
	const place = () => {
		const card = document.getElementById('grh-card');
		if (card?.parentElement === col) {
			if (card.nextElementSibling !== box) col.insertBefore(box, card.nextSibling);
		} else if (!box.isConnected) col.insertBefore(box, col.firstChild);
	};
	place();
	for (const ms of [400, 1200, 3000, 6000]) setTimeout(place, ms);
	draw(await loadFacts(appid, parts, draw));
}
