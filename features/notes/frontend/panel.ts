// The notes panel on a game's page in the Steam Library.
// Read-only on Steam's UI: it only adds one element (and a style tag) and never hooks Steam's windows.
// A cheap 1-second check notices when you open another game; nothing else runs in the background.
import { applyTheme, Theme } from '../shared/theme';
import { onPulse } from '../../../frontend/suite/pulse';
import { sideColumn } from '../../../frontend/suite/sidecol';
import { Settings, TAB_DEFAULTS, TabId } from '../shared/settings';
import { domBuilder, MD_CSS, parse, render, safeUrl, toggleCheck, toolEdit, toolFits } from './markdown';
import { flush, getNote, getSaveState, getSettings, isLoaded, loadNotes, wasRestored, startedFresh, settingsLoadedOk, effectiveTheme, loadSph, sphChecked, loadSettings, MAX_TEXT, onNotesChange, onSettingsChange, saveSettings, setLastTab, setText } from './store';

const W = window as any;
const ID = 'sqn-panel';
const PILL = 'sqn-pill';
const POP = 'sqn-pop';
const FONT = '"Motiva Sans",Arial,sans-serif';

const CSS = `
#${ID},#${POP},#${PILL}{font-family:${FONT};color:var(--sph-text);box-sizing:border-box;text-align:start}
#${ID} *,#${POP} *{box-sizing:border-box}
#${ID}{display:block;margin:0 0 18px}
.qn-side .qn-title{cursor:pointer}
.qn-title{display:flex;align-items:center;gap:8px;font-size:13px;letter-spacing:1.4px;text-transform:uppercase;line-height:18px;color:var(--sph-title,#8b929a);font-weight:500;padding:0 0 8px;border-bottom:1px solid var(--sph-title-line,rgba(255,255,255,.1));margin-bottom:10px;user-select:none}
.qn-title .qn-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qn-title .qn-count{font-size:11px;letter-spacing:.5px;text-transform:none;color:var(--sph-faint)}
.qn-iconbtn{flex:none;width:24px;height:18px;margin:-3px 0;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:var(--sph-radius-sm);background:transparent;color:var(--sph-muted);cursor:pointer;padding:0;font-size:12px;line-height:1}
.qn-iconbtn:hover{background:var(--sph-hover);color:var(--sph-strong)}
.qn-iconbtn svg{width:12px;height:12px;transition:transform .15s}
.qn-folded .qn-iconbtn.qn-fold svg{transform:rotate(-90deg)}
.qn-folded .qn-title{margin-bottom:0}
.qn-folded .qn-body{display:none}
.qn-body{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:12px}
.qn-tabs{display:grid;gap:4px;padding:3px;background:var(--sph-tile);border-radius:var(--sph-radius-sm);margin-bottom:8px}
.qn-tab{position:relative;min-width:0;height:26px;letter-spacing:0;border:0;border-radius:var(--sph-radius-sm);background:transparent;color:var(--sph-muted);font-family:${FONT};font-size:12px;cursor:pointer;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qn-tabs.n4 .qn-tab{font-size:11.5px;padding:0 4px}
.qn-tab:hover{background:var(--sph-hover);color:var(--sph-strong)}
.qn-tab.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
.qn-tab.has::after{content:"";position:absolute;top:4px;inset-inline-end:4px;width:5px;height:5px;border-radius:50%;background:var(--sph-accent)}
.qn-tab.on.has::after{background:var(--sph-accent-ink)}
.qn-text{display:block;width:100%;margin:0;resize:vertical;border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);background:var(--sph-tile);color:var(--sph-strong);font-family:${FONT};font-size:13px;line-height:1.5;padding:8px 10px;outline:none;min-height:52px;max-height:600px}
.qn-text:focus{border-color:var(--sph-accent)}
.qn-text::placeholder{color:var(--sph-faint)}
.qn-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;font-size:11px;color:var(--sph-faint);min-height:24px}
.qn-status.err{color:var(--sph-bad)}
.qn-btn{height:24px;border:0;border-radius:var(--sph-radius-sm);background:var(--sph-accent-soft);color:var(--sph-accent);font-family:${FONT};font-size:11px;padding:0 12px;cursor:pointer}
.qn-btn:hover{background:var(--sph-accent);color:var(--sph-accent-ink)}
.qn-btn:disabled{opacity:.4;cursor:default;background:var(--sph-accent-soft);color:var(--sph-accent)}

#${PILL}{position:absolute;z-index:100;top:16px;left:16px;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);background:var(--sph-float);backdrop-filter:blur(6px);color:var(--sph-strong);font-size:12px;letter-spacing:.5px;text-transform:uppercase;cursor:pointer;box-shadow:0 6px 18px #0008}
#${PILL}:hover,#${PILL}.open{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${PILL} i{width:6px;height:6px;border-radius:50%;background:var(--sph-accent);display:none}
#${PILL}.has i{display:block}
#${PILL}:hover i,#${PILL}.open i{background:var(--sph-accent-ink)}
#${POP}{position:fixed;z-index:10000;width:380px;max-width:calc(100vw - 24px);padding:12px;background:var(--sph-float);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 10px 30px #000b}
#${POP} .qn-body{background:transparent;border:0;padding:0}
.qn-view{display:none}
.qn-viewing .qn-view{display:block}
.qn-viewing .qn-text{display:none}
#${ID} button:focus-visible,#${POP} button:focus-visible,#${PILL}:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
${MD_CSS(`#${ID}`)}
${MD_CSS(`#${POP}`)}
`;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const CHEVRON = '<svg viewBox="0 0 12 12"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
// toolbar while editing (only adds Markdown text, so the note stays plain text underneath)
const TOOLS: [string, string, string][] = [
	['b', '<b>B</b>', 'Bold (Ctrl+B)'],
	['i', '<i>I</i>', 'Italic (Ctrl+I)'],
	['h', 'H', 'Heading'],
	['ul', '•', 'Bullet list'],
	['ol', '1.', 'Numbered list'],
	['cb', '☐', 'Checkbox'],
	['code', '&lt;/&gt;', 'Code'],
	['link', 'Link', 'Link (https:// only)'],
];
const openUrl = (url: string) => {
	const u = safeUrl(url);
	if (u) W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${u}`);
};
const CLOSE = '<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function currentAppId(): number | undefined {
	const path: string | undefined = W.MainWindowBrowserManager?.m_lastLocation?.pathname;
	const m = path?.match(/\/library\/app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

// ---------- where to put it ----------

/** The big header (hero) image area of the library game page (null unless it is really there). */
function heroContainer(doc: Document, appid: number): HTMLElement | null {
	const ok = (e: HTMLElement | null) => !!e && e !== doc.body && e !== doc.documentElement && e.getBoundingClientRect().height >= 100 && e.getBoundingClientRect().width >= 300;
	const known = doc.querySelector('.NZMJ6g2iVnFsOOp-lDmIP') as HTMLElement | null; // class Steam uses today
	if (ok(known)) return known;
	const imgs = Array.from(doc.querySelectorAll(`img[src*="/${appid}/"]`)) as HTMLImageElement[];
	const hero = imgs.find((i) => /library_hero/.test(i.src)) ?? imgs.find((i) => i.getBoundingClientRect().width > 600);
	let el: HTMLElement | null = hero?.parentElement ?? null;
	for (let i = 0; el && i < 6 && el.getBoundingClientRect().height < 100; i++) el = el.parentElement;
	return ok(el) ? el : null;
}

// ---------- the editor (same in the side panel and the pop-up) ----------

let tab: TabId = 'progress';
const activeTabs = (s: Settings) => s.tabs.filter((t) => t.on);
const hintFor = (id: TabId) => TAB_DEFAULTS.find((t) => t.id === id)?.hint ?? '';

function pickTab(appid: number, s: Settings): TabId {
	const tabs = activeTabs(s);
	const n = getNote(appid);
	if (s.rememberTab && n?.tab && tabs.some((t) => t.id === n.tab)) return n.tab;
	// otherwise the first tab that has text, or the first tab
	return (tabs.find((t) => n?.tabs[t.id]?.trim()) ?? tabs[0]).id;
}

function filledCount(appid: number, s: Settings) {
	const n = getNote(appid);
	return activeTabs(s).filter((t) => n?.tabs[t.id]?.trim()).length;
}

function editorHtml(appid: number, s: Settings, closable: boolean) {
	const tabs = activeTabs(s);
	const n = getNote(appid);
	const filled = filledCount(appid, s);
	return (
		`<div class="qn-title"><span class="qn-name">Quick Notes</span><span class="qn-count">${filled ? `${filled} of ${tabs.length}` : ''}</span>` +
		(closable ? `<button class="qn-iconbtn qn-close" title="Close (Esc)">${CLOSE}</button>` : `<button class="qn-iconbtn qn-fold" title="Fold / unfold">${CHEVRON}</button>`) +
		`</div><div class="qn-body">` +
		(tabs.length > 1
			? `<div class="qn-tabs n${tabs.length}" style="grid-template-columns:repeat(${tabs.length},1fr)">${tabs
					.map((t) => `<button class="qn-tab${t.id === tab ? ' on' : ''}${n?.tabs[t.id]?.trim() ? ' has' : ''}" data-tab="${t.id}" title="${esc(t.label)}">${esc(t.label)}</button>`)
					.join('')}</div>`
			: '') +
		(s.formatted ? `<div class="qn-tools">${TOOLS.map(([id, label, title]) => `<button class="qn-tool" data-tool="${id}" title="${esc(title)}" tabindex="-1">${label}</button>`).join('')}</div>` : '') +
		(s.formatted ? `<div class="qn-view" tabindex="0" title="Click to edit" style="min-height:${Math.round(s.lines * 19.5 + 18)}px"></div>` : '') +
		`<textarea class="qn-text" rows="${s.lines}" maxlength="${MAX_TEXT}" spellcheck="false" placeholder="${esc(hintFor(tab))}"></textarea>` +
		`<div class="qn-foot"><span class="qn-status"></span><button class="qn-btn qn-copy">Copy</button></div></div>`
	);
}

const STATUS: Record<string, [string, boolean]> = {
	error: ['Could not save, trying again…', true],
	full: ['Notes file is full (4 MB)', true],
	notloaded: ['Notes could not be loaded, retrying…', true],
	loading: ['Loading notes…', false],
	pending: ['Saving…', false],
	saved: ['Saved', false],
};

/** Wire up an editor root (side panel or pop-up). */
function wire(root: HTMLElement, appid: number, closable: boolean, onClose?: () => void) {
	const doc = root.ownerDocument;
	const ta = () => root.querySelector('.qn-text') as HTMLTextAreaElement | null;
	const view = () => root.querySelector('.qn-view') as HTMLElement | null;
	// formatted view: shown when the note has text and you're not editing it
	let editing = false;
	let drawn = '';
	const sync = () => {
		const t = ta();
		const v = view();
		const show = !!t && !!v && !editing && !!t.value.trim();
		root.classList.toggle('qn-viewing', show);
		root.classList.toggle('qn-editing', !!v && editing);
		if (!show || !t || !v) return;
		const key = `${isLoaded() ? 1 : 0}${tab}\u0000${t.value}`;
		if (key === drawn && v.firstChild) return;
		drawn = key;
		v.textContent = '';
		for (const n of render(parse(t.value), domBuilder(doc), { checkable: isLoaded() })) v.appendChild(n);
	};
	/** switch to the text box, with the cursor at the end of the given line */
	const edit = (line?: number) => {
		const t = ta();
		if (!t) return;
		const v = view();
		// keep the box about as tall as the formatted text was
		if (v && root.classList.contains('qn-viewing') && v.offsetHeight > t.offsetHeight) t.style.height = `${Math.min(v.offsetHeight, 600)}px`;
		editing = true;
		sync();
		t.focus();
		if (line !== undefined) {
			const lines = t.value.split('\n');
			const l = Math.max(0, Math.min(line, lines.length - 1));
			let pos = 0;
			for (let i = 0; i < l; i++) pos += lines[i].length + 1;
			pos += lines[l].length;
			try {
				t.setSelectionRange(pos, pos);
			} catch {}
			t.scrollTop = Math.max(0, l * 19.5 - t.clientHeight / 2);
		}
	};
	const leave = () => {
		if (!editing) return;
		editing = false;
		sync();
	};
	/** apply a toolbar button: only plain Markdown text is added, through the normal undo stack */
	const tool = (id: string) => {
		const t = ta();
		if (!t || t.readOnly) return;
		const orig = t.value;
		const r = toolEdit(orig, t.selectionStart, t.selectionEnd, id);
		if (!r) return;
		t.focus();
		if (!toolFits(orig, r, MAX_TEXT)) {
			// would go over the limit: change nothing (setText would cut the end off)
			const st = root.querySelector('.qn-status') as HTMLElement | null;
			if (st) {
				st.textContent = 'Note is full';
				st.classList.add('err');
				setTimeout(() => st.isConnected && status(), 2000);
			}
			return;
		}
		const want = orig.slice(0, r.a) + r.text + orig.slice(r.b);
		t.setSelectionRange(r.a, r.b);
		let done = false;
		try {
			done = doc.execCommand('insertText', false, r.text); // keeps Ctrl+Z working, fires 'input'
		} catch {}
		if (!done || t.value !== want) {
			// insertText missing or cut short: start again from the original text, never on top of a half edit
			t.value = orig;
			t.setRangeText(r.text, r.a, r.b, 'end');
			t.dispatchEvent(new Event('input', { bubbles: true }));
		}
		try {
			t.setSelectionRange(r.selA, r.selB);
		} catch {}
	};
	const status = () => {
		const el = root.querySelector('.qn-status') as HTMLElement | null;
		const t = ta();
		if (el && t) {
			if (t.readOnly && isLoaded()) {
				// notes arrived after the box was drawn: show them before it becomes editable
				tab = pickTab(appid, getSettings());
				t.value = getNote(appid)?.tabs[tab] ?? '';
				t.placeholder = hintFor(tab);
				marks();
				drawn = '';
				sync();
			}
			const st = getSaveState();
			let [txt, err] = STATUS[st] ?? STATUS.saved;
			if (st === 'saved' && wasRestored()) txt = startedFresh() ? 'Old file was damaged, set aside' : 'Loaded from the backup';
			else if (st === 'saved' && !t.value) txt = 'Private, saved on this PC';
			else if (!err && t.value.length >= MAX_TEXT) txt = `Full: ${MAX_TEXT.toLocaleString('en-US')} characters per tab`;
			else if (!err && t.value.length > MAX_TEXT * 0.8) txt = `${t.value.length.toLocaleString('en-US')} / ${MAX_TEXT.toLocaleString('en-US')}`;
			el.textContent = txt;
			el.classList.toggle('err', err);
			t.readOnly = !isLoaded();
		}
		const copy = root.querySelector('.qn-copy') as HTMLButtonElement | null;
		if (copy && t) copy.disabled = !t.value;
	};
	const marks = () => {
		const n = getNote(appid);
		root.querySelectorAll<HTMLElement>('.qn-tab').forEach((b) => {
			b.classList.toggle('has', !!n?.tabs[b.dataset.tab as TabId]?.trim());
			b.classList.toggle('on', b.dataset.tab === tab);
		});
		const s = getSettings();
		const c = root.querySelector('.qn-count');
		const filled = filledCount(appid, s);
		if (c) c.textContent = filled ? `${filled} of ${activeTabs(s).length}` : '';
	};
	const draw = () => {
		const s = getSettings();
		if (!activeTabs(s).some((t) => t.id === tab)) tab = pickTab(appid, s);
		root.innerHTML = editorHtml(appid, s, closable);
		ta()!.value = getNote(appid)?.tabs[tab] ?? '';
		drawn = '';
		status();
		sync();
	};
	/** show another tab without rebuilding (keeps the box height the user dragged) */
	const showTab = (id: TabId) => {
		tab = id;
		const t = ta()!;
		t.value = getNote(appid)?.tabs[id] ?? '';
		t.placeholder = hintFor(id);
		t.scrollTop = 0;
		marks();
		status();
		sync();
		const v = view();
		if (v) v.scrollTop = 0;
	};
	draw();

	// keep Steam's own keyboard shortcuts / controller navigation out of the text box
	for (const ev of ['keydown', 'keyup', 'keypress']) {
		root.addEventListener(ev, (e) => {
			const ke = e as KeyboardEvent;
			if (ke.key === 'Escape' && closable) {
				e.preventDefault();
				e.stopPropagation();
				if (ev === 'keydown') onClose?.();
				return;
			}
			if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') {
				e.stopPropagation();
				if (ev === 'keydown' && view() && (ke.ctrlKey || ke.metaKey) && !ke.altKey && !ke.shiftKey && (ke.key === 'b' || ke.key === 'i')) {
					e.preventDefault();
					tool(ke.key);
				}
			}
		});
	}
	// if Steam kept this panel while you opened another game, catch up before you type
	const guard = (e: Event) => {
		if (currentAppId() === appid) return;
		const tg = e.target as HTMLElement;
		const wantsText = tg?.classList?.contains('qn-text') || !!tg?.closest?.('.qn-view');
		tick();
		// the panel was rebuilt for the game you're on now: put the cursor in its text box
		if (wantsText) setTimeout(() => api?.edit(), 0);
	};
	root.addEventListener('mousedown', guard);
	// clicks in the formatted view and on the toolbar must not move focus (the click handler decides)
	root.addEventListener('mousedown', (e) => {
		const tg = e.target as HTMLElement;
		if (tg.closest?.('.qn-view') || tg.closest?.('.qn-tool')) e.preventDefault();
	});
	root.addEventListener('focusin', (e) => {
		guard(e);
		const tg = e.target as HTMLElement;
		if (tg?.classList?.contains('qn-text')) {
			focusState.on = true;
			focusState.lostAt = 0;
			if (view() && !editing) {
				editing = true;
				sync();
			}
		} else if (tg?.classList?.contains('qn-view')) edit(); // reached with the keyboard
	});
	root.addEventListener('focusout', (e) => {
		const t = e.target as HTMLTextAreaElement;
		if (!t?.classList?.contains('qn-text')) return;
		focusState.start = t.selectionStart;
		focusState.end = t.selectionEnd;
		flush();
		// if Steam just redrew the column the panel is out of the page: keep the flag so focus comes back
		setTimeout(() => {
			if (root.isConnected) {
				focusState.on = root.contains(doc.activeElement);
				if (doc.activeElement !== ta()) leave(); // done editing: show it formatted again
			} else focusState.lostAt = Date.now();
		}, 0);
	});
	root.addEventListener('input', (e) => {
		const t = e.target as HTMLTextAreaElement;
		if (!t.classList?.contains('qn-text')) return;
		setText(appid, tab, t.value);
		focusState.start = t.selectionStart;
		focusState.end = t.selectionEnd;
		marks();
		status();
	});
	root.addEventListener('click', (e) => {
		const t = e.target as HTMLElement;
		const link = t.closest('.qn-link') as HTMLElement | null;
		if (link) {
			e.preventDefault();
			openUrl(link.dataset.url ?? '');
			return;
		}
		const cb = t.closest('.qn-cb') as HTMLElement | null;
		if (cb) {
			const a = ta();
			const next = a && isLoaded() ? toggleCheck(a.value, Number(cb.dataset.line)) : null;
			if (a && next !== null) {
				a.value = next;
				setText(appid, tab, next);
				marks();
				status();
				sync();
			}
			return;
		}
		const tl = t.closest('.qn-tool') as HTMLElement | null;
		if (tl) {
			tool(tl.dataset.tool ?? '');
			return;
		}
		if (t.closest('.qn-view')) {
			const at = t.closest('[data-line]') as HTMLElement | null;
			edit(at ? Number(at.dataset.line) : undefined);
			return;
		}
		const tb = t.closest('.qn-tab') as HTMLElement | null;
		if (tb) {
			const id = tb.dataset.tab as TabId;
			if (id !== tab) {
				showTab(id);
				setLastTab(appid, id);
			}
			const a = ta()!;
			if (root.classList.contains('qn-viewing')) return; // a tab with text opens formatted
			a.focus();
			a.setSelectionRange(a.value.length, a.value.length);
			return;
		}
		if (!closable && t.closest('.qn-title')) {
			const folded = !root.classList.contains('qn-folded');
			root.classList.toggle('qn-folded', folded);
			saveSettings({ ...getSettings(), collapsed: folded }, true);
			return;
		}
		if (t.closest('.qn-close')) return onClose?.();
		const cp = t.closest('.qn-copy') as HTMLButtonElement | null;
		if (cp) {
			const a = ta()!;
			if (!a.value) return;
			let ok = false;
			if (root.classList.contains('qn-viewing')) {
				// the text box is hidden: copy from a short-lived off-screen one
				const tmp = doc.createElement('textarea');
				tmp.value = a.value;
				tmp.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
				doc.body.appendChild(tmp);
				tmp.select();
				try {
					ok = doc.execCommand('copy');
				} catch {}
				tmp.remove();
			} else {
				const [s0, s1] = [a.selectionStart, a.selectionEnd];
				a.focus();
				a.select();
				try {
					ok = doc.execCommand('copy');
				} catch {}
				a.setSelectionRange(s0, s1);
			}
			cp.textContent = ok ? 'Copied' : 'Copy failed';
			setTimeout(() => cp.isConnected && (cp.textContent = 'Copy'), 1400);
		}
	});
	return { draw, status, marks, ta, sync, edit, leave, editing: () => editing };
}

