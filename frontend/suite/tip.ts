// Our own small tooltip for the main Steam window.
// Steam's window draws the browser's built-in "title" tooltip badly: a white frame with the text cut off
// (seen on the "Millennium settings" button in the header). Everything the suite adds to the main window
// uses this one instead: same dark colours and corners as the rest of the suite, shown after a short
// pause, faded in, and never wider than the window.

const ROOTS = '#sls-top,#sph-lib-card,#sqn-panel,#pti-card,#sach-card,#sfc-card,#slb-ctl,#slb-menu,#gift-history-library-badge,#pti-win,#sach-all,#sga-hero-btn,#sqn-pill,#sqn-pop,#sph-lib-card-pick,#sls-back,#sga-back,#sld-stat,#slp-stat,.sl-lm,#sph-toast,#slc-toast,#sfk-toast,#sga-toast,#slc-done';
const TIP = 'sls-tip';
const CSS =
	`#${TIP}{position:fixed;z-index:2147483000;max-width:min(320px,calc(100vw - 16px));padding:5px 9px;border-radius:var(--sph-radius-sm,5px);` +
	`background:var(--sph-float,#1b1f24);color:var(--sph-strong,#eef1f4);border:1px solid var(--sph-line,rgba(255,255,255,.1));` +
	`box-shadow:0 6px 18px rgba(0,0,0,.45);font:12px/1.35 "Motiva Sans",Arial,sans-serif;white-space:pre-line;pointer-events:none;` +
	`opacity:0;transform:translateY(-2px);transition:opacity .12s ease-out,transform .12s ease-out}` +
	`#${TIP}.on{opacity:1;transform:none}` +
	`@media (prefers-reduced-motion:reduce){#${TIP}{transition:none}}`;

const hooked = new WeakSet<Document>();

export function hookTips(doc: Document | undefined) {
	if (!doc?.body || hooked.has(doc)) return;
	hooked.add(doc);
	const view = doc.defaultView!;
	let timer: any;
	let cur: HTMLElement | null = null;

	const box = () => {
		let t = doc.getElementById(TIP);
		if (!t) {
			if (!doc.getElementById(`${TIP}-css`)) {
				const st = doc.createElement('style');
				st.id = `${TIP}-css`;
				st.textContent = CSS;
				doc.head.appendChild(st);
			}
			t = doc.createElement('div');
			t.id = TIP;
			// the kit's --sph-* colours and corners are defined under .sph-ui only
			t.className = 'sph-ui';
			t.setAttribute('role', 'tooltip');
			doc.body.appendChild(t);
		}
		return t;
	};
	const hide = () => {
		clearTimeout(timer);
		cur = null;
		doc.getElementById(TIP)?.classList.remove('on');
	};
	const show = (el: HTMLElement) => {
		const text = el.dataset.slsTip;
		if (!text || !el.isConnected) return;
		const t = box();
		t.textContent = text;
		// measure at the top-left corner, so the size is not squeezed by where it was last time
		t.style.left = '0px';
		t.style.top = '0px';
		const r = el.getBoundingClientRect();
		const w = t.offsetWidth;
		const h = t.offsetHeight;
		let x = r.left + r.width / 2 - w / 2;
		x = Math.max(8, Math.min(x, view.innerWidth - w - 8));
		let y = r.bottom + 6;
		if (y + h > view.innerHeight - 6) y = r.top - h - 6;
		t.style.left = `${Math.round(x)}px`;
		t.style.top = `${Math.round(Math.max(6, y))}px`;
		t.classList.add('on');
	};

	doc.addEventListener(
		'mouseover',
		(e) => {
			const target = e.target as Element | null;
			const el = target?.closest?.('[title]:not([title=""]),[data-sls-tip]') as HTMLElement | null;
			if (el === cur) return;
			hide();
			if (!el || !el.closest(ROOTS)) return;
			// move the text off "title" while the mouse is on it, so the browser's own tooltip never shows
			if (el.title) {
				el.dataset.slsTip = el.title;
				// keep a name for screen readers on icon-only buttons
				if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', el.title);
				el.removeAttribute('title');
			}
			if (!el.dataset.slsTip) return;
			cur = el;
			timer = setTimeout(() => cur === el && show(el), 380);
		},
		true,
	);
	doc.addEventListener('mousedown', hide, true);
	doc.addEventListener('keydown', hide, true);
	doc.addEventListener('wheel', hide, { capture: true, passive: true });
	view.addEventListener('blur', hide);
	doc.documentElement.addEventListener('mouseleave', hide);
}
