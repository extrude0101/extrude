(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------------
     1. Planner URL configuration (single integration point)
     ------------------------------------------------------------------------ */
  function buildPlannerUrl(kind, templateId) {
    const base = (window.EXTRUDE_CONFIG && window.EXTRUDE_CONFIG.plannerUrl) || './planner/';
    try {
      const url = new URL(base, window.location.href);
      if (kind === 'template' && templateId) {
        url.searchParams.set('template', templateId);
      } else if (kind === 'new') {
        url.searchParams.set('action', 'new');
      }
      return url.toString();
    } catch {
      return kind === 'template' && templateId ? `${base}?template=${encodeURIComponent(templateId)}` : `${base}?action=new`;
    }
  }

  function wirePlannerLinks() {
    document.querySelectorAll('[data-planner-link]').forEach((link) => {
      const kind = link.getAttribute('data-planner-link');
      const tpl = link.getAttribute('data-template');
      link.setAttribute('href', buildPlannerUrl(kind, tpl));
    });
  }

  /* ------------------------------------------------------------------------
     2. Subtle scroll reveals + header scroll progress hairline
     ------------------------------------------------------------------------ */
  function initReveals() {
    const nodes = document.querySelectorAll('.reveal');
    if (!nodes.length) return;

    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      nodes.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -36px 0px' }
    );

    nodes.forEach((el) => observer.observe(el));
  }

  function initScrollProgress() {
    const bar = document.querySelector('[data-scroll-progress]');
    if (!bar) return;

    let ticking = false;
    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      bar.style.transform = `scaleX(${progress.toFixed(4)})`;
      ticking = false;
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    update();
  }

  /* ------------------------------------------------------------------------
     3. Motion Number (ui-layouts.com: smooth counters for architectural specs)
     ------------------------------------------------------------------------ */
  function initMotionNumbers() {
    const els = document.querySelectorAll('[data-count-to]');
    if (!els.length || prefersReducedMotion || !('IntersectionObserver' in window)) return;

    const animate = (el) => {
      const target = parseFloat(el.getAttribute('data-count-to'));
      const decimals = parseInt(el.getAttribute('data-count-decimals') || '0', 10);
      if (Number.isNaN(target)) return;

      const duration = 680;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = (target * eased).toFixed(decimals);
        if (t < 1) requestAnimationFrame(step);
        else el.textContent = target.toFixed(decimals);
      };
      requestAnimationFrame(step);
    };

    const obs = new IntersectionObserver(
      (entries, o) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animate(entry.target);
            o.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.35 }
    );
    els.forEach((el) => obs.observe(el));
  }

  /* ------------------------------------------------------------------------
     4. Scroll Text Marquee (ui-layouts.com: gentle scroll-direction ticker)
     ------------------------------------------------------------------------ */
  function initMarquee() {
    const track = document.querySelector('[data-marquee-track]');
    if (!track || prefersReducedMotion) return;

    const group = track.querySelector('.marquee-group');
    if (!group) return;

    let offset = 0;
    let dir = -1;
    let paused = false;
    let lastScroll = window.scrollY;
    let boost = 0;

    track.addEventListener('pointerenter', () => { paused = true; });
    track.addEventListener('pointerleave', () => { paused = false; });

    window.addEventListener(
      'scroll',
      () => {
        const dy = window.scrollY - lastScroll;
        lastScroll = window.scrollY;
        if (Math.abs(dy) > 1) {
          dir = dy > 0 ? -1 : 1;
          boost = Math.min(2.2, boost + Math.abs(dy) * 0.015);
        }
      },
      { passive: true }
    );

    const tick = () => {
      const groupW = group.getBoundingClientRect().width || 1000;
      if (!paused) {
        const speed = 0.32 + boost;
        offset += dir * speed;
        boost *= 0.94;
        if (offset <= -groupW) offset += groupW;
        if (offset > 0) offset -= groupW;
        track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
     5. Responsive Mobile Motion Drawer (ui-layouts.com: Motion Drawer)
     ------------------------------------------------------------------------ */
  function initDrawer() {
    const trigger = document.querySelector('[data-drawer-open]');
    const drawer = document.querySelector('[data-drawer]');
    const backdrop = document.querySelector('[data-drawer-backdrop]');
    const closeBtn = document.querySelector('[data-drawer-close]');
    if (!trigger || !drawer || !backdrop) return;

    const setOpen = (open) => {
      trigger.setAttribute('aria-expanded', String(open));
      if (open) {
        drawer.hidden = false;
        backdrop.hidden = false;
        document.body.classList.add('has-overlay');
        requestAnimationFrame(() => {
          drawer.classList.add('is-open');
          backdrop.classList.add('is-open');
          closeBtn && closeBtn.focus();
        });
      } else {
        drawer.classList.remove('is-open');
        backdrop.classList.remove('is-open');
        document.body.classList.remove('has-overlay');
        const delay = prefersReducedMotion ? 0 : 280;
        window.setTimeout(() => {
          if (!drawer.classList.contains('is-open')) {
            drawer.hidden = true;
            backdrop.hidden = true;
          }
        }, delay);
        trigger.focus();
      }
    };

    trigger.addEventListener('click', () => setOpen(true));
    closeBtn && closeBtn.addEventListener('click', () => setOpen(false));
    backdrop.addEventListener('click', () => setOpen(false));
    drawer.querySelectorAll('[data-drawer-link], [data-planner-link]').forEach((el) => {
      el.addEventListener('click', () => setOpen(false));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        setOpen(false);
      }
    });
  }

  /* ------------------------------------------------------------------------
     6. Sticky Scroll + Image Tabs Workflow (ui-layouts.com)
     ------------------------------------------------------------------------ */
  function initStickyWorkflow() {
    const root = document.querySelector('[data-sticky-workflow]');
    if (!root) return;

    const triggers = Array.from(root.querySelectorAll('[data-step-trigger]'));
    const slides = Array.from(root.querySelectorAll('[data-step-slide]'));
    const dots = Array.from(root.querySelectorAll('[data-step-dot]'));
    const labelEl = root.querySelector('[data-stage-label]');
    const specEl = root.querySelector('[data-stage-spec]');

    const meta = [
      { label: 'PLATE 01 / PLAN', spec: '4 800 × 2 600 mm · 10 mm SNAP' },
      { label: 'PLATE 02 / FURNISH', spec: 'SCALE 1:1 · DOORS & FURNITURE' },
      { label: 'PLATE 03 / EXPLORE', spec: '2 700 mm H · ORBIT & WALK' }
    ];

    // Clone SVGs into mobile inline containers (with unique pattern IDs to avoid collisions)
    slides.forEach((slide, idx) => {
      const slot = root.querySelector(`[data-step-inline="${idx}"]`);
      if (slot && !slot.firstChild) {
        const clone = slide.querySelector('svg').cloneNode(true);
        const defs = clone.querySelector('defs pattern');
        if (defs) {
          defs.setAttribute('id', `wf-grid-m-${idx}`);
          clone.querySelectorAll('[fill="url(#wf-grid)"]').forEach((n) => n.setAttribute('fill', `url(#wf-grid-m-${idx})`));
        } else {
          clone.querySelectorAll('[fill="url(#wf-grid)"]').forEach((n) => n.setAttribute('fill', '#1d1a1c'));
        }
        slot.appendChild(clone);
      }
    });

    let active = 0;
    const activate = (idx, focusTab = false) => {
      active = idx;
      triggers.forEach((t, i) => {
        const isOn = i === idx;
        t.classList.toggle('is-active', isOn);
        t.setAttribute('aria-selected', String(isOn));
        t.setAttribute('tabindex', isOn ? '0' : '-1');
        if (isOn && focusTab) t.focus();
      });
      slides.forEach((s, i) => {
        const isOn = i === idx;
        s.classList.toggle('is-active', isOn);
        s.setAttribute('aria-hidden', String(!isOn));
      });
      dots.forEach((d, i) => d.classList.toggle('is-active', i === idx));
      if (labelEl && meta[idx]) labelEl.textContent = meta[idx].label;
      if (specEl && meta[idx]) specEl.textContent = meta[idx].spec;
    };

    triggers.forEach((t, idx) => {
      t.addEventListener('click', () => activate(idx));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          activate((idx + 1) % triggers.length, true);
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          activate((idx - 1 + triggers.length) % triggers.length, true);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate(idx);
        }
      });
    });

    // Subtle scroll-linked switching on desktop when reading through steps
    if ('IntersectionObserver' in window && window.innerWidth > 1080) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const idx = parseInt(entry.target.getAttribute('data-step-trigger'), 10);
              if (!Number.isNaN(idx) && idx !== active) activate(idx);
            }
          });
        },
        { rootMargin: '-38% 0px -48% 0px', threshold: 0.1 }
      );
      triggers.forEach((t) => obs.observe(t));
    }
  }

  /* ------------------------------------------------------------------------
     7. FAQ Accordion (ui-layouts.com: Accordion / FAQs)
     ------------------------------------------------------------------------ */
  function initAccordion() {
    const list = document.querySelector('[data-accordion]');
    if (!list) return;

    const items = Array.from(list.querySelectorAll('.accordion-item'));
    items.forEach((item) => {
      const btn = item.querySelector('.accordion-trigger');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const isOpen = item.classList.contains('is-open');
        items.forEach((other) => {
          other.classList.remove('is-open');
          const b = other.querySelector('.accordion-trigger');
          b && b.setAttribute('aria-expanded', 'false');
        });
        if (!isOpen) {
          item.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     8. Scaled 2D architectural floor plans (SVG) + Linear Modal Inspector
     ------------------------------------------------------------------------ */
  const TEMPLATES = {
    'studio-retreat': {
      code: 'T—01',
      title: 'Studio retreat',
      roomCount: '2 rooms',
      area: '32.6 m²',
      itemCount: '14 items',
      ceiling: '2 700 mm H',
      w: 7240,
      h: 4500,
      wall: 160,
      part: 110,
      schedule: [
        'Double bed', 'Nightstand', 'Wardrobe', 'Woven area rug',
        '2-seat sofa', 'Coffee table', 'Lounge chair', 'Dining table',
        'Dining chair A', 'Dining chair B', 'Kitchen counter run',
        'Shower enclosure', 'Toilet (WC)', 'Vanity sink'
      ],
      rooms: [
        { x: 2420, y: 1200, text: 'LIVING & SLEEP', sub: '27.8 m²' },
        { x: 6040, y: 3500, text: 'BATH', sub: '4.8 m²' }
      ],
      walls: [
        [0, 0, 7240, 160],
        [0, 4340, 7240, 160],
        [0, 0, 160, 4500],
        [7080, 0, 160, 4500],
        [4730, 2390, 2350, 110],
        [4730, 2390, 110, 1950]
      ],
      windows: [
        { x: 900, y: 0, len: 1650, dir: 'h', t: 160 },
        { x: 3550, y: 0, len: 1850, dir: 'h', t: 160 }
      ],
      doors: [
        { wall: 'v', x: 0, y: 2950, len: 860, t: 160, hinge: 'bottom', swing: 'right' },
        { wall: 'v', x: 4730, y: 2680, len: 760, t: 110, hinge: 'top', swing: 'right' }
      ],
      items: [
        { type: 'bed', x: 520, y: 260, w: 1600, h: 2000, dir: 'n' },
        { type: 'box', x: 2180, y: 260, w: 420, h: 420 },
        { type: 'wardrobe', x: 160, y: 1580, w: 560, h: 1180, dir: 'e' },
        { type: 'rug', x: 2740, y: 1180, w: 2050, h: 1560 },
        { type: 'sofa', x: 3000, y: 420, w: 1820, h: 820, dir: 's' },
        { type: 'table', x: 3360, y: 1580, w: 1080, h: 560 },
        { type: 'chair', x: 2880, y: 1660, w: 580, h: 560, dir: 'e', accent: true },
        { type: 'table', x: 1700, y: 3180, w: 1100, h: 720 },
        { type: 'chair', x: 1420, y: 3350, w: 400, h: 380, dir: 'e' },
        { type: 'chair', x: 2680, y: 3350, w: 400, h: 380, dir: 'w' },
        { type: 'kitchen', x: 5260, y: 160, w: 1820, h: 620, dir: 'h' },
        { type: 'shower', x: 6180, y: 2500, w: 900, h: 920 },
        { type: 'toilet', x: 5420, y: 3820, w: 400, h: 520, dir: 'n' },
        { type: 'vanity', x: 4840, y: 2500, w: 860, h: 460, dir: 's' }
      ],
      dims: { top: '7 240 mm', left: '4 500 mm' }
    },

    'one-bedroom': {
      code: 'T—02',
      title: 'One bedroom',
      roomCount: '3 rooms',
      area: '47.0 m²',
      itemCount: '18 items',
      ceiling: '2 700 mm H',
      w: 9400,
      h: 5000,
      wall: 160,
      part: 110,
      schedule: [
        'Area rug', '3-seat sofa', 'Coffee table', 'Media console',
        'Armchair', 'Dining table', 'Dining chair 1', 'Dining chair 2',
        'Dining chair 3', 'Dining chair 4', 'Kitchen counter run',
        'Tall fridge / pantry', 'Queen bed', 'Nightstand',
        'Wardrobe', 'Walk-in shower', 'Toilet (WC)', 'Vanity sink'
      ],
      rooms: [
        { x: 2650, y: 2150, text: 'LIVING & KITCHEN', sub: '28.0 m²' },
        { x: 7500, y: 1400, text: 'BEDROOM', sub: '12.2 m²' },
        { x: 7500, y: 4050, text: 'BATH', sub: '6.8 m²' }
      ],
      walls: [
        [0, 0, 9400, 160],
        [0, 4840, 9400, 160],
        [0, 0, 160, 5000],
        [9240, 0, 160, 5000],
        [5540, 0, 110, 5000],
        [5540, 3140, 3700, 110]
      ],
      windows: [
        { x: 950, y: 0, len: 2200, dir: 'h', t: 160 },
        { x: 6420, y: 0, len: 1850, dir: 'h', t: 160 },
        { x: 9240, y: 3750, len: 700, dir: 'v', t: 160 }
      ],
      doors: [
        { wall: 'v', x: 0, y: 3680, len: 880, t: 160, hinge: 'bottom', swing: 'right' },
        { wall: 'v', x: 5540, y: 2120, len: 800, t: 110, hinge: 'bottom', swing: 'right' },
        { wall: 'v', x: 5540, y: 3560, len: 760, t: 110, hinge: 'top', swing: 'right' }
      ],
      items: [
        { type: 'rug', x: 760, y: 980, w: 2560, h: 1920 },
        { type: 'sofa', x: 920, y: 1140, w: 2220, h: 860, dir: 's' },
        { type: 'table', x: 1460, y: 2240, w: 1120, h: 560 },
        { type: 'box', x: 1180, y: 4460, w: 1680, h: 380 },
        { type: 'chair', x: 320, y: 2160, w: 660, h: 640, dir: 'e', accent: true },
        { type: 'table', x: 3680, y: 1200, w: 1460, h: 860 },
        { type: 'chair', x: 3920, y: 860, w: 380, h: 360, dir: 's' },
        { type: 'chair', x: 4520, y: 860, w: 380, h: 360, dir: 's' },
        { type: 'chair', x: 3920, y: 2040, w: 380, h: 360, dir: 'n' },
        { type: 'chair', x: 4520, y: 2040, w: 380, h: 360, dir: 'n' },
        { type: 'kitchen', x: 3320, y: 4240, w: 2220, h: 600, dir: 'h' },
        { type: 'wardrobe', x: 2640, y: 4240, w: 660, h: 600, dir: 'n' },
        { type: 'bed', x: 6480, y: 260, w: 1640, h: 2040, dir: 'n' },
        { type: 'box', x: 5960, y: 260, w: 460, h: 420 },
        { type: 'wardrobe', x: 8620, y: 740, w: 620, h: 1760, dir: 'w' },
        { type: 'shower', x: 8060, y: 3250, w: 1180, h: 1000 },
        { type: 'toilet', x: 7160, y: 4320, w: 400, h: 520, dir: 'n' },
        { type: 'vanity', x: 5960, y: 3250, w: 1040, h: 480, dir: 's' }
      ],
      dims: { top: '9 400 mm', left: '5 000 mm' }
    },

    'shared-studio': {
      code: 'T—03',
      title: 'Shared studio',
      roomCount: '2 rooms',
      area: '34.6 m²',
      itemCount: '17 items',
      ceiling: '2 700 mm H',
      w: 7520,
      h: 4600,
      wall: 160,
      part: 110,
      schedule: [
        'Single bed A', 'Single bed B', 'Bookshelf divider',
        'Work desk A', 'Desk chair A', 'Work desk B', 'Desk chair B',
        'Area rug', 'Compact sofa', 'Coffee table',
        'Wardrobe A', 'Wardrobe B', 'Kitchenette counter',
        'Bistro dining table', 'Shower enclosure', 'Toilet (WC)', 'Vanity sink'
      ],
      rooms: [
        { x: 3100, y: 2350, text: 'SHARED LIVING & WORK', sub: '30.2 m²' },
        { x: 6320, y: 3600, text: 'BATH', sub: '4.4 m²' }
      ],
      walls: [
        [0, 0, 7520, 160],
        [0, 4440, 7520, 160],
        [0, 0, 160, 4600],
        [7360, 0, 160, 4600],
        [5160, 2490, 2200, 110],
        [5160, 2490, 110, 1950]
      ],
      windows: [
        { x: 680, y: 0, len: 1850, dir: 'h', t: 160 },
        { x: 3820, y: 0, len: 1850, dir: 'h', t: 160 }
      ],
      doors: [
        { wall: 'v', x: 0, y: 3260, len: 860, t: 160, hinge: 'bottom', swing: 'right' },
        { wall: 'v', x: 5160, y: 2780, len: 760, t: 110, hinge: 'top', swing: 'right' }
      ],
      items: [
        { type: 'bed', x: 240, y: 240, w: 960, h: 1960, dir: 'n' },
        { type: 'bed', x: 1480, y: 240, w: 960, h: 1960, dir: 'n' },
        { type: 'shelf', x: 2660, y: 160, w: 320, h: 1740 },
        { type: 'table', x: 3280, y: 240, w: 1200, h: 620 },
        { type: 'chair', x: 3680, y: 920, w: 420, h: 400, dir: 'n' },
        { type: 'table', x: 4620, y: 240, w: 1200, h: 620 },
        { type: 'chair', x: 5020, y: 920, w: 420, h: 400, dir: 'n' },
        { type: 'rug', x: 3060, y: 1680, w: 1820, h: 1480 },
        { type: 'sofa', x: 3180, y: 1820, w: 1580, h: 760, dir: 's' },
        { type: 'table', x: 3540, y: 2740, w: 860, h: 460 },
        { type: 'wardrobe', x: 160, y: 2320, w: 540, h: 860, dir: 'e' },
        { type: 'wardrobe', x: 1480, y: 3860, w: 1120, h: 580, dir: 'n' },
        { type: 'kitchen', x: 6720, y: 220, w: 640, h: 2120, dir: 'v' },
        { type: 'table', x: 3260, y: 3520, w: 980, h: 660 },
        { type: 'shower', x: 6440, y: 2600, w: 920, h: 940 },
        { type: 'toilet', x: 5820, y: 3920, w: 400, h: 520, dir: 'n' },
        { type: 'vanity', x: 5270, y: 2600, w: 840, h: 440, dir: 's' }
      ],
      dims: { top: '7 520 mm', left: '4 600 mm' }
    }
  };

  function elSvg(tag, attrs = {}) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
    return node;
  }

  function renderTemplateSVG(container, key, suffix = '') {
    const tpl = TEMPLATES[key];
    if (!tpl || !container) return;

    const vbW = 480;
    const vbH = 360;
    const padX = 52;
    const padY = 56;
    const scale = Math.min((vbW - padX * 2) / tpl.w, (vbH - padY * 2) / tpl.h);
    const ox = (vbW - tpl.w * scale) / 2;
    const oy = (vbH - tpl.h * scale) / 2 + 6;

    const sx = (v) => ox + v * scale;
    const sy = (v) => oy + v * scale;
    const sw = (v) => v * scale;

    const svg = elSvg('svg', {
      viewBox: `0 0 ${vbW} ${vbH}`,
      preserveAspectRatio: 'xMidYMid meet',
      'aria-hidden': 'true'
    });

    const patId = `grid-${key}${suffix}`;
    const defs = elSvg('defs');
    const pat = elSvg('pattern', { id: patId, width: 16, height: 16, patternUnits: 'userSpaceOnUse' });
    pat.appendChild(elSvg('path', { d: 'M16 0H0V16', fill: 'none', stroke: '#272325', 'stroke-width': 0.8 }));
    defs.appendChild(pat);
    svg.appendChild(defs);

    svg.appendChild(elSvg('rect', { x: 0, y: 0, width: vbW, height: vbH, fill: `url(#${patId})` }));
    svg.appendChild(elSvg('rect', { x: sx(0), y: sy(0), width: sw(tpl.w), height: sw(tpl.h), fill: '#171517' }));

    const furnGroup = elSvg('g', { fill: 'none', stroke: '#8E8683', 'stroke-width': 0.95 });

    tpl.items.forEach((it) => {
      const x = sx(it.x);
      const y = sy(it.y);
      const w = sw(it.w);
      const h = sw(it.h);

      if (it.type === 'rug') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#201C1F', stroke: '#463F42', 'stroke-dasharray': '3 3', 'stroke-width': 0.8 }));
      } else if (it.type === 'bed') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#221E20', stroke: '#C8C0BC', 'stroke-width': 1 }));
        furnGroup.appendChild(elSvg('line', { x1: x, y1: y + h * 0.34, x2: x + w, y2: y + h * 0.34, stroke: '#BC7183', 'stroke-width': 0.95 }));
        if (it.w > 1200) {
          furnGroup.appendChild(elSvg('rect', { x: x + w * 0.09, y: y + h * 0.08, width: w * 0.36, height: h * 0.16, stroke: '#AAA29F' }));
          furnGroup.appendChild(elSvg('rect', { x: x + w * 0.55, y: y + h * 0.08, width: w * 0.36, height: h * 0.16, stroke: '#AAA29F' }));
        } else {
          furnGroup.appendChild(elSvg('rect', { x: x + w * 0.14, y: y + h * 0.08, width: w * 0.72, height: h * 0.15, stroke: '#AAA29F' }));
        }
      } else if (it.type === 'sofa') {
        const arm = Math.max(4, w * 0.08);
        const back = h * 0.28;
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#242022', stroke: '#C8C0BC', 'stroke-width': 1 }));
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: back, stroke: '#9E9693' }));
        furnGroup.appendChild(elSvg('rect', { x: x + arm, y: y + back, width: w - arm * 2, height: h - back, stroke: '#9E9693' }));
        furnGroup.appendChild(elSvg('line', { x1: x + w / 2, y1: y + back, x2: x + w / 2, y2: y + h, stroke: '#6A6260' }));
      } else if (it.type === 'chair') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: it.accent ? 'rgba(141, 70, 90, 0.28)' : '#211D1F', stroke: it.accent ? '#BC7183' : '#9E9693', 'stroke-width': 0.95 }));
      } else if (it.type === 'table') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#1E1B1D', stroke: '#AAA29F', 'stroke-width': 0.95 }));
      } else if (it.type === 'wardrobe') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#211D1F', stroke: '#9E9693', 'stroke-width': 0.95 }));
        furnGroup.appendChild(elSvg('line', { x1: x, y1: y, x2: x + w, y2: y + h, stroke: '#554E4D', 'stroke-width': 0.7 }));
      } else if (it.type === 'shelf') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#242022', stroke: '#BC7183', 'stroke-width': 0.95 }));
        for (let i = 1; i <= 4; i++) {
          furnGroup.appendChild(elSvg('line', { x1: x, y1: y + (h * i) / 5, x2: x + w, y2: y + (h * i) / 5, stroke: '#6A6260', 'stroke-width': 0.7 }));
        }
      } else if (it.type === 'kitchen') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#231F21', stroke: '#C8C0BC', 'stroke-width': 0.95 }));
        if (it.dir === 'h') {
          furnGroup.appendChild(elSvg('rect', { x: x + w * 0.14, y: y + h * 0.2, width: w * 0.22, height: h * 0.6, stroke: '#9E9693' }));
          const hx = x + w * 0.62, hy = y + h * 0.2, hw = w * 0.24, hh = h * 0.6;
          furnGroup.appendChild(elSvg('rect', { x: hx, y: hy, width: hw, height: hh, stroke: '#9E9693' }));
          furnGroup.appendChild(elSvg('circle', { cx: hx + hw * 0.3, cy: hy + hh * 0.32, r: hh * 0.15, stroke: '#BC7183' }));
          furnGroup.appendChild(elSvg('circle', { cx: hx + hw * 0.72, cy: hy + hh * 0.68, r: hh * 0.15, stroke: '#BC7183' }));
        } else {
          furnGroup.appendChild(elSvg('rect', { x: x + w * 0.2, y: y + h * 0.14, width: w * 0.6, height: h * 0.2, stroke: '#9E9693' }));
          const hx = x + w * 0.2, hy = y + h * 0.58, hw = w * 0.6, hh = h * 0.22;
          furnGroup.appendChild(elSvg('rect', { x: hx, y: hy, width: hw, height: hh, stroke: '#9E9693' }));
          furnGroup.appendChild(elSvg('circle', { cx: hx + hw * 0.32, cy: hy + hh * 0.32, r: hw * 0.14, stroke: '#BC7183' }));
          furnGroup.appendChild(elSvg('circle', { cx: hx + hw * 0.68, cy: hy + hh * 0.68, r: hw * 0.14, stroke: '#BC7183' }));
        }
      } else if (it.type === 'shower') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#1C191B', stroke: '#9E9693', 'stroke-width': 0.9 }));
        furnGroup.appendChild(elSvg('line', { x1: x, y1: y, x2: x + w, y2: y + h, stroke: '#4A4346', 'stroke-width': 0.75 }));
        furnGroup.appendChild(elSvg('line', { x1: x + w, y1: y, x2: x, y2: y + h, stroke: '#4A4346', 'stroke-width': 0.75 }));
        furnGroup.appendChild(elSvg('circle', { cx: x + w / 2, cy: y + h / 2, r: 2.2, fill: '#171517', stroke: '#BC7183' }));
      } else if (it.type === 'toilet') {
        furnGroup.appendChild(elSvg('rect', { x: x + w * 0.15, y: y + h * 0.55, width: w * 0.7, height: h * 0.42, fill: '#231F21', stroke: '#9E9693' }));
        furnGroup.appendChild(elSvg('ellipse', { cx: x + w / 2, cy: y + h * 0.34, rx: w * 0.32, ry: h * 0.27, fill: '#231F21', stroke: '#9E9693' }));
      } else if (it.type === 'vanity') {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#231F21', stroke: '#9E9693' }));
        furnGroup.appendChild(elSvg('ellipse', { cx: x + w / 2, cy: y + h / 2, rx: w * 0.24, ry: h * 0.28, stroke: '#C8C0BC' }));
      } else {
        furnGroup.appendChild(elSvg('rect', { x, y, width: w, height: h, fill: '#211D1F', stroke: '#8E8683' }));
      }
    });
    svg.appendChild(furnGroup);

    const wallGroup = elSvg('g', { fill: '#EEE9E5' });
    tpl.walls.forEach(([x, y, w, h]) => wallGroup.appendChild(elSvg('rect', { x: sx(x), y: sy(y), width: sw(w), height: sw(h) })));
    svg.appendChild(wallGroup);

    tpl.windows.forEach((win) => {
      if (win.dir === 'h') {
        svg.appendChild(elSvg('rect', { x: sx(win.x), y: sy(win.y) - 0.5, width: sw(win.len), height: sw(win.t) + 1, fill: '#171517' }));
        svg.appendChild(elSvg('line', { x1: sx(win.x), y1: sy(win.y) + sw(win.t) * 0.32, x2: sx(win.x + win.len), y2: sy(win.y) + sw(win.t) * 0.32, stroke: '#BC7183', 'stroke-width': 1.2 }));
        svg.appendChild(elSvg('line', { x1: sx(win.x), y1: sy(win.y) + sw(win.t) * 0.68, x2: sx(win.x + win.len), y2: sy(win.y) + sw(win.t) * 0.68, stroke: '#BC7183', 'stroke-width': 1.2 }));
      } else {
        svg.appendChild(elSvg('rect', { x: sx(win.x) - 0.5, y: sy(win.y), width: sw(win.t) + 1, height: sw(win.len), fill: '#171517' }));
        svg.appendChild(elSvg('line', { x1: sx(win.x) + sw(win.t) * 0.32, y1: sy(win.y), x2: sx(win.x) + sw(win.t) * 0.32, y2: sy(win.y + win.len), stroke: '#BC7183', 'stroke-width': 1.2 }));
        svg.appendChild(elSvg('line', { x1: sx(win.x) + sw(win.t) * 0.68, y1: sy(win.y), x2: sx(win.x) + sw(win.t) * 0.68, y2: sy(win.y + win.len), stroke: '#BC7183', 'stroke-width': 1.2 }));
      }
    });

    tpl.doors.forEach((d) => {
      const r = sw(d.len), x = sx(d.x), y = sy(d.y), t = sw(d.t);
      svg.appendChild(elSvg('rect', { x: x - 0.6, y, width: t + 1.2, height: r, fill: '#171517' }));
      if (d.hinge === 'bottom' && d.swing === 'right') {
        svg.appendChild(elSvg('line', { x1: x + t, y1: y + r, x2: x + t + r, y2: y + r, stroke: '#BC7183', 'stroke-width': 1.3 }));
        svg.appendChild(elSvg('path', { d: `M ${x + t + r} ${y + r} A ${r} ${r} 0 0 0 ${x + t} ${y}`, fill: 'none', stroke: '#BC7183', 'stroke-width': 0.9, 'stroke-dasharray': '2.5 2.5' }));
      } else if (d.hinge === 'top' && d.swing === 'right') {
        svg.appendChild(elSvg('line', { x1: x + t, y1: y, x2: x + t + r, y2: y, stroke: '#BC7183', 'stroke-width': 1.3 }));
        svg.appendChild(elSvg('path', { d: `M ${x + t + r} ${y} A ${r} ${r} 0 0 1 ${x + t} ${y + r}`, fill: 'none', stroke: '#BC7183', 'stroke-width': 0.9, 'stroke-dasharray': '2.5 2.5' }));
      }
    });

    tpl.rooms.forEach((rm) => {
      const lx = sx(rm.x), ly = sy(rm.y);
      const estW = Math.max(rm.text.length * 5.2 + 12, rm.sub.length * 5 + 12);
      svg.appendChild(elSvg('rect', { x: lx - estW / 2, y: ly - 9, width: estW, height: 24, rx: 1, fill: 'rgba(23, 21, 23, 0.9)' }));

      const t1 = elSvg('text', { x: lx, y: ly, 'text-anchor': 'middle', fill: '#EEE9E5', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 7.5, 'letter-spacing': '0.09em', opacity: 0.88 });
      t1.textContent = rm.text;
      svg.appendChild(t1);

      const t2 = elSvg('text', { x: lx, y: ly + 10.5, 'text-anchor': 'middle', fill: '#BC7183', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 7.2 });
      t2.textContent = rm.sub;
      svg.appendChild(t2);
    });

    const topY = sy(0) - 20, x1 = sx(0), x2 = sx(tpl.w);
    svg.appendChild(elSvg('line', { x1, y1: topY, x2, y2: topY, stroke: '#5C5452', 'stroke-width': 0.85 }));
    svg.appendChild(elSvg('line', { x1, y1: topY - 4, x2: x1, y2: topY + 4, stroke: '#8E8683', 'stroke-width': 0.85 }));
    svg.appendChild(elSvg('line', { x1: x2, y1: topY - 4, x2: x2, y2: topY + 4, stroke: '#8E8683', 'stroke-width': 0.85 }));
    const topLbl = elSvg('text', { x: (x1 + x2) / 2, y: topY - 6, 'text-anchor': 'middle', fill: '#AAA29F', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 8.5, 'letter-spacing': '0.06em' });
    topLbl.textContent = tpl.dims.top;
    svg.appendChild(topLbl);

    const leftX = sx(0) - 18, y1 = sy(0), y2 = sy(tpl.h);
    svg.appendChild(elSvg('line', { x1: leftX, y1, x2: leftX, y2, stroke: '#5C5452', 'stroke-width': 0.85 }));
    svg.appendChild(elSvg('line', { x1: leftX - 4, y1, x2: leftX + 4, y2: y1, stroke: '#8E8683', 'stroke-width': 0.85 }));
    svg.appendChild(elSvg('line', { x1: leftX - 4, y1: y2, x2: leftX + 4, y2: y2, stroke: '#8E8683', 'stroke-width': 0.85 }));
    const leftLbl = elSvg('text', { x: leftX - 8, y: (y1 + y2) / 2, 'text-anchor': 'middle', fill: '#AAA29F', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 8.5, 'letter-spacing': '0.06em', transform: `rotate(-90 ${leftX - 8} ${(y1 + y2) / 2})` });
    leftLbl.textContent = tpl.dims.left;
    svg.appendChild(leftLbl);

    container.replaceChildren(svg);
  }

  function initTemplatesAndModal() {
    document.querySelectorAll('[data-template-drawing]').forEach((el) => {
      renderTemplateSVG(el, el.getAttribute('data-template-drawing'));
    });

    const modal = document.querySelector('[data-template-modal]');
    const backdrop = document.querySelector('[data-modal-backdrop]');
    const closeBtn = document.querySelector('[data-modal-close]');
    if (!modal || !backdrop) return;

    const codeEl = modal.querySelector('[data-modal-code]');
    const titleEl = modal.querySelector('[data-modal-title]');
    const drawEl = modal.querySelector('[data-modal-drawing]');
    const specsEl = modal.querySelector('[data-modal-specs]');
    const itemsEl = modal.querySelector('[data-modal-items]');
    const dimsEl = modal.querySelector('[data-modal-dims]');
    const openLink = modal.querySelector('[data-modal-open-link]');

    let lastTrigger = null;

    const openModal = (key, trigger) => {
      const tpl = TEMPLATES[key];
      if (!tpl) return;
      lastTrigger = trigger || null;

      codeEl.textContent = tpl.code;
      titleEl.textContent = tpl.title;
      dimsEl.textContent = `${tpl.dims.top} × ${tpl.dims.left} · ${tpl.ceiling}`;
      openLink.setAttribute('href', buildPlannerUrl('template', key));

      renderTemplateSVG(drawEl, key, '-modal');

      specsEl.innerHTML = '';
      [
        ['Rooms', tpl.roomCount],
        ['Area', tpl.area],
        ['Contents', tpl.itemCount]
      ].forEach(([dtText, ddText]) => {
        const div = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = dtText;
        const dd = document.createElement('dd');
        dd.textContent = ddText;
        div.append(dt, dd);
        specsEl.appendChild(div);
      });

      itemsEl.innerHTML = '';
      tpl.schedule.forEach((name) => {
        const li = document.createElement('li');
        li.textContent = name;
        itemsEl.appendChild(li);
      });

      modal.hidden = false;
      backdrop.hidden = false;
      document.body.classList.add('has-overlay');
      requestAnimationFrame(() => {
        modal.classList.add('is-open');
        backdrop.classList.add('is-open');
        closeBtn && closeBtn.focus();
      });
    };

    const closeModal = () => {
      modal.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      document.body.classList.remove('has-overlay');
      const delay = prefersReducedMotion ? 0 : 280;
      window.setTimeout(() => {
        if (!modal.classList.contains('is-open')) {
          modal.hidden = true;
          backdrop.hidden = true;
        }
      }, delay);
      lastTrigger && lastTrigger.focus();
    };

    document.querySelectorAll('[data-inspect-template]').forEach((btn) => {
      btn.addEventListener('click', () => openModal(btn.getAttribute('data-inspect-template'), btn));
    });

    closeBtn && closeBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
    });
  }

  /* ------------------------------------------------------------------------
     9. Interactive 3D Isometric / Orthographic Studio + Animated Tabs
     ------------------------------------------------------------------------ */
  function initHeroScene() {
    const canvas = document.getElementById('hero-room-canvas');
    const stage = document.querySelector('[data-hero-stage]');
    if (!canvas || !stage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const btn2d = document.querySelector('[data-view-mode="2d"]');
    const btn3d = document.querySelector('[data-view-mode="3d"]');
    const btnReset = document.querySelector('[data-reset-view]');
    const orbitHint = document.querySelector('[data-orbit-hint]');
    const tabIndicator = document.querySelector('[data-tab-indicator]');

    const moveIndicator = (activeBtn) => {
      if (!tabIndicator || !activeBtn) return;
      tabIndicator.style.width = `${activeBtn.offsetWidth}px`;
      tabIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    };

    const W = 7.24, D = 4.50, H = 2.68;
    const HW = W / 2, HD = D / 2;
    const px = (mm) => mm * 0.001 - HW;
    const py = (mm) => HD - mm * 0.001;

    const DEFAULT_YAW = -0.62;
    const DEFAULT_PITCH = 0.60;
    const PLAN_PITCH = Math.PI / 2 - 0.002;

    const state = {
      yaw: DEFAULT_YAW,
      pitch: DEFAULT_PITCH,
      targetYaw: DEFAULT_YAW,
      targetPitch: DEFAULT_PITCH,
      extrude: 1,
      targetExtrude: 1,
      mode: '3d',
      isDragging: false,
      userInteracted: false,
      lastX: 0,
      lastY: 0,
      startTime: performance.now(),
      width: 640,
      height: 480,
      dpr: Math.min(window.devicePixelRatio || 1, 2)
    };

    const PAL = {
      surface: '#1d1a1c',
      grid: '#282426',
      gridMajor: '#322c2f',
      slabTop: '#242022',
      slabSide: '#191618',
      bathFloor: '#2a2528',
      wallTop: '#eee9e5',
      wallTopStub: '#d9d2cc',
      wallFaceA: '#352f32',
      wallFaceB: '#2a2528',
      wallEdge: '#5b5356',
      windowGlass: 'rgba(188, 113, 131, 0.16)',
      windowFrame: '#bc7183',
      rug: '#292225',
      rugTrim: '#6f4250',
      woodTop: '#5d5350',
      woodSide: '#443c3a',
      woodDark: '#2f292b',
      linenTop: '#dcd5cf',
      linenSide: '#bfb7b0',
      pillow: '#eee9e5',
      wineTop: '#9c5267',
      wineSide: '#7e3f51',
      wineBright: '#bc7183',
      sofaTop: '#4c4548',
      sofaSide: '#393336',
      ceramicTop: '#d7d1cc',
      ceramicSide: '#a79f9a',
      counterTop: '#cbc4be',
      counterSide: '#363134',
      metal: '#221e20',
      glassEdge: 'rgba(238, 233, 229, 0.34)',
      dimLine: '#635b59',
      dimText: '#aaa29f',
      accentText: '#bc7183'
    };

    function planBox(xMm, yMm, wMm, hMm, z0, z1, top, sideA, sideB, edge = '#1c181a', opts = {}) {
      return {
        x0: px(xMm), x1: px(xMm + wMm), y0: py(yMm + hMm), y1: py(yMm),
        z0, z1, top, sideA, sideB, edge,
        layer: opts.layer || 'furn',
        wallNormal: opts.wallNormal || null,
        isWindow: Boolean(opts.isWindow),
        seamX0: Boolean(opts.seamX0),
        seamX1: Boolean(opts.seamX1),
        seamY0: Boolean(opts.seamY0),
        seamY1: Boolean(opts.seamY1)
      };
    }

    const wallItems = [];
    function addWallSpan(xMm, yMm, wMm, hMm, norm, maxH = H, stepMm = 680, seamFlags = {}) {
      const horiz = wMm >= hMm;
      const total = horiz ? wMm : hMm;
      const count = Math.max(1, Math.round(total / stepMm));
      for (let i = 0; i < count; i++) {
        const t0 = (total * i) / count;
        const t1 = (total * (i + 1)) / count;
        const bx = horiz ? xMm + t0 : xMm;
        const by = horiz ? yMm : yMm + t0;
        const bw = horiz ? t1 - t0 : wMm;
        const bh = horiz ? hMm : t1 - t0;
        wallItems.push(
          planBox(bx, by, bw, bh, 0, maxH, PAL.wallTop, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, {
            layer: 'wall',
            wallNormal: norm,
            seamX0: horiz && (i > 0 || Boolean(seamFlags.x0)),
            seamX1: horiz && (i < count - 1 || Boolean(seamFlags.x1)),
            seamY0: !horiz && (i < count - 1 || Boolean(seamFlags.y0)),
            seamY1: !horiz && (i > 0 || Boolean(seamFlags.y1))
          })
        );
      }
    }

    // North wall (normal +Y) — flush continuous seams across window piers & headers
    addWallSpan(0, 0, 900, 160, [0, 1], H, 900, { x1: true });
    wallItems.push(planBox(900, 0, 1650, 160, 0, 0.72, PAL.wallTopStub, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, { layer: 'wall', wallNormal: [0, 1], seamX0: true, seamX1: true }));
    wallItems.push(planBox(900, 0, 1650, 160, 2.18, H, PAL.wallTop, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, { layer: 'wall', wallNormal: [0, 1], seamX0: true, seamX1: true }));
    wallItems.push(planBox(900, 55, 1650, 50, 0.72, 2.18, PAL.windowGlass, PAL.windowGlass, PAL.windowGlass, PAL.windowFrame, { layer: 'wall', wallNormal: [0, 1], isWindow: true }));

    addWallSpan(2550, 0, 1000, 160, [0, 1], H, 1000, { x0: true, x1: true });
    wallItems.push(planBox(3550, 0, 1850, 160, 0, 0.72, PAL.wallTopStub, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, { layer: 'wall', wallNormal: [0, 1], seamX0: true, seamX1: true }));
    wallItems.push(planBox(3550, 0, 1850, 160, 2.18, H, PAL.wallTop, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, { layer: 'wall', wallNormal: [0, 1], seamX0: true, seamX1: true }));
    wallItems.push(planBox(3550, 55, 1850, 50, 0.72, 2.18, PAL.windowGlass, PAL.windowGlass, PAL.windowGlass, PAL.windowFrame, { layer: 'wall', wallNormal: [0, 1], isWindow: true }));

    addWallSpan(5400, 0, 1840, 160, [0, 1], H, 920, { x0: true });

    // West wall with entry door header seamless
    addWallSpan(0, 160, 160, 2790, [-1, 0], H, 930, { y0: true });
    wallItems.push(planBox(0, 2950, 160, 860, 2.12, H, PAL.wallTop, PAL.wallFaceA, PAL.wallFaceB, PAL.wallEdge, { layer: 'wall', wallNormal: [-1, 0], seamY1: true, seamY0: true }));
    addWallSpan(0, 3810, 160, 690, [-1, 0], H, 690, { y1: true });

    // South & East cutaway walls
    addWallSpan(160, 4340, 6920, 160, [0, -1], H, 860);
    addWallSpan(7080, 160, 160, 4340, [1, 0], H, 860);

    // Interior bathroom partitions
    addWallSpan(4730, 2390, 2350, 110, null, 2.32, 780);
    addWallSpan(4730, 2500, 110, 180, null, 2.32, 220);
    addWallSpan(4730, 3440, 110, 900, null, 2.32, 460);

    const furnItems = [
      planBox(520, 240, 1600, 100, 0, 0.96, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(520, 340, 1600, 1900, 0, 0.24, PAL.woodDark, PAL.woodDark, PAL.woodDark),
      planBox(560, 360, 1520, 1840, 0.24, 0.50, PAL.linenTop, PAL.linenSide, '#a9a099'),
      planBox(550, 1560, 1540, 660, 0.28, 0.54, PAL.wineTop, PAL.wineSide, '#6c3545'),
      planBox(660, 440, 580, 350, 0.50, 0.62, PAL.pillow, PAL.linenSide, PAL.linenSide),
      planBox(1380, 440, 580, 350, 0.50, 0.62, PAL.pillow, PAL.linenSide, PAL.linenSide),
      planBox(2200, 260, 420, 400, 0, 0.48, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(2340, 390, 140, 140, 0.48, 0.72, PAL.wineBright, PAL.wineSide, PAL.wineSide),
      planBox(160, 1580, 560, 1180, 0, 2.02, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(3000, 420, 1820, 220, 0, 0.78, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(3000, 640, 1820, 600, 0, 0.42, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(3000, 640, 180, 600, 0.42, 0.64, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(4640, 640, 180, 600, 0.42, 0.64, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(3360, 1580, 1080, 560, 0.30, 0.38, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(3410, 1630, 55, 55, 0, 0.30, PAL.metal, PAL.metal, PAL.metal),
      planBox(4335, 1630, 55, 55, 0, 0.30, PAL.metal, PAL.metal, PAL.metal),
      planBox(3410, 2035, 55, 55, 0, 0.30, PAL.metal, PAL.metal, PAL.metal),
      planBox(4335, 2035, 55, 55, 0, 0.30, PAL.metal, PAL.metal, PAL.metal),
      planBox(2800, 1660, 520, 520, 0, 0.39, PAL.wineTop, PAL.wineSide, '#6b3545'),
      planBox(2800, 1660, 140, 520, 0.39, 0.68, PAL.wineTop, PAL.wineSide, '#6b3545'),
      planBox(1700, 3180, 1100, 720, 0.70, 0.76, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(1750, 3230, 60, 60, 0, 0.70, PAL.metal, PAL.metal, PAL.metal),
      planBox(2690, 3230, 60, 60, 0, 0.70, PAL.metal, PAL.metal, PAL.metal),
      planBox(1750, 3790, 60, 60, 0, 0.70, PAL.metal, PAL.metal, PAL.metal),
      planBox(2690, 3790, 60, 60, 0, 0.70, PAL.metal, PAL.metal, PAL.metal),
      planBox(1400, 3360, 360, 360, 0, 0.44, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(1400, 3360, 60, 360, 0.44, 0.80, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(2740, 3360, 360, 360, 0, 0.44, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(3040, 3360, 60, 360, 0.44, 0.80, PAL.sofaTop, PAL.sofaSide, '#2e292b'),
      planBox(5260, 160, 1820, 620, 0, 0.88, PAL.counterTop, PAL.counterSide, '#292527'),
      planBox(5480, 290, 420, 340, 0.88, 0.90, '#2a2628', '#2a2628', '#2a2628', '#8b837f'),
      planBox(6400, 270, 480, 380, 0.88, 0.90, '#1b181a', '#1b181a', '#1b181a', PAL.wineBright),
      planBox(5260, 160, 1820, 330, 1.54, 2.18, PAL.woodTop, PAL.woodSide, PAL.woodDark),
      planBox(6180, 2500, 900, 920, 0, 0.08, '#2d282b', '#221e20', '#221e20', '#6d6466'),
      planBox(6180, 2500, 36, 920, 0.08, 1.98, PAL.windowGlass, PAL.glassEdge, PAL.glassEdge, PAL.glassEdge, { isWindow: true }),
      planBox(5440, 4120, 380, 220, 0, 0.78, PAL.ceramicTop, PAL.ceramicSide, '#8f8783'),
      planBox(5460, 3840, 340, 300, 0, 0.42, PAL.ceramicTop, PAL.ceramicSide, '#8f8783'),
      planBox(4840, 2500, 860, 460, 0, 0.84, PAL.ceramicTop, PAL.woodDark, '#272224'),
      planBox(5050, 2610, 440, 240, 0.84, 0.86, '#2a2628', '#2a2628', '#2a2628', '#8d8581')
    ];

    function project(x, y, z, cosY, sinY, cosP, sinP, scale, cx, cy) {
      const rx = x * cosY - y * sinY;
      const ry = x * sinY + y * cosY;
      return {
        sx: cx + rx * scale,
        sy: cy - (ry * sinP + z * cosP) * scale,
        depth: ry * cosP - z * sinP
      };
    }

    function drawQuad(pts, fill, stroke, lineWidth = 0.85) {
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    }

    function renderPrism(x0, x1, y0, y1, z0, z1, b, isStub, cosY, sinY, cosP, sinP, scale, cx, cy) {
      const p000 = project(x0, y0, z0, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p100 = project(x1, y0, z0, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p110 = project(x1, y1, z0, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p010 = project(x0, y1, z0, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p001 = project(x0, y0, z1, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p101 = project(x1, y0, z1, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p111 = project(x1, y1, z1, cosY, sinY, cosP, sinP, scale, cx, cy);
      const p011 = project(x0, y1, z1, cosY, sinY, cosP, sinP, scale, cx, cy);

      const lw = b.layer === 'wall' ? 0.85 : 0.7;
      const stroke = b.edge;
      const hasWallSeams = b.layer === 'wall' && (b.seamX0 || b.seamX1 || b.seamY0 || b.seamY1);
      const drawSeg = (a, c, col, width = lw) => {
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(c.sx, c.sy);
        ctx.strokeStyle = col;
        ctx.lineWidth = width;
        ctx.stroke();
      };

      if (-cosY * cosP < 0.001) {
        drawQuad([p000, p100, p101, p001], b.sideA, hasWallSeams ? b.sideA : stroke, hasWallSeams ? 1.35 : lw);
        if (hasWallSeams) {
          drawSeg(p000, p100, stroke);
          drawSeg(p001, p101, stroke);
          if (!b.seamX0) drawSeg(p000, p001, stroke);
          if (!b.seamX1) drawSeg(p100, p101, stroke);
        }
      }
      if (cosY * cosP < 0.001) {
        drawQuad([p110, p010, p011, p111], b.sideA, hasWallSeams ? b.sideA : stroke, hasWallSeams ? 1.35 : lw);
        if (hasWallSeams) {
          drawSeg(p110, p010, stroke);
          drawSeg(p111, p011, stroke);
          if (!b.seamX1) drawSeg(p110, p111, stroke);
          if (!b.seamX0) drawSeg(p010, p011, stroke);
        }
      }
      if (-sinY * cosP < 0.001) {
        drawQuad([p010, p000, p001, p011], b.sideB, hasWallSeams ? b.sideB : stroke, hasWallSeams ? 1.35 : lw);
        if (hasWallSeams) {
          drawSeg(p010, p000, stroke);
          drawSeg(p011, p001, stroke);
          if (!b.seamY1) drawSeg(p010, p011, stroke);
          if (!b.seamY0) drawSeg(p000, p001, stroke);
        }
      }
      if (sinY * cosP < 0.001) {
        drawQuad([p100, p110, p111, p101], b.sideB, hasWallSeams ? b.sideB : stroke, hasWallSeams ? 1.35 : lw);
        if (hasWallSeams) {
          drawSeg(p100, p110, stroke);
          drawSeg(p101, p111, stroke);
          if (!b.seamY0) drawSeg(p100, p101, stroke);
          if (!b.seamY1) drawSeg(p110, p111, stroke);
        }
      }

      const topFill = b.layer === 'wall' && isStub ? PAL.wallTopStub : b.top;
      const topEdge = b.layer === 'wall' ? '#2c2729' : stroke;
      if (hasWallSeams) {
        drawQuad([p001, p101, p111, p011], topFill, topFill, 1.35);
        if (!b.seamY0) drawSeg(p001, p101, topEdge);
        if (!b.seamX1) drawSeg(p101, p111, topEdge);
        if (!b.seamY1) drawSeg(p111, p011, topEdge);
        if (!b.seamX0) drawSeg(p011, p001, topEdge);
      } else {
        drawQuad([p001, p101, p111, p011], topFill, topEdge, lw);
      }
    }

    function drawBox(b, ext, cosY, sinY, cosP, sinP, scale, cx, cy) {
      let hFactor = ext;
      let isStub = false;
      if (b.wallNormal && ext > 0.01) {
        const nry = b.wallNormal[0] * sinY + b.wallNormal[1] * cosY;
        const cutMix = Math.max(0, Math.min(1, (-nry + 0.08) / 0.32));
        if (cutMix > 0.5 && b.isWindow) return;
        const stubRatio = b.z0 > 0.1 ? 0 : 0.14;
        hFactor = ext * (1 - cutMix + stubRatio * cutMix);
        isStub = cutMix > 0.55;
      }
      if (b.z0 > 0.05 && b.wallNormal && isStub) return;

      if (b.layer === 'furn') {
        const fe = Math.max(0.03, ext);
        const fz0 = b.z0 * fe;
        renderPrism(b.x0, b.x1, b.y0, b.y1, fz0, Math.max(fz0 + 0.02, b.z1 * fe), b, isStub, cosY, sinY, cosP, sinP, scale, cx, cy);
      } else {
        const z0 = b.z0 * hFactor;
        renderPrism(b.x0, b.x1, b.y0, b.y1, z0, Math.max(z0 + 0.015, b.z1 * hFactor), b, isStub, cosY, sinY, cosP, sinP, scale, cx, cy);
      }
    }

    function drawFrame(now) {
      if (!state.isDragging && !state.userInteracted && !prefersReducedMotion && state.mode === '3d') {
        state.targetYaw = DEFAULT_YAW + Math.sin((now - state.startTime) * 0.00036) * 0.075;
      }

      const lerpRate = prefersReducedMotion ? 1 : 0.11;
      state.yaw += (state.targetYaw - state.yaw) * lerpRate;
      state.pitch += (state.targetPitch - state.pitch) * lerpRate;
      state.extrude += (state.targetExtrude - state.extrude) * lerpRate;

      const { width, height, dpr } = state;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = PAL.surface;
      ctx.fillRect(0, 0, width, height);

      const cosY = Math.cos(state.yaw), sinY = Math.sin(state.yaw);
      const cosP = Math.cos(state.pitch), sinP = Math.sin(state.pitch);
      const scale = Math.min(width, height) / 9.15;
      const cx = width * 0.5;
      const cy = height * (0.54 + 0.06 * state.extrude);

      ctx.lineWidth = 0.75;
      for (let gx = -6; gx <= 6; gx++) {
        const a = project(gx, -5, -0.18 * state.extrude, cosY, sinY, cosP, sinP, scale, cx, cy);
        const b = project(gx, 5, -0.18 * state.extrude, cosY, sinY, cosP, sinP, scale, cx, cy);
        ctx.strokeStyle = gx === 0 ? PAL.gridMajor : PAL.grid;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      }
      for (let gy = -5; gy <= 5; gy++) {
        const a = project(-6, gy, -0.18 * state.extrude, cosY, sinY, cosP, sinP, scale, cx, cy);
        const b = project(6, gy, -0.18 * state.extrude, cosY, sinY, cosP, sinP, scale, cx, cy);
        ctx.strokeStyle = gy === 0 ? PAL.gridMajor : PAL.grid;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      }

      renderPrism(-HW, HW, -HD, HD, -0.18 * state.extrude, 0, { layer: 'slab', top: PAL.slabTop, sideA: PAL.slabSide, sideB: '#161315', edge: '#393336' }, false, cosY, sinY, cosP, sinP, scale, cx, cy);

      drawQuad([
        project(px(4840), py(4340), 0.005, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(7080), py(4340), 0.005, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(7080), py(2500), 0.005, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(4840), py(2500), 0.005, cosY, sinY, cosP, sinP, scale, cx, cy)
      ], PAL.bathFloor, '#383235', 0.75);

      drawQuad([
        project(px(2740), py(2740), 0.008, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(4790), py(2740), 0.008, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(4790), py(1180), 0.008, cosY, sinY, cosP, sinP, scale, cx, cy),
        project(px(2740), py(1180), 0.008, cosY, sinY, cosP, sinP, scale, cx, cy)
      ], PAL.rug, PAL.rugTrim, 0.9);

      const drawArc = (hxMm, hyMm, radMm, aStart, aEnd) => {
        ctx.beginPath();
        for (let i = 0; i <= 16; i++) {
          const ang = aStart + ((aEnd - aStart) * i) / 16;
          const p = project(px(hxMm + Math.cos(ang) * radMm), py(hyMm + Math.sin(ang) * radMm), 0.012, cosY, sinY, cosP, sinP, scale, cx, cy);
          if (i === 0) ctx.moveTo(p.sx, p.sy); else ctx.lineTo(p.sx, p.sy);
        }
        ctx.strokeStyle = PAL.wineBright;
        ctx.lineWidth = 0.85;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        const l0 = project(px(hxMm), py(hyMm), 0.012, cosY, sinY, cosP, sinP, scale, cx, cy);
        const l1 = project(px(hxMm + Math.cos(aStart) * radMm), py(hyMm + Math.sin(aStart) * radMm), 0.012, cosY, sinY, cosP, sinP, scale, cx, cy);
        ctx.beginPath(); ctx.moveTo(l0.sx, l0.sy); ctx.lineTo(l1.sx, l1.sy); ctx.stroke();
      };
      drawArc(160, 3810, 820, 0, -Math.PI / 2);
      drawArc(4840, 2680, 720, 0, Math.PI / 2);

      const all = wallItems.concat(furnItems).map((b) => {
        const mx = (b.x0 + b.x1) * 0.5, my = (b.y0 + b.y1) * 0.5, mz = (b.z0 + b.z1) * 0.5 * state.extrude;
        const ry = mx * sinY + my * cosY;
        const bias = b.layer === 'wall' ? (b.isWindow ? -0.02 : 0) : -0.01;
        return { b, depth: ry * cosP - mz * sinP + bias };
      });
      all.sort((a, b) => b.depth - a.depth);
      for (let i = 0; i < all.length; i++) drawBox(all[i].b, state.extrude, cosY, sinY, cosP, sinP, scale, cx, cy);

      ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const drawDim = (ax, ay, az, bx, by, bz, label, color = PAL.dimText, offsetY = 0) => {
        const p1 = project(ax, ay, az, cosY, sinY, cosP, sinP, scale, cx, cy);
        const p2 = project(bx, by, bz, cosY, sinY, cosP, sinP, scale, cx, cy);
        ctx.strokeStyle = PAL.dimLine;
        ctx.lineWidth = 0.85;
        ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(p1.sx, p1.sy, 1.8, 0, Math.PI * 2); ctx.arc(p2.sx, p2.sy, 1.8, 0, Math.PI * 2); ctx.fill();
        const mx = (p1.sx + p2.sx) * 0.5, my = (p1.sy + p2.sy) * 0.5 + offsetY;
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(29, 26, 28, 0.92)';
        ctx.fillRect(mx - tw / 2, my - 8, tw, 16);
        ctx.fillStyle = color;
        ctx.fillText(label, mx, my);
      };

      drawDim(-HW, -HD - 0.55, 0, HW, -HD - 0.55, 0, '7 240 mm');
      drawDim(HW + 0.55, -HD, 0, HW + 0.55, HD, 0, '4 500 mm');
      if (state.extrude > 0.35) {
        drawDim(-HW - 0.38, HD, 0, -HW - 0.38, HD, H * state.extrude, '2 700 mm', PAL.accentText, -2);
      }

      requestAnimationFrame(drawFrame);
    }

    function setTabUi(mode) {
      const is2d = mode === '2d';
      btn2d && btn2d.classList.toggle('is-active', is2d);
      btn2d && btn2d.setAttribute('aria-pressed', String(is2d));
      btn3d && btn3d.classList.toggle('is-active', !is2d);
      btn3d && btn3d.setAttribute('aria-pressed', String(!is2d));
      moveIndicator(is2d ? btn2d : btn3d);
      if (orbitHint) orbitHint.textContent = is2d ? 'Top-down plan' : 'Drag to orbit';
    }

    function setMode(mode) {
      state.mode = mode;
      if (mode === '2d') {
        state.targetExtrude = 0;
        state.targetPitch = PLAN_PITCH;
        state.targetYaw = 0;
      } else {
        state.targetExtrude = 1;
        state.targetPitch = DEFAULT_PITCH;
        state.targetYaw = DEFAULT_YAW;
      }
      setTabUi(mode);
    }

    function autoSwitchTo3dIfTilted() {
      if (state.mode === '2d' && state.targetPitch < PLAN_PITCH - 0.12) {
        state.mode = '3d';
        state.targetExtrude = 1;
        setTabUi('3d');
      }
    }

    function resize() {
      const rect = stage.getBoundingClientRect();
      state.width = Math.max(260, Math.round(rect.width));
      state.height = Math.max(240, Math.round(rect.height));
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = state.width * state.dpr;
      canvas.height = state.height * state.dpr;
      moveIndicator(state.mode === '2d' ? btn2d : btn3d);
    }

    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      state.isDragging = true;
      state.userInteracted = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      stage.classList.add('is-dragging');
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener('pointermove', (e) => {
      if (!state.isDragging) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.targetYaw += dx * 0.008;
      state.targetPitch = Math.max(0.28, Math.min(PLAN_PITCH, state.targetPitch + dy * 0.006));
      autoSwitchTo3dIfTilted();
    });

    const endDrag = () => {
      state.isDragging = false;
      stage.classList.remove('is-dragging');
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault(); state.userInteracted = true; state.targetYaw -= 0.14;
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); state.userInteracted = true; state.targetYaw += 0.14;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); state.userInteracted = true; state.targetPitch = Math.min(PLAN_PITCH, state.targetPitch + 0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault(); state.userInteracted = true; state.targetPitch = Math.max(0.28, state.targetPitch - 0.1);
        autoSwitchTo3dIfTilted();
      } else if (e.key === ' ') {
        e.preventDefault(); state.userInteracted = true; setMode(state.mode === '3d' ? '2d' : '3d');
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault(); state.userInteracted = false; setMode('3d');
      }
    });

    btn2d && btn2d.addEventListener('click', () => { state.userInteracted = true; setMode('2d'); });
    btn3d && btn3d.addEventListener('click', () => { state.userInteracted = true; setMode('3d'); });
    btnReset && btnReset.addEventListener('click', () => { state.userInteracted = false; setMode('3d'); });

    if ('ResizeObserver' in window) {
      new ResizeObserver(resize).observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }

    resize();
    requestAnimationFrame(() => moveIndicator(btn3d));
    requestAnimationFrame(drawFrame);
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  wirePlannerLinks();
  initReveals();
  initScrollProgress();
  initMotionNumbers();
  initMarquee();
  initDrawer();
  initStickyWorkflow();
  initTemplatesAndModal();
  initAccordion();
  initHeroScene();
})();