// ---------- mounting ----------

let current = 0;
let el: HTMLElement | undefined; // side panel or pill (re-used, so typing is never lost)
let pop: HTMLElement | undefined;
let api: ReturnType<typeof wire> | undefined;
let placedAs = ''; // '', the placement, or 'fallback'
let missSince = 0;
let tries = 0;
let ticks = 0;
let themeFor: Theme | undefined;
let away: ((e: Event) => void) | undefined;
const focusState = { on: false, start: 0, end: 0, lostAt: 0 };

function ensureCss(doc: Document) {
	if (doc.getElementById(`${ID}-css`)) return;
	const st = doc.createElement('style');
	st.id = `${ID}-css`;
	st.textContent = CSS;
	doc.head.appendChild(st);
}

function closePop() {
	if (away && pop) {
		pop.ownerDocument.removeEventListener('mousedown', away, true);
		pop.ownerDocument.removeEventListener('wheel', away, true);
	}
	away = undefined;
	pop?.remove();
	pop = undefined;
	if (el?.id === PILL) {
		el.classList.remove('open');
		api = undefined;
	}
	flush();
}

function cleanup() {
	closePop();
	el?.remove();
	el = undefined;
	api = undefined;
	placedAs = '';
	focusState.on = false;
}

function openPop(doc: Document, appid: number) {
	if (pop) return closePop();
	pop = doc.createElement('div');
	pop.id = POP;
	applyTheme(doc, effectiveTheme(getSettings()), pop, 'notes');
	doc.body.appendChild(pop);
	api = wire(pop, appid, true, closePop);
	const r = el!.getBoundingClientRect();
	const vw = doc.documentElement.clientWidth;
	pop.style.top = `${Math.round(r.bottom + 8)}px`;
	pop.style.left = `${Math.round(Math.max(12, Math.min(r.left, vw - pop.offsetWidth - 12)))}px`;
	el!.classList.add('open');
	if (pop.classList.contains('qn-viewing')) {
		// open on the formatted note; keep focus in the pop-up so Esc still closes it
		pop.tabIndex = -1;
		pop.style.outline = 'none';
		pop.focus();
	} else api.ta()?.focus();
	// a click anywhere else, or scrolling the page with the mouse, closes it
	away = (e: Event) => {
		const t = e.target as Node;
		if (e.type === 'mousedown' && (pop?.contains(t) || el?.contains(t))) return;
		if (e.type === 'wheel' && pop?.contains(t)) return;
		closePop();
	};
	doc.addEventListener('mousedown', away, true);
	doc.addEventListener('wheel', away, true);
}

