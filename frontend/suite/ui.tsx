// The controls of Vaporkit's settings pages: one set for every page, in Vaporkit's own colours (--sph-*).
//
// The pages used Steam's own rows, switches and buttons before. Those keep Steam's blue whatever colours are
// chosen, and each page laid them out in its own way. These take the same props, so a page only changes its import.
import { tr } from './i18n';
import { Children, createContext, CSSProperties, isValidElement, ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Id of the text that names the switch in a row (read out by screen readers). */
const NameId = createContext<string | undefined>(undefined);
let lastId = 0;
const useNameId = () => useState(() => `vk-n${++lastId}`)[0];

/** One switch for the whole window (header, cards, rows). */
export const Toggle = ({ value, onChange, disabled, label }: { value: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label?: string }) => {
	const name = useContext(NameId);
	return (
		<button
			type="button"
			className="vk-sw"
			role="switch"
			aria-checked={!!value}
			aria-label={label}
			aria-labelledby={label ? undefined : name}
			disabled={disabled}
			onClick={(e) => {
				e.stopPropagation();
				onChange?.(!value);
			}}
			onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
		/>
	);
};

export const DialogButton = ({ children, onClick, disabled, style, title, primary }: { children?: ReactNode; onClick?: (e: any) => void; disabled?: boolean; style?: CSSProperties; title?: string; primary?: boolean }) => (
	<button type="button" className={`vk-btn${primary ? ' pri' : ''}`} disabled={disabled} style={style} title={title} onClick={onClick}>
		{children}
	</button>
);

/** A button that puts things back or throws them away: the first press only asks, a second one within 4 s does it. */
export const ConfirmButton = ({ children, onClick, ask = 'Press again to reset', ...rest }: { children?: ReactNode; onClick: () => void; /** what the button says after the first press */ ask?: string; disabled?: boolean; style?: CSSProperties; title?: string }) => {
	const [asked, setAsked] = useState(0);
	const timer = useRef<any>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	return (
		<DialogButton
			{...rest}
			primary={asked > 0}
			onClick={() => {
				if (!asked) {
					setAsked(Date.now());
					timer.current = setTimeout(() => setAsked(0), 4000);
				} else if (Date.now() - asked > SLIP) {
					clearTimeout(timer.current);
					setAsked(0);
					onClick();
				}
			}}
		>
			{asked ? ask : children}
		</DialogButton>
	);
};
/** A second click this soon (ms) belongs to a double click, not to an answer. */
export const SLIP = 500;

export const TextField = ({ value, onChange, label, placeholder }: { value: string; onChange: (e: any) => void; label?: string; placeholder?: string }) => (
	<input className="vk-in" type="text" value={value} placeholder={placeholder ?? label} aria-label={label ?? placeholder} spellCheck={false} onChange={onChange} />
);

/** Room kept between an open list and the edge of the window (px). */
const EDGE = 8;

/**
 * A choice out of a list. The list is Vaporkit's own: Steam's is drawn outside this window, under it, and has to be
 * found and lifted by Steam's class names, so on some PCs it opened where nobody could see it.
 * It is shown as a popover: always on top, never cut off by the page it is in.
 */
export const Dropdown = ({ rgOptions, selectedOption, onChange, disabled }: { rgOptions: { data: any; label: ReactNode }[]; selectedOption: any; onChange: (o: any) => void; disabled?: boolean }) => {
	const name = useContext(NameId);
	const id = useNameId();
	const [open, setOpen] = useState(false);
	const [at, setAt] = useState(0);
	const btn = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const typed = useRef({ text: '', when: 0 });
	const picked = rgOptions.findIndex((o) => o.data === selectedOption);
	const shown = open && !disabled && rgOptions.length > 0;
	const show = () => {
		setAt(Math.max(0, picked));
		setOpen(true);
		btn.current?.focus();
	};
	const pick = (i: number) => {
		setOpen(false);
		if (rgOptions[i] && i !== picked) onChange(rgOptions[i]);
	};

	useLayoutEffect(() => {
		const box = list.current;
		const b = btn.current;
		const win = b?.ownerDocument.defaultView;
		if (!shown || !box || !b || !win) return undefined;
		try {
			(box as any).showPopover?.();
		} catch {}
		let top = 0;
		// under its field, or above it where there is more room
		const place = () => {
			const r = b.getBoundingClientRect();
			const below = win.innerHeight - r.bottom - EDGE - 4;
			const above = r.top - EDGE - 4;
			const down = below >= Math.min(box.scrollHeight + 2, 320) || below >= above;
			box.style.left = `${r.left}px`;
			box.style.width = `${r.width}px`;
			box.style.maxHeight = `${Math.max(80, Math.min(320, down ? below : above))}px`;
			box.style.top = down ? `${r.bottom + 4}px` : 'auto';
			box.style.bottom = down ? 'auto' : `${win.innerHeight - r.top + 4}px`;
			top = r.top;
		};
		place();
		const since = Date.now();
		const off = (e: Event) => {
			if (e.type === 'scroll' && (e.target === box || Math.abs(b.getBoundingClientRect().top - top) < 1)) return;
			// the page was still rolling when the field was clicked: the list goes along. Scrolled later on: it closes
			if (e.type === 'scroll' && Date.now() - since < 400) place();
			else setOpen(false);
		};
		win.addEventListener('scroll', off, true);
		win.addEventListener('resize', off);
		return () => {
			win.removeEventListener('scroll', off, true);
			win.removeEventListener('resize', off);
		};
	}, [shown]);
	useLayoutEffect(() => {
		if (shown) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
	}, [shown, at]);

	const onKey = (e: any) => {
		const last = rgOptions.length - 1;
		const step: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8, Home: 0, End: last };
		if (e.key === 'Tab') return void setOpen(false);
		if (e.ctrlKey || e.metaKey) return;
		if (e.key === 'Escape') {
			if (!shown) return;
			setOpen(false);
		} else if (e.key === 'Enter' || e.key === ' ') {
			if (shown) pick(at);
			else show();
		} else if (e.key in step) {
			if (shown) setAt(Math.min(last, Math.max(0, step[e.key])));
			else show();
		} else if (shown && e.key.length === 1) {
			// typing the start of a name goes to it (as it is written on the screen, in any language)
			const now = Date.now();
			const t = typed.current;
			t.text = (now - t.when < 800 ? t.text : '') + e.key.toLowerCase();
			t.when = now;
			const i = [...(list.current?.children ?? [])].findIndex((c) => (c.textContent ?? '').trim().toLowerCase().startsWith(t.text));
			if (i >= 0) setAt(i);
		} else return;
		e.preventDefault();
		e.stopPropagation();
	};

	return (
		<div className="vk-dd">
			<button
				ref={btn}
				type="button"
				className="vk-pick"
				id={id}
				role="combobox"
				aria-haspopup="listbox"
				aria-expanded={shown}
				aria-controls={shown ? `${id}-list` : undefined}
				aria-activedescendant={shown ? `${id}-${at}` : undefined}
				aria-labelledby={name ? `${name} ${id}` : undefined}
				disabled={disabled}
				onClick={() => (shown ? setOpen(false) : show())}
				onKeyDown={onKey}
				onBlur={() => setOpen(false)}
			>
				<span>{rgOptions[picked]?.label}</span>
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
			</button>
			{shown && (
				// (pressing the mouse in the list must not take the focus from the field: that closes it)
				<div ref={list} id={`${id}-list`} className="vk-menu" role="listbox" aria-labelledby={name} {...({ popover: 'manual' } as any)} onMouseDown={(e) => e.preventDefault()}>
					{rgOptions.map((o, i) => (
						<div key={i} id={`${id}-${i}`} role="option" aria-selected={i === picked} className={i === at ? 'at' : undefined} onMouseMove={() => i !== at && setAt(i)} onClick={() => pick(i)}>
							{o.label}
						</div>
					))}
				</div>
			)}
		</div>
	);
};

