// Light Markdown for Quick Notes: **bold**, *italic*, ~~strike~~, `code`, # headings,
// - bullets, 1. numbers, - [ ] checkboxes, [links](https://…), bare https:// links, ``` blocks, ---.
// The note text is never turned into HTML: it is parsed into a small tree and drawn with
// createElement / text nodes (or React), so nothing in a note can run or load anything.
// Plain notes stay as they were: a line that isn't markup is shown as typed (spaces kept).

export type Inline =
	| { k: 'text'; v: string }
	| { k: 'code'; v: string }
	| { k: 'b' | 'i' | 's'; c: Inline[] }
	| { k: 'a'; href: string; c: Inline[] };

export type Block =
	| { k: 'blank'; line: number }
	| { k: 'p'; line: number; c: Inline[] }
	| { k: 'h'; line: number; level: number; c: Inline[] }
	| { k: 'li'; line: number; depth: number; num?: string; check?: boolean; c: Inline[] }
	| { k: 'hr'; line: number }
	| { k: 'code'; line: number; lines: string[] };

const MAX_DEPTH = 6;
const MAX_NEST = 6; // bold inside italic inside a link…

/** http/https only, no spaces or control characters; returns the cleaned URL or '' */
export function safeUrl(raw: string): string {
	const u = String(raw ?? '').trim();
	if (!/^https?:\/\/[^\s/?#]+/i.test(u) || /[\u0000-\u0020\u007f<>"'`\\]/.test(u) || u.length > 2000) return '';
	try {
		const p = new URL(u);
		if (p.protocol !== 'http:' && p.protocol !== 'https:') return '';
		return p.href;
	} catch {
		return '';
	}
}

const isAlnum = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
const PUNCT = /[!-\/:-@\[-`{-~]/;

/** Parse one line of inline markup. */
export function parseInline(s: string, nest = 0, inLink = false): Inline[] {
	const out: Inline[] = [];
	let buf = '';
	const push = (n: Inline) => {
		if (buf) out.push({ k: 'text', v: buf });
		buf = '';
		out.push(n);
	};
	// "no closer after here" cache: if a search failed once, later searches (which start later) fail too
	const none = new Set<string>();
	const findCloser = (delim: string, from: number): number => {
		if (none.has(delim)) return -1;
		for (let j = s.indexOf(delim, from); j !== -1; j = s.indexOf(delim, j + 1)) {
			// closer: not after a space, not followed by a letter/number (so snake_case and 2*3*4 stay text)
			// and the run is exactly this long (so *** or a ** inside * isn't cut in half)
			const c = delim[0];
			if (!isSpace(s[j - 1]) && !isAlnum(s[j + delim.length]) && s[j - 1] !== c && s[j + delim.length] !== c) return j;
		}
		none.add(delim);
		return -1;
	};
	let i = 0;
	while (i < s.length) {
		const c = s[i];
		// \* writes a literal *
		if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) {
			buf += s[i + 1];
			i += 2;
			continue;
		}
		if (c === '`') {
			let n = 1;
			while (s[i + n] === '`') n++;
			const fence = '`'.repeat(n);
			const key = 'code' + n;
			let j = none.has(key) ? -1 : s.indexOf(fence, i + n);
			while (j !== -1 && s[j + n] === '`') j = s.indexOf(fence, j + n + 1);
			if (j === -1) {
				none.add(key);
				buf += fence;
				i += n;
				continue;
			}
			let v = s.slice(i + n, j);
			if (v.length > 2 && v[0] === ' ' && v[v.length - 1] === ' ') v = v.slice(1, -1);
			push({ k: 'code', v });
			i = j + n;
			continue;
		}
		if (c === '[' && !inLink && nest < MAX_NEST) {
			const close = s.indexOf(']', i + 1);
			if (close !== -1 && close - i <= 500 && s[close + 1] === '(') {
				const end = s.indexOf(')', close + 2);
				if (end !== -1 && end - close <= 2002) {
					const href = safeUrl(s.slice(close + 2, end));
					const label = s.slice(i + 1, close);
					if (href && label.trim()) {
						push({ k: 'a', href, c: parseInline(label, nest + 1, true) });
						i = end + 1;
						continue;
					}
				}
			}
		}
		if ((c === 'h' || c === 'H') && !inLink && !isAlnum(s[i - 1])) {
			const m = /^https?:\/\/[^\s<>"'`]+/i.exec(s.slice(i, i + 2000));
			if (m) {
				let url = m[0];
				// leave sentence punctuation outside the link; keep a ")" that closes a "(" in the URL
				while (/[.,;:!?'")\]]$/.test(url)) {
					if (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) break;
					url = url.slice(0, -1);
				}
				const href = safeUrl(url);
				if (href) {
					push({ k: 'a', href, c: [{ k: 'text', v: url }] });
					i += url.length;
					continue;
				}
			}
		}
		if ((c === '*' || c === '_' || c === '~') && nest < MAX_NEST) {
			const two = s[i + 1] === c;
			const delim = c === '~' ? (two ? '~~' : '') : two ? c + c : c;
			// opener: not after a letter/number, and followed by a non-space
			if (delim && !isAlnum(s[i - 1]) && !isSpace(s[i + delim.length]) && s[i - 1] !== c && s[i + delim.length] !== c) {
				const j = findCloser(delim, i + delim.length + 1);
				if (j !== -1) {
					const k = delim === '~~' ? 's' : delim.length === 2 ? 'b' : 'i';
					push({ k, c: parseInline(s.slice(i + delim.length, j), nest + 1, inLink) });
					i = j + delim.length;
					continue;
				}
			}
			// not markup: keep the whole run as text so "***" or "__init__" isn't split oddly
			let n = 1;
			while (s[i + n] === c) n++;
			buf += s.slice(i, i + n);
			i += n;
			continue;
		}
		buf += c;
		i++;
	}
	if (buf) out.push({ k: 'text', v: buf });
	return out;
}

const FENCE = /^[ \t]*```/;
const HR = /^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$/;
const HEAD = /^ {0,3}(#{1,6})[ \t]+(.*)$/;
const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const CHECK = /^\[([ xX])\](?:[ \t]+|$)(.*)$/;
const indentWidth = (ws: string) => ws.replace(/\t/g, '    ').length;

/** Parse a whole note into blocks; every block knows its source line. */
export function parse(text: string): Block[] {
	const lines = String(text ?? '').split('\n');
	const out: Block[] = [];
	let stack: number[] = []; // indent widths of open list levels
	let code: { k: 'code'; line: number; lines: string[] } | undefined;
	lines.forEach((raw, line) => {
		const l = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
		if (code) {
			if (FENCE.test(l)) code = undefined;
			else code.lines.push(l);
			return;
		}
		if (FENCE.test(l)) {
			code = { k: 'code', line, lines: [] };
			out.push(code);
			stack = [];
			return;
		}
		if (!l.trim()) {
			out.push({ k: 'blank', line });
			return; // a blank line keeps the list levels (loose lists)
		}
		if (HR.test(l)) {
			out.push({ k: 'hr', line });
			stack = [];
			return;
		}
		const h = HEAD.exec(l);
		if (h) {
			out.push({ k: 'h', line, level: h[1].length, c: parseInline(h[2].replace(/[ \t]+#+[ \t]*$/, '').trim()) });
			stack = [];
			return;
		}
		const m = LIST.exec(l);
		if (m) {
			const w = indentWidth(m[1]);
			while (stack.length && w < stack[stack.length - 1]) stack.pop();
			if (!stack.length || w > stack[stack.length - 1]) stack.push(w);
			const depth = Math.min(stack.length - 1, MAX_DEPTH);
			const num = /\d/.test(m[2]) ? m[2] : undefined;
			const cb = CHECK.exec(m[3]);
			out.push(cb ? { k: 'li', line, depth, num, check: cb[1] !== ' ', c: parseInline(cb[2]) } : { k: 'li', line, depth, num, c: parseInline(m[3]) });
			return;
		}
		stack = [];
		out.push({ k: 'p', line, c: parseInline(l) });
	});
	return out;
}

/**
 * Tick or untick the checkbox on one line. Returns the new text, or null if that line
 * (in the current text) is not a checkbox, so a stale click never edits the wrong line.
 */
export function toggleCheck(text: string, line: number): string | null {
	const b = parse(text).find((x) => x.line === line);
	if (!b || b.k !== 'li' || b.check === undefined) return null;
	const lines = text.split('\n');
	const m = /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\].*)$/s.exec(lines[line]);
	if (!m) return null;
	lines[line] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
	return lines.join('\n');
}

/**
 * What a toolbar button does to the text: replace [a, b) with `text`, then select [selA, selB).
 * Wrap tools (b, i, code) wrap or unwrap the selection; line tools (h, ul, ol, cb) add or remove
 * the marker on every line the selection touches; link wraps the selection as [text](https://).
 */
export function toolEdit(v: string, a: number, b: number, id: string): { a: number; b: number; text: string; selA: number; selB: number } | null {
	const wrap: Record<string, string> = { b: '**', i: '*', code: '`' };
	if (b < a) [a, b] = [b, a];
	if (wrap[id]) {
		const m = wrap[id];
		const sel = v.slice(a, b);
		if (sel && v.slice(a - m.length, a) === m && v.slice(b, b + m.length) === m && !(m === '*' && v[a - 2] === '*' && v[b + 1] === '*'))
			return { a: a - m.length, b: b + m.length, text: sel, selA: a - m.length, selB: a - m.length + sel.length };
		const inner = sel || (id === 'code' ? 'code' : id === 'b' ? 'bold' : 'italic');
		return { a, b, text: m + inner + m, selA: a + m.length, selB: a + m.length + inner.length };
	}
	if (id === 'link') {
		const sel = v.slice(a, b);
		if (!sel) return { a, b, text: '[text](https://)', selA: a + 1, selB: a + 5 };
		return { a, b, text: `[${sel}](https://)`, selA: a + sel.length + 3, selB: a + sel.length + 11 };
	}
	if (!['h', 'ul', 'ol', 'cb'].includes(id)) return null;
	// whole lines the selection touches (a selection ending right after a newline doesn't take the next line)
	const ls = v.lastIndexOf('\n', a - 1) + 1;
	const endAt = b > a && v[b - 1] === '\n' ? b - 1 : b;
	const e = v.indexOf('\n', endAt);
	const le = e === -1 ? v.length : e;
	const lines = v.slice(ls, le).split('\n');
	const BOX = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\]/;
	const has = (l: string) => {
		if (id === 'h') return /^ {0,3}#{1,6}[ \t]/.test(l);
		if (id === 'cb') return BOX.test(l);
		if (id === 'ol') return /^[ \t]*\d{1,9}[.)][ \t]/.test(l) && !BOX.test(l);
		return /^[ \t]*[-*+][ \t]/.test(l) && !BOX.test(l);
	};
	const marker = /^([ \t]*)(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]*)?)?/;
	const used = lines.filter((l) => l.trim());
	const off = used.length > 0 && used.every(has); // every line already has it: take it off
	let n = 0;
	const text = lines
		.map((l) => {
			if (!l.trim() && lines.length > 1) return l;
			if (id === 'h') {
				const rest = l.replace(/^ {0,3}#{1,6}[ \t]+/, '');
				return off ? rest : `## ${rest}`;
			}
			const m = marker.exec(l)!;
			const rest = l.slice(m[0].length);
			if (off) return m[1] + rest;
			n++;
			return m[1] + (id === 'ul' ? '- ' : id === 'ol' ? `${n}. ` : '- [ ] ') + rest;
		})
		.join('\n');
	return { a: ls, b: le, text, selA: ls + text.length, selB: ls + text.length };
}