/** Put focus back if Steam redrew the column while you were typing. */
function restoreFocus() {
	if (!focusState.on || !api) return;
	focusState.on = false;
	const t = api.ta();
	if (!t) return;
	// only if nothing else took focus meanwhile, and only right after the redraw
	const active = t.ownerDocument.activeElement;
	if (Date.now() - focusState.lostAt > 1500 || (active && active !== t.ownerDocument.body)) return;
	focusState.on = true;
	t.focus();
	try {
		t.setSelectionRange(focusState.start, focusState.end);
	} catch {}
}

/** Where "top of the column" is: right under the price plugin's card when that card is at the top, else the very top. */
function topSpot(column: HTMLElement): Node | null {
	const kids = Array.from(column.children).filter((k) => k !== el);
	const first = kids[0] ?? null;
	return first && first.id === 'sph-lib-card' ? first.nextSibling === el ? el.nextSibling : first.nextSibling : first;
}

function mountSide(doc: Document, s: Settings, appid: number, side: { column: HTMLElement; inset: number }) {
	if (!el || el.id !== ID) {
		cleanup();
		el = doc.createElement('div');
		el.id = ID;
		el.className = 'qn-side';
		applyTheme(doc, effectiveTheme(s), el, 'notes');
		api = wire(el, appid, false);
		if (s.collapsed) el.classList.add('qn-folded');
	}
	el.style.margin = side.inset ? `0 ${side.inset}px 18px` : '';
	if (s.placement === 'sideBottom') side.column.appendChild(el);
	else {
		// top of the column, just under the price plugin's ratings card if it is there (same order every time)
		side.column.insertBefore(el, topSpot(side.column));
	}
	placedAs = s.placement;
	tries = 0;
	restoreFocus();
	if (api && api.editing() && api.ta() !== doc.activeElement) api.leave();
}

