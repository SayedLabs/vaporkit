// Profile Presets on your own profile pages: the "Presets" page in the profile editor and the
// "Presets" button on your profile. Plain DOM, built only when you open it.
import { avatarUrl, cleanName, describe, itemUrl, newId, PartId, PARTS, PpSettings, Preset } from '../shared/model';
import * as store from '../shared/store';
import * as steam from './steam';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const when = (t: number) => {
	const d = Date.now() - t;
	if (d < 60000) return 'just now';
	if (d < 3600000) return `${Math.round(d / 60000)} min ago`;
	if (d < 86400000) return `${Math.round(d / 3600000)} h ago`;
	return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const ICON = {
	layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
	save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
	more: 'M5 12h.01M12 12h.01M19 12h.01',
	x: 'M6 6l12 12M18 6L6 18',
	imp: 'M12 3v12M7 10l5 5 5-5M4 21h16',
};
const svg = (d: string, size = 16) =>
	`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

export const CSS = `
.pp-ui{font-family:"Motiva Sans",Arial,sans-serif;font-size:13px;line-height:1.45;color:var(--sph-text,#c6d4df);text-align:start}
.pp-ui *{box-sizing:border-box}
.pp-ui button,.pp-ui select,.pp-ui input{font:inherit}
#pp-page{background:var(--sph-page,transparent);border-radius:var(--sph-radius,8px);padding:16px 16px 24px}
.pp-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;margin:0 0 16px}
.pp-head .ic{width:42px;height:42px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--sph-accent-soft,rgba(103,193,245,.14));color:var(--sph-accent,#67c1f5)}
.pp-head h2{margin:0;color:var(--sph-strong,#fff);font-size:20px;font-weight:600;letter-spacing:0;text-transform:none}
.pp-head p{margin:2px 0 0;color:var(--sph-muted,#8f98a0)}
.pp-acts{display:flex;gap:8px;align-items:center}
.pp-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:4px 14px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.08));box-shadow:inset 0 0 0 1px var(--sph-line,rgba(255,255,255,.09));color:var(--sph-strong,#fff);font-size:13px;line-height:1.3;text-align:center;user-select:none}
.pp-btn:hover{background:var(--sph-hover,rgba(255,255,255,.14))}
.pp-btn:focus-visible,.pp-tabs button:focus-visible,.pp-x:focus-visible{outline:2px solid var(--sph-accent,#67c1f5);outline-offset:2px}
.pp-btn.pri{background:var(--sph-accent,#67c1f5);color:var(--sph-accent-ink,#0b141b);box-shadow:none}
.pp-btn.pri:hover{filter:brightness(1.08)}
.pp-btn.bad{background:var(--sph-bad,#ff5a5a);color:#1b0b0b;box-shadow:none}
.pp-btn[disabled]{opacity:.45;pointer-events:none}
.pp-bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;padding:12px;margin:0 0 14px;border-radius:var(--sph-radius,8px);background:var(--sph-panel,rgba(255,255,255,.04));border:1px solid var(--sph-line,rgba(255,255,255,.09))}
.pp-in{width:100%;height:32px;padding:0 10px;border-radius:var(--sph-radius-sm,6px);border:1px solid var(--sph-line,rgba(255,255,255,.12));background:var(--sph-tile,rgba(0,0,0,.25));color:var(--sph-strong,#fff);outline:none}
.pp-in:focus{border-color:var(--sph-accent,#67c1f5)}
select.pp-in{width:auto;padding:0 8px;cursor:pointer}
select.pp-in option{background:var(--sph-bg,#1b2533);color:var(--sph-strong,#fff)}
.pp-nav{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;margin:0 0 14px}
.pp-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border-radius:var(--sph-radius,8px);background:var(--sph-fill,rgba(255,255,255,.05))}
.pp-tabs button{all:unset;box-sizing:border-box;height:30px;border-radius:var(--sph-radius-sm,6px);text-align:center;cursor:pointer;color:var(--sph-muted,#8f98a0)}
.pp-tabs button[aria-selected=true]{background:var(--sph-accent,#67c1f5);color:var(--sph-accent-ink,#0b141b)}
.pp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.pp-grid.compact{grid-template-columns:repeat(3,minmax(0,1fr))}
.pp-card{display:flex;flex-direction:column;border-radius:var(--sph-radius,8px);overflow:hidden;background:var(--sph-panel,rgba(255,255,255,.04));border:1px solid var(--sph-line,rgba(255,255,255,.09));transition:border-color .15s}
.pp-card:hover{border-color:color-mix(in srgb,var(--sph-accent,#67c1f5) 50%,transparent)}
.pp-pv{position:relative;aspect-ratio:16/8;background:linear-gradient(135deg,var(--sph-bg2,#213145),var(--sph-bg,#0e1620));overflow:hidden}
.pp-grid.compact .pp-pv{aspect-ratio:16/9}
.pp-pv img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.pp-pv::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.78),rgba(0,0,0,0) 62%)}
.pp-art{position:absolute;top:10px;bottom:10px;inset-inline-end:10px;z-index:1;width:32%;height:calc(100% - 20px);object-fit:cover;object-position:top;border-radius:var(--sph-radius-sm,6px);box-shadow:0 2px 12px rgba(0,0,0,.6)}
.pp-pv.has-art .pp-who{inset-inline-end:calc(32% + 22px)}
.pp-who{position:absolute;inset-inline-start:12px;inset-inline-end:12px;bottom:10px;z-index:1;display:flex;align-items:center;gap:12px;min-width:0}
.pp-av{position:relative;display:block;width:46px;height:46px;flex:none}
.pp-grid.compact .pp-av{width:36px;height:36px}
.pp-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:2px}
.pp-av img.fr{inset:-14%;width:128%;height:128%;object-fit:contain;border-radius:0}
.pp-who b{display:block;color:#fff;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 3px #000}
.pp-who .nm{min-width:0}
.pp-who .sub{display:block;color:#e2e8ee;opacity:.85;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pp-tag{position:absolute;top:8px;inset-inline-start:8px;z-index:1;font-size:10.5px;padding:1px 8px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff}
.pp-meta{padding:10px 12px 0;color:var(--sph-muted,#8f98a0);font-size:12px;min-height:44px}
.pp-row{margin-top:auto;display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:8px;padding:10px 12px 12px}
.pp-row .pp-btn{padding:0}
.pp-empty{padding:36px 20px;text-align:center;color:var(--sph-muted,#8f98a0);border:1px dashed var(--sph-line,rgba(255,255,255,.14));border-radius:var(--sph-radius,8px)}
.pp-empty b{display:block;color:var(--sph-strong,#fff);font-size:14px;margin-bottom:4px}
.pp-note{padding:8px 12px;margin:0 0 12px;border-radius:var(--sph-radius-sm,6px);background:var(--sph-fill,rgba(255,255,255,.06));color:var(--sph-text,#c6d4df)}
.pp-note.warn{color:var(--sph-mid,#f5c542)}
.pp-menu{position:fixed;z-index:100003;min-width:200px;padding:5px;border-radius:var(--sph-radius,8px);background:var(--sph-float,#16202d);border:1px solid var(--sph-line,rgba(255,255,255,.12));box-shadow:0 12px 34px rgba(0,0,0,.6)}
.pp-menu button{all:unset;box-sizing:border-box;display:block;width:100%;padding:7px 10px;border-radius:var(--sph-radius-sm,6px);cursor:pointer;color:var(--sph-text,#c6d4df)}
.pp-menu button:hover,.pp-menu button:focus-visible{background:var(--sph-hover,rgba(255,255,255,.1));color:var(--sph-strong,#fff)}
.pp-menu button.bad{color:var(--sph-bad,#ff5a5a)}
.pp-menu hr{border:0;border-top:1px solid var(--sph-line,rgba(255,255,255,.1));margin:4px 0}
.pp-back{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:20px}
.pp-dlg{width:min(620px,100%);max-height:calc(100vh - 40px);overflow:auto;border-radius:max(var(--sph-radius,8px),6px);background:var(--sph-page,#0f1620);border:1px solid var(--sph-line,rgba(255,255,255,.1));box-shadow:0 24px 70px rgba(0,0,0,.7)}
.pp-dlg.wide{width:min(980px,100%)}
.pp-dlg{outline:none}
.pp-dlg.mid{width:min(760px,100%);display:flex;flex-direction:column;overflow:hidden}
.pp-dlg.mid>header,.pp-dlg.mid>footer{flex:none}
.pp-dlg.mid>.bd{flex:0 1 auto;min-height:0;overflow:auto;outline:none}
.pp-dlg,.pp-dlg .bd,.pp-side .long{overscroll-behavior:contain}
.pp-parts>.full{grid-column:1/-1}
.pp-dlg header{display:grid;grid-template-columns:minmax(0,1fr) 32px;align-items:center;gap:10px;padding:16px 18px;border-bottom:1px solid var(--sph-line,rgba(255,255,255,.09))}
.pp-dlg header h3{margin:0;color:var(--sph-strong,#fff);font-size:16px;font-weight:600;overflow-wrap:anywhere}
.pp-dlg header p{margin:2px 0 0;color:var(--sph-muted,#8f98a0);font-size:12px}
.pp-dlg .bd{padding:16px 18px;container-type:inline-size}
.pp-dlg footer{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:12px 18px;border-top:1px solid var(--sph-line,rgba(255,255,255,.09))}
.pp-x{all:unset;width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--sph-muted,#8f98a0)}
.pp-x:hover{background:var(--sph-hover,rgba(255,255,255,.1));color:var(--sph-strong,#fff)}
.pp-parts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.pp-part{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 11px;border-radius:var(--sph-radius-sm,6px);background:var(--sph-fill,rgba(255,255,255,.05));border:1px solid transparent;cursor:pointer;user-select:none}
.pp-part:hover{border-color:var(--sph-line,rgba(255,255,255,.14))}
.pp-part input{margin:0;width:16px;height:16px;accent-color:var(--sph-accent,#67c1f5);cursor:pointer}
.pp-part b{display:block;color:var(--sph-strong,#fff);font-weight:500;overflow-wrap:anywhere}
.pp-part span{display:block;color:var(--sph-muted,#8f98a0);font-size:11.5px;line-height:1.35;overflow-wrap:break-word}
.pp-part .pp-st{white-space:nowrap}
.pp-part.none,.pp-part.none input{cursor:default}
.pp-part.diff{grid-template-rows:auto 1fr}
.pp-cmp{grid-column:1/-1;align-self:stretch;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0}
.pp-side{min-width:0;padding:8px;border-radius:var(--sph-radius-sm,6px);background:var(--sph-tile,rgba(0,0,0,.25));border:1px solid transparent}
.pp-side.new{border-color:var(--sph-accent,#67c1f5)}
.pp-side .k{margin-bottom:6px;color:var(--sph-muted,#8f98a0);font-size:11px}
.pp-side .pic{display:flex;align-items:center;justify-content:center;height:64px;margin-bottom:6px;border-radius:4px;overflow:hidden;background:var(--sph-fill,rgba(255,255,255,.05))}
.pp-side .pic img{width:100%;height:100%;object-fit:cover}
.pp-side .pic.fit img{object-fit:contain}
.pp-side .t{color:var(--sph-text,#c6d4df);font-size:12px;line-height:1.4;overflow-wrap:anywhere}
.pp-side .long{white-space:pre-wrap;max-height:150px;overflow:auto;user-select:text}
.pp-side .off{color:var(--sph-muted,#8f98a0)}
.pp-side .ln{padding:2px 6px;border-radius:4px;color:var(--sph-muted,#8f98a0)}
.pp-side .ln.mark{background:var(--sph-hover,rgba(255,255,255,.14));color:var(--sph-strong,#fff);font-weight:600}
.pp-side .ln+.ln{margin-top:2px}
.pp-card.open .pp-pv,.pp-card.open .pp-meta{cursor:pointer}
.pp-pv:focus-visible{outline:2px solid var(--sph-accent,#67c1f5);outline-offset:-2px}
.pp-st{font-size:11px;padding:1px 8px;border-radius:999px;background:var(--sph-fill,rgba(255,255,255,.07));color:var(--sph-muted,#8f98a0);white-space:nowrap}
.pp-st.chg{background:var(--sph-accent-soft,rgba(103,193,245,.16));color:var(--sph-accent,#67c1f5)}
.pp-st.ok{background:color-mix(in srgb,var(--sph-good,#6dd36d) 16%,transparent);color:var(--sph-good,#6dd36d)}
.pp-st.fail{background:color-mix(in srgb,var(--sph-bad,#ff5a5a) 16%,transparent);color:var(--sph-bad,#ff5a5a)}
.pp-st.run{background:color-mix(in srgb,var(--sph-mid,#f5c542) 16%,transparent);color:var(--sph-mid,#f5c542)}
.pp-part .pp-err{display:block;color:var(--sph-bad,#ff5a5a);font-size:11.5px;white-space:normal}
.pp-part .pp-ok{display:block;color:var(--sph-muted,#8f98a0);font-size:11.5px;white-space:normal}
.pp-chk{display:flex;align-items:center;gap:8px;color:var(--sph-text,#c6d4df);cursor:pointer;user-select:none;min-width:0}
.pp-chk input{margin:0;accent-color:var(--sph-accent,#67c1f5)}
.pp-path{margin-top:8px;padding:8px 10px;border-radius:var(--sph-radius-sm,6px);background:var(--sph-tile,rgba(0,0,0,.25));font-family:Consolas,monospace;font-size:12px;word-break:break-all;user-select:text;color:var(--sph-strong,#fff)}
.pp-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:100004;max-width:min(560px,calc(100vw - 40px));padding:10px 16px;border-radius:var(--sph-radius,8px);background:var(--sph-float,#16202d);border:1px solid var(--sph-line,rgba(255,255,255,.12));box-shadow:0 10px 30px rgba(0,0,0,.6);color:var(--sph-strong,#fff);text-align:center}
.pp-toast.bad{border-color:color-mix(in srgb,var(--sph-bad,#ff5a5a) 60%,transparent)}
.pp-old{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--sph-line,rgba(255,255,255,.08))}
.pp-old span{color:var(--sph-muted,#8f98a0)}
@container (max-width:640px){.pp-grid.compact{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:480px){.pp-grid,.pp-grid.compact{grid-template-columns:minmax(0,1fr)}}
@container (max-width:420px){.pp-parts{grid-template-columns:minmax(0,1fr)}}
`;

export function toast(msg: string, bad = false, ms = 3800) {
	document.querySelectorAll('.pp-toast').forEach((t) => t.remove());
	const t = document.createElement('div');
	t.className = `pp-ui pp-toast${bad ? ' bad' : ''} sph-ui`;
	t.dataset.sphWin = 'presets';
	t.setAttribute('role', 'status');
	t.textContent = msg;
	document.body.appendChild(t);
	setTimeout(() => t.remove(), ms);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
	const e = document.createElement(tag);
	if (cls) e.className = cls;
	if (html != null) e.innerHTML = html;
	return e;
}

// ---------------------------------------------------------------- layers (dialogs and menus)
// Only the topmost layer answers Esc, so Esc never closes two things at once.

type Layer = { close: () => void; locked: () => boolean };
const layers: Layer[] = [];
let escOn = false;
function onEsc(e: KeyboardEvent) {
	if (e.key !== 'Escape' || !layers.length) return;
	e.stopImmediatePropagation();
	e.preventDefault();
	const top = layers[layers.length - 1];
	if (!top.locked()) top.close();
}
function push(l: Layer) {
	layers.push(l);
	if (!escOn) {
		document.addEventListener('keydown', onEsc, true);
		escOn = true;
	}
}
function pop(l: Layer) {
	const i = layers.indexOf(l);
	if (i >= 0) layers.splice(i, 1);
}

interface Dialog {
	back: HTMLElement;
	bd: HTMLElement;
	foot: HTMLElement;
	close: () => void;
	open: () => boolean;
	setTitle: (t: string) => void;
	setSub: (t: string) => void;
}

/** Can something between `from` and `root` (both included) scroll this way? */
function canScroll(from: Element | null, root: Element, dy: number): boolean {
	for (let e = from; e; e = e.parentElement) {
		const room = dy > 0 ? e.scrollHeight - e.clientHeight - e.scrollTop > 1 : e.scrollTop > 0;
		if (room && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true;
		if (e === root) break;
	}
	return false;
}
/** The part of a dialog that scrolls. */
const scrollerOf = (box: HTMLElement) => [box, ...box.querySelectorAll<HTMLElement>(':scope>.bd')].find((e) => e.scrollHeight - e.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(e).overflowY));

let dlgN = 0;
/** A dialog over the page. Esc and a click outside close it, unless `locked()` says it's busy. */
function dialog(title: string, sub: string, wide = false, locked: () => boolean = () => false): Dialog {
	const before = document.activeElement as HTMLElement | null;
	const back = el('div', 'pp-back pp-ui sph-ui');
	back.dataset.sphWin = 'presets';
	const box = el('div', `pp-dlg${wide ? ' wide' : ''}`);
	box.setAttribute('role', 'dialog');
	box.setAttribute('aria-modal', 'true');
	const hid = `pp-h${++dlgN}`;
	box.setAttribute('aria-labelledby', hid);
	// the title tells how an apply is going: read it out when it changes
	const head = el('header', '', `<div style="min-width:0"><h3 dir="auto" id="${hid}" aria-live="polite"></h3><p></p></div>`);
	(head.querySelector('h3') as HTMLElement).textContent = title;
	(head.querySelector('p') as HTMLElement).textContent = sub;
	const x = el('button', 'pp-x', svg(ICON.x));
	x.title = 'Close (Esc)';
	x.setAttribute('aria-label', 'Close');
	head.appendChild(x);
	const bd = el('div', 'bd');
	const foot = el('footer');
	box.append(head, bd, foot);
	back.appendChild(box);
	const layer: Layer = {
		close: () => {
			pop(layer);
			back.remove();
			document.removeEventListener('keydown', onTab, true);
			document.removeEventListener('keydown', onScrollKey);
			// the list may have been redrawn meanwhile: fall back to the layer below, or the page
			if (before?.isConnected) before.focus();
			else (layers.length ? document.querySelector<HTMLElement>('.pp-back:last-of-type [role=dialog]') : document.getElementById('pp-page'))?.focus?.();
		},
		locked,
	};
	x.onclick = () => !locked() && layer.close();
	back.addEventListener('mousedown', (e) => e.target === back && !locked() && layer.close());
	push(layer);
	document.body.appendChild(back);
	// the wheel and the keys scroll this dialog, never the page or the dialog behind it
	back.addEventListener(
		'wheel',
		(e) => {
			if (e.ctrlKey || !e.deltaY || canScroll(e.target as Element, back, e.deltaY)) return;
			e.preventDefault();
			scrollerOf(box)?.scrollBy(0, e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1));
		},
		{ passive: false },
	);
	const onScrollKey = (e: KeyboardEvent) => {
		if (!back.isConnected) return document.removeEventListener('keydown', onScrollKey);
		if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || layers[layers.length - 1] !== layer) return;
		const at = e.target as HTMLElement;
		if (at.matches?.('select,textarea,input:not([type=checkbox])') || (e.key === ' ' && at.matches?.('button,input,a'))) return;
		const s = scrollerOf(box);
		const screen = (s?.clientHeight ?? 0) * 0.85;
		const by = ({ ArrowDown: 48, ArrowUp: -48, PageDown: screen, PageUp: -screen, ' ': e.shiftKey ? -screen : screen, Home: -1e6, End: 1e6 } as Record<string, number>)[e.key];
		if (by === undefined) return;
		e.preventDefault();
		s?.scrollBy(0, by);
	};
	document.addEventListener('keydown', onScrollKey);
	// keep Tab inside the dialog, and start inside it
	box.tabIndex = -1;
	const onTab = (e: KeyboardEvent) => {
		if (!back.isConnected) return document.removeEventListener('keydown', onTab, true);
		if (e.key !== 'Tab' || layers[layers.length - 1] !== layer) return;
		if (!box.contains(document.activeElement)) {
			// focus fell out of the dialog (its button was redrawn): bring it back in
			e.preventDefault();
			return box.focus();
		}
		const f = [...box.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href]')].filter(
			(x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null && getComputedStyle(x).visibility !== 'hidden',
		);
		if (!f.length) return e.preventDefault();
		const first = f[0];
		const last = f[f.length - 1];
		if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && (document.activeElement === last || document.activeElement === box)) {
			e.preventDefault();
			first.focus();
		}
	};
	document.addEventListener('keydown', onTab, true);
	setTimeout(() => !box.contains(document.activeElement) && box.focus());
	return {
		back,
		bd,
		foot,
		close: layer.close,
		open: () => back.isConnected,
		setTitle: (t) => ((head.querySelector('h3') as HTMLElement).textContent = t),
		setSub: (t) => ((head.querySelector('p') as HTMLElement).textContent = t),
	};
}

function menu(anchor: HTMLElement, items: ([string, () => void, boolean?] | '-')[]) {
	document.querySelectorAll('.pp-menu').forEach((m) => m.remove());
	const m = el('div', 'pp-menu pp-ui sph-ui');
	m.dataset.sphWin = 'presets';
	m.setAttribute('role', 'menu');
	const layer: Layer = {
		close: () => {
			off();
			anchor.focus();
		},
		locked: () => false,
	};
	const off = () => {
		pop(layer);
		m.remove();
		document.removeEventListener('mousedown', out, true);
		removeEventListener('scroll', off, true);
	};
	const out = (e: MouseEvent) => !m.contains(e.target as Node) && off();
	for (const it of items) {
		if (it === '-') {
			m.appendChild(el('hr'));
			continue;
		}
		const b = el('button', it[2] ? 'bad' : '');
		b.setAttribute('role', 'menuitem');
		b.textContent = it[0];
		b.onclick = () => {
			off();
			anchor.focus();
			it[1]();
		};
		m.appendChild(b);
	}
	document.body.appendChild(m);
	const r = anchor.getBoundingClientRect();
	const w = m.offsetWidth;
	const h = m.offsetHeight;
	m.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
	m.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
	push(layer);
	m.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
	setTimeout(() => {
		document.addEventListener('mousedown', out, true);
		addEventListener('scroll', off, true);
	});
	// arrow keys move between items; leaving the menu with Tab closes it
	const btns = [...m.querySelectorAll<HTMLElement>('button')];
	m.addEventListener('keydown', (e) => {
		const i = btns.indexOf(document.activeElement as HTMLElement);
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			btns[(i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length]?.focus();
		}
	});
	m.addEventListener('focusout', (e) => !m.contains(e.relatedTarget as Node) && setTimeout(() => m.isConnected && !m.contains(document.activeElement) && off()));
	btns[0]?.focus();
}

/** Yes / no question in a small dialog. */
function ask(title: string, sub: string, yes: string, danger = false): Promise<boolean> {
	return new Promise((res) => {
		let answered = false;
		const d = dialog(title, sub);
		d.bd.remove();
		const no = el('button', 'pp-btn', 'Cancel');
		const ok = el('button', `pp-btn ${danger ? 'bad' : 'pri'}`, esc(yes));
		d.foot.append(el('span'), no, ok);
		const done = (v: boolean) => {
			if (answered) return;
			answered = true;
			d.close();
			res(v);
		};
		no.onclick = () => done(false);
		ok.onclick = () => done(true);
		// closed with Esc or the X: a no
		new MutationObserver((_, o) => {
			if (!d.open()) {
				o.disconnect();
				if (!answered) {
					answered = true;
					res(false);
				}
			}
		}).observe(document.body, { childList: true });
		ok.focus();
	});
}

// ---------------------------------------------------------------- state

export interface Ctx {
	sid: string;
	s: PpSettings;
	settingsOk: boolean;
	all: Preset[] | undefined;
	tab: 'user' | 'auto';
	/** re-draw whatever shows the list */
	redraw: () => void;
}

export async function reload(c: Ctx) {
	c.all = await store.list(c.sid);
	c.redraw();
}

/** The settings as they are now: the page may have been open since before they were changed. */
async function freshSettings(c: Ctx) {
	const r = await store.loadSettings();
	if (r.ok) Object.assign(c, { s: r.s, settingsOk: true });
}

function sorted(c: Ctx): Preset[] {
	const l = (c.all ?? []).filter((p) => p.kind === c.tab && (!p.steamId || p.steamId === c.sid));
	if (c.s.sort === 'name') return l.sort((a, b) => a.name.localeCompare(b.name));
	if (c.s.sort === 'oldest') return l.sort((a, b) => a.savedAt - b.savedAt);
	return l.sort((a, b) => b.savedAt - a.savedAt);
}

/** The picture part of a card: background, avatar with its frame, name. */
function preview(p: Preset): HTMLElement {
	const pv = el('div', 'pp-pv');
	const bg = itemUrl(p.background?.img || p.gameProfile?.img);
	const av = p.animAvatar?.img ? itemUrl(p.animAvatar.img) : avatarUrl(p.avatarHash);
	const fr = itemUrl(p.frame?.img);
	const img = (src: string, cls = '') => (src ? `<img${cls ? ` class="${cls}"` : ''} src="${esc(src)}" alt="" loading="lazy" decoding="async">` : '');
	pv.innerHTML = `${img(bg, 'bg')}${p.kind === 'auto' ? '<span class="pp-tag">Automatic backup</span>' : p.from ? '<span class="pp-tag">Imported</span>' : ''}
<div class="pp-who"><span class="pp-av">${img(av)}${img(fr, 'fr')}</span>
<span class="nm"><b dir="auto">${esc(p.name)}</b><span class="sub" dir="auto">${esc(p.persona || '')}</span></span></div>`;
	pv.querySelectorAll('img').forEach((i) => (i.onerror = () => i.remove()));
	return pv;
}

// ---- the artwork on a card: a small still, made once and kept in this page's storage
const ART_KEY = 'vk-pp-art';
/** artwork id -> still ('' = Steam shows none, or it failed: not asked again until the page is reloaded) */
let stills: Map<string, string> | undefined;
/** preset -> its artwork id */
const artIds = new Map<string, string>();
const artKey = (p: Preset) => `${p.id}/${p.savedAt}`;
function loadStills() {
	if (stills) return stills;
	stills = new Map();
	try {
		for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(ART_KEY) ?? '{}'))) if (/^\d+$/.test(k) && typeof v === 'string' && v.startsWith('data:image/')) stills.set(k, v);
	} catch {}
	return stills;
}
function putArt(pv: HTMLElement, p: Preset) {
	const src = loadStills().get(artIds.get(artKey(p)) ?? '');
	if (!src || pv.querySelector('.pp-art')) return;
	const i = el('img', 'pp-art');
	i.alt = '';
	i.src = src;
	pv.appendChild(i);
	pv.classList.add('has-art');
}
let artRun = 0;
/** Fill in the artworks of the drawn cards, one after the other (a new drawing of the list takes over). */
async function fillArt(c: Ctx, cards: [Preset, HTMLElement][]) {
	const run = ++artRun;
	const map = loadStills();
	let added = false;
	for (const [p, pv] of cards) {
		if (run !== artRun || !pv.isConnected) break;
		try {
			if (!artIds.has(artKey(p))) artIds.set(artKey(p), p.has.showcases ? steam.artOf(await store.showcasesOf(c.sid, p.id)) : '');
			const id = artIds.get(artKey(p))!;
			if (!id) continue;
			if (!map.has(id)) {
				const s = await steam.artStill(id).catch(() => '');
				map.set(id, s);
				added ||= !!s;
			}
			putArt(pv, p);
		} catch {}
	}
	if (!added) return;
	// keep only what some preset still shows
	const used = new Set((c.all ?? []).map((p) => artIds.get(artKey(p))));
	const all = (c.all ?? []).every((p) => artIds.has(artKey(p)));
	try {
		localStorage.setItem(ART_KEY, JSON.stringify(Object.fromEntries([...map].filter(([k, v]) => v && (!all || used.has(k))))));
	} catch {}
}

export function grid(c: Ctx, host: HTMLElement) {
	// keep the keyboard place: after a redraw, focus the same card's button again
	const had = host.contains(document.activeElement) ? (document.activeElement as HTMLElement) : undefined;
	const hadId = had?.closest<HTMLElement>('.pp-card')?.dataset.id;
	const hadMore = !!had?.classList.contains('more');
	host.innerHTML = '';
	queueMicrotask(() => {
		if (!had) return;
		const card = hadId ? host.querySelector<HTMLElement>(`.pp-card[data-id="${window.CSS.escape(hadId)}"]`) : null;
		(card?.querySelector<HTMLElement>(hadMore ? '.more' : '.pp-btn.pri') ?? host.closest<HTMLElement>('#pp-page,[role=dialog]'))?.focus();
	});
	if (!c.all) {
		host.appendChild(el('div', 'pp-note warn', 'Your presets could not be read just now. Nothing was changed. Close this and open it again in a moment.'));
		return;
	}
	const list = sorted(c);
	if (!list.length) {
		host.appendChild(
			el(
				'div',
				'pp-empty',
				c.tab === 'auto'
					? '<b>No automatic backups yet</b>Each time you apply a preset, your look from just before is kept here, so you can always go back.'
					: '<b>No presets yet</b>Set up your profile the way you like it, give the look a name above and press <i>Save current look</i>.',
			),
		);
		return;
	}
	const g = el('div', `pp-grid${c.s.cards === 'compact' ? ' compact' : ''}`);
	const cards: [Preset, HTMLElement][] = [];
	for (const p of list) {
		const card = el('div', 'pp-card');
		card.dataset.id = p.id;
		// a click on the card itself shows what the preset would change; only the Apply button may apply at once
		card.classList.add('open');
		const pv = preview(p);
		putArt(pv, p);
		cards.push([p, pv]);
		pv.tabIndex = 0;
		pv.title = 'See what it changes';
		pv.setAttribute('role', 'button');
		pv.setAttribute('aria-label', `See what “${p.name}” changes`);
		pv.onkeydown = (e) => {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			applyFlow(c, p, true);
		};
		card.addEventListener('click', (e) => !(e.target as HTMLElement).closest('button') && applyFlow(c, p, true));
		card.appendChild(pv);
		card.appendChild(el('div', 'pp-meta', `${esc(describe(p))}<br>Saved ${esc(when(p.savedAt))}`));
		const row = el('div', 'pp-row');
		const go = el('button', 'pp-btn pri', 'Apply');
		go.onclick = () => applyFlow(c, p);
		const more = el('button', 'pp-btn more', svg(ICON.more));
		more.title = 'More';
		more.setAttribute('aria-label', `More for ${p.name}`);
		more.onclick = () =>
			menu(more, [
				p.kind === 'user' ? ['Update with my current look', () => updateFlow(c, p)] : ['Keep as a preset', gate(() => keepAuto(c, p))],
				['Rename', gate(() => renameFlow(c, p))],
				['Duplicate', gate(() => duplicate(c, p))],
				['Export to a file', gate(() => exportFlow(c, p))],
				'-',
				['Delete', gate(() => deleteFlow(c, p)), true],
			]);
		row.append(go, more);
		card.appendChild(row);
		g.appendChild(card);
	}
	host.appendChild(g);
	fillArt(c, cards);
}

// ---------------------------------------------------------------- actions

let busy = false;
const isBusy = () => busy;
const busyNote = () => toast('Busy with the last change, one moment…');
/** run an action only when no change is running (and mark it running while it does) */
const gate = (fn: () => unknown) => async () => {
	if (busy) return busyNote();
	busy = true;
	try {
		await fn();
	} finally {
		busy = false;
	}
};

/** Save the current look as a new preset, or into an existing one. */
async function saveFlow(c: Ctx, into: Preset | undefined, name: string): Promise<boolean> {
	if (busy) return busyNote(), false;
	busy = true;
	toast(into ? `Reading your current look for “${into.name}”…` : 'Reading your current look…', false, 30000);
	try {
		await freshSettings(c);
		const cap = await steam.capture(c.sid, { name: c.s.saveName, summary: c.s.saveSummary });
		const p: Preset = { ...cap.preset, id: into?.id ?? newId(), name: into?.name ?? name, kind: 'user' };
		// same picture as before: keep the saved copy instead of re-saving it
		// (only when that saved copy really exists: a picture preset that held the avatar part)
		const keepOld = !!into && into.has.avatar === true && !into.animAvatar && !!p.avatarHash && into.avatarHash === p.avatarHash;
		// a failed download doesn't matter then: the saved copy is the same picture
		const rescued = keepOld && !cap.avatar;
		if (rescued) p.has = { ...p.has, avatar: true };
		const avatar = cap.avatar ? (keepOld ? '' : cap.avatar) : rescued ? '' : '-';
		const ok = await store.save(c.sid, p, avatar, cap.showcases);
		await reload(c);
		if (!ok) toast('Could not save it. Nothing was changed.', true);
		else if (rescued) toast(`Saved “${p.name}”.`);
		else if (cap.pictureMissing && !cap.avatarMissing) toast(`Saved “${p.name}”, but the picture beneath your animated avatar couldn't be downloaded, so only the animated avatar is kept.`, false, 7000);
		else if (cap.avatarMissing) toast(`Saved “${p.name}”, but your avatar picture couldn't be downloaded, so this preset leaves the avatar as it is.`, false, 7000);
		else toast(`Saved “${p.name}”.`);
		return ok;
	} catch (e: any) {
		toast(`Could not read your profile: ${e?.message ?? e}`, true, 7000);
		return false;
	} finally {
		busy = false;
	}
}

async function updateFlow(c: Ctx, p: Preset) {
	if (await ask(`Update “${p.name}”?`, 'It will hold your current look instead. The old version goes to the trash folder.', 'Update')) saveFlow(c, p, p.name);
}

async function keepAuto(c: Ctx, p: Preset) {
	const ok = await store.save(c.sid, { ...p, kind: 'user', name: cleanName(p.name.replace(/^Before /, 'Look before ')) }, '');
	await reload(c);
	toast(ok ? 'Kept: it is now in My presets.' : 'Could not save it.', !ok);
}

async function duplicate(c: Ctx, p: Preset) {
	let avatar: string;
	let sc: [string, string][];
	try {
		[avatar, sc] = await Promise.all([store.avatarOf(c.sid, p.id), store.showcasesOf(c.sid, p.id)]);
	} catch {
		return toast('Could not read that preset just now. Nothing was changed.', true);
	}
	const has = { ...p.has };
	if (!avatar && !p.animAvatar) delete has.avatar;
	const ok = await store.save(c.sid, { ...p, has, id: newId(), kind: 'user', name: cleanName(`${p.name} (copy)`), savedAt: Date.now() }, avatar || '-', sc);
	await reload(c);
	toast(ok ? 'Duplicated.' : 'Could not duplicate it.', !ok);
}

function renameFlow(c: Ctx, p: Preset) {
	const d = dialog('Rename preset', '');
	const inp = el('input', 'pp-in') as HTMLInputElement;
	inp.value = p.name;
	inp.maxLength = 120;
	inp.dir = 'auto';
	inp.setAttribute('aria-label', 'Preset name');
	d.bd.appendChild(inp);
	const cancel = el('button', 'pp-btn', 'Cancel');
	const ok = el('button', 'pp-btn pri', 'Rename');
	d.foot.append(el('span'), cancel, ok);
	cancel.onclick = d.close;
	const go = async () => {
		const name = cleanName(inp.value);
		if (!name) return inp.focus();
		if (busy) return busyNote();
		d.close();
		const done = await store.save(c.sid, { ...p, name }, '');
		await reload(c);
		toast(done ? 'Renamed.' : 'Could not rename it.', !done);
	};
	ok.onclick = go;
	inp.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && go());
	setTimeout(() => inp.select());
}

async function deleteFlow(c: Ctx, p: Preset) {
	if (!(await ask(`Delete “${p.name}”?`, 'A copy is kept in the trash folder inside millennium-profile-presets, so it can still be brought back by hand.', 'Delete', true))) return;
	const done = await store.remove(c.sid, p.id);
	await reload(c);
	toast(done ? `Deleted “${p.name}”.` : 'Could not delete it (its copy for the trash folder could not be made).', !done);
}

async function exportFlow(c: Ctx, p: Preset) {
	const path = await store.exportFile(c.sid, p);
	const d = dialog(path ? 'Exported' : 'Export failed', path ? 'Share this file or keep it as a backup. Your SteamID, profile name, real name and summary are not in it. Your showcases are, with everything in them: the items you picked and any text you typed there (such as a custom info box).' : 'The file could not be written.');
	if (path) d.bd.appendChild(el('div', 'pp-path', esc(path)));
	else d.bd.remove();
	const ok = el('button', 'pp-btn pri', 'Close');
	ok.onclick = d.close;
	d.foot.append(el('span'), el('span'), ok);
	ok.focus();
}

/** Import: a preset file, or the presets of the older Profile Presets plugin. */
export async function importFlow(c: Ctx) {
	const d = dialog('Import presets', 'Nothing changes on your profile until you apply one.');
	d.bd.innerHTML = '<div class="pp-note">Looking for presets…</div>';
	const close = el('button', 'pp-btn', 'Close');
	close.onclick = d.close;
	const file = el('button', 'pp-btn', `${svg(ICON.imp, 14)} From a file…`);
	d.foot.append(el('span'), file, close);
	const pick = el('input') as HTMLInputElement;
	pick.type = 'file';
	pick.accept = '.json,application/json';
	pick.style.display = 'none';
	d.back.appendChild(pick);
	file.onclick = () => pick.click();
	pick.onchange = async () => {
		const f = pick.files?.[0];
		pick.value = '';
		if (!f) return;
		if (f.size > 6000000) return toast('That file is too big to be a preset.', true);
		const got = store.fromExport(await f.text(), c.sid);
		if (!got) return toast('That file is not a Profile Presets file.', true);
		const ok = await store.save(c.sid, got.preset, got.avatar || '-', got.showcases);
		await reload(c);
		toast(ok ? `Imported “${got.preset.name}”.` : 'Could not save it.', !ok);
		if (ok) d.close();
	};
	const old = await store.oldPresets(c.sid);
	if (!d.open()) return;
	const sig = (p: Preset) => `${p.name}|${p.background?.id ?? ''}|${p.frame?.id ?? ''}`;
	const known = new Set((c.all ?? []).filter((p) => p.from).map(sig));
	const box = el('div');
	box.appendChild(
		el(
			'div',
			'pp-note',
			old.length
				? `Found <b>${old.length}</b> preset${old.length > 1 ? 's' : ''} from the older <b>Profile Presets</b> plugin. Bringing them in copies them; the old files stay as they are.`
				: 'No presets from the older Profile Presets plugin were found for this account.',
		),
	);
	const done = new Set<string>();
	let picsP: Promise<Map<string, any> | undefined> | undefined;
	const pics = () => (picsP ??= steam.owned().catch(() => undefined));
	for (const o of old) {
		const row = el('div', 'pp-old');
		const dup = known.has(sig(o.preset));
		row.appendChild(el('div', '', `<b dir="auto">${esc(o.preset.name)}</b><br><span>${esc(describe(o.preset))} · ${esc(when(o.preset.savedAt))}</span>`));
		const b = el('button', 'pp-btn', dup ? 'Brought in' : 'Bring in') as HTMLButtonElement;
		if (dup) b.disabled = true;
		b.onclick = async () => {
			if (busy) return void busyNote();
			b.disabled = true;
			const n = await bringIn(c, [o], pics());
			b.textContent = n ? 'Brought in' : 'Failed';
			if (n) done.add(o.key);
			else b.disabled = false;
		};
		row.appendChild(b);
		box.appendChild(row);
	}
	if (old.filter((o) => !known.has(sig(o.preset))).length > 1) {
		const all = el('button', 'pp-btn pri', 'Bring them all in') as HTMLButtonElement;
		all.style.marginTop = '12px';
		all.onclick = async () => {
			if (busy) return busyNote();
			all.disabled = true;
			const n = await bringIn(
				c,
				old.filter((o) => !known.has(sig(o.preset)) && !done.has(o.key)),
				pics(),
			);
			toast(`Brought in ${n} preset${n === 1 ? '' : 's'}.`);
			d.close();
		};
		box.appendChild(all);
	}
	d.bd.innerHTML = '';
	d.bd.appendChild(box);
}

/** Save old-plugin presets as ours, with pictures for their items when Steam still knows them. */
async function bringIn(c: Ctx, list: store.OldPreset[], owned: Promise<Map<string, any> | undefined>): Promise<number> {
	busy = true;
	try {
		return await bringInNow(c, list, await owned);
	} finally {
		busy = false;
	}
}
async function bringInNow(c: Ctx, list: store.OldPreset[], pics: Map<string, any> | undefined): Promise<number> {
	let n = 0;
	for (const o of list) {
		const p: Preset = { ...o.preset };
		if (pics) for (const k of ['gameProfile', 'background', 'miniProfile', 'frame', 'animAvatar'] as const) if (p[k] && pics.has(p[k]!.id)) p[k] = { ...pics.get(p[k]!.id), id: p[k]!.id };
		const avatar = p.animAvatar ? '' : await store.oldAvatar(c.sid, o.key);
		if (!p.animAvatar && !avatar) p.has = { ...p.has, avatar: false };
		if (await store.save(c.sid, p, avatar || '-', o.showcases)) n++;
	}
	await reload(c);
	return n;
}

/** One side of a comparison: a picture and/or lines of text. Names and your own text are never translated. */
type Side = { img?: string; fit?: boolean; text: string; own?: boolean; long?: boolean } | { lines: { text: string; own: boolean; mark: boolean }[] };

/** What a part is now and what the preset makes of it. */
function sides(p: Preset, id: PartId, l: steam.Live, sc: [string, string][]): [Side, Side] {
	const none: Side = { text: 'None' };
	const it = (i: Preset['frame'], fit = false): Side => (i ? { img: itemUrl(i.img), fit, text: i.title || 'Name not saved', own: !!i.title } : none);
	const words = (v: string, long = false): Side => (v.trim() ? { text: v, own: true, long } : { text: 'Empty' });
	const e = l.edit ?? {};
	switch (id) {
		case 'gameProfile':
			return [it(l.eq.gameProfile), it(p.gameProfile)];
		case 'background':
			return [it(l.eq.background), it(p.background)];
		case 'miniProfile':
			return [it(l.eq.miniProfile), it(p.miniProfile)];
		case 'frame':
			return [it(l.eq.frame, true), it(p.frame, true)];
		case 'theme': {
			const th = (v?: string): Side => (v ? { text: v, own: true } : { text: 'Default' });
			return [th(steam.liveTheme(l)), th(p.theme)];
		}
		case 'avatar': {
			const av = (anim: Preset['animAvatar'], hash?: string): Side => (anim ? it(anim, true) : { img: avatarUrl(hash), fit: true, text: 'Uploaded picture' });
			return [av(l.eq.animAvatar, steam.liveHash(l)), av(p.animAvatar, p.avatarHash)];
		}
		case 'badge': {
			const bd = (b: Preset['badge']): Side => {
				if (!b?.badgeid && !b?.communityitemid) return none;
				const i = steam.badgeInfo(l.badges, b);
				return { img: i.img, fit: true, text: i.name || 'A badge', own: !!i.name };
			};
			return [bd(l.badges?.FavoriteBadge), bd(p.badge)];
		}
		case 'showcases': {
			const d = steam.scDiff(sc, l.showcases, l.scNames);
			const line = (t: string, pid: string, mark: boolean) => {
				const empty = !t || t === '0';
				const n = l.scNames.get(steam.scKey(t, pid)) ?? l.scNames.get(steam.scKey(t, ''));
				return { text: empty ? 'Empty' : (n ?? 'Showcase'), own: !empty && !!n, mark };
			};
			return [{ lines: d.map((x) => line(x.now, x.nowPid, false)) }, { lines: d.map((x) => line(x.then, x.pid, x.changed)) }];
		}
		case 'name': {
			const both = (a: string, b: string) => words([a, b].filter(Boolean).join('\n'), true);
			return [both(String(e.strPersonaName ?? ''), String(e.strRealName ?? '')), both(p.text?.persona || String(e.strPersonaName ?? ''), p.text?.real ?? '')];
		}
		case 'summary':
			return [words(String(e.strSummary ?? ''), true), words(p.text?.summary ?? '', true)];
	}
}

function compare(p: Preset, id: PartId, l: steam.Live, sc: [string, string][], missing = false): HTMLElement {
	const box = el('div', 'pp-cmp');
	const [a, held] = sides(p, id, l, sc);
	const b: Side = missing ? { text: 'Not saved in this preset' } : held;
	// both sides keep room for a picture when one has it, so they stay level
	const pics = [a, b].some((s) => 'text' in s && s.img);
	for (const [label, s, cls] of [
		['Now', a, ''],
		['With this preset', b, missing ? '' : ' new'],
	] as const) {
		const side = el('div', `pp-side${cls}`);
		side.appendChild(el('div', 'k', label));
		const text = (t: string, own: boolean | undefined, more: string) => {
			const d = el('div', `t${own ? '' : ' off'}${more}`);
			if (own) d.setAttribute('data-no-i18n', 'text');
			d.dir = 'auto';
			d.textContent = t;
			side.appendChild(d);
			return d;
		};
		if ('lines' in s) s.lines.forEach((x) => (text(x.text, x.own, x.mark ? ' ln mark' : ' ln').title = x.mark ? 'This showcase changes' : ''));
		else {
			if (pics) {
				const pic = el('div', `pic${s.fit ? ' fit' : ''}`, s.img ? `<img src="${esc(s.img)}" alt="" decoding="async">` : '');
				pic.querySelector('img')?.addEventListener('error', (e) => (e.target as HTMLElement).remove());
				side.appendChild(pic);
			}
			text(s.text, s.own, s.long ? ' long' : '');
		}
		box.appendChild(side);
	}
	return box;
}

/**
 * Apply a preset: choose the parts, keep a backup, apply step by step, check, done.
 * `look`: opened to see what would change, so nothing is ever applied before the Apply button is pressed.
 */
export async function applyFlow(c: Ctx, p: Preset, look = false) {
	if (busy) return busyNote();
	busy = true;
	let running = true;
	const title = look ? `What “${p.name}” changes` : `Apply “${p.name}”`;
	const d = dialog(title, 'Reading what your profile looks like right now…', false, () => running);
	d.back.querySelector('.pp-dlg')!.classList.add('mid');
	const failClose = (msg: string) => {
		running = false;
		busy = false;
		d.bd.innerHTML = `<div class="pp-note warn">${esc(msg)}</div>`;
		d.foot.innerHTML = '';
		const x = el('button', 'pp-btn', 'Close');
		x.onclick = d.close;
		d.foot.append(el('span'), el('span'), x);
	};
	let l: steam.Live;
	let sc: [string, string][];
	try {
		[l, sc] = await Promise.all([steam.live(c.sid), p.has.showcases ? store.showcasesOf(c.sid, p.id) : Promise.resolve([] as [string, string][]), freshSettings(c)]);
	} catch (e: any) {
		return failClose(`Could not read your profile: ${e?.message ?? e}`);
	}
	running = false;
	busy = false;
	if (!d.open()) return;
	const avail = PARTS.filter((x) => p.has[x.id] && !(x.id === 'theme' && p.gameProfile) && !(x.id === 'showcases' && !sc.length));
	const picks = new Map<PartId, boolean>();
	const parts = el('div', 'pp-parts');
	const rows = new Map<PartId, HTMLElement>();
	const boxes = new Map<PartId, HTMLInputElement>();
	// name and summary always have their place here, also when this preset was saved without them
	const missing = PARTS.filter((x) => (x.id === 'name' || x.id === 'summary') && !p.has[x.id]);
	const sameNow = new Map(avail.map((x) => [x.id, steam.same(p, x.id, l, sc)]));
	// what changes comes first; long ones take a whole line, and so does the last of an odd group: no holes, both sides level
	const long = (id: PartId) => id === 'showcases' || id === 'summary';
	const groups = [avail.filter((y) => !sameNow.get(y.id) && !long(y.id)), avail.filter((y) => !sameNow.get(y.id) && long(y.id)), missing, avail.filter((y) => sameNow.get(y.id))];
	const full = new Set<PartId>(groups[1].map((y) => y.id));
	for (const g of [groups[0], groups[2], groups[3]]) if (g.length % 2) full.add(g[g.length - 1].id);
	for (const x of groups.flat()) {
		if (missing.includes(x)) {
			const row = el('div', `pp-part diff none${full.has(x.id) ? ' full' : ''}`, '<input type="checkbox" disabled>');
			const on = x.id === 'name' ? c.s.saveName : c.s.saveSummary;
			const how = on
				? 'This preset was saved without it. Presets you save now include it.'
				: x.id === 'name'
					? 'To keep it in presets, turn on “Also save profile name” in the Profile Presets settings.'
					: 'To keep it in presets, turn on “Also save summary” in the Profile Presets settings.';
			row.querySelector('input')!.setAttribute('aria-label', x.label);
			row.append(el('div', '', `<b>${esc(x.label)}</b><span>${esc(how)}</span>`), el('span', 'pp-st', 'Stays as it is'), compare(p, x.id, l, sc, true));
			parts.appendChild(row);
			continue;
		}
		const isSame = sameNow.get(x.id)!;
		const row = el('label', `pp-part${full.has(x.id) ? ' full' : ''}`);
		const box = el('input') as HTMLInputElement;
		box.type = 'checkbox';
		box.checked = c.s.applyParts[x.id] !== false && !isSame;
		picks.set(x.id, box.checked);
		box.onchange = () => {
			picks.set(x.id, box.checked);
			// a colour theme can't show while a game profile is on: tick the game profile part too
			if (x.id === 'theme' && box.checked && l.eq.gameProfile && boxes.has('gameProfile')) {
				boxes.get('gameProfile')!.checked = true;
				picks.set('gameProfile', true);
			}
			sync();
		};
		boxes.set(x.id, box);
		const info = el('div', '', `<b>${esc(x.label)}</b><span>${esc(x.hint)}</span>`);
		info.style.minWidth = '0';
		row.append(box, info, el('span', `pp-st${isSame ? '' : ' chg'}`, isSame ? 'Same as now' : 'Will change'));
		if (!isSame) {
			row.classList.add('diff');
			row.appendChild(compare(p, x.id, l, sc));
		}
		rows.set(x.id, row);
		parts.appendChild(row);
	}
	d.setSub(
		[...sameNow.values()].every(Boolean)
			? 'Your profile already looks like this preset.'
			: look
				? 'Nothing changes until you press Apply. Untick what you want to keep as it is now.'
				: 'Tick what to change. Untouched parts of your profile stay as they are.',
	);
	d.bd.innerHTML = '';
	if (!avail.length) return failClose('This preset holds nothing that can be applied.');
	d.bd.appendChild(parts);
	const keep = el('label', 'pp-chk', `<input type="checkbox"${c.s.autoBackup ? ' checked' : ''}><span>Keep my current look as a backup first</span>`);
	const cancel = el('button', 'pp-btn', 'Cancel');
	const go = el('button', 'pp-btn pri', 'Apply') as HTMLButtonElement;
	d.foot.append(keep, cancel, go);
	cancel.onclick = d.close;
	const sync = () => {
		go.disabled = ![...picks.values()].some(Boolean);
		// a part that is different but not ticked isn't touched: say so
		for (const [id, on] of picks) if (!sameNow.get(id)) setSt(id, on ? 'chg' : '', on ? 'Will change' : 'Stays as it is');
	};
	const setSt = (id: PartId, cls: string, text: string, note?: string) => {
		const st = rows.get(id)?.querySelector('.pp-st');
		if (st) {
			st.className = `pp-st ${cls}`;
			st.textContent = text;
		}
		const info = rows.get(id)?.querySelector('div');
		info?.querySelectorAll('.pp-err,.pp-ok').forEach((n) => n.remove());
		if (note && info) {
			const n = el('span', cls === 'fail' ? 'pp-err' : 'pp-ok');
			n.textContent = note;
			info.appendChild(n);
		}
	};
	sync();
	let note: HTMLElement | undefined;
	const run = async () => {
		if (busy) return busyNote();
		const chosen = avail.map((x) => x.id).filter((id) => picks.get(id));
		if (!chosen.length) return;
		running = true;
		busy = true;
		try {
			await runNow(chosen);
		} catch (e: any) {
			// never leave the dialog locked
			d.setTitle('Something went wrong');
			d.foot.innerHTML = '';
			const x = el('button', 'pp-btn', 'Close');
			x.onclick = d.close;
			d.foot.append(el('span', '', esc(e?.message ?? e)), el('span'), x);
		} finally {
			running = false;
			busy = false;
		}
	};
	const runNow = async (chosen: PartId[]) => {
		go.disabled = true;
		cancel.style.visibility = 'hidden';
		keep.style.pointerEvents = 'none';
		parts.querySelectorAll('input').forEach((i) => ((i as HTMLInputElement).disabled = true));
		for (const x of avail) if (!picks.get(x.id)) setSt(x.id, '', 'Not changed');
		const backup = (keep.querySelector('input') as HTMLInputElement).checked;
		let avatar = '';
		let backupId = '';
		try {
			// the picture first: read it before anything (a backup tidy-up must never take it away)
			if (chosen.includes('avatar')) avatar = await store.avatarOf(c.sid, p.id);
			// 1. backup (the dialog may have sat open a while: read the profile again)
			if (Date.now() - l.at > 60000 || backup) l = await steam.live(c.sid);
			if (backup) {
				d.setTitle('Keeping a backup…');
				const cur = await steam.capture(c.sid, { name: chosen.includes('name'), summary: chosen.includes('summary') }, l);
				if (chosen.includes('avatar') && cur.pictureMissing) throw new Error("your current avatar picture couldn't be downloaded for the backup");
				// showcases that couldn't be read: the backup simply holds none (has.showcases is off, so it never offers
				// them), and the Showcases step below refuses to send anything in that state, so none can be lost
				const b: Preset = { ...cur.preset, id: newId(), name: cleanName(p.kind === 'auto' ? 'Before restoring a backup' : `Before ${p.name}`), kind: 'auto' };
				if (!(await store.save(c.sid, b, cur.avatar || '-', cur.showcases))) throw new Error('the backup could not be saved');
				backupId = b.id;
			}
		} catch (e: any) {
			d.setTitle(title);
			const msg = `Nothing was changed: ${String(e?.message ?? e).replace(/\.$/, '')}.${backup ? ' Untick the backup box to apply without one.' : ''}`;
			if (!note) {
				note = el('div', 'pp-note warn');
				d.bd.prepend(note);
			}
			note.textContent = msg;
			note.scrollIntoView({ block: 'nearest' });
			cancel.style.visibility = '';
			keep.style.pointerEvents = '';
			parts.querySelectorAll('input').forEach((i) => ((i as HTMLInputElement).disabled = false));
			sync();
			return;
		}
		note?.remove();
		note = undefined;
		// 2. apply
		d.setTitle(`Applying “${p.name}”…`);
		const result = new Map<PartId, string>();
		const res = await steam.apply({ sid: c.sid, preset: p, parts: chosen, avatar, showcases: sc, live: l }, (id, state, msg) => {
			result.set(id, state);
			if (state === 'run') setSt(id, 'run', 'Changing…');
			else if (state === 'ok') setSt(id, 'ok', 'Done', msg);
			else if (state === 'same') setSt(id, 'ok', 'Already like this');
			else setSt(id, 'fail', 'Failed', msg);
		});
		// the uploaded picture got a new hash from Steam: remember it, so next time it shows "Same as now"
		if (res.avatarHash && res.avatarHash !== p.avatarHash) await store.save(c.sid, { ...p, avatarHash: res.avatarHash }, '');
		// nothing changed: the new backup is just a copy of the look that is still on, so it goes again.
		// Otherwise old automatic backups go only now, and never the one being applied.
		// a failed step may still have changed something: the backup goes only when every part was already the same
		const changed = [...result.values()].some((x) => x !== 'same') || !!res.avatarHash;
		// old backups make room only once something really reached Steam
		const applied = [...result.values()].includes('ok') || !!res.avatarHash;
		if (backupId && !changed) await store.remove(c.sid, backupId, false);
		else if (backupId && applied) {
			const fresh = await store.list(c.sid);
			if (fresh) await store.prune(c.sid, fresh.filter((x) => x.id !== p.id), c.s.keepBackups);
		}
		// 3. check
		if (c.s.verify) {
			d.setTitle('Checking…');
			await sleep(800);
			try {
				const done = chosen.filter((id) => result.get(id) === 'ok' || result.get(id) === 'same');
				const off = await steam.check(p, done, c.sid, sc, res.avatarHash);
				for (const id of off) {
					result.set(id, 'fail');
					setSt(id, 'fail', 'Not changed', 'Steam still shows the old one. Try again in a minute.');
				}
			} catch {}
		}
		const failed = [...result.values()].filter((x) => x === 'fail').length;
		d.setTitle(failed ? `Applied, but ${failed} part${failed > 1 ? 's' : ''} failed` : `“${p.name}” is on your profile`);
		d.foot.innerHTML = '';
		const reloadBtn = el('button', 'pp-btn pri', 'Reload page');
		reloadBtn.onclick = () => location.reload();
		const done = el('button', 'pp-btn', 'Close');
		done.onclick = d.close;
		d.foot.append(el('span', '', failed ? (backupId && changed ? 'Your look from before is under Automatic backups.' : 'The other parts were applied.') : 'Reload to see it.'), done, reloadBtn);
		reloadBtn.focus();
		reload(c);
	};
	go.onclick = run;
	if (!c.s.askFirst && !look) run();
	// not the Apply button: a second Enter must not apply by accident, and the dialog stays at its top
	else d.back.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the page itself

/** The full Presets page (used in the profile editor and in the dialog on your profile). */
export function page(c: Ctx, host: HTMLElement, close?: () => void) {
	host.innerHTML = '';
	const head = el(
		'div',
		'pp-head',
		`<span class="ic">${svg(ICON.layers, 22)}</span><div style="min-width:0"><h2>Profile Presets</h2><p>Save the look of your profile and switch between looks in one click.</p></div>`,
	);
	const acts = el('div', 'pp-acts');
	const imp = el('button', 'pp-btn', `${svg(ICON.imp, 14)} Import`);
	imp.onclick = () => importFlow(c);
	acts.append(imp);
	if (close) {
		const x = el('button', 'pp-x', svg(ICON.x));
		x.title = 'Close (Esc)';
		x.setAttribute('aria-label', 'Close');
		x.onclick = close;
		acts.append(x);
	}
	head.appendChild(acts);
	const bar = el('div', 'pp-bar');
	const name = el('input', 'pp-in') as HTMLInputElement;
	name.placeholder = 'Name for your current look (any language)';
	name.maxLength = 120;
	name.dir = 'auto';
	name.setAttribute('aria-label', 'Name for your current look');
	const save = el('button', 'pp-btn pri', `${svg(ICON.save, 14)} Save current look`) as HTMLButtonElement;
	const doSave = async () => {
		const n = cleanName(name.value);
		if (!n) {
			name.focus();
			return toast('Give this look a name first.');
		}
		const clash = (c.all ?? []).find((p) => p.kind === 'user' && p.name.toLowerCase() === n.toLowerCase());
		if (clash && !(await ask(`Replace “${clash.name}”?`, 'A preset with this name exists. It will hold your current look instead (the old version goes to the trash folder).', 'Replace'))) return;
		save.disabled = true;
		const ok = await saveFlow(c, clash, n);
		save.disabled = false;
		if (ok) name.value = '';
	};
	save.onclick = doSave;
	// not `name.onkeydown = ...`: a handler set that way that returns false cancels the key, so nothing could be typed
	name.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && doSave());
	bar.append(name, save);
	const nav = el('div', 'pp-nav');
	const tabs = el('div', 'pp-tabs');
	tabs.setAttribute('role', 'tablist');
	const sort = el('select', 'pp-in') as HTMLSelectElement;
	sort.innerHTML = '<option value="recent">Newest first</option><option value="oldest">Oldest first</option><option value="name">By name</option>';
	sort.value = c.s.sort;
	sort.title = 'Order';
	sort.setAttribute('aria-label', 'Order');
	sort.onchange = () => {
		c.s = { ...c.s, sort: sort.value as PpSettings['sort'] };
		if (c.settingsOk) store.patchSettings({ sort: c.s.sort });
		c.redraw();
	};
	nav.append(tabs, sort);
	const list = el('div');
	const draw = () => {
		const u = (c.all ?? []).filter((p) => p.kind === 'user').length;
		const a = (c.all ?? []).filter((p) => p.kind === 'auto').length;
		tabs.innerHTML = '';
		for (const [id, label] of [
			['user', `My presets (${u})`],
			['auto', `Automatic backups (${a})`],
		] as const) {
			const b = el('button', '', esc(label));
			b.setAttribute('role', 'tab');
			b.setAttribute('aria-selected', String(c.tab === id));
			b.onclick = () => {
				c.tab = id;
				draw();
			};
			tabs.appendChild(b);
		}
		grid(c, list);
	};
	c.redraw = draw;
	host.append(head);
	if (!c.settingsOk) host.appendChild(el('div', 'pp-note warn', 'Your Profile Presets settings could not be read, so defaults are used for now.'));
	host.append(bar, nav, list);
	list.appendChild(el('div', 'pp-note', 'Loading your presets…'));
	if (c.all) draw();
	else reload(c);
}

/** The same page in a dialog over your profile (the Presets button). It can't close while a change runs. */
let pageOpen = false;
export function pageDialog(c: Ctx) {
	if (pageOpen) return;
	pageOpen = true;
	const d = dialog('Profile Presets', '', true, isBusy);
	d.back.querySelector('header')!.remove();
	d.back.querySelector('[role=dialog]')!.setAttribute('aria-label', 'Profile Presets');
	d.foot.remove();
	const prev = c.redraw;
	page(c, d.bd, () => !busy && d.close());
	new MutationObserver((_, o) => {
		if (!d.open()) {
			o.disconnect();
			c.redraw = prev;
			pageOpen = false;
		}
	}).observe(document.body, { childList: true });
}