/** True if applying a toolEdit result keeps the note within `max` characters (counted like setText: by code points). */
export function toolFits(v: string, r: { a: number; b: number; text: string }, max: number): boolean {
	const len = (x: string) => Array.from(x).length;
	return len(v) - len(v.slice(r.a, r.b)) + len(r.text) <= max;
}

// ---------- drawing ----------

/** Attributes the renderer may set (nothing else, and never an event handler or href). */
export interface Attrs {
	class: string;
	dir?: 'auto';
	'data-line'?: string;
	'data-url'?: string;
	title?: string;
	role?: string;
	'aria-checked'?: string;
}
export type H<N> = (tag: string, attrs: Attrs | null, kids: (N | string)[]) => N;

function inl<N>(nodes: Inline[], h: H<N>): (N | string)[] {
	return nodes.map((n) => {
		switch (n.k) {
			case 'text':
				return n.v;
			case 'code':
				return h('code', { class: 'qn-md-code' }, [n.v]);
			case 'b':
				return h('strong', { class: 'qn-md-b' }, inl(n.c, h));
			case 'i':
				return h('em', { class: 'qn-md-i' }, inl(n.c, h));
			case 's':
				return h('s', { class: 'qn-md-s' }, inl(n.c, h));
			case 'a':
				return h('a', { class: 'qn-link', 'data-url': n.href, title: n.href }, inl(n.c, h));
		}
	});
}