function mountPill(doc: Document, s: Settings, appid: number, hero: HTMLElement) {
	if (!el || el.id !== PILL) {
		cleanup();
		el = doc.createElement('button');
		el.id = PILL;
		applyTheme(doc, effectiveTheme(s), el, 'notes');
		el.innerHTML = `<span>Quick Notes</span><i></i>`;
		el.addEventListener('click', (e) => {
			e.stopPropagation();
			openPop(doc, appid);
		});
	}
	el.classList.toggle('has', filledCount(appid, s) > 0);
	if (getComputedStyle(hero).position === 'static') hero.style.position = 'relative';
	hero.appendChild(el);
	pillClear(doc);
}

/** Don't sit on top of the price plugin's header card if it uses the same corner. */
function pillClear(doc: Document) {
	if (!el || el.id !== PILL || !el.parentElement) return;
	const hero = el.parentElement;
	const card = doc.getElementById('sph-lib-card');
	let top = '';
	if (card && hero.contains(card)) {
		const c = card.getBoundingClientRect();
		const h = hero.getBoundingClientRect();
		if (c.left - h.left < 200 && c.top - h.top < 60) top = `${Math.round(c.bottom - h.top + 8)}px`;
	}
	if (el.style.top !== top) el.style.top = top;
}

export function tick() {
	ticks++;
	const s = getSettings();
	const doc = mainDocument();
	const appid = currentAppId();
	if (!doc || !appid || s.placement === 'off') {
		if (el || pop) cleanup();
		current = 0;
		return;
	}
	if (doc.visibilityState === 'hidden') return; // Steam minimised: nothing to do
	// nothing is read until you first open a game page (keeps memory near zero until then)
	if (!isLoaded()) loadNotes();
	if (!settingsLoadedOk() && ticks % 5 === 0) loadSettings();
	if (s.matchSph && !sphChecked()) {
		loadSph(); // wait for its colours once, so the panel never flashes the wrong look
		return;
	}
	if (appid !== current) {
		// follow colour changes made in the suite settings: re-read once per game page
		if (s.matchSph) loadSph(true);
		cleanup();
		flush();
		current = appid;
		tab = pickTab(appid, s);
		missSince = Date.now();
		tries = 0;
	}
	// Steam removed the panel while you were typing (removal doesn't always fire focusout)
	if (el && !el.isConnected && focusState.on && !focusState.lostAt) focusState.lostAt = Date.now();
	const th = effectiveTheme(s);
	if (themeFor !== th || !doc.getElementById('sqn-theme')) {
		applyTheme(doc, th);
		themeFor = th;
	}
	if (el?.isConnected) {
		// keep the order next to the ratings card (only when you're not typing, moving would drop focus)
		if (el.id === ID && s.placement === 'sideTop' && !focusState.on && el.parentElement) {
			// first in the column, or second right after the price plugin's card
			const kids = Array.from(el.parentElement.children);
			const i = kids.indexOf(el);
			const ok = i === 0 ? kids[1]?.id !== 'sph-lib-card' : i === 1 && kids[0].id === 'sph-lib-card';
			if (!ok) el.parentElement.insertBefore(el, topSpot(el.parentElement));
		}
		// the price plugin's header card may arrive after the Notes button: keep them apart
		if (el.id === PILL && ticks % 2 === 0) pillClear(doc);
		// sections Steam adds later (DLC, trading cards...) would end up below a bottom panel
		if (el.id === ID && s.placement === 'sideBottom' && !focusState.on) {
			const next = el.nextElementSibling;
			if (next && next.id !== 'sph-lib-card') el.parentElement!.appendChild(el);
		}
		if (placedAs === s.placement) return;
		// showing the header button as a fallback: look for the column again now and then
		// (every 5 s for the first minute on this game, then not again until you open another game)
		if (placedAs === 'fallback' && (ticks % 5 || pop || Date.now() - missSince > 65000)) return;
	}
	// after many misses only look every 5 s, so a page without these spots costs nothing
	if (++tries > 10 && (ticks % 5 || Date.now() - missSince > 65000)) return; // give up after a minute on this game
	ensureCss(doc);

	if (s.placement !== 'hero') {
		const side = sideColumn(doc, ID, true);
		if (side) return mountSide(doc, s, appid, side);
		if (el?.isConnected && placedAs === 'fallback') return;
		// page still drawing: wait a few seconds, then fall back to the header image
		if (Date.now() - missSince < 5000) return;
	}
	const hero = heroContainer(doc, appid);
	if (!hero) return;
	mountPill(doc, s, appid, hero);
	placedAs = s.placement === 'hero' ? 'hero' : 'fallback';
	tries = 0;
}