/**
 * One settings row. A switch or a drop-down on its own always sits at the end of the row, whatever the page asked
 * for, so every page reads the same way: what it is on one side, the choice on the other.
 */
export const Field = ({ label, description, children, childrenLayout }: { label?: ReactNode; description?: ReactNode; children?: ReactNode; childrenLayout?: 'inline' | 'below' }) => {
	const id = useNameId();
	const kids = Children.toArray(children);
	const only = kids.length === 1 && isValidElement(kids[0]) ? (kids[0] as any).type : undefined;
	const isButton = (t: unknown) => t === DialogButton || t === ConfirmButton;
	// up to three buttons side by side belong at the end of the row too
	const inner = only === 'div' ? Children.toArray((kids[0] as any).props.children) : [];
	const pair = inner.length > 0 && inner.length < 4 && inner.every((k) => isValidElement(k) && isButton(k.type));
	const side = only === Toggle || isButton(only) || pair ? 'end' : only === Dropdown ? 'pick' : childrenLayout === 'inline' ? 'end' : 'below';
	return (
		<div className={`vk-row ${side}${pair && inner.length > 1 ? ' many' : ''}`}>
			<div className="vk-tx">
				{label !== undefined && <div className="vk-l" id={id}>{label}</div>}
				{description && <div className="vk-d">{description}</div>}
			</div>
			{kids.length > 0 && <div className="vk-c"><NameId.Provider value={label !== undefined ? id : undefined}>{children}</NameId.Provider></div>}
		</div>
	);
};