/** Draw blocks with any element builder (DOM in the panel, React in the menu, strings in tests). */
export function render<N>(blocks: Block[], h: H<N>, opts: { checkable?: boolean } = {}): N[] {
	const out: N[] = [];
	for (const b of blocks) {
		const line = String(b.line);
		switch (b.k) {
			case 'blank':
				out.push(h('div', { class: 'qn-md-blank', 'data-line': line }, []));
				break;
			case 'p':
				out.push(h('div', { class: 'qn-md-p', dir: 'auto', 'data-line': line }, inl(b.c, h)));
				break;
			case 'h':
				out.push(h('div', { class: `qn-md-h qn-md-h${Math.min(b.level, 3)}`, dir: 'auto', 'data-line': line, role: 'heading' }, inl(b.c, h)));
				break;
			case 'hr':
				out.push(h('div', { class: 'qn-md-hr', 'data-line': line }, []));
				break;
			case 'code':
				out.push(
					h(
						'div',
						{ class: 'qn-md-pre', 'data-line': line },
						(b.lines.length ? b.lines : ['']).map((l, i) => h('div', { class: 'qn-md-pl', dir: 'auto', 'data-line': String(b.line + 1 + i) }, [l])),
					),
				);
				break;
			case 'li': {
				const mark =
					b.check !== undefined
						? h('span', { class: `qn-cb${b.check ? ' on' : ''}${opts.checkable ? ' can' : ''}`, role: 'checkbox', 'aria-checked': String(b.check), 'data-line': line, title: opts.checkable ? (b.check ? 'Untick' : 'Tick') : '' }, [])
						: h('span', { class: b.num ? 'qn-md-num' : 'qn-md-dot' }, [b.num ?? '•']);
				out.push(
					h('div', { class: `qn-md-li qn-md-d${b.depth}${b.check ? ' qn-md-done' : ''}`, dir: 'auto', 'data-line': line }, [mark, h('span', { class: 'qn-md-t' }, inl(b.c, h))]),
				);
				break;
			}
		}
	}
	return out;
}