/** true once the Library panel runs (it then keeps the shared copy of the notes up to date itself) */
export let panelStarted = false;

export async function startPanel() {
	panelStarted = true;
	// only the small settings file is read at start; notes and colours load on the first game page
	await loadSettings().catch(() => {});
	onNotesChange((src) => {
		if (el?.id === PILL && current) el.classList.toggle('has', filledCount(current, getSettings()) > 0);
		if (!api || !current) return;
		// changed somewhere else (the menu, the in-game overlay): show it. Typing in this box never gets here, as the
		// saved text is then the same as the box's (only blanks are not kept: those are left in the box)
		const t = api.ta();
		const v = getNote(current)?.tabs[tab] ?? '';
		if (t && t.value !== v && (t.value.trim() || v.trim()) && (src !== 'load' || t !== t.ownerDocument.activeElement)) {
			// changed in the menu (e.g. deleted): always show it, keeping the cursor where it was
			const [a, b] = [t.selectionStart, t.selectionEnd];
			t.value = v;
			try {
				t.setSelectionRange(Math.min(a, v.length), Math.min(b, v.length));
			} catch {}
		}
		api.marks();
		api.status();
		api.sync();
	});
	onSettingsChange((quiet) => !quiet && cleanup()); // rebuild with the new tabs / size / colours
	onPulse(() => {
		try {
			tick();
		} catch (e) {
			console.warn('[Quick Notes]', e);
		}
	});
	// save straight away if Steam is closing
	W.addEventListener?.('beforeunload', () => flush());
}