/** The tabs of a page: always one row, all the same width. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (t: any) => void }) {
	return (
		<div className="vk-tabs" role="tablist" style={{ gridTemplateColumns: `repeat(${tabs.length},minmax(0,1fr))` }}>
			{tabs.map(([id, label]) => (
				<button key={id} type="button" role="tab" aria-selected={value === id} title={label} onClick={() => onChange(id)}>
					{label}
				</button>
			))}
		</div>
	);
}

/** A list of parts to switch on or off and to put in order: switch and name on one side, the arrows on the other. */
export function OrderList<T extends { id: string; on: boolean }>({ items, name, onChange }: { items: T[]; name: (it: T) => ReactNode; onChange: (n: T[]) => void }) {
	const id = useNameId();
	const move = (i: number, d: number) => {
		const list = [...items];
		[list[i], list[i + d]] = [list[i + d], list[i]];
		onChange(list);
	};
	return (
		<div className="vk-list">
			{items.map((it, i) => (
				<div key={it.id} className={`vk-item${it.on ? '' : ' off'}`}>
					<NameId.Provider value={`${id}-${it.id}`}>
						<Toggle value={it.on} onChange={(v) => onChange(items.map((x) => (x.id === it.id ? { ...x, on: v } : x)))} />
					</NameId.Provider>
					<span className="nm" id={`${id}-${it.id}`}>{name(it)}</span>
					<button type="button" className="vk-ar" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
						<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10l4-4 4 4" /></svg>
					</button>
					<button type="button" className="vk-ar" aria-label="Move down" title="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
						<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
					</button>
				</div>
			))}
		</div>
	);
}

/** Several switches that belong together, two on a row: name on one side, switch on the other. */
export const Ticks = ({ items, disabled, onChange }: { items: { id: string | number; label: string; on: boolean; hint?: string }[]; disabled?: boolean; onChange: (id: any, on: boolean) => void }) => {
	const id = useNameId();
	return (
		<div className="vk-ticks">
			{items.map((it) => (
				<div key={it.id} title={it.hint}>
					<span id={`${id}-${it.id}`}>{it.label}</span>
					<NameId.Provider value={`${id}-${it.id}`}>
						<Toggle value={it.on} disabled={disabled} onChange={(v) => onChange(it.id, v)} />
					</NameId.Provider>
				</div>
			))}
		</div>
	);
};