/** Build real DOM nodes (text always goes in as text nodes). */
export function domBuilder(doc: Document): H<Node> {
	return (tag, attrs, kids) => {
		const e = doc.createElement(tag);
		if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== '') e.setAttribute(k, v);
		for (const k of kids) e.appendChild(typeof k === 'string' ? doc.createTextNode(k) : k);
		return e;
	};
}

/** Styles for the formatted view (uses the panel's theme variables). */
export const MD_CSS = (scope: string) => `
${scope} .qn-view{display:block;width:100%;border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);background:var(--sph-tile);color:var(--sph-strong);font-size:13px;line-height:1.5;padding:8px 10px;overflow:auto;max-height:600px;cursor:text;white-space:pre-wrap;overflow-wrap:anywhere;outline:none}
${scope} .qn-view:hover,${scope} .qn-view:focus{border-color:var(--sph-accent-soft)}
${scope} .qn-md-blank{height:1em}
${scope} .qn-md-h{font-weight:700;color:var(--sph-strong);margin:2px 0}
${scope} .qn-md-h1{font-size:16px}
${scope} .qn-md-h2{font-size:14.5px}
${scope} .qn-md-h3{font-size:13px;text-transform:uppercase;letter-spacing:.6px;color:var(--sph-muted)}
${scope} .qn-md-hr{height:1px;background:var(--sph-line);margin:6px 0}
${scope} .qn-md-b{font-weight:700}
${scope} .qn-md-s{opacity:.7}
${scope} .qn-md-code{font-family:Consolas,"Courier New",monospace;font-size:12px;background:var(--sph-hover);border-radius:3px;padding:0 4px}
${scope} .qn-md-pre{font-family:Consolas,"Courier New",monospace;font-size:12px;background:var(--sph-hover);border-radius:var(--sph-radius-sm);padding:4px 8px;margin:2px 0}
${scope} .qn-md-li{display:flex;align-items:flex-start;gap:6px}
${scope} .qn-md-t{flex:1;min-width:0}
${scope} .qn-md-dot,${scope} .qn-md-num{flex:none;min-width:12px;color:var(--sph-muted);text-align:center}
${scope} .qn-md-num{min-width:16px;font-variant-numeric:tabular-nums}
${scope} .qn-md-d1{padding-inline-start:16px}
${scope} .qn-md-d2{padding-inline-start:32px}
${scope} .qn-md-d3{padding-inline-start:48px}
${scope} .qn-md-d4{padding-inline-start:64px}
${scope} .qn-md-d5{padding-inline-start:80px}
${scope} .qn-md-d6{padding-inline-start:96px}
${scope} .qn-md-done .qn-md-t{text-decoration:line-through;opacity:.6}
${scope} .qn-cb{flex:none;width:14px;height:14px;margin-top:3px;border:1.5px solid var(--sph-muted);border-radius:3px;position:relative}
${scope} .qn-cb.can{cursor:pointer}
${scope} .qn-cb.can:hover{border-color:var(--sph-accent)}
${scope} .qn-cb.on{background:var(--sph-accent);border-color:var(--sph-accent)}
${scope} .qn-cb.on::after{content:"";position:absolute;left:3.5px;top:0.5px;width:3px;height:7px;border:solid var(--sph-accent-ink);border-width:0 2px 2px 0;transform:rotate(45deg)}
${scope} .qn-link{color:var(--sph-accent);text-decoration:underline;cursor:pointer}
${scope} .qn-tools{display:none;gap:2px;margin-bottom:4px;flex-wrap:wrap}
${scope}.qn-editing .qn-tools{display:flex}
${scope} .qn-tool{height:22px;min-width:24px;border:0;border-radius:var(--sph-radius-sm);background:transparent;color:var(--sph-muted);font-family:inherit;font-size:12px;cursor:pointer;padding:0 5px;line-height:22px}
${scope} .qn-tool:hover{background:var(--sph-hover);color:var(--sph-strong)}
`;