/** A choice out of many, all visible at once (countries). */
export const Chip = ({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) => (
	<button type="button" className="vk-chip" aria-pressed={on} disabled={disabled} onClick={onClick}>
		{children}
	</button>
);

/** What the last change did. Stays in view at the bottom of the page however far it is scrolled. */
export const Msg = (p: { text?: string; bad?: boolean }) => {
	const [hide, setHide] = useState(false);
	const bad = p.bad || /could ?n[o'’]t|(does|did|is|was)n['’]t (look|let|saved?)|not saved|failed/i.test(p.text ?? '');
	// a new object arrives with every change on the page, also when the words are the same
	useEffect(() => {
		setHide(false);
		if (!p.text || bad) return undefined;
		const t = setTimeout(() => setHide(true), 6000);
		return () => clearTimeout(t);
	}, [p]);
	return p.text && !hide ? (
		<div className={`vk-msg${bad ? ' bad' : ''}`} role="status">
			<span>{p.text}</span>
			{bad && (
				<button type="button" aria-label="Close" title="Close" onClick={() => setHide(true)}>
					✕
				</button>
			)}
		</div>
	) : null;
};

/** One colour: typed as six digits, or picked from the ready-made ones. */
export const ColorRow = ({ label, value, quick, onChange, onReset }: { label: ReactNode; value: string; quick: string[]; onChange: (v: string) => void; onReset?: () => void }) => {
	const [text, setText] = useState(value);
	const [last, setLast] = useState(value);
	if (value !== last) {
		setLast(value);
		setText(value);
	}
	return (
		<Field label={label} childrenLayout="below">
			<div className="vk-col">
				<span className="now" style={{ background: value }} />
				<TextField
					label={typeof label === 'string' ? label : value}
					value={text}
					onChange={(e: any) => {
						const v = String(e?.target?.value ?? '').trim();
						setText(v);
						if (/^#?[0-9a-f]{6}$/i.test(v)) onChange((v.startsWith('#') ? v : `#${v}`).toLowerCase());
					}}
				/>
				{quick.map((c) => (
					<button key={c} type="button" title={c} aria-label={c} aria-pressed={c.toLowerCase() === value.toLowerCase()} style={{ background: c }} onClick={() => onChange(c)} />
				))}
				{onReset && (
					<DialogButton style={{ marginInlineStart: 'auto' }} onClick={onReset}>
						Default
					</DialogButton>
				)}
			</div>
		</Field>
	);
};

/** A small heading between rows. */
export const Section = ({ title }: { title: string }) => <h3 className="vk-sec">{title}</h3>;

const FOCUS = 'outline:2px solid var(--sph-accent,#1a9fff);outline-offset:2px';
/** "21 features on" with the number in bold; translated as one text, because the word follows the number in Arabic. */
export function Counted({ n, text }: { n: number; text: string }) {
	const t = tr(`${n} ${text}`);
	const num = String(n);
	return t.startsWith(num) ? (
		<span data-no-i18n="">
			<b>{num}</b>
			{t.slice(num.length)}
		</span>
	) : (
		<b data-no-i18n="">{t}</b>
	);
}

export const UI_CSS = `
.vk-sw{all:unset;box-sizing:border-box;position:relative;display:inline-block;width:42px;height:24px;border-radius:12px;flex:none;cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.1));box-shadow:inset 0 0 0 1px var(--sph-faint,#6b7580);transition:background .15s,box-shadow .15s}
.vk-sw::after{content:"";position:absolute;top:4px;inset-inline-start:4px;width:16px;height:16px;border-radius:50%;background:var(--sph-muted,#8f98a0);transition:transform .15s,background .15s}
.vk-sw:not(:disabled):hover{box-shadow:inset 0 0 0 1px var(--sph-accent,#1a9fff)}
.vk-sw[aria-checked=true]{background:var(--sph-accent,#1a9fff);box-shadow:none}
.vk-sw[aria-checked=true]::after{transform:translateX(18px);background:var(--sph-accent-ink,#fff)}
:is([dir=rtl] .vk-sw,.vk-sw:dir(rtl))[aria-checked=true]::after{transform:translateX(-18px)}
.vk-sw:disabled{opacity:.4;cursor:default}
.vk-sw:focus-visible,.vk-btn:focus-visible,.vk-tabs button:focus-visible{${FOCUS}}
.vk-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:32px;padding:4px 14px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.08));box-shadow:inset 0 0 0 1px var(--sph-line,rgba(255,255,255,.09));color:var(--sph-strong,#fff);font-size:13px;line-height:1.3;text-align:center;transition:background .12s}
.vk-btn:not(:disabled):hover{background:var(--sph-hover,rgba(255,255,255,.14))}
.vk-btn.pri{background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff);box-shadow:none}
.vk-btn.pri:not(:disabled):hover{background:var(--sph-accent,#1a9fff);filter:brightness(1.08)}
.vk-btn:disabled{opacity:.4;cursor:default}
.vk-in{box-sizing:border-box;width:100%;min-width:0;height:34px;margin:0;padding:0 12px;border:1px solid var(--sph-line,rgba(255,255,255,.12));border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-tile,rgba(0,0,0,.25));color:var(--sph-strong,#fff);font:inherit;outline:none}
.vk-in:hover{border-color:var(--sph-faint,#6b7580)}
.vk-in:focus{border-color:var(--sph-accent,#1a9fff)}
.vk-in:focus-visible,.vk-pick:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:1px}
.vk-col{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.vk-col .now{width:32px;height:32px;box-sizing:border-box;flex:none;border-radius:max(var(--sph-radius-sm,4px),3px);border:1px solid rgba(255,255,255,.4)}
.vk-col .vk-in{width:110px;direction:ltr}
.vk-col button:not(.vk-btn){all:unset;box-sizing:border-box;width:22px;height:22px;border-radius:50%;cursor:pointer;border:1px solid rgba(255,255,255,.4)}
.vk-col button[aria-pressed=true],.vk-col button:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:2px}
.vk-in::placeholder{color:var(--sph-muted,#8f98a0)}
.vk-row{box-sizing:border-box;display:grid;gap:10px 20px;align-items:center;min-height:62px;margin:0 0 8px;padding:13px 16px;border-radius:var(--sph-radius,4px);background:var(--sph-fill,rgba(255,255,255,.05));box-shadow:inset 0 0 0 1px var(--sph-line,rgba(255,255,255,.07))}
.vk-row.end{grid-template-columns:minmax(0,1fr) fit-content(68%)}
.vk-row.pick{grid-template-columns:minmax(0,1fr) minmax(0,320px)}
.vk-row.below{grid-template-columns:minmax(0,1fr)}
.vk-tx{min-width:0}
.vk-l{color:var(--sph-strong,#fff);font-size:14px;line-height:1.4}
.vk-d{margin-top:2px;color:var(--sph-muted,#8f98a0);font-size:12.5px;line-height:1.45;overflow-wrap:anywhere}
.vk-c{min-width:0}
.vk-row.end>.vk-c{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.vk-row.end>.vk-c>div{justify-content:flex-end}
.vk-dd{min-width:0;width:100%}
.vk-pick{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;min-height:34px;padding:3px 12px;cursor:pointer;border:1px solid var(--sph-line,rgba(255,255,255,.12));border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-tile,rgba(0,0,0,.25));color:var(--sph-strong,#fff);font-size:13px;line-height:1.3}
.vk-pick:not(:disabled):hover,.vk-pick:focus,.vk-pick[aria-expanded=true]{border-color:var(--sph-accent,#1a9fff)}
.vk-pick:disabled{opacity:.4;cursor:default}
.vk-pick span{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere}
.vk-pick svg{width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;opacity:.7}
.vk-menu{position:fixed;inset:auto;z-index:20;box-sizing:border-box;margin:0;padding:4px;overflow:auto;overscroll-behavior:contain;-webkit-app-region:no-drag;border:1px solid var(--sph-line,rgba(255,255,255,.14));border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-page,#23262e);box-shadow:0 12px 32px rgba(0,0,0,.6);color:var(--sph-text,#c6d4df);font-size:13px;line-height:1.35}
.vk-menu>div{padding:7px 10px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;overflow-wrap:anywhere}
.vk-menu>.at{background:var(--sph-hover,rgba(255,255,255,.12));color:var(--sph-strong,#fff)}
.vk-menu>[aria-selected=true]{color:var(--sph-strong,#fff);box-shadow:inset 0 0 0 1px var(--sph-accent,#1a9fff)}
.vk-tabs{display:grid;gap:4px;margin:0 0 14px;padding:4px;border-radius:calc(max(var(--sph-radius-sm,4px),3px) + 3px);background:var(--sph-tile,rgba(0,0,0,.25));box-shadow:inset 0 0 0 1px var(--sph-line,rgba(255,255,255,.07))}
.vk-tabs button{all:unset;box-sizing:border-box;height:32px;line-height:32px;padding:0 8px;border-radius:max(var(--sph-radius-sm,4px),3px);text-align:center;cursor:pointer;color:var(--sph-muted,#8f98a0);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .12s,color .12s}
.vk-tabs button:hover{color:var(--sph-strong,#fff);background:var(--sph-fill,rgba(255,255,255,.06))}
.vk-tabs button[aria-selected=true]{background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff);font-weight:500}
.vk-list{display:grid;gap:4px}
.vk-item{display:grid;grid-template-columns:auto minmax(0,1fr) 30px 30px;gap:12px;align-items:center;min-height:38px;padding:3px 4px 3px 0;border-top:1px solid var(--sph-line,rgba(255,255,255,.07))}
.vk-item:first-child{border-top:0}
.vk-item .nm{color:var(--sph-strong,#fff);font-size:13px}
.vk-item.off .nm{color:var(--sph-muted,#8f98a0)}
.vk-ar{all:unset;box-sizing:border-box;width:30px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.08));color:var(--sph-strong,#fff)}
.vk-ar+.vk-ar{margin-inline-start:-6px}
.vk-ar:not(:disabled):hover{background:var(--sph-hover,rgba(255,255,255,.14))}
.vk-ar:disabled{opacity:.3;cursor:default}
.vk-ar:focus-visible,.vk-chip:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:1px}
.vk-ar svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.vk-chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:6px}
.vk-chips.three{grid-template-columns:repeat(3,minmax(0,1fr))}
.vk-chip{all:unset;box-sizing:border-box;height:32px;line-height:32px;padding:0 10px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.06));color:var(--sph-text,#c6d4df);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vk-chip b{display:inline-block;width:24px;font-size:10.5px;font-weight:600;color:var(--sph-muted,#8f98a0)}
.vk-chip:not(:disabled):hover{background:var(--sph-hover,rgba(255,255,255,.12))}
.vk-chip[aria-pressed=true]{background:var(--sph-accent-soft,rgba(26,159,255,.16));box-shadow:inset 0 0 0 1px var(--sph-accent,#1a9fff);color:var(--sph-strong,#fff)}
.vk-chip:disabled{opacity:.4;cursor:default}
.vk-msg{position:sticky;bottom:0;z-index:3;display:flex;justify-content:center;margin-top:10px;pointer-events:none}
.vk-msg span{max-width:100%;box-sizing:border-box;padding:8px 16px;border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-bg,#23262e);box-shadow:inset 0 0 0 1px var(--sph-accent,#1a9fff),0 8px 24px rgba(0,0,0,.45);color:var(--sph-strong,#fff);font-size:12.5px;overflow-wrap:anywhere}
.vk-msg button{all:unset;pointer-events:auto;cursor:pointer;margin-inline-start:6px;width:30px;text-align:center;border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-bg,#23262e);box-shadow:inset 0 0 0 1px var(--sph-bad,#ff7b7b);color:var(--sph-strong,#fff)}
.vk-msg button:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:1px}
.vk-msg.bad span{box-shadow:inset 0 0 0 1px var(--sph-bad,#ff5a5a),0 8px 24px rgba(0,0,0,.45)}
.vk-sec{margin:20px 0 8px;color:var(--sph-muted,#8f98a0);font-size:11.5px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase}
.vk-sec:first-child{margin-top:2px}
@media (max-width:1100px){.vk-row.pick{grid-template-columns:minmax(0,1fr) minmax(0,250px)}}
@media (max-width:860px){.vk-tabs{display:flex;flex-wrap:wrap}.vk-tabs button{flex:1 1 auto}}
@media (max-width:760px){.vk-row.pick,.vk-row.end.many{grid-template-columns:minmax(0,1fr)}.vk-chip{height:auto;min-height:32px;padding:4px 8px;line-height:1.3;display:flex;align-items:center;white-space:normal}}
.vk-ticks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.vk-ticks>div{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:6px 10px;border-radius:max(var(--sph-radius-sm,4px),3px);background:var(--sph-tile,rgba(0,0,0,.25))}
.vk-ticks span{min-width:0;overflow-wrap:anywhere}
`;
