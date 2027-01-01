/* ==========================================================================
   EXTRUDE — Production-Grade Browser Floor Plan & 3D Room Planner
   Compatible with extrude.plan.v1; extends safely with optional fields.
   ========================================================================== */
(() => {
  'use strict';

  const CAT = window.EXTRUDE_CATALOG;
  const CHK = window.EXTRUDE_CHECKS;
  const CAD = window.EXTRUDE_CAD;
  const STRUCT = window.EXTRUDE_STRUCT;

  const STORAGE_KEY = 'extrude.plan.v1';
  const PROJECTS_KEY = 'extrude.projects.v1';
  const PREFS_KEY = 'extrude.prefs.v1';
  const PANEL_KEY = 'extrude.panel.v1';

  // Reserved adapter slot for a future validated CFD solver integration.
  window.EXTRUDE_FLOW_ADAPTER = window.EXTRUDE_FLOW_ADAPTER || null;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let idSeq = 1;
  const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Canonical internal unit is always millimetres (mm).
  const UNIT_META = {
    mm: { label: 'mm', area: 'm²', factor: 1, dec: 0 },
    cm: { label: 'cm', area: 'm²', factor: 0.1, dec: 1 },
    m: { label: 'm', area: 'm²', factor: 0.001, dec: 2 },
    ft: { label: 'ft', area: 'sq ft', factor: 1 / 304.8, dec: 2 },
    ftin: { label: 'ft/in', area: 'sq ft', factor: 1 / 304.8, dec: 1 }
  };
  function currentUnit() {
    const u = state && state.plan && state.plan.settings && state.plan.settings.unit;
    return UNIT_META[u] ? u : 'mm';
  }
  function fmtMm(v, unitOverride) {
    const u = unitOverride || currentUnit();
    if (u === 'ftin') {
      const totalIn = v / 25.4;
      const sign = totalIn < 0 ? '-' : '';
      const absIn = Math.abs(totalIn);
      let ft = Math.floor(absIn / 12);
      let inch = Math.round(absIn - ft * 12);
      if (inch === 12) { ft++; inch = 0; }
      return `${sign}${ft}' ${inch}"`;
    }
    const meta = UNIT_META[u] || UNIT_META.mm;
    const val = v * meta.factor;
    const num = meta.dec === 0 ? Math.round(val).toLocaleString('en-US').replace(/,/g, ' ') : val.toFixed(meta.dec);
    return `${num} ${meta.label}`;
  }
  function fmtArea(sqm) {
    const u = currentUnit();
    if (u === 'ft' || u === 'ftin') return `${(sqm * 10.7639).toFixed(1)} sq ft`;
    return `${sqm.toFixed(1)} m²`;
  }
  function fmtPerim(mVal) {
    const u = currentUnit();
    if (u === 'ft' || u === 'ftin') return `${(mVal * 3.28084).toFixed(1)} ft perim`;
    return `${mVal.toFixed(1)} m perim`;
  }
  function kelvinColor(k, alpha = 0.22) {
    if (k >= 4800) return `rgba(218, 232, 250, ${alpha})`;
    if (k >= 3800) return `rgba(246, 240, 224, ${alpha})`;
    if (k >= 2900) return `rgba(245, 220, 178, ${alpha})`;
    return `rgba(244, 198, 134, ${alpha})`;
  }
  const fmtTime = (ts) => {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  };

  /* ------------------------------------------------------------------------
     1. Prefs (favorites, recents, light canvas, tour dismissed)
     ------------------------------------------------------------------------ */
  let prefs = { favorites: [], recents: [], canvasTheme: 'dark', tourSeen: false };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) prefs = { ...prefs, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  const savePrefs = () => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
  };

  /* ------------------------------------------------------------------------
     2. Starter Templates (exact match with landing page blueprints)
     ------------------------------------------------------------------------ */
  function rectRoomWalls(w, h, t = 160) {
    return [
      { id: 'w-n', x1: 0, y1: 0, x2: w, y2: 0, t, isExterior: true, loadBearing: true },
      { id: 'w-e', x1: w, y1: 0, x2: w, y2: h, t, isExterior: true, loadBearing: false },
      { id: 'w-s', x1: w, y1: h, x2: 0, y2: h, t, isExterior: true, loadBearing: true },
      { id: 'w-w', x1: 0, y1: h, x2: 0, y2: 0, t, isExterior: true, loadBearing: false }
    ];
  }

  function makeTemplate(key) {
    const baseSettings = {
      occupancy: '',
      targetAirflowLps: '',
      floorType: '',
      northDeg: '',
      palette: 'default'
    };

    if (key === 'blank') {
      return {
        id: uid('proj'),
        title: 'New room',
        ceilingHeight: 2700,
        updatedAt: Date.now(),
        settings: { ...baseSettings },
        rooms: [{ id: 'rm-1', name: 'Main room', type: 'Living', x: 1000, y: 1000, w: 4000, h: 2500 }],
        ventPoints: [],
        walls: rectRoomWalls(6000, 4500, 160),
        openings: [
          { id: 'op-d1', wallId: 'w-w', type: 'door', tPos: 0.28, width: 860, height: 2100, sill: 0, isExterior: true, flipSwing: false },
          { id: 'op-w1', wallId: 'w-n', type: 'window', tPos: 0.5, width: 1800, height: 1450, sill: 720, isExterior: true }
        ],
        items: []
      };
    }

    if (key === 'one-bedroom') {
      return {
        id: uid('proj'),
        title: 'One bedroom',
        ceilingHeight: 2700,
        updatedAt: Date.now(),
        settings: { ...baseSettings, occupancy: 2 },
        rooms: [
          { id: 'rm-1', name: 'Living & Kitchen', type: 'Living', x: 260, y: 260, w: 5100, h: 4480 },
          { id: 'rm-2', name: 'Bedroom', type: 'Bedroom', x: 5760, y: 260, w: 3380, h: 2780 },
          { id: 'rm-3', name: 'Bath', type: 'Bathroom', x: 5760, y: 3360, w: 3380, h: 1380 }
        ],
        ventPoints: [{ id: 'vp-1', type: 'exhaust', x: 7600, y: 3800, label: 'Bath exhaust' }],
        walls: [
          ...rectRoomWalls(9400, 5000, 160),
          { id: 'w-div-v', x1: 5600, y1: 0, x2: 5600, y2: 5000, t: 110, isExterior: false, loadBearing: false },
          { id: 'w-div-h', x1: 5600, y1: 3200, x2: 9400, y2: 3200, t: 110, isExterior: false, loadBearing: false }
        ],
        openings: [
          { id: 'op-win1', wallId: 'w-n', type: 'window', tPos: 0.22, width: 2200, height: 1450, sill: 720, isExterior: true },
          { id: 'op-win2', wallId: 'w-n', type: 'window', tPos: 0.78, width: 1850, height: 1450, sill: 720, isExterior: true },
          { id: 'op-win3', wallId: 'w-e', type: 'window', tPos: 0.82, width: 700, height: 800, sill: 1400, isExterior: true },
          { id: 'op-d1', wallId: 'w-w', type: 'door', tPos: 0.18, width: 880, height: 2100, sill: 0, isExterior: true },
          { id: 'op-d2', wallId: 'w-div-v', type: 'door', tPos: 0.5, width: 800, height: 2060, sill: 0 },
          { id: 'op-d3', wallId: 'w-div-v', type: 'door', tPos: 0.82, width: 760, height: 2060, sill: 0 }
        ],
        items: [
          { id: 'i1', type: 'rug', name: 'Area rug', x: 760, y: 980, w: 2560, d: 1920, h: 16, z: 0, rot: 0, massKg: 9, finish: 'wine' },
          { id: 'i2', type: 'sofa', name: '3-seat sofa', x: 920, y: 1140, w: 2220, d: 860, h: 780, z: 0, rot: 0, massKg: 64 },
          { id: 'i3', type: 'table', name: 'Coffee table', x: 1460, y: 2240, w: 1120, d: 560, h: 380, z: 0, rot: 0, massKg: 22 },
          { id: 'i4', type: 'console', name: 'Media console', x: 1180, y: 4460, w: 1680, d: 380, h: 520, z: 0, rot: 0, massKg: 42 },
          { id: 'i5', type: 'chair', name: 'Armchair', x: 320, y: 2160, w: 660, d: 640, h: 720, z: 0, rot: 0, accent: true, finish: 'wine', massKg: 18 },
          { id: 'i6', type: 'table', name: 'Dining table', x: 3680, y: 1200, w: 1460, d: 860, h: 750, z: 0, rot: 0, massKg: 46 },
          { id: 'i7', type: 'chair', name: 'Dining chair 1', x: 3920, y: 800, w: 380, d: 360, h: 800, z: 0, rot: 0, massKg: 7 },
          { id: 'i8', type: 'chair', name: 'Dining chair 2', x: 4520, y: 800, w: 380, d: 360, h: 800, z: 0, rot: 0, massKg: 7 },
          { id: 'i9', type: 'chair', name: 'Dining chair 3', x: 3920, y: 2100, w: 380, d: 360, h: 800, z: 0, rot: 0, massKg: 7 },
          { id: 'i10', type: 'chair', name: 'Dining chair 4', x: 4520, y: 2100, w: 380, d: 360, h: 800, z: 0, rot: 0, massKg: 7 },
          { id: 'i11', type: 'kitchen', name: 'Kitchen counter', x: 3320, y: 4240, w: 2220, d: 600, h: 880, z: 0, rot: 0, massKg: 115 },
          { id: 'i12', type: 'fridge', name: 'Fridge / pantry', x: 2620, y: 4220, w: 660, d: 620, h: 1960, z: 0, rot: 0, massKg: 92 },
          { id: 'i13', type: 'bed', name: 'Queen bed', x: 6480, y: 260, w: 1640, d: 2040, h: 520, z: 0, rot: 0, accent: true, finish: 'wine', massKg: 72 },
          { id: 'i14', type: 'box', name: 'Nightstand', x: 5960, y: 260, w: 460, d: 420, h: 480, z: 0, rot: 0, massKg: 14 },
          { id: 'i15', type: 'wardrobe', name: 'Wardrobe', x: 8620, y: 740, w: 620, d: 1760, h: 2020, z: 0, rot: 0, massKg: 84 },
          { id: 'i16', type: 'shower', name: 'Walk-in shower', x: 8060, y: 3260, w: 1180, d: 1000, h: 90, z: 0, rot: 0, massKg: 48 },
          { id: 'i17', type: 'toilet', name: 'Toilet (WC)', x: 7160, y: 4320, w: 400, d: 520, h: 780, z: 0, rot: 0, massKg: 34 },
          { id: 'i18', type: 'vanity', name: 'Vanity sink', x: 5960, y: 3260, w: 1040, d: 480, h: 840, z: 0, rot: 0, massKg: 40 }
        ]
      };
    }

    if (key === 'shared-studio') {
      return {
        id: uid('proj'),
        title: 'Shared studio',
        ceilingHeight: 2700,
        updatedAt: Date.now(),
        settings: { ...baseSettings, occupancy: 2 },
        rooms: [
          { id: 'rm-1', name: 'Shared Living & Work', type: 'Studio', x: 260, y: 260, w: 4800, h: 4080 },
          { id: 'rm-2', name: 'Bath', type: 'Bathroom', x: 5360, y: 2700, w: 1920, h: 1640 }
        ],
        ventPoints: [{ id: 'vp-1', type: 'exhaust', x: 6400, y: 3600, label: 'Bath exhaust' }],
        walls: [
          ...rectRoomWalls(7520, 4600, 160),
          { id: 'w-bh', x1: 5220, y1: 2540, x2: 7520, y2: 2540, t: 110, isExterior: false },
          { id: 'w-bv', x1: 5220, y1: 2540, x2: 5220, y2: 4600, t: 110, isExterior: false }
        ],
        openings: [
          { id: 'op-win1', wallId: 'w-n', type: 'window', tPos: 0.21, width: 1850, height: 1450, sill: 720, isExterior: true },
          { id: 'op-win2', wallId: 'w-n', type: 'window', tPos: 0.63, width: 1850, height: 1450, sill: 720, isExterior: true },
          { id: 'op-d1', wallId: 'w-w', type: 'door', tPos: 0.2, width: 860, height: 2100, sill: 0, isExterior: true },
          { id: 'op-d2', wallId: 'w-bv', type: 'door', tPos: 0.32, width: 760, height: 2060, sill: 0 }
        ],
        items: [
          { id: 'i1', type: 'bed', name: 'Single bed A', x: 240, y: 240, w: 960, d: 1960, h: 500, z: 0, rot: 0, massKg: 42 },
          { id: 'i2', type: 'bed', name: 'Single bed B', x: 1480, y: 240, w: 960, d: 1960, h: 500, z: 0, rot: 0, massKg: 42 },
          { id: 'i3', type: 'shelf', name: 'Bookshelf divider', x: 2660, y: 180, w: 320, d: 1740, h: 1750, z: 0, rot: 0, massKg: 58 },
          { id: 'i4', type: 'desk', name: 'Work desk A', x: 3280, y: 240, w: 1200, d: 620, h: 740, z: 0, rot: 0, massKg: 26 },
          { id: 'i5', type: 'chair-office', name: 'Desk chair A', x: 3680, y: 920, w: 460, d: 460, h: 880, z: 0, rot: 0, massKg: 14 },
          { id: 'i6', type: 'desk', name: 'Work desk B', x: 4620, y: 240, w: 1200, d: 620, h: 740, z: 0, rot: 0, massKg: 26 },
          { id: 'i7', type: 'chair-office', name: 'Desk chair B', x: 5020, y: 920, w: 460, d: 460, h: 880, z: 0, rot: 0, massKg: 14 },
          { id: 'i8', type: 'rug', name: 'Area rug', x: 3060, y: 1680, w: 1820, d: 1480, h: 16, z: 0, rot: 0, massKg: 8, finish: 'wine' },
          { id: 'i9', type: 'sofa', name: 'Compact sofa', x: 3180, y: 1820, w: 1580, d: 760, h: 760, z: 0, rot: 0, massKg: 46 },
          { id: 'i10', type: 'table', name: 'Coffee table', x: 3540, y: 2740, w: 860, d: 460, h: 380, z: 0, rot: 0, massKg: 18 },
          { id: 'i11', type: 'wardrobe', name: 'Wardrobe A', x: 160, y: 2320, w: 540, d: 860, h: 2020, z: 0, rot: 0, massKg: 62 },
          { id: 'i12', type: 'wardrobe', name: 'Wardrobe B', x: 1480, y: 3860, w: 1120, d: 580, h: 2020, z: 0, rot: 0, massKg: 76 },
          { id: 'i13', type: 'kitchen', name: 'Kitchenette counter', x: 6720, y: 220, w: 640, d: 2120, h: 880, z: 0, rot: 0, massKg: 112 },
          { id: 'i14', type: 'table', name: 'Bistro table', x: 3260, y: 3520, w: 980, d: 660, h: 740, z: 0, rot: 0, massKg: 28 },
          { id: 'i15', type: 'shower', name: 'Shower enclosure', x: 6440, y: 2600, w: 920, d: 940, h: 90, z: 0, rot: 0, massKg: 45 },
          { id: 'i16', type: 'toilet', name: 'Toilet (WC)', x: 5820, y: 3920, w: 400, d: 520, h: 780, z: 0, rot: 0, massKg: 34 },
          { id: 'i17', type: 'vanity', name: 'Vanity sink', x: 5280, y: 2600, w: 840, d: 440, h: 840, z: 0, rot: 0, massKg: 38 }
        ]
      };
    }

    return {
      id: uid('proj'),
      title: 'Studio retreat',
      ceilingHeight: 2700,
      updatedAt: Date.now(),
      settings: { ...baseSettings, occupancy: 1 },
      rooms: [
        { id: 'rm-1', name: 'Living & Sleep', type: 'Studio', x: 260, y: 260, w: 4380, h: 3980 },
        { id: 'rm-2', name: 'Bath', type: 'Bathroom', x: 4920, y: 2580, w: 2060, h: 1660 }
      ],
      ventPoints: [{ id: 'vp-1', type: 'exhaust', x: 6200, y: 3500, label: 'Bath exhaust' }],
      walls: [
        ...rectRoomWalls(7240, 4500, 160),
        { id: 'w-bh', x1: 4780, y1: 2440, x2: 7240, y2: 2440, t: 110, isExterior: false },
        { id: 'w-bv', x1: 4780, y1: 2440, x2: 4780, y2: 4500, t: 110, isExterior: false }
      ],
      openings: [
        { id: 'op-win1', wallId: 'w-n', type: 'window', tPos: 0.24, width: 1650, height: 1460, sill: 720, isExterior: true },
        { id: 'op-win2', wallId: 'w-n', type: 'window', tPos: 0.62, width: 1850, height: 1460, sill: 720, isExterior: true },
        { id: 'op-d1', wallId: 'w-w', type: 'door', tPos: 0.25, width: 860, height: 2100, sill: 0, isExterior: true },
        { id: 'op-d2', wallId: 'w-bv', type: 'door', tPos: 0.31, width: 760, height: 2060, sill: 0 }
      ],
      items: [
        { id: 'i1', type: 'bed', name: 'Double bed', x: 520, y: 260, w: 1600, d: 2000, h: 520, z: 0, rot: 0, accent: true, finish: 'wine', massKg: 68 },
        { id: 'i2', type: 'box', name: 'Nightstand', x: 2180, y: 260, w: 420, d: 420, h: 480, z: 0, rot: 0, massKg: 14 },
        { id: 'i3', type: 'wardrobe', name: 'Wardrobe', x: 160, y: 1580, w: 560, d: 1180, h: 2020, z: 0, rot: 0, massKg: 78 },
        { id: 'i4', type: 'rug', name: 'Woven area rug', x: 2740, y: 1180, w: 2050, d: 1560, h: 16, z: 0, rot: 0, massKg: 9, finish: 'wine' },
        { id: 'i5', type: 'sofa', name: '2-seat sofa', x: 3000, y: 420, w: 1820, d: 820, h: 780, z: 0, rot: 0, massKg: 48 },
        { id: 'i6', type: 'table', name: 'Coffee table', x: 3360, y: 1580, w: 1080, d: 560, h: 380, z: 0, rot: 0, massKg: 22 },
        { id: 'i7', type: 'chair', name: 'Lounge chair', x: 2800, y: 1660, w: 540, d: 540, h: 680, z: 0, rot: 0, accent: true, finish: 'wine', massKg: 18 },
        { id: 'i8', type: 'table', name: 'Dining table', x: 1700, y: 3180, w: 1100, d: 720, h: 750, z: 0, rot: 0, massKg: 34 },
        { id: 'i9', type: 'chair', name: 'Dining chair A', x: 1320, y: 3350, w: 380, d: 380, h: 800, z: 0, rot: 0, massKg: 7 },
        { id: 'i10', type: 'chair', name: 'Dining chair B', x: 2840, y: 3350, w: 380, d: 380, h: 800, z: 0, rot: 0, massKg: 7 },
        { id: 'i11', type: 'kitchen', name: 'Kitchen counter', x: 5260, y: 160, w: 1820, d: 620, h: 880, z: 0, rot: 0, massKg: 115 },
        { id: 'i12', type: 'shower', name: 'Shower enclosure', x: 6180, y: 2500, w: 900, d: 920, h: 90, z: 0, rot: 0, massKg: 45 },
        { id: 'i13', type: 'toilet', name: 'Toilet (WC)', x: 5420, y: 3820, w: 400, d: 520, h: 780, z: 0, rot: 0, massKg: 34 },
        { id: 'i14', type: 'vanity', name: 'Vanity sink', x: 4840, y: 2500, w: 860, d: 460, h: 840, z: 0, rot: 0, massKg: 38 }
      ]
    };
  }

  function normalizePlan(p) {
    if (!p || !Array.isArray(p.walls)) return makeTemplate('studio-retreat');
    const settings = { occupancy: '', targetAirflowLps: '', floorType: '', northDeg: '', palette: 'default', unit: 'mm', ...(p.settings || {}) };
    const floors = Array.isArray(p.floors) && p.floors.length
      ? p.floors.map((f, i) => ({
          id: f.id || uid('fl'),
          name: f.name || (i === 0 ? 'Ground' : `Floor ${i}`),
          ceilingHeight: Number(f.ceilingHeight) || Number(p.ceilingHeight) || 2700,
          rooms: Array.isArray(f.rooms) ? f.rooms : [],
          ventPoints: Array.isArray(f.ventPoints) ? f.ventPoints : [],
          walls: Array.isArray(f.walls) ? f.walls : [],
          openings: Array.isArray(f.openings) ? f.openings : [],
          items: Array.isArray(f.items) ? f.items : []
        }))
      : [{
          id: 'fl-0',
          name: 'Ground',
          ceilingHeight: Number(p.ceilingHeight) || 2700,
          rooms: Array.isArray(p.rooms) ? p.rooms : [],
          ventPoints: Array.isArray(p.ventPoints) ? p.ventPoints : [],
          walls: p.walls,
          openings: Array.isArray(p.openings) ? p.openings : [],
          items: Array.isArray(p.items) ? p.items : []
        }];
    const activeFloorIdx = Math.max(0, Math.min(floors.length - 1, Number(p.activeFloorIdx) || 0));
    const active = floors[activeFloorIdx];
    return {
      id: p.id || uid('proj'),
      title: p.title || 'Untitled plan',
      ceilingHeight: active.ceilingHeight,
      updatedAt: p.updatedAt || Date.now(),
      settings,
      floors,
      activeFloorIdx,
      // Keep active floor mirrored on root for backward compatibility
      rooms: active.rooms,
      ventPoints: active.ventPoints,
      walls: active.walls,
      openings: active.openings,
      items: active.items
    };
  }

  function syncActiveFloorToRoot() {
    const fl = state.plan.floors[state.plan.activeFloorIdx];
    if (!fl) return;
    fl.walls = state.plan.walls;
    fl.openings = state.plan.openings;
    fl.items = state.plan.items;
    fl.rooms = state.plan.rooms;
    fl.ventPoints = state.plan.ventPoints;
    fl.ceilingHeight = state.plan.ceilingHeight;
  }

  function switchToFloor(idx) {
    if (!state.plan.floors[idx]) return;
    syncActiveFloorToRoot();
    state.plan.activeFloorIdx = idx;
    const fl = state.plan.floors[idx];
    state.plan.walls = fl.walls;
    state.plan.openings = fl.openings;
    state.plan.items = fl.items;
    state.plan.rooms = fl.rooms;
    state.plan.ventPoints = fl.ventPoints;
    state.plan.ceilingHeight = fl.ceilingHeight || 2700;
    state.selection = [];
    state.wallStart = null;
    syncControlsFromPlan();
    renderFloorTabs();
    refreshAll();
    saveLocal();
    showToast(`Viewing ${fl.name}`);
  }

  function addNextFloor() {
    syncActiveFloorToRoot();
    const below = state.plan.floors[state.plan.floors.length - 1];
    const nextNum = state.plan.floors.length;
    const copiedWalls = below.walls
      .filter((w) => w.isExterior)
      .map((w) => ({ ...clone(w), id: uid('w') }));
    const fallbackWalls = copiedWalls.length >= 3 ? copiedWalls : rectRoomWalls(6000, 4500, 160).map((w) => ({ ...w, id: uid('w') }));
    const newFloor = {
      id: uid('fl'),
      name: `Floor ${nextNum}`,
      ceilingHeight: below.ceilingHeight || 2700,
      rooms: [{ id: uid('rm'), name: `Upper level ${nextNum}`, type: 'Bedroom', x: 400, y: 400, w: 3200, h: 2400 }],
      ventPoints: [],
      walls: fallbackWalls,
      openings: [],
      items: []
    };
    state.plan.floors.push(newFloor);
    switchToFloor(state.plan.floors.length - 1);
    commit(`Added ${newFloor.name}`);
  }

  function deleteCurrentFloor() {
    if (state.plan.floors.length <= 1) return showToast('Cannot delete the only floor');
    const removed = state.plan.floors[state.plan.activeFloorIdx];
    state.plan.floors.splice(state.plan.activeFloorIdx, 1);
    const nextIdx = Math.max(0, state.plan.activeFloorIdx - 1);
    state.plan.activeFloorIdx = nextIdx;
    const fl = state.plan.floors[nextIdx];
    state.plan.walls = fl.walls;
    state.plan.openings = fl.openings;
    state.plan.items = fl.items;
    state.plan.rooms = fl.rooms;
    state.plan.ventPoints = fl.ventPoints;
    state.plan.ceilingHeight = fl.ceilingHeight || 2700;
    state.selection = [];
    syncControlsFromPlan();
    renderFloorTabs();
    commit(`Removed ${removed.name}`);
  }

  /* ------------------------------------------------------------------------
     3. Boot Plan Selection & Recent Projects Storage
     ------------------------------------------------------------------------ */
  const params = new URLSearchParams(window.location.search);
  const tplParam = params.get('template');
  const actionParam = params.get('action');

  let initialPlan = null;
  let showWelcomeOnStart = false;
  let hadCorruptRecovery = false;

  if (tplParam && ['studio-retreat', 'one-bedroom', 'shared-studio'].includes(tplParam)) {
    initialPlan = normalizePlan(makeTemplate(tplParam));
  } else if (actionParam === 'new') {
    initialPlan = normalizePlan(makeTemplate('blank'));
    if (!prefs.tourSeen) showWelcomeOnStart = true;
  } else {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) initialPlan = normalizePlan(JSON.parse(saved));
    } catch {
      hadCorruptRecovery = true;
    }
    if (!initialPlan) {
      initialPlan = normalizePlan(makeTemplate('studio-retreat'));
      if (!prefs.tourSeen) showWelcomeOnStart = true;
    }
  }

  function loadProjectsIndex() {
    try {
      const raw = localStorage.getItem(PROJECTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function upsertProject(plan) {
    try {
      const list = loadProjectsIndex().filter((x) => x.id !== plan.id);
      list.unshift({
        id: plan.id,
        title: plan.title,
        updatedAt: plan.updatedAt,
        itemsCount: plan.items.length,
        wallsCount: plan.walls.length,
        data: plan
      });
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(list.slice(0, 12)));
    } catch { /* ignore quota */ }
  }

  /* ------------------------------------------------------------------------
     4. Application State
     ------------------------------------------------------------------------ */
  const state = {
    plan: initialPlan,
    history: [clone(initialPlan)],
    historyIdx: 0,
    mode: '2d',
    tool: 'select',
    snap: 100,
    ortho: true,
    showDims: true,
    overlays: { structure: false, airflow: false, loads: false, compass: false },
    structOpts: { storeys: 2, code: 'IS456', wallMaterial: 'brick', concreteGrade: 'M25', sbcKpa: 150, seismicZone: 'III', maxSpanMm: 4500, sheetMode: 'framing' },
    struct: null,
    airflow: { speed: 1, reverse: false, phase: 0, useLBM: true, windDeg: 0, showDeadZones: true, proposal: null },
    cfd3d: { active: false, slice: 0.48, uInMs: 1.5, deltaTC: 6, colorMode: 'speed' },
    glb3d: true,
    osnap: null,
    topo: null,
    showFloorGhost: true,
    stack3d: true,
    eveningMood: false,
    panelSavedScroll: 0,
    selection: [],           // [{ kind: 'item'|'wall'|'opening'|'vent', id }]
    highlightIds: new Set(),
    wallStart: null,
    cursor: { x: 0, y: 0 },
    view2d: { cx: 3620, cy: 2250, scale: 0.1 },
    orbit: { yaw: -0.62, pitch: 0.62, zoom: 1 },
    walk: { x: 1000, y: 3200, yaw: 0.85, pitch: -0.04 },
    keys: new Set(),
    drag: null,
    activeCategory: 'all',
    searchQuery: '',
    checksResult: null,
    underlay: null,          // { img, url, opacity, widthMm, x, y }
    tourStep: 0,
    width: 800,
    height: 600,
    dpr: Math.min(window.devicePixelRatio || 1, 2)
  };

  /* ------------------------------------------------------------------------
     5. DOM References
     ------------------------------------------------------------------------ */
  const appShell = document.querySelector('[data-app-shell]');
  const canvas = document.getElementById('planner-canvas');
  const ctx = canvas.getContext('2d');
  const viewport = document.querySelector('[data-viewport]');
  const titleInput = document.getElementById('plan-title-input');
  const modeIndicator = document.querySelector('[data-mode-indicator]');
  const modeBtns = Array.from(document.querySelectorAll('[data-mode]'));
  const camPresetsEl = document.querySelector('[data-cam-presets]');
  const overlayBarEl = document.querySelector('[data-overlay-bar]');
  const wallLenForm = document.querySelector('[data-wall-length-form]');
  const wallLenInput = document.getElementById('wall-length-input');
  const hintEl = document.querySelector('[data-viewport-hint]');
  const walkControls = document.querySelector('[data-walk-controls]');
  const emptyStateEl = document.querySelector('[data-empty-state]');
  const presentExitBtn = document.querySelector('.present-exit');
  const toastEl = document.querySelector('[data-toast]');
  const saveStatusEl = document.querySelector('[data-save-status]');
  const statFootprint = document.querySelector('[data-stat-footprint]');
  const statArea = document.querySelector('[data-stat-area]');
  const statPerim = document.querySelector('[data-stat-perim]');
  const statItems = document.querySelector('[data-stat-items]');
  const statCursor = document.querySelector('[data-stat-cursor]');
  const undoBtn = document.querySelector('[data-action="undo"]');
  const redoBtn = document.querySelector('[data-action="redo"]');
  const snapLabel = document.querySelector('[data-snap-label]');
  const orthoBtn = document.querySelector('[data-ortho-btn]');
  const dimsBtn = document.querySelector('[data-dims-btn]');
  const themeBtn = document.querySelector('[data-theme-btn]');
  const moodBtn = document.querySelector('[data-mood-btn]');
  const floorTabsEl = document.querySelector('[data-floor-tabs]');
  const ghostBtn = document.querySelector('[data-ghost-btn]');
  const stackBtn = document.querySelector('[data-stack-btn]');
  const statusUnitSel = document.querySelector('[data-status-unit]');
  const inspectorEl = document.querySelector('[data-inspector]');
  const panelBody = inspectorEl.querySelector('.panel-body');
  const panelResizer = document.querySelector('[data-panel-resizer]');
  const panelCollapseBtn = document.querySelector('[data-panel-collapse]');
  const panelExpandBtn = document.querySelector('[data-panel-expand]');
  const panelSnapBtn = document.querySelector('[data-panel-snap]');
  const airflowPanel = document.querySelector('[data-airflow-panel]');
  const structPanel = document.querySelector('[data-struct-panel]');
  const stStoreysEl = document.querySelector('[data-st-storeys]');
  const stCodeEl = document.querySelector('[data-st-code]');
  const stMatEl = document.querySelector('[data-st-mat]');
  const stGradeEl = document.querySelector('[data-st-grade]');
  const stSbcEl = document.querySelector('[data-st-sbc]');
  const stSeismicEl = document.querySelector('[data-st-seismic]');
  const stMassEl = document.querySelector('[data-st-mass]');
  const stPuEl = document.querySelector('[data-st-pu]');
  const stCountsEl = document.querySelector('[data-st-counts]');
  const stSpanEl = document.querySelector('[data-st-span]');
  const stUtilEl = document.querySelector('[data-st-util]');
  const stOvlEl = document.querySelector('[data-st-ovl]');
  const stWarnsEl = document.querySelector('[data-st-warns]');
  const stSchedBody = document.querySelector('[data-st-sched] tbody');
  const afSpeedInput = document.querySelector('[data-af-speed]');
  const afReverseBtn = document.querySelector('[data-af-reverse]');
  const afModeBtn = document.querySelector('[data-af-solver-mode]');
  const afResetBtn = document.querySelector('[data-af-reset]');
  const afStatsBox = document.querySelector('[data-af-stats]');
  const afTitleEl = document.querySelector('[data-af-title]');
  const afGridEl = document.querySelector('[data-af-grid]');
  const afIterEl = document.querySelector('[data-af-iter]');
  const afResEl = document.querySelector('[data-af-res]');
  const afTauEl = document.querySelector('[data-af-tau]');
  const afDeadBtn = document.querySelector('[data-af-deadzones]');
  const afOptBtn = document.querySelector('[data-action="optimize-vent"]');
  const afPropBox = document.querySelector('[data-af-proposal]');
  const afPropScore = document.querySelector('[data-af-prop-score]');
  const afPropList = document.querySelector('[data-af-prop-list]');
  const afApplyBtn = document.querySelector('[data-af-apply]');
  const afDiscardBtn = document.querySelector('[data-af-discard]');
  const cfd3dToggle = document.querySelector('[data-overlay-3d="cfd"]');
  const glb3dToggle = document.querySelector('[data-overlay-3d="glb"]');
  const webglCanvas = document.getElementById('planner-webgl');
  const cfd3dPanel = document.querySelector('[data-cfd3d-panel]');
  const cfd3dSlice = document.querySelector('[data-cfd3d-slice]');
  const cfd3dSpeed = document.querySelector('[data-cfd3d-speed]');
  const cfd3dGridEl = document.querySelector('[data-cfd3d-grid]');
  const cfd3dIterEl = document.querySelector('[data-cfd3d-iter]');
  const cfd3dMsEl = document.querySelector('[data-cfd3d-ms]');
  const cfd3dReEl = document.querySelector('[data-cfd3d-re]');
  const cfd3dResEl = document.querySelector('[data-cfd3d-res]');
  const cfd3dTauEl = document.querySelector('[data-cfd3d-tau]');
  const cfd3dAchEl = document.querySelector('[data-cfd3d-ach]');
  const cfd3dLpsEl = document.querySelector('[data-cfd3d-lps]');
  const cfd3dTmaxEl = document.querySelector('[data-cfd3d-tmax]');
  const cfd3dBuoyEl = document.querySelector('[data-cfd3d-buoy]');
  const cfd3dThreadEl = document.querySelector('[data-cfd3d-thread]');
  const cfd3dDt = document.querySelector('[data-cfd3d-dt]');
  const cfd3dColorModeBtn = document.querySelector('[data-cfd3d-color-mode]');
  const cfd3dLegendEl = document.querySelector('[data-cfd3d-legend]');
  const cadTopoStatsEl = document.querySelector('[data-cad-topo-stats]');
  const syncAutoRoomsBtn = document.querySelector('[data-action="sync-auto-rooms"]');
  const inspectorContent = document.querySelector('[data-inspector-content]');
  const catStrip = document.querySelector('[data-category-strip]');
  const catSearch = document.querySelector('[data-catalog-search]');
  const recentWrap = document.querySelector('[data-recent-wrap]');
  const recentList = document.querySelector('[data-recent-list]');
  const catalogList = document.querySelector('[data-catalog-list]');
  const checksBadge = document.querySelector('[data-checks-badge]');
  const checksSummary = document.querySelector('[data-checks-summary]');
  const checksList = document.querySelector('[data-checks-list]');
  const roomsList = document.querySelector('[data-rooms-list]');
  const exportMenu = document.querySelector('[data-export-menu]');
  const exportBtn = document.querySelector('[data-action="export-menu"]');
  const importInput = document.querySelector('[data-import-input]');
  const underlayInput = document.querySelector('[data-underlay-input]');
  const underlayClear = document.querySelector('[data-underlay-clear]');
  const underlayControls = document.querySelector('[data-underlay-controls]');
  const underlayOpacity = document.querySelector('[data-underlay-opacity]');
  const underlayWidth = document.querySelector('[data-underlay-width]');
  const cmdBackdrop = document.querySelector('[data-cmd-backdrop]');
  const cmdPalette = document.querySelector('[data-cmd-palette]');
  const cmdInput = document.querySelector('[data-cmd-input]');
  const cmdResults = document.querySelector('[data-cmd-results]');
  const welcomeBackdrop = document.querySelector('[data-welcome-backdrop]');
  const welcomeModal = document.querySelector('[data-welcome-modal]');
  const projectsBackdrop = document.querySelector('[data-projects-backdrop]');
  const projectsModal = document.querySelector('[data-projects-modal]');
  const projectsList = document.querySelector('[data-projects-list]');
  const tourCard = document.querySelector('[data-tour-card]');

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
  }

  let cloudSyncTimer = null;
  function scheduleCloudPush() {
    if (!window.EXTRUDE_SYNC || !window.EXTRUDE_SYNC.enabled) return;
    if (!window.EXTRUDE_SYNC.getSession()) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(async () => {
      const r = await window.EXTRUDE_SYNC.pushPlan(state.plan);
      if (r.ok) saveStatusEl.textContent = `Synced ${fmtTime(Date.now())}`;
    }, 1800);
  }

  function saveLocal() {
    syncActiveFloorToRoot();
    state.plan.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.plan));
      upsertProject(state.plan);
      saveStatusEl.textContent = `Saved ${fmtTime(state.plan.updatedAt)}`;
      scheduleCloudPush();
    } catch {
      saveStatusEl.textContent = 'Storage full / unavailable';
    }
  }

  function commit(msg = '') {
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push(clone(state.plan));
    if (state.history.length > 60) state.history.shift();
    else state.historyIdx++;
    updateUndoRedo();
    saveLocal();
    refreshAll();
    if (msg) showToast(msg);
  }

  function undo() {
    if (state.historyIdx <= 0) return;
    state.historyIdx--;
    state.plan = normalizePlan(clone(state.history[state.historyIdx]));
    state.selection = [];
    syncControlsFromPlan();
    updateUndoRedo();
    saveLocal();
    refreshAll();
    showToast('Undid last change');
  }

  function redo() {
    if (state.historyIdx >= state.history.length - 1) return;
    state.historyIdx++;
    state.plan = normalizePlan(clone(state.history[state.historyIdx]));
    state.selection = [];
    syncControlsFromPlan();
    updateUndoRedo();
    saveLocal();
    refreshAll();
    showToast('Redid change');
  }

  function updateUndoRedo() {
    undoBtn.disabled = state.historyIdx <= 0;
    redoBtn.disabled = state.historyIdx >= state.history.length - 1;
  }

  function syncControlsFromPlan() {
    titleInput.value = state.plan.title || 'Untitled plan';
    document.querySelector('[data-setting="ceilingHeight"]').value = state.plan.ceilingHeight || 2700;
    document.querySelector('[data-setting="palette"]').value = state.plan.settings.palette || 'default';
    document.querySelector('[data-setting="unit"]').value = state.plan.settings.unit || 'mm';
    if (statusUnitSel) statusUnitSel.value = state.plan.settings.unit || 'mm';
    document.querySelector('[data-setting="floorType"]').value = state.plan.settings.floorType || '';
    document.querySelector('[data-setting="northDeg"]').value = state.plan.settings.northDeg ?? '';
    document.querySelector('[data-setting="occupancy"]').value = state.plan.settings.occupancy ?? '';
    document.querySelector('[data-setting="targetAirflowLps"]').value = state.plan.settings.targetAirflowLps ?? '';
    renderFloorTabs();
  }

  function renderFloorTabs() {
    if (!floorTabsEl) return;
    floorTabsEl.innerHTML = '';
    (state.plan.floors || []).forEach((fl, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `floor-tab${idx === state.plan.activeFloorIdx ? ' is-active' : ''}`;
      b.textContent = fl.name;
      b.title = `Switch to ${fl.name}`;
      b.addEventListener('click', () => switchToFloor(idx));
      floorTabsEl.appendChild(b);
    });
    if (ghostBtn) ghostBtn.hidden = state.plan.activeFloorIdx === 0;
    if (stackBtn) stackBtn.hidden = (state.plan.floors || []).length <= 1;
  }

  function refreshTopology() {
    if (!CAD) return;
    const topo = CAD.extractTopology(state.plan.walls, state.plan.openings, state.plan.ceilingHeight || 2700);
    state.topo = topo;
    if (!cadTopoStatsEl) return;
    const corners = topo.joints.filter((j) => j.kind === 'corner').length;
    const tj = topo.joints.filter((j) => j.kind === 't').length;
    const xj = topo.joints.filter((j) => j.kind === 'x').length;
    const volStr = currentUnit() === 'ft' || currentUnit() === 'ftin'
      ? `${(topo.totalVolumeM3 * 35.3147).toFixed(0)} ft³`
      : `${topo.totalVolumeM3.toFixed(1)} m³`;
    cadTopoStatsEl.innerHTML =
      `<span>Auto rooms: <strong>${topo.rooms.length}</strong></span>` +
      `<span>Net area: <strong>${fmtArea(topo.totalAreaSqm)}</strong></span>` +
      `<span>Volume: <strong>${volStr}</strong></span>` +
      `<span>Avg WWR: <strong>${topo.avgWwrPct.toFixed(0)}%</strong></span>` +
      `<span>L/T/X joins: <strong>${corners}/${tj}/${xj}</strong></span>` +
      `<span>Edges: <strong>${topo.edges.length}</strong></span>`;
  }

  function refreshStructure() {
    if (!STRUCT) return;
    state.struct = STRUCT.analyzeStructure(state.plan, state.topo, state.structOpts);
    const s = state.struct.summary;
    if (stMassEl) stMassEl.textContent = `${s.totalMassTonnes.toFixed(0)} t`;
    if (stPuEl) stPuEl.textContent = `${Math.round(s.totalFactoredKN)} kN`;
    if (stCountsEl) stCountsEl.textContent = `${s.colCount}/${s.beamCount}`;
    if (stSpanEl) stSpanEl.textContent = `${s.maxSpanM.toFixed(2)} m`;
    if (stUtilEl) stUtilEl.textContent = `${s.maxUtilPct}%`;
    if (stOvlEl) stOvlEl.textContent = String(s.overlapCount);
    if (stWarnsEl) {
      stWarnsEl.innerHTML = state.struct.warnings
        .map((w) => `<li class="is-${w.level}"><strong>${w.title}:</strong> ${w.detail}</li>`).join('');
    }
    if (stSchedBody) {
      stSchedBody.innerHTML = state.struct.columns.map((c, idx) => {
        const f = state.struct.footings[idx];
        return `<tr class="${c.ok ? '' : 'is-over'}"><td>${c.mark}</td><td>${c.gridRef}</td><td>${c.bMm}×${c.dMm}</td><td>${Math.round(c.factoredKN)}</td><td>${f ? `${f.sideM.toFixed(1)}m${f.overlap ? '!' : ''}` : '—'}</td></tr>`;
      }).join('');
    }
  }

  const CON = window.EXTRUDE_CONSTRAINTS;
  const layerVis = (id) => !CON || CON.getLayer(state.plan, id).visible;

  let cadBridge = null;
  function refreshAll() {
    refreshTopology();
    refreshStructure();
    updateStats();
    renderInspector();
    renderRoomsList();
    runAndRenderChecks();
    if (cadBridge && cadBridge.onRefresh) cadBridge.onRefresh();
    emptyStateEl.hidden = state.plan.walls.length > 0 || state.plan.items.length > 0 || state.mode !== '2d';
  }

  /* ------------------------------------------------------------------------
     6. Geometry Helpers
     ------------------------------------------------------------------------ */
  function getBounds() {
    const pts = [];
    state.plan.walls.forEach((w) => pts.push([w.x1, w.y1], [w.x2, w.y2]));
    state.plan.items.forEach((i) => pts.push([i.x, i.y], [i.x + i.w, i.y + i.d]));
    if (!pts.length) return { minX: 0, minY: 0, maxX: 6000, maxY: 4500, w: 6000, h: 4500, cx: 3000, cy: 2250 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
    const w = Math.max(1000, maxX - minX), h = Math.max(1000, maxY - minY);
    return { minX, minY, maxX, maxY, w, h, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  function updateStats() {
    const b = getBounds();
    statFootprint.textContent = `${fmtMm(b.w)} × ${fmtMm(b.h)}`;
    statArea.textContent = fmtArea((b.w * b.h) / 1e6);
    statPerim.textContent = fmtPerim(((b.w + b.h) * 2) / 1000);
    const n = state.plan.items.length;
    statItems.textContent = `${n} item${n === 1 ? '' : 's'}`;
  }

  const snapVal = (v) => (state.snap > 0 ? Math.round(v / state.snap) * state.snap : Math.round(v));
  const worldToScreen = (x, y) => ({
    sx: state.width / 2 + (x - state.view2d.cx) * state.view2d.scale,
    sy: state.height / 2 + (y - state.view2d.cy) * state.view2d.scale
  });
  const screenToWorld = (sx, sy) => ({
    x: state.view2d.cx + (sx - state.width / 2) / state.view2d.scale,
    y: state.view2d.cy + (sy - state.height / 2) / state.view2d.scale
  });

  function snapToEndpoint(wx, wy, tol = 220) {
    let best = null, bestD = tol;
    for (const w of state.plan.walls) {
      for (const [ex, ey] of [[w.x1, w.y1], [w.x2, w.y2]]) {
        const d = Math.hypot(wx - ex, wy - ey);
        if (d < bestD) { bestD = d; best = { x: ex, y: ey, snappedEnd: true }; }
      }
    }
    return best || { x: snapVal(wx), y: snapVal(wy), snappedEnd: false };
  }

  function getConstrainedWallEnd(start, cursor) {
    if (CAD && state.snap) {
      const os = CAD.findOsnap(cursor.x, cursor.y, state.plan.walls, 220, start);
      if (os) return { x: os.x, y: os.y, snappedEnd: true, osnap: os };
    }
    const endSnap = snapToEndpoint(cursor.x, cursor.y, 180);
    if (endSnap.snappedEnd) return endSnap;
    const sx = endSnap.x, sy = endSnap.y;
    const dx = sx - start.x, dy = sy - start.y;
    if (state.ortho) {
      if (Math.abs(dx) >= Math.abs(dy)) return { x: sx, y: start.y, snappedEnd: false };
      return { x: start.x, y: sy, snappedEnd: false };
    }
    if (Math.abs(dx) > Math.abs(dy) * 4) return { x: sx, y: start.y, snappedEnd: false };
    if (Math.abs(dy) > Math.abs(dx) * 4) return { x: start.x, y: sy, snappedEnd: false };
    return { x: sx, y: sy, snappedEnd: false };
  }

  function fitView() {
    const b = getBounds();
    const pad = state.width < 600 ? 52 : 108;
    state.view2d.scale = Math.max(0.025, Math.min(0.45, Math.min((state.width - pad * 2) / b.w, (state.height - pad * 2) / b.h)));
    state.view2d.cx = b.cx;
    state.view2d.cy = b.cy;
    state.orbit = { yaw: -0.62, pitch: 0.62, zoom: 1 };
    state.walk = { x: b.minX + b.w * 0.12, y: b.minY + b.h * 0.72, yaw: 0.85, pitch: -0.04 };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    return { dist: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t };
  }

  function findClosestWall(wx, wy, maxDist = 280) {
    let best = null;
    for (const w of state.plan.walls) {
      const r = distToSegment(wx, wy, w.x1, w.y1, w.x2, w.y2);
      if (r.dist <= maxDist && (!best || r.dist < best.dist)) best = { wall: w, ...r };
    }
    return best;
  }

  const isSelected = (kind, id) => state.selection.some((s) => s.kind === kind && s.id === id);

  /* ------------------------------------------------------------------------
     7. 2D Plan Renderer (Supports Dark/Light Paper, Underlay & Overlays)
     ------------------------------------------------------------------------ */
  function render2D(targetCtx = ctx, wPx = state.width, hPx = state.height, forceOpts = {}) {
    const light = forceOpts.light !== undefined ? forceOpts.light : prefs.canvasTheme === 'light';
    const showOverlays = forceOpts.hideOverlays ? false : true;
    const sc = forceOpts.scale || state.view2d.scale;
    const cxView = forceOpts.cx !== undefined ? forceOpts.cx : state.view2d.cx;
    const cyView = forceOpts.cy !== undefined ? forceOpts.cy : state.view2d.cy;
    const w2s = (x, y) => ({ sx: wPx / 2 + (x - cxView) * sc, sy: hPx / 2 + (y - cyView) * sc });

    targetCtx.fillStyle = light ? '#ede7e0' : '#141315';
    targetCtx.fillRect(0, 0, wPx, hPx);

    // Optional tracing underlay image (locked behind grid)
    if (state.underlay && state.underlay.img && !forceOpts.hideOverlays) {
      const u = state.underlay;
      const aspect = u.img.naturalHeight / Math.max(1, u.img.naturalWidth);
      const imgW = u.widthMm * sc;
      const imgH = imgW * aspect;
      const p = w2s(u.x, u.y);
      targetCtx.save();
      targetCtx.globalAlpha = u.opacity;
      targetCtx.drawImage(u.img, p.sx, p.sy, imgW, imgH);
      targetCtx.restore();
    }

    // Subtle drafting grid
    const tl = { x: cxView - wPx / (2 * sc), y: cyView - hPx / (2 * sc) };
    const br = { x: cxView + wPx / (2 * sc), y: cyView + hPx / (2 * sc) };
    const minor = sc < 0.055 ? 1000 : 500;
    targetCtx.lineWidth = 0.75;
    for (let x = Math.floor(tl.x / minor) * minor; x <= br.x; x += minor) {
      const p = w2s(x, 0);
      targetCtx.strokeStyle = x % 2000 === 0 ? (light ? '#d5ccc3' : '#312c30') : (light ? '#e2dad1' : '#292528');
      targetCtx.beginPath(); targetCtx.moveTo(p.sx, 0); targetCtx.lineTo(p.sx, hPx); targetCtx.stroke();
    }
    for (let y = Math.floor(tl.y / minor) * minor; y <= br.y; y += minor) {
      const p = w2s(0, y);
      targetCtx.strokeStyle = y % 2000 === 0 ? (light ? '#d5ccc3' : '#312c30') : (light ? '#e2dad1' : '#292528');
      targetCtx.beginPath(); targetCtx.moveTo(0, p.sy); targetCtx.lineTo(wPx, p.sy); targetCtx.stroke();
    }

    const b = getBounds();
    const bTL = w2s(b.minX, b.minY);
    targetCtx.fillStyle = light ? 'rgba(255, 252, 248, 0.72)' : '#1c191c';
    targetCtx.fillRect(bTL.sx, bTL.sy, b.w * sc, b.h * sc);

    // Onion-skin ghost outline of the floor below in 2D Plan
    if (showOverlays && state.showFloorGhost && state.plan.activeFloorIdx > 0) {
      const below = state.plan.floors[state.plan.activeFloorIdx - 1];
      if (below) {
        targetCtx.save();
        targetCtx.strokeStyle = light ? 'rgba(90, 82, 85, 0.25)' : 'rgba(170, 162, 160, 0.22)';
        targetCtx.lineWidth = Math.max(2, 120 * sc);
        targetCtx.setLineDash([6, 6]);
        for (const w of below.walls || []) {
          const a = w2s(w.x1, w.y1), bp = w2s(w.x2, w.y2);
          targetCtx.beginPath(); targetCtx.moveTo(a.sx, a.sy); targetCtx.lineTo(bp.sx, bp.sy); targetCtx.stroke();
        }
        targetCtx.setLineDash([]);
        targetCtx.restore();
      }
    }

    // Soft light glow pools in 2D Plan (for lit fixtures)
    if (showOverlays) {
      for (const it of state.plan.items) {
        if (it.hidden || it.lightOn === false) continue;
        const isLightFixture = it.isLight || ['lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type);
        if (!isLightFixture) continue;
        const lp = w2s(it.x + it.w / 2, it.y + it.d / 2);
        const rad = Math.max(24, (it.spreadMm || 1800) * 0.55 * sc);
        const intensity = it.intensity !== undefined ? Number(it.intensity) : 0.8;
        const boost = state.eveningMood ? 1.55 : 1.0;
        const g = targetCtx.createRadialGradient(lp.sx, lp.sy, 2, lp.sx, lp.sy, rad);
        g.addColorStop(0, kelvinColor(it.kelvin || 2700, Math.min(0.6, 0.3 * intensity * boost)));
        g.addColorStop(1, 'rgba(244, 198, 134, 0)');
        targetCtx.fillStyle = g;
        targetCtx.beginPath(); targetCtx.arc(lp.sx, lp.sy, rad, 0, Math.PI * 2); targetCtx.fill();
      }
    }

    // Load awareness heatmap overlay (furniture weight only)
    if (showOverlays && state.overlays.loads && state.checksResult) {
      for (const cell of state.checksResult.loadCells) {
        const p = w2s(cell.x, cell.y);
        const alpha = Math.min(0.55, 0.1 + cell.kgPerSqm / 260);
        targetCtx.fillStyle = `rgba(188, 113, 131, ${alpha.toFixed(2)})`;
        targetCtx.fillRect(p.sx, p.sy, cell.w * sc, cell.d * sc);
        if (cell.w * sc > 42 && cell.d * sc > 24) {
          targetCtx.fillStyle = light ? '#3f1e28' : '#f3dce1';
          targetCtx.font = '500 9px "IBM Plex Mono", monospace';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.fillText(`${Math.round(cell.kgPerSqm)} kg/m²`, p.sx + (cell.w * sc) / 2, p.sy + (cell.d * sc) / 2);
        }
      }
    }

    // Room labels & area
    for (const rm of state.plan.rooms || []) {
      const rp = w2s(rm.x + rm.w / 2, rm.y + rm.h / 2);
      const area = ((rm.w * rm.h) / 1e6).toFixed(1);
      if (rm.w * sc > 70) {
        targetCtx.font = '500 9px "IBM Plex Mono", monospace';
        targetCtx.textAlign = 'center';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillStyle = light ? 'rgba(38,33,36,0.52)' : 'rgba(238,233,229,0.44)';
        targetCtx.fillText(rm.name.toUpperCase(), rp.sx, rp.sy - 6);
        targetCtx.fillStyle = light ? 'rgba(141,70,90,0.75)' : 'rgba(188,113,131,0.68)';
        targetCtx.fillText(fmtArea((rm.w * rm.h) / 1e6), rp.sx, rp.sy + 7);
      }
    }

    // AutoCAD XREF Underlay behavior: hide furniture on S-* structural sheets so drawing stays razor clean!
    const structSheetActive = showOverlays && state.overlays.structure && !forceOpts.hideOverlays;

    // Furniture symbols (rugs underneath) — respects A-FURN / E-ELEC / P-PLMB layer visibility!
    if (!structSheetActive) {
      const ordered = [...state.plan.items].filter((i) => !i.hidden && layerVis(CON ? CON.defaultLayerForItem(i) : 'A-FURN')).sort((a, z) => (a.type === 'rug' ? -1 : z.type === 'rug' ? 1 : 0));
      for (const it of ordered) {
        const p = w2s(it.x, it.y);
        const pw = it.w * sc, pd = it.d * sc;
        const sel = !forceOpts.hideOverlays && (isSelected('item', it.id) || state.highlightIds.has(it.id));

        targetCtx.save();
        targetCtx.translate(p.sx + pw / 2, p.sy + pd / 2);
        targetCtx.rotate(((it.rot || 0) * Math.PI) / 180);
        if (it.mirror) targetCtx.scale(-1, 1);

        CAT.drawSymbol2D(targetCtx, it, pw, pd, light ? 'light' : 'dark');

        if (sel) {
          targetCtx.strokeStyle = '#bc7183';
          targetCtx.lineWidth = 2;
          targetCtx.strokeRect(-pw / 2 - 2, -pd / 2 - 2, pw + 4, pd + 4);
        }
        if (it.locked && !forceOpts.hideOverlays) {
          targetCtx.fillStyle = '#bc7183';
          targetCtx.fillRect(pw / 2 - 5, -pd / 2 + 2, 3, 3);
        }
        targetCtx.restore();
      }
    }

    // Walls (halftone ghosted at 22% on S-* structural sheets just like AutoCAD XREF!)
    if (layerVis('A-WALL')) {
      targetCtx.save();
      if (structSheetActive) targetCtx.globalAlpha = 0.22;
      for (const w of state.plan.walls) {
        const a = w2s(w.x1, w.y1), bp = w2s(w.x2, w.y2);
        const sel = !forceOpts.hideOverlays && (isSelected('wall', w.id) || state.highlightIds.has(w.id));
        targetCtx.strokeStyle = sel ? '#bc7183' : (w.loadBearing ? (light ? '#1b1719' : '#f5f1ed') : (light ? '#3d363a' : '#d8d1cc'));
        targetCtx.lineWidth = Math.max(4, (w.t || 160) * sc);
        targetCtx.lineCap = 'square';
        targetCtx.beginPath(); targetCtx.moveTo(a.sx, a.sy); targetCtx.lineTo(bp.sx, bp.sy); targetCtx.stroke();
        if (w.loadBearing && !forceOpts.hideOverlays && !structSheetActive) {
          targetCtx.strokeStyle = 'rgba(188,113,131,0.55)';
          targetCtx.lineWidth = 1;
          targetCtx.setLineDash([4, 4]);
          targetCtx.beginPath(); targetCtx.moveTo(a.sx, a.sy); targetCtx.lineTo(bp.sx, bp.sy); targetCtx.stroke();
          targetCtx.setLineDash([]);
        }
      }
      targetCtx.restore();
    }

    // Openings (doors & windows)
    for (const op of state.plan.openings) {
      const w = state.plan.walls.find((x) => x.id === op.wallId);
      if (!w) continue;
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      const cx = w.x1 + dx * op.tPos, cy = w.y1 + dy * op.tPos, half = op.width / 2;
      const p1 = w2s(cx - ux * half, cy - uy * half);
      const p2 = w2s(cx + ux * half, cy + uy * half);
      const sel = !forceOpts.hideOverlays && (isSelected('opening', op.id) || state.highlightIds.has(op.id));

      targetCtx.strokeStyle = light ? '#fcfaf7' : '#171517';
      targetCtx.lineWidth = Math.max(6, ((w.t || 160) + 22) * sc);
      targetCtx.lineCap = 'butt';
      targetCtx.beginPath(); targetCtx.moveTo(p1.sx, p1.sy); targetCtx.lineTo(p2.sx, p2.sy); targetCtx.stroke();

      if (op.type === 'window') {
        const off = Math.max(2, (w.t || 160) * 0.25 * sc);
        targetCtx.strokeStyle = sel ? (light ? '#1b1719' : '#eee9e5') : '#bc7183';
        targetCtx.lineWidth = 1.5;
        targetCtx.beginPath();
        targetCtx.moveTo(p1.sx + nx * off, p1.sy + ny * off); targetCtx.lineTo(p2.sx + nx * off, p2.sy + ny * off);
        targetCtx.moveTo(p1.sx - nx * off, p1.sy - ny * off); targetCtx.lineTo(p2.sx - nx * off, p2.sy - ny * off);
        targetCtx.stroke();
      } else {
        const swing = op.flipSwing ? -1 : 1;
        const r = op.width * sc;
        const a0 = Math.atan2(p2.sy - p1.sy, p2.sx - p1.sx);
        const sEnd = w2s(cx - ux * half + nx * swing * op.width, cy - uy * half + ny * swing * op.width);
        const a1 = Math.atan2(sEnd.sy - p1.sy, sEnd.sx - p1.sx);
        targetCtx.strokeStyle = sel ? (light ? '#1b1719' : '#eee9e5') : '#bc7183';
        targetCtx.lineWidth = 1.5;
        targetCtx.beginPath(); targetCtx.moveTo(p1.sx, p1.sy); targetCtx.lineTo(sEnd.sx, sEnd.sy); targetCtx.stroke();
        targetCtx.lineWidth = 0.9;
        targetCtx.setLineDash([3, 3]);
        targetCtx.beginPath(); targetCtx.arc(p1.sx, p1.sy, r, a0, a1, swing < 0); targetCtx.stroke();
        targetCtx.setLineDash([]);
      }
    }

    // Vent points
    for (const v of state.plan.ventPoints || []) {
      const p = w2s(v.x, v.y);
      const sel = isSelected('vent', v.id);
      targetCtx.beginPath(); targetCtx.arc(p.sx, p.sy, 8, 0, Math.PI * 2);
      targetCtx.fillStyle = v.type === 'exhaust' ? 'rgba(188,113,131,0.28)' : 'rgba(127,162,129,0.28)';
      targetCtx.fill();
      targetCtx.strokeStyle = sel ? '#eee9e5' : (v.type === 'exhaust' ? '#bc7183' : '#7fa281');
      targetCtx.lineWidth = 1.4; targetCtx.stroke();
      targetCtx.fillStyle = light ? '#262124' : '#eee9e5';
      targetCtx.font = '500 7px "IBM Plex Mono", monospace';
      targetCtx.textAlign = 'center'; targetCtx.textBaseline = 'middle';
      targetCtx.fillText(v.type === 'exhaust' ? 'EX' : 'SP', p.sx, p.sy);
    }

    // Airflow overlay: 2D D2Q9 Lattice-Boltzmann Solver OR Illustrative Streamlines
    if (showOverlays && state.overlays.airflow) {
      if (state.airflow.useLBM && window.EXTRUDE_FLOW_ADAPTER && window.EXTRUDE_FLOW_ADAPTER.isReal2DSolver) {
        const solver = window.EXTRUDE_FLOW_ADAPTER.ensure(state.plan, b, state.airflow.reverse, state.airflow.windDeg);
        if (solver) {
          solver.drawField(targetCtx, w2s, sc, state.airflow.showDeadZones);
          const wLbl = (window.EXTRUDE_VENT_OPTIMIZER?.WIND_DIRS.find((d) => d.deg === state.airflow.windDeg) || { label: 'N' }).label;
          drawBadgeOn(targetCtx, w2s(b.cx, b.minY).sx, w2s(b.cx, b.maxY).sy + 20, `2D LBM (D2Q9) · WIND ${wLbl} · NOT 3D CFD`, '#7ea882', light);
        }
      } else if (state.checksResult) {
        for (const ap of state.checksResult.airflowPaths) {
          const startPt = state.airflow.reverse ? w2s(ap.x2, ap.y2) : w2s(ap.x1, ap.y1);
          const endPt = state.airflow.reverse ? w2s(ap.x1, ap.y1) : w2s(ap.x2, ap.y2);
          const dx = endPt.sx - startPt.sx, dy = endPt.sy - startPt.sy;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = -dy / dist, ny = dx / dist;

          const offsets = [-36, -18, 0, 18, 36];
          offsets.forEach((off, idx) => {
            const cpx = (startPt.sx + endPt.sx) / 2 + nx * off * 1.45;
            const cpy = (startPt.sy + endPt.sy) / 2 + ny * off * 1.45;
            targetCtx.strokeStyle = idx === 2 ? 'rgba(126, 168, 130, 0.78)' : 'rgba(126, 168, 130, 0.36)';
            targetCtx.lineWidth = idx === 2 ? 1.8 : 1.05;
            targetCtx.setLineDash([6, 6]);
            targetCtx.beginPath();
            targetCtx.moveTo(startPt.sx, startPt.sy);
            targetCtx.quadraticCurveTo(cpx, cpy, endPt.sx, endPt.sy);
            targetCtx.stroke();
            targetCtx.setLineDash([]);

            const count = prefersReducedMotion ? 1 : 3;
            for (let pIdx = 0; pIdx < count; pIdx++) {
              const tRaw = prefersReducedMotion ? 0.55 : (state.airflow.phase * 0.35 + pIdx / count + idx * 0.11) % 1;
              const u = 1 - tRaw;
              const px = u * u * startPt.sx + 2 * u * tRaw * cpx + tRaw * tRaw * endPt.sx;
              const py = u * u * startPt.sy + 2 * u * tRaw * cpy + tRaw * tRaw * endPt.sy;
              const tx = 2 * u * (cpx - startPt.sx) + 2 * tRaw * (endPt.sx - cpx);
              const ty = 2 * u * (cpy - startPt.sy) + 2 * tRaw * (endPt.sy - cpy);
              const ang = Math.atan2(ty, tx);
              targetCtx.save();
              targetCtx.translate(px, py);
              targetCtx.rotate(ang);
              targetCtx.fillStyle = idx === 2 ? '#a3d1a7' : '#7ea882';
              targetCtx.beginPath();
              targetCtx.moveTo(5, 0); targetCtx.lineTo(-3.5, -2.8); targetCtx.lineTo(-2, 0); targetCtx.lineTo(-3.5, 2.8);
              targetCtx.closePath(); targetCtx.fill();
              targetCtx.restore();
            }
          });
          targetCtx.fillStyle = '#7ea882';
          targetCtx.beginPath(); targetCtx.arc(startPt.sx, startPt.sy, 4.5, 0, Math.PI * 2); targetCtx.fill();
          targetCtx.fillStyle = '#b96a7d';
          targetCtx.beginPath(); targetCtx.arc(endPt.sx, endPt.sy, 4.5, 0, Math.PI * 2); targetCtx.fill();
          drawBadgeOn(targetCtx, (startPt.sx + endPt.sx) / 2, (startPt.sy + endPt.sy) / 2 - 48, 'ILLUSTRATIVE AIRFLOW · NOT CFD', '#7ea882', light);
        }
      }
    }

    // Wall join dots, CAD OSNAP glyphs & active drawing rubberband
    if (!forceOpts.hideOverlays && state.tool === 'wall') {
      if (state.topo && state.topo.joints) {
        for (const j of state.topo.joints) {
          const p = w2s(j.x, j.y);
          if (j.kind === 't' || j.kind === 'x') {
            targetCtx.strokeStyle = '#7ea882';
            targetCtx.lineWidth = 1.2;
            targetCtx.strokeRect(p.sx - 4, p.sy - 4, 8, 8);
          } else {
            targetCtx.fillStyle = '#bc7183';
            targetCtx.fillRect(p.sx - 2.5, p.sy - 2.5, 5, 5);
          }
        }
      } else {
        for (const w of state.plan.walls) {
          for (const [ex, ey] of [[w.x1, w.y1], [w.x2, w.y2]]) {
            const p = w2s(ex, ey);
            targetCtx.fillStyle = '#bc7183';
            targetCtx.fillRect(p.sx - 2.5, p.sy - 2.5, 5, 5);
          }
        }
      }
      if (state.wallStart) {
        const a = w2s(state.wallStart.x, state.wallStart.y);
        const end = getConstrainedWallEnd(state.wallStart, state.cursor);
        const ep = w2s(end.x, end.y);
        targetCtx.strokeStyle = '#bc7183';
        targetCtx.lineWidth = 2.4;
        targetCtx.setLineDash([5, 4]);
        targetCtx.beginPath(); targetCtx.moveTo(a.sx, a.sy); targetCtx.lineTo(ep.sx, ep.sy); targetCtx.stroke();
        targetCtx.setLineDash([]);
        const len = Math.hypot(end.x - state.wallStart.x, end.y - state.wallStart.y);
        const ang = Math.round((Math.atan2(end.y - state.wallStart.y, end.x - state.wallStart.x) * 180) / Math.PI);
        drawBadgeOn(targetCtx, (a.sx + ep.sx) / 2, (a.sy + ep.sy) / 2 - 14, `${fmtMm(len)} · ${ang}°`, '#bc7183', light);
        if (CAD && end.osnap) CAD.drawOsnapMarker(targetCtx, ep.sx, ep.sy, end.osnap, light);
      } else if (CAD && state.osnap) {
        const sp = w2s(state.osnap.x, state.osnap.y);
        CAD.drawOsnapMarker(targetCtx, sp.sx, sp.sy, state.osnap, light);
      }
    }

    // Draw crisp AutoCAD Structural Sheet ON TOP of ghosted architectural underlay!
    if (structSheetActive && STRUCT && state.struct) {
      const mode = state.structOpts.sheetMode || 'framing';
      STRUCT.drawStructural2D(targetCtx, w2s, sc, state.struct, light, mode);
      const sheetLbl = mode === 'foundation' ? 'S-102 FOUNDATION PLAN' : 'S-101 FRAMING PLAN';
      drawBadgeOn(targetCtx, w2s(b.cx, b.minY).sx, w2s(b.cx, b.maxY).sy + 36, `${sheetLbl} (G+${Math.max(0, state.structOpts.storeys - 1)} · ${state.structOpts.code}) · NOT FOR CONSTRUCTION`, '#e5a95a', light);
    }

    // Outer dimension lines
    if (state.showDims || forceOpts.hideOverlays) {
      const off = 32;
      const pTL = w2s(b.minX, b.minY), pTR = w2s(b.maxX, b.minY), pBL = w2s(b.minX, b.maxY);
      targetCtx.strokeStyle = light ? '#8d827a' : '#5e5654';
      targetCtx.lineWidth = 0.9;
      targetCtx.beginPath();
      targetCtx.moveTo(pTL.sx, pTL.sy - off); targetCtx.lineTo(pTR.sx, pTR.sy - off);
      targetCtx.moveTo(pTL.sx - off, pTL.sy); targetCtx.lineTo(pBL.sx - off, pBL.sy);
      targetCtx.stroke();
      drawBadgeOn(targetCtx, (pTL.sx + pTR.sx) / 2, pTL.sy - off, fmtMm(b.w), light ? '#262124' : '#aaa29f', light);
      drawBadgeOn(targetCtx, pTL.sx - off, (pTL.sy + pBL.sy) / 2, fmtMm(b.h), light ? '#262124' : '#aaa29f', light);
    }

    // Illustrative North compass arrow
    if (showOverlays && state.overlays.compass && !forceOpts.hideOverlays) {
      const deg = Number(state.plan.settings.northDeg) || 0;
      const rad = ((deg - 90) * Math.PI) / 180;
      const cxN = 52, cyN = 52, r = 24;
      targetCtx.save();
      targetCtx.translate(cxN, cyN);
      targetCtx.strokeStyle = light ? '#51494d' : '#6e6563';
      targetCtx.lineWidth = 1;
      targetCtx.beginPath(); targetCtx.arc(0, 0, r, 0, Math.PI * 2); targetCtx.stroke();
      targetCtx.rotate(rad);
      targetCtx.strokeStyle = '#bc7183'; targetCtx.lineWidth = 1.8;
      targetCtx.beginPath(); targetCtx.moveTo(-10, 0); targetCtx.lineTo(18, 0); targetCtx.stroke();
      targetCtx.fillStyle = '#bc7183';
      targetCtx.beginPath(); targetCtx.moveTo(20, 0); targetCtx.lineTo(12, -4); targetCtx.lineTo(12, 4); targetCtx.closePath(); targetCtx.fill();
      targetCtx.restore();
      targetCtx.fillStyle = light ? '#262124' : '#aaa29f';
      targetCtx.font = '500 8px "IBM Plex Mono", monospace';
      targetCtx.textAlign = 'center';
      targetCtx.fillText(`N ${deg}°`, cxN, cyN + r + 12);
    }
  }

  function drawBadgeOn(tCtx, x, y, text, color, light = false) {
    tCtx.font = '500 9.5px "IBM Plex Mono", monospace';
    tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
    const w = tCtx.measureText(text).width + 10;
    tCtx.fillStyle = light ? 'rgba(237,231,224,0.92)' : 'rgba(23,21,23,0.92)';
    tCtx.fillRect(x - w / 2, y - 8, w, 16);
    tCtx.fillStyle = color;
    tCtx.fillText(text, x, y);
  }

  /* ------------------------------------------------------------------------
     8. 3D Orbit & First-Person Walk Renderer (material palette + cutaway)
     ------------------------------------------------------------------------ */
  function buildWallSegmentsFor3D(b, pal, floorObj = state.plan, zOffM = 0) {
    const cx = b.cx, cy = b.cy, ch = (floorObj.ceilingHeight || 2700) * 0.001;
    const boxes = [];
    for (const w of floorObj.walls) {
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (len < 10) continue;
      const tM = (w.t || 160) * 0.001;
      const isHoriz = Math.abs(w.x2 - w.x1) >= Math.abs(w.y2 - w.y1);
      const x1 = (w.x1 - cx) * 0.001, y1 = (cy - w.y1) * 0.001;
      const x2 = (w.x2 - cx) * 0.001, y2 = (cy - w.y2) * 0.001;
      const xMin = Math.min(x1, x2), xMax = Math.max(x1, x2);
      const yMin = Math.min(y1, y2), yMax = Math.max(y1, y2);
      const isN = Math.abs(w.y1 - b.minY) < 200 && Math.abs(w.y2 - b.minY) < 200;
      const isS = Math.abs(w.y1 - b.maxY) < 200 && Math.abs(w.y2 - b.maxY) < 200;
      const isW = Math.abs(w.x1 - b.minX) < 200 && Math.abs(w.x2 - b.minX) < 200;
      const isE = Math.abs(w.x1 - b.maxX) < 200 && Math.abs(w.x2 - b.maxX) < 200;
      const wallNormal = isN ? [0, 1] : isS ? [0, -1] : isW ? [-1, 0] : isE ? [1, 0] : null;

      const pushSeg = (s0, s1, z0, z1, isWin = false) => {
        if (s1 - s0 < 0.02) return;
        boxes.push({
          x0: isHoriz ? xMin + (xMax - xMin) * s0 : xMin - tM / 2,
          x1: isHoriz ? xMin + (xMax - xMin) * s1 : xMax + tM / 2,
          y0: isHoriz ? yMin - tM / 2 : yMin + (yMax - yMin) * s0,
          y1: isHoriz ? yMax + tM / 2 : yMin + (yMax - yMin) * s1,
          z0: z0 + zOffM, z1: z1 + zOffM,
          top: isWin ? 'rgba(188,113,131,0.2)' : pal.wallTop,
          sideA: isWin ? 'rgba(188,113,131,0.16)' : (state.eveningMood ? '#231f22' : pal.wallA),
          sideB: isWin ? 'rgba(188,113,131,0.14)' : (state.eveningMood ? '#1a1719' : pal.wallB),
          edge: isWin ? '#bc7183' : pal.wallEdge,
          isWin, wallNormal
        });
      };

      const ops = (floorObj.openings || []).filter((o) => o.wallId === w.id);
      const rev = isHoriz ? w.x2 < w.x1 : w.y2 > w.y1;
      const mapped = ops.map((o) => {
        const tp = rev ? 1 - o.tPos : o.tPos;
        const half = o.width / len / 2;
        return { s0: Math.max(0, tp - half), s1: Math.min(1, tp + half), op: o };
      }).sort((a, z) => a.s0 - z.s0);

      let cur = 0;
      for (const m of mapped) {
        if (m.s0 > cur + 0.005) pushSeg(cur, m.s0, 0, ch);
        const sillM = (m.op.sill || 0) * 0.001;
        const topM = Math.min(ch, sillM + (m.op.height || 2060) * 0.001);
        if (sillM > 0.02) pushSeg(m.s0, m.s1, 0, sillM);
        if (topM < ch - 0.02) pushSeg(m.s0, m.s1, topM, ch);
        if (m.op.type === 'window') pushSeg(m.s0, m.s1, sillM, topM, true);
        cur = Math.max(cur, m.s1);
      }
      if (cur < 0.995) pushSeg(cur, 1, 0, ch);
    }
    return boxes;
  }

  function render3D() {
    syncActiveFloorToRoot();
    const pal = CAT.FINISH_PALETTES[state.plan.settings.palette] || CAT.FINISH_PALETTES.default;
    const { width, height, dpr } = state;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = prefs.canvasTheme === 'light' ? '#ebe4dc' : (state.eveningMood ? '#0d0c0e' : '#141315');
    ctx.fillRect(0, 0, width, height);

    const b = getBounds();
    const cosY = Math.cos(state.orbit.yaw), sinY = Math.sin(state.orbit.yaw);
    const cosP = Math.cos(state.orbit.pitch), sinP = Math.sin(state.orbit.pitch);
    const floorsToDraw = state.stack3d && state.plan.floors.length > 1
      ? state.plan.floors.map((f, idx) => ({ f, idx }))
      : [{ f: state.plan.floors[state.plan.activeFloorIdx], idx: state.plan.activeFloorIdx }];
    const maxSpan = Math.max(b.w, b.h) * 0.001 + (floorsToDraw.length > 1 ? (floorsToDraw.length - 1) * 1.6 : 0);
    const scale = (Math.min(width, height) / (maxSpan * 1.48)) * state.orbit.zoom;
    const ox = width / 2, oy = height * (floorsToDraw.length > 1 ? 0.68 : 0.56);

    const proj = (x, y, z) => {
      const rx = x * cosY - y * sinY, ry = x * sinY + y * cosY;
      return { sx: ox + rx * scale, sy: oy - (ry * sinP + z * cosP) * scale };
    };
    const drawQuad = (pts, fill, stroke, lw = 0.85) => {
      ctx.beginPath(); ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };
    const drawPrism = (box) => {
      const p000 = proj(box.x0, box.y0, box.z0), p100 = proj(box.x1, box.y0, box.z0);
      const p110 = proj(box.x1, box.y1, box.z0), p010 = proj(box.x0, box.y1, box.z0);
      const p001 = proj(box.x0, box.y0, box.z1), p101 = proj(box.x1, box.y0, box.z1);
      const p111 = proj(box.x1, box.y1, box.z1), p011 = proj(box.x0, box.y1, box.z1);
      if (-cosY * cosP < 0.001) drawQuad([p000, p100, p101, p001], box.sideA, box.edge);
      if (cosY * cosP < 0.001) drawQuad([p110, p010, p011, p111], box.sideA, box.edge);
      if (-sinY * cosP < 0.001) drawQuad([p010, p000, p001, p011], box.sideB, box.edge);
      if (sinY * cosP < 0.001) drawQuad([p100, p110, p111, p101], box.sideB, box.edge);
      drawQuad([p001, p101, p111, p011], box.top, box.edge);
    };

    const boxes = [];
    let zCursor = 0;
    const baseIdx = floorsToDraw[0].idx;
    floorsToDraw.forEach(({ f, idx }) => {
      const zOff = (idx - baseIdx) * ((f.ceilingHeight || 2700) * 0.001 + 0.14);
      zCursor = zOff;
      // Floor slab for each level
      boxes.push({
        x0: (b.minX - b.cx) * 0.001, x1: (b.maxX - b.cx) * 0.001,
        y0: (b.cy - b.maxY) * 0.001, y1: (b.cy - b.minY) * 0.001,
        z0: zOff - 0.14, z1: zOff, top: state.eveningMood ? '#181619' : pal.floor, sideA: '#141315', sideB: '#100f11', edge: '#3b3538', isRug: false, isSlab: true
      });
      for (const bx of buildWallSegmentsFor3D(b, pal, f, zOff)) {
        if (bx.wallNormal && state.orbit.pitch < 1.38) {
          const nry = bx.wallNormal[0] * sinY + bx.wallNormal[1] * cosY;
          if (nry < -0.15) {
            if (bx.isWin || bx.z0 - zOff > 0.1) continue;
            boxes.push({ ...bx, z0: zOff, z1: zOff + 0.34, top: '#d9d2cc' });
            continue;
          }
        }
        boxes.push(bx);
      }
      for (const it of f.items || []) {
        if (it.hidden) continue;
        const parts = CAT.buildBoxes3D(it, b.cx, b.cy, pal);
        for (const pt of parts) boxes.push({ ...pt, z0: pt.z0 + zOff, z1: pt.z1 + zOff });
      }
    });

    boxes.forEach((bx) => {
      const mx = (bx.x0 + bx.x1) / 2, my = (bx.y0 + bx.y1) / 2, mz = (bx.z0 + bx.z1) / 2;
      bx.depth = (mx * sinY + my * cosY) * cosP - mz * sinP + (bx.isSlab ? 20 : bx.isRug ? 12 : 0);
    });
    boxes.sort((a, z) => z.depth - a.depth);
    boxes.forEach(drawPrism);

    // Subtle warm floor glow pools for lit fixtures in Evening/Day 3D Orbit
    floorsToDraw.forEach(({ f, idx }) => {
      const zOff = (idx - baseIdx) * ((f.ceilingHeight || 2700) * 0.001 + 0.14);
      for (const it of f.items || []) {
        if (it.hidden || it.lightOn === false) continue;
        const isL = it.isLight || ['lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type);
        if (!isL) continue;
        const cp = proj(((it.x + it.w / 2) - b.cx) * 0.001, (b.cy - (it.y + it.d / 2)) * 0.001, zOff + 0.04);
        const rad = Math.max(18, (it.spreadMm || 1800) * 0.00055 * scale);
        const boost = state.eveningMood ? 1.8 : 0.9;
        const g = ctx.createRadialGradient(cp.sx, cp.sy, 2, cp.sx, cp.sy, rad);
        g.addColorStop(0, kelvinColor(it.kelvin || 2700, Math.min(0.55, 0.24 * (it.intensity ?? 0.8) * boost)));
        g.addColorStop(1, 'rgba(244, 198, 134, 0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cp.sx, cp.sy, rad, 0, Math.PI * 2); ctx.fill();
      }
    });

    // Live 3D D3Q19 Lattice-Boltzmann CFD velocity vectors
    if (state.overlays.structure && STRUCT && state.struct) {
      STRUCT.drawStructural3D(ctx, proj, b, state.plan.ceilingHeight || 2700, state.struct);
    }
    if (state.cfd3d.active && window.EXTRUDE_CFD3D) {
      const s3 = window.EXTRUDE_CFD3D.ensure(state.plan, b, state.airflow.windDeg, state.airflow.reverse, state.cfd3d.uInMs, state.cfd3d.deltaTC);
      s3.drawIn3D(ctx, proj, state.plan.ceilingHeight || 2700, state.cfd3d.slice, state.cfd3d.colorMode);
    }
  }

  function renderWalk() {
    const pal = CAT.FINISH_PALETTES[state.plan.settings.palette] || CAT.FINISH_PALETTES.default;
    const { width, height, dpr } = state;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const horizon = height * 0.5 + Math.sin(state.walk.pitch) * height * 0.65;
    ctx.fillStyle = '#151315';
    ctx.fillRect(0, 0, width, Math.max(0, horizon));
    ctx.fillStyle = pal.floor;
    ctx.fillRect(0, Math.max(0, horizon), width, height);

    const b = getBounds();
    const camX = (state.walk.x - b.cx) * 0.001, camY = (b.cy - state.walk.y) * 0.001, camZ = 1.65;
    const cosY = Math.cos(state.walk.yaw), sinY = Math.sin(state.walk.yaw);
    const cosP = Math.cos(state.walk.pitch), sinP = Math.sin(state.walk.pitch);
    const fov = Math.min(width, height) * 0.92;
    const NEAR = 0.15;

    const toCam = (wx, wy, wz) => {
      const dx = wx - camX, dy = wy - camY, dz = wz - camZ;
      const rx = dx * cosY - dy * sinY, fwd = dx * sinY + dy * cosY;
      return { rx, ry: fwd * cosP + dz * sinP, rz: dz * cosP - fwd * sinP };
    };
    const clipNear = (poly) => {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
        const ci = cur.ry >= NEAR, pi = prev.ry >= NEAR;
        if (ci !== pi) {
          const t = (NEAR - prev.ry) / (cur.ry - prev.ry);
          out.push({ rx: prev.rx + (cur.rx - prev.rx) * t, ry: NEAR, rz: prev.rz + (cur.rz - prev.rz) * t });
        }
        if (ci) out.push(cur);
      }
      return out;
    };
    const projectPt = (c) => ({ sx: width / 2 + (c.rx / c.ry) * fov, sy: height / 2 - (c.rz / c.ry) * fov });

    const allBoxes = buildWallSegmentsFor3D(b, pal);
    for (const it of state.plan.items) {
      if (it.hidden || it.type === 'rug') continue;
      allBoxes.push(...CAT.buildBoxes3D(it, b.cx, b.cy, pal));
    }

    const faces = [];
    for (const bx of allBoxes) {
      const defs = [
        [[bx.x0, bx.y0, bx.z0], [bx.x1, bx.y0, bx.z0], [bx.x1, bx.y0, bx.z1], [bx.x0, bx.y0, bx.z1], bx.sideA],
        [[bx.x1, bx.y1, bx.z0], [bx.x0, bx.y1, bx.z0], [bx.x0, bx.y1, bx.z1], [bx.x1, bx.y1, bx.z1], bx.sideA],
        [[bx.x0, bx.y1, bx.z0], [bx.x0, bx.y0, bx.z0], [bx.x0, bx.y0, bx.z1], [bx.x0, bx.y1, bx.z1], bx.sideB],
        [[bx.x1, bx.y0, bx.z0], [bx.x1, bx.y1, bx.z0], [bx.x1, bx.y1, bx.z1], [bx.x1, bx.y0, bx.z1], bx.sideB],
        [[bx.x0, bx.y0, bx.z1], [bx.x1, bx.y0, bx.z1], [bx.x1, bx.y1, bx.z1], [bx.x0, bx.y1, bx.z1], bx.top]
      ];
      for (const f of defs) {
        const clipped = clipNear(f.slice(0, 4).map(([x, y, z]) => toCam(x, y, z)));
        if (clipped.length < 3) continue;
        const avgD = clipped.reduce((s, p) => s + p.ry, 0) / clipped.length;
        faces.push({ pts: clipped.map(projectPt), fill: f[4], stroke: bx.edge, avgD });
      }
    }

    faces.sort((a, z) => z.avgD - a.avgD);
    for (const f of faces) {
      ctx.beginPath(); ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].sx, f.pts[i].sy);
      ctx.closePath();
      ctx.fillStyle = f.fill; ctx.fill();
      ctx.strokeStyle = f.stroke; ctx.lineWidth = 0.85; ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(188,113,131,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 6, height / 2); ctx.lineTo(width / 2 + 6, height / 2);
    ctx.moveTo(width / 2, height / 2 - 6); ctx.lineTo(width / 2, height / 2 + 6);
    ctx.stroke();
  }

  let lastTick = performance.now();
  let lbmStatFrame = 0;
  function tick(now = performance.now()) {
    const dt = Math.min(0.05, (now - lastTick) / 1000);
    lastTick = now;
    if (state.overlays.airflow && state.mode === '2d') {
      if (state.airflow.useLBM && window.EXTRUDE_FLOW_ADAPTER && window.EXTRUDE_FLOW_ADAPTER.isReal2DSolver) {
        const solver = window.EXTRUDE_FLOW_ADAPTER.ensure(state.plan, getBounds(), state.airflow.reverse, state.airflow.windDeg);
        const steps = prefersReducedMotion ? 1 : Math.max(1, Math.round(3 * state.airflow.speed));
        solver.step(steps);
        if ((lbmStatFrame++ % 8) === 0 && afGridEl) {
          const st = window.EXTRUDE_FLOW_ADAPTER.getStats();
          if (st) {
            afGridEl.textContent = st.grid;
            afIterEl.textContent = String(st.iterations);
            afResEl.textContent = st.residual.toFixed(4);
            afTauEl.textContent = st.tau.toFixed(2);
          }
        }
      } else if (!prefersReducedMotion) {
        state.airflow.phase += dt * state.airflow.speed;
      }
    }
    if (state.mode === '3d' && state.cfd3d.active && window.EXTRUDE_CFD3D) {
      const s3 = window.EXTRUDE_CFD3D.ensure(state.plan, getBounds(), state.airflow.windDeg, state.airflow.reverse, state.cfd3d.uInMs, state.cfd3d.deltaTC);
      s3.step(2);
      if ((lbmStatFrame++ % 6) === 0 && cfd3dGridEl) {
        const st = s3.getStats();
        if (st) {
          cfd3dGridEl.textContent = st.grid;
          cfd3dIterEl.textContent = String(st.iterations);
          cfd3dMsEl.textContent = `${st.maxMs.toFixed(2)} m/s`;
          cfd3dReEl.textContent = String(st.reynolds);
          cfd3dResEl.textContent = st.residual.toFixed(4);
          cfd3dTauEl.textContent = (st.tauEff || st.tau).toFixed(3);
          if (cfd3dTmaxEl && Number.isFinite(st.tMaxC)) cfd3dTmaxEl.textContent = `${st.tMaxC.toFixed(1)}°C`;
          if (cfd3dBuoyEl) cfd3dBuoyEl.textContent = state.cfd3d.deltaTC > 0 ? 'Buoyant' : 'Isotherm';
          if (cfd3dThreadEl) cfd3dThreadEl.textContent = st.worker ? 'Worker' : 'Sync';
          if (CAD && cfd3dAchEl && cfd3dLpsEl) {
            const vol = state.topo && state.topo.totalVolumeM3 > 5 ? state.topo.totalVolumeM3 : 0;
            let achVal = 0, lpsVal = 0;
            if (st.uInMeanMs !== undefined) {
              const extOps = (state.plan.openings || []).filter((o) => o.type === 'window' || o.isExterior);
              const effOpenM2 = Math.max(0.5, extOps.reduce((s, o) => s + ((o.width || 1200) * (o.height || 1400)) / 1e6, 0) * 0.5);
              const uEff = ((st.uInMeanMs || 0) + (st.uOutMeanMs || st.uInMeanMs || 0)) * 0.5;
              const qM3s = 0.61 * (effOpenM2 * 0.45) * uEff;
              lpsVal = qM3s * 1000;
              achVal = (qM3s * 3600) / Math.max(10, vol || 80);
            } else {
              const vm = CAD.computeVentilationMetrics(s3, vol, state.plan);
              if (vm) { achVal = vm.ach; lpsVal = vm.flowLps; }
            }
            cfd3dAchEl.textContent = achVal.toFixed(1);
            cfd3dLpsEl.textContent = `${Math.round(lpsVal)} L/s`;
          }
        }
      }
    }
    if (state.mode === 'walk') {
      const speed = 42, fx = Math.sin(state.walk.yaw), fy = -Math.cos(state.walk.yaw);
      const rx = Math.cos(state.walk.yaw), ry = Math.sin(state.walk.yaw);
      if (state.keys.has('w') || state.keys.has('arrowup')) { state.walk.x += fx * speed; state.walk.y += fy * speed; }
      if (state.keys.has('s') || state.keys.has('arrowdown')) { state.walk.x -= fx * speed; state.walk.y -= fy * speed; }
      if (state.keys.has('d') || state.keys.has('arrowright')) { state.walk.x += rx * speed; state.walk.y += ry * speed; }
      if (state.keys.has('a') || state.keys.has('arrowleft')) { state.walk.x -= rx * speed; state.walk.y -= ry * speed; }
      renderWalk();
    } else if (state.mode === '3d') {
      const useGlb = state.glb3d && !state.cfd3d.active && !state.overlays.structure && window.EXTRUDE_GLB3D && webglCanvas;
      if (useGlb) {
        window.EXTRUDE_GLB3D.show(webglCanvas, state.plan, {
          lightPaper: prefs.canvasTheme === 'light',
          eveningMood: state.eveningMood,
          stackFloors: state.stackFloors3d
        });
      } else {
        if (window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.hide();
        render3D();
      }
    } else {
      if (window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.hide();
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      render2D(ctx, state.width, state.height);
    }
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
     9. Mode, Tool, Camera Presets & Presentation Mode
     ------------------------------------------------------------------------ */
  function moveModeIndicator() {
    const active = modeBtns.find((b) => b.classList.contains('is-active'));
    if (!active) return;
    modeIndicator.style.width = `${active.offsetWidth}px`;
    modeIndicator.style.transform = `translateX(${active.offsetLeft - 2}px)`;
  }

  function setMode(mode) {
    state.mode = mode;
    state.wallStart = null;
    wallLenForm.hidden = true;
    modeBtns.forEach((b) => {
      const on = b.getAttribute('data-mode') === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    moveModeIndicator();
    camPresetsEl.hidden = mode === '2d';
    overlayBarEl.hidden = mode !== '2d';
    if (airflowPanel) airflowPanel.hidden = mode !== '2d' || !state.overlays.airflow;
    if (cfd3dToggle) cfd3dToggle.hidden = mode !== '3d';
    if (glb3dToggle) glb3dToggle.hidden = mode !== '3d';
    if (mode !== '3d' && window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.hide();
    if (structPanel) structPanel.hidden = (mode !== '2d' && mode !== '3d') || !state.overlays.structure;
    if (cfd3dPanel) cfd3dPanel.hidden = mode !== '3d' || !state.cfd3d.active;
    walkControls.hidden = mode !== 'walk';
    hintEl.hidden = mode === 'walk';
    emptyStateEl.hidden = state.plan.walls.length > 0 || state.plan.items.length > 0 || mode !== '2d';
    canvas.style.cursor = mode === '2d' ? (state.tool === 'select' ? 'default' : 'crosshair') : 'grab';
    if (mode === '2d') hintEl.textContent = 'Click to select · Shift+click multi-select · Scroll to zoom';
    if (mode === '3d') hintEl.textContent = 'Drag to orbit 360° · Scroll to zoom';
  }

  function setTool(tool) {
    state.tool = tool;
    state.wallStart = null;
    wallLenForm.hidden = true;
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-tool') === tool));
    if (state.mode !== '2d') setMode('2d');
    const hints = {
      select: 'Click to select · Drag to move · Shift+click multi-select · R rotate · M mirror',
      wall: 'Click start point, then end point (or enter exact mm) · Esc cancels',
      door: 'Click any wall to attach an 860 mm door',
      window: 'Click any wall to attach a 1 600 mm window',
      vent: 'Click inside a room to place an exhaust / supply vent point',
      light: 'Click anywhere in the room to add a ceiling downlight'
    };
    hintEl.textContent = hints[tool] || '';
    canvas.style.cursor = tool === 'select' ? 'default' : 'crosshair';
  }

  function applyCamPreset(preset) {
    const b = getBounds();
    if (preset === 'top') { setMode('3d'); state.orbit = { yaw: 0, pitch: 1.52, zoom: 1 }; }
    else if (preset === 'axon') { setMode('3d'); state.orbit = { yaw: -0.62, pitch: 0.62, zoom: 1 }; }
    else if (preset === 'eye') { setMode('walk'); }
    else if (preset === 'room') {
      const sel = state.selection[0];
      if (sel && sel.kind === 'item') {
        const it = state.plan.items.find((x) => x.id === sel.id);
        if (it) {
          state.walk.x = Math.max(b.minX + 400, it.x - 900);
          state.walk.y = Math.min(b.maxY - 400, it.y + 900);
          state.walk.yaw = Math.atan2(it.x - state.walk.x, state.walk.y - it.y);
          setMode('walk');
          return;
        }
      }
      setMode('3d'); state.orbit = { yaw: -0.45, pitch: 0.52, zoom: 1.25 };
    } else if (preset === 'reset') { fitView(); showToast('Camera reset'); }
  }

  function togglePresentation() {
    const on = appShell.classList.toggle('is-presenting');
    presentExitBtn.hidden = !on;
    setTimeout(resize, 30);
  }

  /* ------------------------------------------------------------------------
     10. Categorized Catalog, Search, Favorites, Recents & Variants
     ------------------------------------------------------------------------ */
  function renderCategories() {
    catStrip.innerHTML = '';
    CAT.CATEGORIES.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cat-chip${state.activeCategory === c.id ? ' is-active' : ''}`;
      btn.textContent = c.label;
      btn.addEventListener('click', () => {
        state.activeCategory = c.id;
        renderCategories();
        renderCatalog();
      });
      catStrip.appendChild(btn);
    });
  }

  function renderRecents() {
    const entries = (prefs.recents || []).map((id) => CAT.getItemById(id)).filter(Boolean).slice(0, 4);
    recentWrap.hidden = entries.length === 0 || Boolean(state.searchQuery);
    recentList.innerHTML = '';
    entries.forEach((entry) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'recent-pill'; b.textContent = entry.name;
      b.addEventListener('click', () => addFurniture(entry));
      recentList.appendChild(b);
    });
  }

  function renderCatalog() {
    const q = state.searchQuery.trim().toLowerCase();
    const list = CAT.ITEMS.filter((item) => {
      if (state.activeCategory === 'favorites' && !prefs.favorites.includes(item.id)) return false;
      if (!['all', 'favorites'].includes(state.activeCategory) && item.category !== state.activeCategory) return false;
      if (!q) return true;
      return `${item.name} ${item.category} ${item.keywords || ''}`.toLowerCase().includes(q);
    });

    catalogList.innerHTML = '';
    if (!list.length) {
      catalogList.innerHTML = '<p class="panel-empty">No items match your filter.</p>';
      return;
    }

    list.forEach((entry) => {
      const card = document.createElement('div');
      card.className = 'catalog-card';

      const thumb = document.createElement('button');
      thumb.type = 'button'; thumb.className = 'catalog-thumb'; thumb.title = `Place ${entry.name}`;
      thumb.appendChild(CAT.createThumbnailSVG(entry));
      thumb.addEventListener('click', () => addFurniture(entry));

      const info = document.createElement('button');
      info.type = 'button'; info.className = 'catalog-info';
      const badgeLbl = entry.assetKind === 'cc0-glb' ? 'CC0 3D GLB' : 'Procedural 3D';
      info.innerHTML = `<span class="catalog-name">${entry.name}<span class="catalog-asset-badge${entry.assetKind === 'cc0-glb' ? ' is-glb' : ''}">${badgeLbl}</span></span><span class="catalog-size">${entry.w} × ${entry.d} × ${entry.h} mm</span>`;
      info.addEventListener('click', () => addFurniture(entry));

      const isFav = prefs.favorites.includes(entry.id);
      const fav = document.createElement('button');
      fav.type = 'button'; fav.className = `fav-btn${isFav ? ' is-fav' : ''}`;
      fav.setAttribute('aria-label', isFav ? `Remove ${entry.name} from saved` : `Save ${entry.name}`);
      fav.textContent = isFav ? '★' : '☆';
      fav.addEventListener('click', () => {
        prefs.favorites = isFav ? prefs.favorites.filter((x) => x !== entry.id) : [entry.id, ...prefs.favorites];
        savePrefs(); renderCatalog();
      });

      card.append(thumb, info, fav);
      if (entry.variants && entry.variants.length) {
        const vr = document.createElement('div'); vr.className = 'variant-row';
        entry.variants.forEach((v) => {
          const vb = document.createElement('button');
          vb.type = 'button'; vb.className = 'variant-btn'; vb.textContent = v.label;
          vb.addEventListener('click', () => addFurniture({ ...entry, w: v.w, d: v.d }));
          vr.appendChild(vb);
        });
        card.appendChild(vr);
      }
      catalogList.appendChild(card);
    });
  }

  function addFurniture(entry) {
    const b = getBounds();
    const item = {
      id: uid('i'),
      catalogId: entry.id,
      type: entry.type,
      name: entry.name,
      x: snapVal(b.cx - entry.w / 2),
      y: snapVal(b.cy - entry.d / 2),
      w: entry.w, d: entry.d, h: entry.h,
      z: 0, rot: 0, mirror: false,
      finish: entry.defaultFinish || 'default',
      massKg: entry.massKg !== undefined ? entry.massKg : '',
      ...(entry.isLight ? { isLight: true, lightOn: entry.lightOn !== false, kelvin: entry.kelvin || 2700, intensity: entry.intensity ?? 0.8, spreadMm: entry.spreadMm || 1800 } : {})
    };
    state.plan.items.push(item);
    state.selection = [{ kind: 'item', id: item.id }];
    prefs.recents = [entry.id, ...(prefs.recents || []).filter((x) => x !== entry.id)].slice(0, 6);
    savePrefs(); renderRecents();
    commit(`Added ${entry.name}`);
    switchPanel('inspect');
  }

  /* ------------------------------------------------------------------------
     11. Inspector, Rooms List & Preliminary Checks Panel
     ------------------------------------------------------------------------ */
  function switchPanel(name) {
    document.querySelectorAll('[data-panel-tab]').forEach((t) => {
      const on = t.getAttribute('data-panel-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('[data-panel-pane]').forEach((p) => { p.hidden = p.getAttribute('data-panel-pane') !== name; });
    if (window.innerWidth <= 900) inspectorEl.classList.add('is-open');
  }

  function renderInspector() {
    if (!state.selection.length) {
      inspectorContent.innerHTML = '<p class="panel-empty">Select a wall, opening, vent, or furniture item to edit exact millimetre values, finish, mass (kg), lock, or visibility.</p>';
      return;
    }

    if (state.selection.length > 1) {
      const itemSel = state.selection.filter((s) => s.kind === 'item');
      inspectorContent.innerHTML = `
        <h2 class="panel-heading">${state.selection.length} objects selected</h2>
        <p class="panel-note">Drag to move selected items together, group them, duplicate, or delete.</p>
        <div class="insp-actions">
          <button type="button" class="insp-btn" data-ia="group">Group</button>
          <button type="button" class="insp-btn" data-ia="ungroup">Ungroup</button>
          <button type="button" class="insp-btn" data-ia="dup">Duplicate</button>
          <button type="button" class="insp-btn insp-btn-danger" data-ia="del">Delete</button>
        </div>
      `;
      inspectorContent.querySelector('[data-ia="group"]').addEventListener('click', () => {
        const gid = uid('grp');
        itemSel.forEach((s) => { const it = state.plan.items.find((x) => x.id === s.id); if (it) it.groupId = gid; });
        commit('Grouped selection');
      });
      inspectorContent.querySelector('[data-ia="ungroup"]').addEventListener('click', () => {
        itemSel.forEach((s) => { const it = state.plan.items.find((x) => x.id === s.id); if (it) delete it.groupId; });
        commit('Ungrouped selection');
      });
      inspectorContent.querySelector('[data-ia="dup"]').addEventListener('click', duplicateSelected);
      inspectorContent.querySelector('[data-ia="del"]').addEventListener('click', deleteSelected);
      return;
    }

    const sel = state.selection[0];
    if (sel.kind === 'item') {
      const it = state.plan.items.find((x) => x.id === sel.id);
      if (!it) { state.selection = []; return renderInspector(); }
      const finOpts = Object.entries(CAT.ITEM_FINISHES).map(([k, v]) => `<option value="${k}"${(it.finish || 'default') === k ? ' selected' : ''}>${v.label}</option>`).join('');
      const isLight = it.isLight || ['lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip'].includes(it.type);
      const lightControls = isLight ? `
        <div class="section-sep" style="margin-top:0.65rem;padding-top:0.65rem">
          <h3 class="panel-heading">Lighting controls</h3>
          <label class="check-row"><input type="checkbox" data-insp-light="lightOn"${it.lightOn !== false ? ' checked' : ''}> Light power on</label>
          <div class="field-row">
            <label class="field"><span>Brightness (${Math.round((it.intensity ?? 0.8) * 100)}%)</span><input type="range" min="0.1" max="1" step="0.05" data-insp-light="intensity" value="${it.intensity ?? 0.8}"></label>
            <label class="field"><span>Tone (Kelvin)</span><select data-insp-light="kelvin">
              <option value="2700"${(it.kelvin || 2700) == 2700 ? ' selected' : ''}>Warm 2700K</option>
              <option value="3000"${it.kelvin == 3000 ? ' selected' : ''}>Soft 3000K</option>
              <option value="4000"${it.kelvin == 4000 ? ' selected' : ''}>Neutral 4000K</option>
              <option value="5000"${it.kelvin == 5000 ? ' selected' : ''}>Day 5000K</option>
            </select></label>
          </div>
          <label class="field"><span>Glow spread (${fmtMm(it.spreadMm || 1800)})</span><input type="number" step="100" min="500" max="5000" data-insp-light="spreadMm" value="${it.spreadMm || 1800}"></label>
        </div>` : '';
      inspectorContent.innerHTML = `
        <h2 class="panel-heading">Selected item</h2>
        <label class="field"><span>Label</span><input type="text" data-insp="name" value="${it.name}"></label>
        <div class="field-row">
          <label class="field"><span>Width (mm)</span><input type="number" step="10" min="100" data-insp="w" value="${it.w}"></label>
          <label class="field"><span>Depth (mm)</span><input type="number" step="10" min="100" data-insp="d" value="${it.d}"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Height (mm)</span><input type="number" step="10" min="10" data-insp="h" value="${it.h}"></label>
          <label class="field"><span>Rotation (°)</span><input type="number" step="90" data-insp="rot" value="${it.rot || 0}"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Finish</span><select data-insp="finish">${finOpts}</select></label>
          <label class="field"><span>Mass (kg, optional)</span><input type="number" step="1" min="0" placeholder="—" data-insp="massKg" value="${it.massKg ?? ''}"></label>
        </div>
        ${lightControls}
        <label class="check-row"><input type="checkbox" data-insp-chk="locked"${it.locked ? ' checked' : ''}> Lock position</label>
        <label class="check-row"><input type="checkbox" data-insp-chk="hidden"${it.hidden ? ' checked' : ''}> Hide in views</label>
        <div class="insp-actions">
          <button type="button" class="insp-btn" data-ia="rot">Rotate 90°</button>
          <button type="button" class="insp-btn" data-ia="mirror">Mirror</button>
          <button type="button" class="insp-btn" data-ia="dup">Duplicate</button>
          <button type="button" class="insp-btn insp-btn-danger" data-ia="del">Delete</button>
        </div>
      `;
      inspectorContent.querySelectorAll('[data-insp-light]').forEach((el) => {
        const k = el.getAttribute('data-insp-light');
        el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
          it[k] = el.type === 'checkbox' ? el.checked : Number(el.value);
          if (el.type === 'change') commit();
        });
      });
      inspectorContent.querySelectorAll('[data-insp]').forEach((el) => {
        el.addEventListener('change', () => {
          const k = el.getAttribute('data-insp');
          it[k] = ['name', 'finish'].includes(k) ? el.value : (el.value === '' ? '' : Number(el.value));
          commit();
        });
      });
      inspectorContent.querySelectorAll('[data-insp-chk]').forEach((el) => {
        el.addEventListener('change', () => { it[el.getAttribute('data-insp-chk')] = el.checked; commit(); });
      });
      inspectorContent.querySelector('[data-ia="rot"]').addEventListener('click', () => { it.rot = ((it.rot || 0) + 90) % 360; commit('Rotated 90°'); });
      inspectorContent.querySelector('[data-ia="mirror"]').addEventListener('click', () => { it.mirror = !it.mirror; commit('Mirrored item'); });
      inspectorContent.querySelector('[data-ia="dup"]').addEventListener('click', duplicateSelected);
      inspectorContent.querySelector('[data-ia="del"]').addEventListener('click', deleteSelected);
    } else if (sel.kind === 'wall') {
      const w = state.plan.walls.find((x) => x.id === sel.id);
      if (!w) { state.selection = []; return renderInspector(); }
      const len = Math.round(Math.hypot(w.x2 - w.x1, w.y2 - w.y1));
      inspectorContent.innerHTML = `
        <h2 class="panel-heading">Selected wall</h2>
        <div class="field-row">
          <label class="field"><span>Length (mm)</span><input type="number" value="${len}" disabled></label>
          <label class="field"><span>Thickness (mm)</span><input type="number" step="10" min="60" max="400" data-iw="t" value="${w.t || 160}"></label>
        </div>
        <label class="check-row"><input type="checkbox" data-iw-chk="isExterior"${w.isExterior ? ' checked' : ''}> Exterior wall (for airflow review)</label>
        <label class="check-row"><input type="checkbox" data-iw-chk="loadBearing"${w.loadBearing ? ' checked' : ''}> Mark load-bearing (user note)</label>
        <div class="insp-actions">
          <button type="button" class="insp-btn insp-btn-danger" data-ia="del">Delete wall</button>
        </div>
      `;
      inspectorContent.querySelector('[data-iw="t"]').addEventListener('change', (e) => { w.t = Math.max(60, Number(e.target.value) || 160); commit(); });
      inspectorContent.querySelectorAll('[data-iw-chk]').forEach((el) => {
        el.addEventListener('change', () => { w[el.getAttribute('data-iw-chk')] = el.checked; commit(); });
      });
      inspectorContent.querySelector('[data-ia="del"]').addEventListener('click', deleteSelected);
    } else if (sel.kind === 'opening') {
      const op = state.plan.openings.find((x) => x.id === sel.id);
      const w = op && state.plan.walls.find((x) => x.id === op.wallId);
      if (!op || !w) { state.selection = []; return renderInspector(); }
      const wLen = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      const distStart = Math.round(op.tPos * wLen - op.width / 2);
      const presets = op.type === 'door' ? [760, 860, 900, 1200] : [900, 1200, 1600, 2000];
      inspectorContent.innerHTML = `
        <h2 class="panel-heading">${op.type === 'door' ? 'Selected door' : 'Selected window'}</h2>
        <div class="field-row">
          <label class="field"><span>Width (mm)</span><input type="number" step="20" min="400" data-io="width" value="${op.width}"></label>
          <label class="field"><span>Height (mm)</span><input type="number" step="20" min="400" data-io="height" value="${op.height}"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Sill (mm)</span><input type="number" step="20" min="0" data-io="sill" value="${op.sill || 0}"></label>
          <label class="field"><span>From start (mm)</span><input type="number" step="50" min="60" data-io-offset value="${Math.max(0, distStart)}"></label>
        </div>
        <div class="variant-row" style="border-top:0;padding-top:0;margin-bottom:0.65rem">
          ${presets.map((s) => `<button type="button" class="variant-btn" data-op-preset="${s}">${s} mm</button>`).join('')}
        </div>
        <label class="check-row"><input type="checkbox" data-io-chk="isExterior"${op.isExterior ? ' checked' : ''}> Exterior opening</label>
        ${op.type === 'door' ? '<button type="button" class="insp-btn" style="width:100%;margin-bottom:0.5rem" data-ia="flip">Flip door swing</button>' : ''}
        <div class="insp-actions"><button type="button" class="insp-btn insp-btn-danger" data-ia="del">Delete</button></div>
      `;
      inspectorContent.querySelectorAll('[data-io]').forEach((el) => {
        el.addEventListener('change', () => { op[el.getAttribute('data-io')] = Math.max(0, Number(el.value) || 0); clampOpening(op, w); commit(); });
      });
      inspectorContent.querySelector('[data-io-offset]').addEventListener('change', (e) => {
        const d = Math.max(40, Number(e.target.value) || 0);
        op.tPos = (d + op.width / 2) / wLen;
        clampOpening(op, w);
        commit();
      });
      inspectorContent.querySelectorAll('[data-op-preset]').forEach((b) => {
        b.addEventListener('click', () => { op.width = Number(b.getAttribute('data-op-preset')); clampOpening(op, w); commit(); });
      });
      inspectorContent.querySelector('[data-io-chk]').addEventListener('change', (e) => { op.isExterior = e.target.checked; commit(); });
      const flip = inspectorContent.querySelector('[data-ia="flip"]');
      flip && flip.addEventListener('click', () => { op.flipSwing = !op.flipSwing; commit('Flipped door swing'); });
      inspectorContent.querySelector('[data-ia="del"]').addEventListener('click', deleteSelected);
    } else if (sel.kind === 'vent') {
      const v = state.plan.ventPoints.find((x) => x.id === sel.id);
      if (!v) { state.selection = []; return renderInspector(); }
      inspectorContent.innerHTML = `
        <h2 class="panel-heading">Ventilation point</h2>
        <label class="field"><span>Type</span><select data-iv="type"><option value="exhaust"${v.type === 'exhaust' ? ' selected' : ''}>Exhaust fan</option><option value="supply"${v.type === 'supply' ? ' selected' : ''}>Supply vent</option></select></label>
        <label class="field"><span>Label</span><input type="text" data-iv="label" value="${v.label || ''}"></label>
        <div class="insp-actions"><button type="button" class="insp-btn insp-btn-danger" data-ia="del">Delete vent</button></div>
      `;
      inspectorContent.querySelectorAll('[data-iv]').forEach((el) => {
        el.addEventListener('change', () => { v[el.getAttribute('data-iv')] = el.value; commit(); });
      });
      inspectorContent.querySelector('[data-ia="del"]').addEventListener('click', deleteSelected);
    }
  }

  function clampOpening(op, w) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const minT = Math.min(0.45, (op.width / 2 + 60) / len);
    op.tPos = Math.max(minT, Math.min(1 - minT, op.tPos));
  }

  function duplicateSelected() {
    const next = [];
    for (const s of state.selection) {
      if (s.kind !== 'item') continue;
      const it = state.plan.items.find((x) => x.id === s.id);
      if (!it) continue;
      const copy = { ...clone(it), id: uid('i'), x: it.x + 220, y: it.y + 220 };
      delete copy.groupId;
      state.plan.items.push(copy);
      next.push({ kind: 'item', id: copy.id });
    }
    if (next.length) { state.selection = next; commit('Duplicated selection'); }
  }

  function deleteSelected() {
    if (!state.selection.length) return;
    for (const s of state.selection) {
      if (s.kind === 'item') state.plan.items = state.plan.items.filter((x) => x.id !== s.id);
      if (s.kind === 'wall') {
        state.plan.walls = state.plan.walls.filter((x) => x.id !== s.id);
        state.plan.openings = state.plan.openings.filter((o) => o.wallId !== s.id);
      }
      if (s.kind === 'opening') state.plan.openings = state.plan.openings.filter((x) => x.id !== s.id);
      if (s.kind === 'vent') state.plan.ventPoints = state.plan.ventPoints.filter((x) => x.id !== s.id);
    }
    state.selection = [];
    commit('Deleted selection');
  }

  function renderRoomsList() {
    roomsList.innerHTML = '';
    const types = ['Living', 'Bedroom', 'Studio', 'Kitchen', 'Bathroom', 'Office', 'Dining', 'Utility'];
    (state.plan.rooms || []).forEach((rm) => {
      const row = document.createElement('div');
      row.className = 'room-row';
      const nameInp = document.createElement('input');
      nameInp.type = 'text'; nameInp.value = rm.name; nameInp.setAttribute('aria-label', 'Room name');
      nameInp.addEventListener('change', () => { rm.name = nameInp.value.trim() || 'Room'; commit(); });
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Room type');
      types.forEach((t) => { const o = document.createElement('option'); o.value = t; o.textContent = t; if (rm.type === t) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', () => { rm.type = sel.value; commit(); });
      row.append(nameInp, sel);
      roomsList.appendChild(row);
    });
  }

  function runAndRenderChecks() {
    const res = CHK.runChecks(state.plan, getBounds());
    state.checksResult = res;
    const rev = res.summary.review;
    checksBadge.textContent = rev > 0 ? String(rev) : '';
    checksSummary.innerHTML = `
      <div class="sum-chip sum-ok"><strong>${res.summary.ok}</strong>✓ OK</div>
      <div class="sum-chip sum-review"><strong>${rev}</strong>! Review</div>
      <div class="sum-chip sum-missing"><strong>${res.summary.missing}</strong>○ Missing</div>
    `;
    checksList.innerHTML = '';
    const triage = state.plan.checkTriage || (state.plan.checkTriage = {});
    res.results.forEach((item) => {
      const wrap = document.createElement('div');
      const tri = triage[item.id] || '';
      wrap.className = `check-wrap${tri ? ` is-triage-${tri}` : ''}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `check-card status-${item.status}`;
      const sym = tri ? tri.toUpperCase() : (item.status === 'ok' ? '✓ OK' : item.status === 'review' ? '! REVIEW' : '○ MISSING');
      card.innerHTML = `
        <div class="check-top"><span class="check-group">${item.group}</span><span class="check-pill">${sym}</span></div>
        <div class="check-title">${item.title}</div>
        <div class="check-reason">${item.reason}</div>
        <div class="check-assump">${item.assumption}${item.fixHint ? ` — ${item.fixHint}` : ''}</div>
      `;
      card.addEventListener('click', () => {
        state.highlightIds = new Set(item.targets.map((t) => t.id));
        if (item.targets.length) {
          state.selection = item.targets.slice(0, 1);
          renderInspector();
          switchPanel('inspect');
          if (state.mode !== '2d') setMode('2d');
        }
        setTimeout(() => state.highlightIds.clear(), 2800);
      });
      const bar = document.createElement('div');
      bar.className = 'check-triage-bar';
      ['accepted', 'resolved', 'na'].forEach((st) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `cad-mini-btn${tri === st ? ' is-on' : ''}`;
        b.textContent = st === 'na' ? 'N/A' : (st === 'accepted' ? 'Accept' : 'Resolve');
        b.addEventListener('click', () => {
          triage[item.id] = tri === st ? '' : st;
          saveLocal();
          runAndRenderChecks();
        });
        bar.appendChild(b);
      });
      wrap.append(card, bar);
      checksList.appendChild(wrap);
    });
  }

  /* ------------------------------------------------------------------------
     12. Canvas Pointer & Keyboard Events
     ------------------------------------------------------------------------ */
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);

    if (state.mode === '3d') { state.drag = { type: 'orbit', x: e.clientX, y: e.clientY }; canvas.style.cursor = 'grabbing'; return; }
    if (state.mode === 'walk') { state.drag = { type: 'walk-look', x: e.clientX, y: e.clientY }; canvas.style.cursor = 'grabbing'; return; }

    const wPt = screenToWorld(sx, sy);

    if (state.tool === 'wall') {
      if (!state.wallStart) {
        const sp = snapToEndpoint(wPt.x, wPt.y, 200);
        state.wallStart = { x: sp.x, y: sp.y };
        wallLenForm.hidden = false;
        wallLenInput.value = '';
      } else {
        const end = getConstrainedWallEnd(state.wallStart, wPt);
        if (Math.hypot(end.x - state.wallStart.x, end.y - state.wallStart.y) >= 150) {
          state.plan.walls.push({ id: uid('w'), x1: state.wallStart.x, y1: state.wallStart.y, x2: end.x, y2: end.y, t: 160, isExterior: false });
          state.wallStart = { x: end.x, y: end.y };
          commit('Wall added');
        }
      }
      return;
    }

    if (state.tool === 'door' || state.tool === 'window') {
      const hit = findClosestWall(wPt.x, wPt.y, 400);
      if (hit) {
        const op = {
          id: uid('op'), wallId: hit.wall.id, type: state.tool, tPos: hit.t,
          width: state.tool === 'door' ? 860 : 1600,
          height: state.tool === 'door' ? 2100 : 1450,
          sill: state.tool === 'door' ? 0 : 720,
          isExterior: Boolean(hit.wall.isExterior)
        };
        clampOpening(op, hit.wall);
        state.plan.openings.push(op);
        state.selection = [{ kind: 'opening', id: op.id }];
        commit(state.tool === 'door' ? 'Door attached' : 'Window attached');
        switchPanel('inspect');
      } else showToast('Click directly on a wall segment');
      return;
    }

    if (state.tool === 'vent') {
      const vp = { id: uid('vp'), type: 'exhaust', x: snapVal(wPt.x), y: snapVal(wPt.y), label: 'Exhaust fan' };
      state.plan.ventPoints.push(vp);
      state.selection = [{ kind: 'vent', id: vp.id }];
      commit('Ventilation point added');
      switchPanel('inspect');
      return;
    }

    if (state.tool === 'light') {
      const dl = CAT.getItemById('light-downlight');
      const lightItem = {
        id: uid('i'), catalogId: dl.id, type: 'light-ceiling', name: 'Ceiling downlight',
        x: snapVal(wPt.x - dl.w / 2), y: snapVal(wPt.y - dl.d / 2),
        w: dl.w, d: dl.d, h: dl.h, z: 0, rot: 0, finish: 'ash', massKg: 1,
        isLight: true, lightOn: true, intensity: 0.85, kelvin: 3000, spreadMm: 2000
      };
      state.plan.items.push(lightItem);
      state.selection = [{ kind: 'item', id: lightItem.id }];
      commit('Ceiling light added');
      switchPanel('inspect');
      return;
    }

    // Select tool: vents -> items -> openings -> walls
    for (const v of state.plan.ventPoints) {
      if (Math.hypot(wPt.x - v.x, wPt.y - v.y) <= 220) {
        state.selection = [{ kind: 'vent', id: v.id }];
        renderInspector(); switchPanel('inspect'); return;
      }
    }

    const testOrder = [...state.plan.items].filter((i) => !i.hidden).reverse().sort((a, z) => (a.type === 'rug' ? 1 : z.type === 'rug' ? -1 : 0));
    for (const it of testOrder) {
      if (wPt.x >= it.x && wPt.x <= it.x + it.w && wPt.y >= it.y && wPt.y <= it.y + it.d) {
        const groupMembers = it.groupId ? state.plan.items.filter((x) => x.groupId === it.groupId).map((x) => ({ kind: 'item', id: x.id })) : [{ kind: 'item', id: it.id }];
        if (e.shiftKey) {
          const exists = isSelected('item', it.id);
          state.selection = exists ? state.selection.filter((s) => !(s.kind === 'item' && s.id === it.id)) : [...state.selection, ...groupMembers];
        } else {
          state.selection = groupMembers;
        }
        if (!it.locked) {
          const anchors = state.selection.filter((s) => s.kind === 'item').map((s) => {
            const obj = state.plan.items.find((x) => x.id === s.id);
            return obj ? { id: obj.id, ox: wPt.x - obj.x, oy: wPt.y - obj.y } : null;
          }).filter(Boolean);
          state.drag = { type: 'items', anchors, moved: false };
        }
        renderInspector(); return;
      }
    }

    for (const op of state.plan.openings) {
      const w = state.plan.walls.find((x) => x.id === op.wallId);
      if (!w) continue;
      const cx = w.x1 + (w.x2 - w.x1) * op.tPos, cy = w.y1 + (w.y2 - w.y1) * op.tPos;
      if (Math.hypot(wPt.x - cx, wPt.y - cy) <= op.width / 2 + 120) {
        state.selection = [{ kind: 'opening', id: op.id }];
        renderInspector(); switchPanel('inspect'); return;
      }
    }

    const wh = findClosestWall(wPt.x, wPt.y, 260);
    if (wh) {
      state.selection = [{ kind: 'wall', id: wh.wall.id }];
      renderInspector(); switchPanel('inspect'); return;
    }

    state.selection = [];
    renderInspector();
    state.drag = { type: 'pan', x: e.clientX, y: e.clientY, cx: state.view2d.cx, cy: state.view2d.cy };
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const wPt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    state.cursor = wPt;
    if (state.mode === '2d' && state.tool === 'wall' && CAD && state.snap) {
      state.osnap = CAD.findOsnap(wPt.x, wPt.y, state.plan.walls, 220, state.wallStart);
    } else {
      state.osnap = null;
    }
    const dispPt = state.osnap ? state.osnap : { x: snapVal(wPt.x), y: snapVal(wPt.y) };
    statCursor.textContent = `${fmtMm(dispPt.x)}, ${fmtMm(dispPt.y)}${state.osnap ? ` · ${state.osnap.label}` : ''}`;

    if (!state.drag) return;
    if (state.drag.type === 'orbit') {
      state.orbit.yaw += (e.clientX - state.drag.x) * 0.008;
      state.orbit.pitch = Math.max(0.22, Math.min(1.52, state.orbit.pitch + (e.clientY - state.drag.y) * 0.006));
      state.drag.x = e.clientX; state.drag.y = e.clientY;
    } else if (state.drag.type === 'walk-look') {
      state.walk.yaw += (e.clientX - state.drag.x) * 0.0055;
      state.walk.pitch = Math.max(-0.55, Math.min(0.55, state.walk.pitch - (e.clientY - state.drag.y) * 0.004));
      state.drag.x = e.clientX; state.drag.y = e.clientY;
    } else if (state.drag.type === 'pan') {
      state.view2d.cx = state.drag.cx - (e.clientX - state.drag.x) / state.view2d.scale;
      state.view2d.cy = state.drag.cy - (e.clientY - state.drag.y) / state.view2d.scale;
    } else if (state.drag.type === 'items') {
      for (const a of state.drag.anchors) {
        const it = state.plan.items.find((x) => x.id === a.id);
        if (it && !it.locked) { it.x = snapVal(wPt.x - a.ox); it.y = snapVal(wPt.y - a.oy); state.drag.moved = true; }
      }
    }
  });

  const endDrag = () => {
    if (state.drag && state.drag.type === 'items' && state.drag.moved) commit();
    state.drag = null;
    canvas.style.cursor = state.mode === '2d' ? (state.tool === 'select' ? 'default' : 'crosshair') : 'grab';
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.12 : 0.89;
    if (state.mode === '3d') state.orbit.zoom = Math.max(0.45, Math.min(3.4, state.orbit.zoom * f));
    else if (state.mode === '2d') state.view2d.scale = Math.max(0.025, Math.min(0.6, state.view2d.scale * f));
  }, { passive: false });

  wallLenForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.wallStart) return;
    const raw = wallLenInput.value.trim();
    const parsed = CAD ? CAD.parseCadInput(raw, currentUnit()) : { kind: 'len', len: Number(raw) };
    if (!parsed) { showToast('Use length (3200), polar (3200<45), or relative (@3200,0)'); return; }
    let nx = state.wallStart.x, ny = state.wallStart.y, lenMm = 0;
    if (parsed.kind === 'rel') {
      nx = Math.round(state.wallStart.x + parsed.dx);
      ny = Math.round(state.wallStart.y + parsed.dy);
      lenMm = Math.hypot(parsed.dx, parsed.dy);
    } else if (parsed.kind === 'polar') {
      const rad = (parsed.deg * Math.PI) / 180;
      nx = Math.round(state.wallStart.x + Math.cos(rad) * parsed.len);
      ny = Math.round(state.wallStart.y + Math.sin(rad) * parsed.len);
      lenMm = parsed.len;
    } else {
      lenMm = parsed.len;
      const end = getConstrainedWallEnd(state.wallStart, state.cursor);
      let ang = Math.atan2(end.y - state.wallStart.y, end.x - state.wallStart.x);
      if (end.x === state.wallStart.x && end.y === state.wallStart.y) ang = 0;
      nx = Math.round(state.wallStart.x + Math.cos(ang) * lenMm);
      ny = Math.round(state.wallStart.y + Math.sin(ang) * lenMm);
    }
    if (lenMm < 150) { showToast('Wall must be at least 150 mm'); return; }
    state.plan.walls.push({ id: uid('w'), x1: state.wallStart.x, y1: state.wallStart.y, x2: nx, y2: ny, t: 160, isExterior: false });
    state.wallStart = { x: nx, y: ny };
    wallLenInput.value = '';
    commit(`Wall ${fmtMm(lenMm)} added`);
  });

  syncAutoRoomsBtn && syncAutoRoomsBtn.addEventListener('click', () => {
    if (!CAD) return;
    const topo = CAD.extractTopology(state.plan.walls, state.plan.openings, state.plan.ceilingHeight || 2700);
    if (!topo.rooms.length) { showToast('No closed room loops found — close wall corners first'); return; }
    const oldRooms = state.plan.rooms || [];
    state.plan.rooms = topo.rooms.map((ar, idx) => {
      const match = oldRooms.find((rm) => CAD.pointInPolygon(rm.x + rm.w / 2, rm.y + rm.h / 2, ar.poly));
      return {
        id: match ? match.id : uid('rm'),
        name: match ? match.name : `Room ${idx + 1}`,
        type: match ? match.type : 'Living',
        x: Math.round(ar.bbox.x),
        y: Math.round(ar.bbox.y),
        w: Math.round(ar.bbox.w),
        h: Math.round(ar.bbox.h),
        wwrPct: Math.round(ar.wwrPct)
      };
    });
    commit(`Synced ${topo.rooms.length} room${topo.rooms.length === 1 ? '' : 's'} from wall topology`);
  });

  /* ------------------------------------------------------------------------
     13. Welcome, Quick Tour & Recent Projects Dialogs
     ------------------------------------------------------------------------ */
  const TOUR_STEPS = [
    { title: 'Draw a wall', copy: 'Pick the Wall tool on the left rail, click a start point, and click again — or type an exact length in millimetres.' },
    { title: 'Add doors & windows', copy: 'Choose Door or Window and click directly onto any wall. Use the Inspector to set width, sill height, or flip swing.' },
    { title: 'Furnish to scale', copy: 'Search the Library by category, save favorites, and click any piece or size variant to drop it at real dimensions.' },
    { title: 'Check & explore in 3D', copy: 'Review preliminary Checks for clearances, airflow, and mass — then switch to 3D Orbit or eye-level Walk.' }
  ];

  function openWelcome() { welcomeBackdrop.hidden = false; welcomeModal.hidden = false; }
  function closeWelcome() { welcomeBackdrop.hidden = true; welcomeModal.hidden = true; prefs.tourSeen = true; savePrefs(); }
  function startTour() { closeWelcome(); state.tourStep = 0; renderTour(); tourCard.hidden = false; }
  function renderTour() {
    const s = TOUR_STEPS[state.tourStep];
    tourCard.querySelector('[data-tour-step-label]').textContent = `Step ${state.tourStep + 1} of ${TOUR_STEPS.length}`;
    tourCard.querySelector('[data-tour-title]').textContent = s.title;
    tourCard.querySelector('[data-tour-copy]').textContent = s.copy;
    tourCard.querySelector('[data-tour-prev]').disabled = state.tourStep === 0;
    tourCard.querySelector('[data-tour-next]').textContent = state.tourStep === TOUR_STEPS.length - 1 ? 'Finish' : 'Next';
  }

  function openProjects() {
    const list = loadProjectsIndex();
    projectsList.innerHTML = '';
    if (!list.length) {
      projectsList.innerHTML = '<li class="panel-empty">No saved projects yet.</li>';
    } else {
      list.forEach((p) => {
        const li = document.createElement('li'); li.className = 'proj-row';
        li.innerHTML = `<div class="proj-info"><strong>${p.title}</strong><span>${p.wallsCount} walls · ${p.itemsCount} items · ${fmtTime(p.updatedAt)}</span></div>`;
        const acts = document.createElement('div'); acts.className = 'proj-actions';
        const openB = document.createElement('button'); openB.type = 'button'; openB.className = 'insp-btn'; openB.textContent = 'Open';
        openB.addEventListener('click', () => {
          state.plan = normalizePlan(clone(p.data)); state.selection = []; syncControlsFromPlan(); fitView(); commit(`Opened ${p.title}`); closeProjects();
        });
        const delB = document.createElement('button'); delB.type = 'button'; delB.className = 'insp-btn insp-btn-danger'; delB.textContent = 'Del';
        delB.addEventListener('click', () => {
          const rest = loadProjectsIndex().filter((x) => x.id !== p.id);
          try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(rest)); } catch { /* ignore */ }
          openProjects();
        });
        acts.append(openB, delB); li.appendChild(acts); projectsList.appendChild(li);
      });
    }
    renderCloudUI();
    projectsBackdrop.hidden = false; projectsModal.hidden = false;
  }
  function closeProjects() { projectsBackdrop.hidden = true; projectsModal.hidden = true; }

  /* Cloud Sync UI Wiring (Supabase) */
  const cloudStateEl = document.querySelector('[data-cloud-state]');
  const cloudOutEl = document.querySelector('[data-cloud-signed-out]');
  const cloudInEl = document.querySelector('[data-cloud-signed-in]');
  const cloudUserEl = document.querySelector('[data-cloud-user-email]');
  const cloudListEl = document.querySelector('[data-cloud-list]');
  const cloudMsgEl = document.querySelector('[data-cloud-msg]');
  const cloudForm = document.querySelector('[data-cloud-login-form]');
  const cloudEmail = document.querySelector('[data-cloud-email]');

  function setCloudMsg(text) {
    if (!cloudMsgEl) return;
    cloudMsgEl.textContent = text || '';
    cloudMsgEl.hidden = !text;
  }

  async function renderCloudUI() {
    if (!window.EXTRUDE_SYNC || !cloudStateEl) return;
    const s = window.EXTRUDE_SYNC.getSession();
    if (!s || !s.user) {
      cloudStateEl.textContent = 'Local only';
      cloudStateEl.classList.remove('is-connected');
      cloudOutEl.hidden = false;
      cloudInEl.hidden = true;
      return;
    }
    cloudStateEl.textContent = 'Connected';
    cloudStateEl.classList.add('is-connected');
    cloudUserEl.textContent = s.user.email || 'Signed in';
    cloudOutEl.hidden = true;
    cloudInEl.hidden = false;
    await refreshCloudList();
  }

  async function refreshCloudList() {
    if (!window.EXTRUDE_SYNC || !cloudListEl) return;
    cloudListEl.innerHTML = '<li class="panel-empty">Loading cloud plans…</li>';
    const r = await window.EXTRUDE_SYNC.pullPlans();
    if (!r.ok) {
      cloudListEl.innerHTML = `<li class="panel-empty">${r.error || 'Could not load cloud plans.'}</li>`;
      return;
    }
    if (!r.plans.length) {
      cloudListEl.innerHTML = '<li class="panel-empty">No cloud plans yet. Click "Sync now" to upload the current plan.</li>';
      return;
    }
    cloudListEl.innerHTML = '';
    r.plans.forEach((row) => {
      const li = document.createElement('li'); li.className = 'proj-row';
      const ts = row.updated_at ? new Date(row.updated_at).toLocaleString() : '';
      li.innerHTML = `<div class="proj-info"><strong>${row.title || 'Untitled'}</strong><span>Cloud · ${ts}</span></div>`;
      const acts = document.createElement('div'); acts.className = 'proj-actions';
      const openB = document.createElement('button'); openB.type = 'button'; openB.className = 'insp-btn'; openB.textContent = 'Open';
      openB.addEventListener('click', () => {
        state.plan = normalizePlan(clone(row.data));
        state.selection = []; syncControlsFromPlan(); fitView(); commit(`Loaded cloud plan: ${row.title}`); closeProjects();
      });
      const delB = document.createElement('button'); delB.type = 'button'; delB.className = 'insp-btn insp-btn-danger'; delB.textContent = 'Del';
      delB.addEventListener('click', async () => {
        await window.EXTRUDE_SYNC.deleteCloudPlan(row.id);
        refreshCloudList();
      });
      acts.append(openB, delB); li.appendChild(acts); cloudListEl.appendChild(li);
    });
  }

  cloudForm && cloudForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setCloudMsg('Sending magic link…');
    const r = await window.EXTRUDE_SYNC.signInWithMagicLink(cloudEmail.value);
    setCloudMsg(r.ok ? 'Check your email inbox and click the magic link to finish signing in.' : (r.error || 'Could not send link.'));
  });
  document.querySelector('[data-cloud-push]')?.addEventListener('click', async () => {
    setCloudMsg('Syncing current plan…');
    const r = await window.EXTRUDE_SYNC.pushPlan(state.plan);
    setCloudMsg(r.ok ? 'Current plan synced to Supabase.' : (r.error || 'Sync failed.'));
    if (r.ok) refreshCloudList();
  });
  document.querySelector('[data-cloud-pull]')?.addEventListener('click', () => { setCloudMsg(''); refreshCloudList(); });
  document.querySelector('[data-cloud-logout]')?.addEventListener('click', async () => {
    await window.EXTRUDE_SYNC.signOut();
    setCloudMsg('Signed out. Plans remain saved locally.');
    renderCloudUI();
  });
  window.EXTRUDE_SYNC?.init().then(() => renderCloudUI());
  window.EXTRUDE_SYNC?.onAuthChange(() => renderCloudUI());

  /* ------------------------------------------------------------------------
     14. Exports (Plan Sheet PNG with Title Block, Raw PNG, JSON Import/Export)
     ------------------------------------------------------------------------ */
  function exportPNG() {
    const link = document.createElement('a');
    link.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${state.mode}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Exported PNG snapshot');
  }

  function exportSheetPNG() {
    const out = document.createElement('canvas');
    out.width = 1600; out.height = 1120;
    const octx = out.getContext('2d');
    octx.fillStyle = '#ede7e0'; octx.fillRect(0, 0, out.width, out.height);

    // Draw scaled 2D plan inside sheet margin
    const b = getBounds();
    const sc = Math.min(1360 / b.w, 820 / b.h);
    octx.save();
    octx.beginPath(); octx.rect(48, 48, 1504, 920); octx.clip();
    render2D(octx, 1600, 1016, { light: true, hideOverlays: true, scale: sc, cx: b.cx, cy: b.cy });
    octx.restore();

    // Crisp architectural title block
    octx.strokeStyle = '#262124'; octx.lineWidth = 2;
    octx.strokeRect(48, 48, 1504, 1024);
    octx.beginPath(); octx.moveTo(48, 968); octx.lineTo(1552, 968); octx.stroke();

    octx.fillStyle = '#8d465a'; octx.fillRect(48, 968, 10, 104);
    octx.fillStyle = '#1d191b'; octx.font = '600 24px "Inter", sans-serif';
    octx.textAlign = 'left'; octx.textBaseline = 'top';
    octx.fillText(`EXTRUDE  —  ${state.plan.title || 'Untitled plan'}`, 80, 992);

    octx.font = '400 13px "IBM Plex Mono", monospace';
    octx.fillStyle = '#554d49';
    octx.fillText(`Footprint: ${fmtMm(b.w)} × ${fmtMm(b.h)}   |   Area: ${((b.w * b.h) / 1e6).toFixed(1)} m²   |   Ceiling: ${fmtMm(state.plan.ceilingHeight)}   |   Items: ${state.plan.items.length}`, 80, 1030);

    // Scale bar (1 metre)
    const sbW = 1000 * sc;
    octx.strokeStyle = '#1d191b'; octx.lineWidth = 3;
    octx.beginPath(); octx.moveTo(1510 - sbW, 1018); octx.lineTo(1510, 1018); octx.stroke();
    octx.textAlign = 'right';
    octx.fillText(`1 000 mm (1 m)  ·  ${new Date().toLocaleDateString()}`, 1510, 1036);

    const link = document.createElement('a');
    link.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-sheet.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    showToast('Exported plan sheet PNG');
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state.plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    link.href = url; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported JSON project');
  }

  function exportSVG() {
    syncActiveFloorToRoot();
    const b = getBounds();
    const pad = 400;
    const vx = b.minX - pad, vy = b.minY - pad, vw = b.w + pad * 2, vh = b.h + pad * 2;
    const lines = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="1600" height="${Math.round(1600 * (vh / vw))}">`);
    lines.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#ede7e0"/>`);
    for (const it of state.plan.items) {
      if (it.hidden) continue;
      lines.push(`<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.d}" fill="${it.type === 'rug' ? '#e5dcde' : '#dbd3cb'}" stroke="#262124" stroke-width="14"/>`);
    }
    for (const w of state.plan.walls) {
      lines.push(`<line x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke="#1b1719" stroke-width="${w.t || 160}" stroke-linecap="square"/>`);
    }
    for (const op of state.plan.openings) {
      const w = state.plan.walls.find((x) => x.id === op.wallId);
      if (!w) continue;
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const cx = w.x1 + dx * op.tPos, cy = w.y1 + dy * op.tPos, half = op.width / 2;
      lines.push(`<line x1="${cx - ux * half}" y1="${cy - uy * half}" x2="${cx + ux * half}" y2="${cy + uy * half}" stroke="#ede7e0" stroke-width="${(w.t || 160) + 30}"/>`);
      lines.push(`<line x1="${cx - ux * half}" y1="${cy - uy * half}" x2="${cx + ux * half}" y2="${cy + uy * half}" stroke="#a3556a" stroke-width="22"/>`);
    }
    for (const rm of state.plan.rooms || []) {
      lines.push(`<text x="${rm.x + rm.w / 2}" y="${rm.y + rm.h / 2}" font-family="monospace" font-size="140" text-anchor="middle" fill="#262124">${rm.name}</text>`);
    }
    lines.push(`<text x="${b.cx}" y="${b.minY - 120}" font-family="monospace" font-size="150" text-anchor="middle" fill="#554d49">${fmtMm(b.w)} × ${fmtMm(b.h)}</text>`);
    lines.push('</svg>');
    const blob = new Blob([lines.join('\n')], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    link.href = url; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported vector SVG plan');
  }

  function exportStructuralSheetPNG() {
    if (!STRUCT) return;
    syncActiveFloorToRoot();
    refreshTopology();
    refreshStructure();
    const struct = state.struct;
    if (!struct || !struct.columns.length) { showToast('No walls found to frame'); return; }
    const mode = state.structOpts.sheetMode || 'framing';
    const sheetCode = mode === 'foundation' ? 'S-102' : 'S-101';
    const sheetTitle = mode === 'foundation' ? 'FOUNDATION PLAN' : 'FRAMING PLAN';

    const W = 1600, H = 1060;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const octx = off.getContext('2d');
    // Clean light architectural drafting paper
    octx.fillStyle = '#f8f5f0'; octx.fillRect(0, 0, W, H);
    octx.strokeStyle = '#262124'; octx.lineWidth = 2; octx.strokeRect(24, 24, W - 48, H - 48);
    octx.strokeStyle = '#b9b0a8'; octx.lineWidth = 0.8; octx.strokeRect(32, 32, W - 64, H - 64);

    // Draw structural sheet in left main frame (1160px wide)
    const b = getBounds();
    const drawW = 1130, drawH = 880;
    const sc = Math.min((drawW - 180) / Math.max(1000, b.w), (drawH - 180) / Math.max(1000, b.h));
    const cx0 = 40 + drawW * 0.5, cy0 = 44 + drawH * 0.5;
    const w2s = (x, y) => ({ sx: cx0 + (x - b.cx) * sc, sy: cy0 + (y - b.cy) * sc });

    // Halftone ghosted architectural walls
    octx.save(); octx.globalAlpha = 0.24;
    for (const w of state.plan.walls || []) {
      const a = w2s(w.x1, w.y1), bp = w2s(w.x2, w.y2);
      octx.strokeStyle = '#1b1719'; octx.lineWidth = Math.max(3, (w.t || 160) * sc); octx.lineCap = 'square';
      octx.beginPath(); octx.moveTo(a.sx, a.sy); octx.lineTo(bp.sx, bp.sy); octx.stroke();
    }
    octx.restore();
    STRUCT.drawStructural2D(octx, w2s, sc, struct, true, mode);

    // Right sidebar: Column & Footing Schedule + Title Block
    const rx = 1192;
    octx.strokeStyle = '#262124'; octx.lineWidth = 1.4;
    octx.beginPath(); octx.moveTo(rx, 32); octx.lineTo(rx, H - 32); octx.stroke();

    // Permanent red engineering disclaimer stamp
    octx.fillStyle = '#fbe8ea'; octx.strokeStyle = '#b42336'; octx.lineWidth = 1.6;
    octx.fillRect(rx + 18, 48, W - rx - 66, 86);
    octx.strokeRect(rx + 18, 48, W - rx - 66, 86);
    octx.fillStyle = '#8d1929'; octx.font = '700 13px "IBM Plex Mono", monospace';
    octx.fillText('CONCEPT DRAFT', rx + 30, 74);
    octx.fillText('NOT FOR CONSTRUCTION', rx + 30, 94);
    octx.font = '500 10px "IBM Plex Mono", monospace'; octx.fillStyle = '#5c232a';
    octx.fillText('Requires soil test, 3D FEA & PE stamp', rx + 30, 116);

    // Column & Footing Schedule Table
    octx.fillStyle = '#262124'; octx.font = '600 11px "IBM Plex Mono", monospace';
    octx.fillText('COLUMN & FOOTING SCHEDULE', rx + 18, 162);
    octx.font = '600 9.5px "IBM Plex Mono", monospace'; octx.fillStyle = '#5c524d';
    octx.fillText('MARK  GRID  SIZE     Pu(kN)  FDN', rx + 18, 184);
    octx.strokeStyle = '#b9b0a8'; octx.lineWidth = 0.8;
    octx.beginPath(); octx.moveTo(rx + 18, 190); octx.lineTo(W - 48, 190); octx.stroke();
    octx.font = '500 9.5px "IBM Plex Mono", monospace';
    struct.columns.slice(0, 26).forEach((c, idx) => {
      const f = struct.footings[idx];
      const y = 208 + idx * 20;
      octx.fillStyle = (c.ok && !(f && f.overlap)) ? '#262124' : '#9c1c2c';
      const row = `${c.mark.padEnd(5)} ${c.gridRef.padEnd(5)} ${`${c.bMm}×${c.dMm}`.padEnd(8)} ${String(Math.round(c.factoredKN)).padEnd(7)} ${f ? `${f.sideM.toFixed(1)}m${f.overlap ? '!' : ''}` : '—'}`;
      octx.fillText(row, rx + 18, y);
    });

    // Bottom Title Block
    const ty = H - 208;
    octx.strokeStyle = '#262124'; octx.lineWidth = 1.4;
    octx.beginPath(); octx.moveTo(rx, ty); octx.lineTo(W - 32, ty); octx.stroke();
    octx.fillStyle = '#262124'; octx.font = '700 20px "Inter", sans-serif';
    octx.fillText(`EXTRUDE  ${sheetCode}`, rx + 18, ty + 34);
    octx.font = '600 12px "IBM Plex Mono", monospace'; octx.fillStyle = '#8d465a';
    octx.fillText(sheetTitle, rx + 18, ty + 54);
    octx.font = '500 10px "IBM Plex Mono", monospace'; octx.fillStyle = '#3d363a';
    const s = struct.summary;
    octx.fillText(`PROJECT: ${state.plan.title || 'Untitled'}`, rx + 18, ty + 82);
    octx.fillText(`STOREYS: G+${Math.max(0, s.storeys - 1)}  |  CODE: ${state.structOpts.code}`, rx + 18, ty + 100);
    octx.fillText(`MASS: ${Math.round(s.totalMassTonnes)} t  |  Pu: ${Math.round(s.totalFactoredKN)} kN`, rx + 18, ty + 118);
    octx.fillText(`SBC ASSUMED: ${state.structOpts.sbcKpa} kN/m²  |  ZONE ${state.structOpts.seismicZone}`, rx + 18, ty + 136);
    octx.fillText(`DATE: ${new Date().toISOString().slice(0, 10)}`, rx + 18, ty + 154);

    // Bottom left sheet caption
    octx.fillStyle = '#262124'; octx.font = '600 12px "IBM Plex Mono", monospace';
    octx.fillText(`${sheetCode} · ${sheetTitle} — G+${Math.max(0, s.storeys - 1)} · ${struct.columns.length} COLS / ${struct.beams.length} BEAMS`, 44, H - 48);

    const a = document.createElement('a');
    a.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${sheetCode.toLowerCase()}.png`;
    a.href = off.toDataURL('image/png');
    a.click();
    showToast(`Exported ${sheetCode} ${sheetTitle} PNG`);
  }

  function exportDXF() {
    syncActiveFloorToRoot();
    const out = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
    const addLine = (layer, x1, y1, x2, y2) => {
      out.push('0', 'LINE', '8', layer, '10', x1.toFixed(1), '20', (-y1).toFixed(1), '30', '0', '11', x2.toFixed(1), '21', (-y2).toFixed(1), '31', '0');
    };
    for (const w of state.plan.walls) addLine('WALLS', w.x1, w.y1, w.x2, w.y2);
    for (const it of state.plan.items) {
      if (it.hidden) continue;
      addLine('FURNITURE', it.x, it.y, it.x + it.w, it.y);
      addLine('FURNITURE', it.x + it.w, it.y, it.x + it.w, it.y + it.d);
      addLine('FURNITURE', it.x + it.w, it.y + it.d, it.x, it.y + it.d);
      addLine('FURNITURE', it.x, it.y + it.d, it.x, it.y);
    }
    for (const op of state.plan.openings) {
      const w = state.plan.walls.find((x) => x.id === op.wallId);
      if (!w) continue;
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const cx = w.x1 + dx * op.tPos, cy = w.y1 + dy * op.tPos, half = op.width / 2;
      addLine(op.type === 'door' ? 'DOORS' : 'WINDOWS', cx - ux * half, cy - uy * half, cx + ux * half, cy + uy * half);
    }
    // Export AutoCAD Structural Layers (S-GRID, S-BEAM, S-COLS, S-FNDN)
    if (state.struct) {
      const gxMin = Math.min(...state.struct.gridX.map((g) => g.x)) - 400;
      const gxMax = Math.max(...state.struct.gridX.map((g) => g.x)) + 400;
      const gyMin = Math.min(...state.struct.gridY.map((g) => g.y)) - 400;
      const gyMax = Math.max(...state.struct.gridY.map((g) => g.y)) + 400;
      for (const g of state.struct.gridX) addLine('S-GRID', g.x, gyMin, g.x, gyMax);
      for (const g of state.struct.gridY) addLine('S-GRID', gxMin, g.y, gxMax, g.y);
      for (const bm of state.struct.beams) addLine('S-BEAM', bm.x1, bm.y1, bm.x2, bm.y2);
      for (const c of state.struct.columns) {
        const hw = c.bMm * 0.5, hd = c.dMm * 0.5;
        addLine('S-COLS', c.x - hw, c.y - hd, c.x + hw, c.y - hd);
        addLine('S-COLS', c.x + hw, c.y - hd, c.x + hw, c.y + hd);
        addLine('S-COLS', c.x + hw, c.y + hd, c.x - hw, c.y + hd);
        addLine('S-COLS', c.x - hw, c.y + hd, c.x - hw, c.y - hd);
      }
      for (const f of state.struct.footings) {
        const h = f.sideMm * 0.5;
        addLine('S-FNDN', f.x - h, f.y - h, f.x + h, f.y - h);
        addLine('S-FNDN', f.x + h, f.y - h, f.x + h, f.y + h);
        addLine('S-FNDN', f.x + h, f.y + h, f.x - h, f.y + h);
        addLine('S-FNDN', f.x - h, f.y + h, f.x - h, f.y - h);
      }
    }
    out.push('0', 'ENDSEC', '0', 'EOF');
    const blob = new Blob([out.join('\n')], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${(state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.dxf`;
    link.href = url; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported AutoCAD R12 DXF (mm)');
  }

  function printPDF() {
    showToast('Opening print / Save as PDF dialog');
    setTimeout(() => window.print(), 180);
  }

  /* ------------------------------------------------------------------------
     15. Command Palette
     ------------------------------------------------------------------------ */
  function getCommands() {
    return [
      { label: 'Switch to 2D Plan', cat: 'View', run: () => setMode('2d') },
      { label: 'Switch to 3D Orbit', cat: 'View', run: () => setMode('3d') },
      { label: 'Enter Walk mode', cat: 'View', run: () => setMode('walk') },
      { label: 'Toggle light drafting paper', cat: 'View', run: toggleCanvasTheme },
      { label: 'Toggle presentation mode', cat: 'View', run: togglePresentation },
      { label: 'Open preliminary Checks panel', cat: 'Checks', run: () => switchPanel('checks') },
      { label: 'Toggle airflow path overlay', cat: 'Checks', run: () => toggleOverlay('airflow') },
      { label: 'Toggle load mass heatmap', cat: 'Checks', run: () => toggleOverlay('loads') },
      { label: 'Tool: Draw wall', cat: 'Tool', run: () => setTool('wall') },
      { label: 'Tool: Place door', cat: 'Tool', run: () => setTool('door') },
      { label: 'Tool: Place window', cat: 'Tool', run: () => setTool('window') },
      { label: 'Tool: Mark vent point', cat: 'Tool', run: () => setTool('vent') },
      { label: 'Recent projects', cat: 'Project', run: openProjects },
      { label: 'Replay quick tour', cat: 'Help', run: startTour },
      { label: 'Export plan sheet PNG (title block)', cat: 'Export', run: exportSheetPNG },
      { label: 'Export current view PNG', cat: 'Export', run: exportPNG },
      { label: 'Export JSON project', cat: 'Export', run: exportJSON },
      { label: 'Load template: Studio retreat', cat: 'Template', run: () => loadTemplate('studio-retreat') },
      { label: 'Load template: One bedroom', cat: 'Template', run: () => loadTemplate('one-bedroom') },
      { label: 'Load template: Shared studio', cat: 'Template', run: () => loadTemplate('shared-studio') },
      { label: 'New blank room', cat: 'Project', run: () => loadTemplate('blank') },
      ...CAT.ITEMS.map((c) => ({ label: `Add ${c.name}`, cat: c.category, run: () => addFurniture(c) }))
    ];
  }

  function openCmdPalette() { cmdBackdrop.hidden = false; cmdPalette.hidden = false; cmdInput.value = ''; renderCmdList(''); cmdInput.focus(); }
  function closeCmdPalette() { cmdBackdrop.hidden = true; cmdPalette.hidden = true; }
  function renderCmdList(q) {
    const query = q.trim().toLowerCase();
    const list = getCommands().filter((c) => !query || c.label.toLowerCase().includes(query) || c.cat.toLowerCase().includes(query));
    cmdResults.innerHTML = '';
    list.forEach((cmd, i) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button'; if (i === 0) btn.classList.add('is-active');
      btn.innerHTML = `<span>${cmd.label}</span><span class="cat">${cmd.cat}</span>`;
      btn.addEventListener('click', () => { closeCmdPalette(); cmd.run(); });
      li.appendChild(btn); cmdResults.appendChild(li);
    });
  }

  function loadTemplate(key) {
    state.plan = normalizePlan(makeTemplate(key));
    state.selection = []; state.wallStart = null;
    syncControlsFromPlan(); fitView(); commit(`Loaded ${state.plan.title}`);
  }

  function toggleOverlay(name) {
    const next = !state.overlays[name];
    // AutoCAD discipline exclusivity: keep Airflow and Structure panels clean (never overlap!)
    if (next && (name === 'airflow' || name === 'structure')) {
      const other = name === 'airflow' ? 'structure' : 'airflow';
      if (state.overlays[other]) {
        state.overlays[other] = false;
        document.querySelector(`[data-overlay="${other}"]`)?.setAttribute('aria-pressed', 'false');
        if (other === 'airflow' && airflowPanel) airflowPanel.hidden = true;
        if (other === 'structure' && structPanel) structPanel.hidden = true;
      }
    }
    state.overlays[name] = next;
    const btn = document.querySelector(`[data-overlay="${name}"]`);
    btn && btn.setAttribute('aria-pressed', String(state.overlays[name]));
    if (name === 'airflow' && airflowPanel) {
      airflowPanel.hidden = !state.overlays.airflow || state.mode !== '2d';
    }
    if (name === 'structure' && structPanel) {
      refreshStructure();
      structPanel.hidden = !state.overlays.structure || (state.mode !== '2d' && state.mode !== '3d');
    }
  }

  function toggleCanvasTheme() {
    prefs.canvasTheme = prefs.canvasTheme === 'light' ? 'dark' : 'light';
    savePrefs();
    viewport.classList.toggle('canvas-light', prefs.canvasTheme === 'light');
    themeBtn.classList.toggle('is-on', prefs.canvasTheme === 'light');
    showToast(prefs.canvasTheme === 'light' ? 'Light drafting paper' : 'Dark obsidian canvas');
  }

  /* ------------------------------------------------------------------------
     16. Event Wiring & Boot
     ------------------------------------------------------------------------ */
  modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.getAttribute('data-mode'))));
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.getAttribute('data-tool'))));
  document.querySelectorAll('[data-panel-tab]').forEach((b) => b.addEventListener('click', () => switchPanel(b.getAttribute('data-panel-tab'))));
  document.querySelectorAll('[data-load-template]').forEach((b) => b.addEventListener('click', () => loadTemplate(b.getAttribute('data-load-template'))));
  document.querySelectorAll('[data-cam-preset]').forEach((b) => b.addEventListener('click', () => {
    const preset = b.getAttribute('data-cam-preset');
    applyCamPreset(preset);
    if (state.glb3d && !state.cfd3d.active && !state.overlays.structure && window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.setPreset(preset);
  }));
  document.querySelectorAll('[data-overlay]').forEach((b) => b.addEventListener('click', () => toggleOverlay(b.getAttribute('data-overlay'))));

  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);
  themeBtn.addEventListener('click', toggleCanvasTheme);
  moodBtn && moodBtn.addEventListener('click', () => {
    state.eveningMood = !state.eveningMood;
    moodBtn.classList.toggle('is-on', state.eveningMood);
    moodBtn.textContent = state.eveningMood ? 'Day' : 'Evening';
    showToast(state.eveningMood ? 'Evening lighting preview' : 'Day lighting preview');
  });
  document.querySelector('[data-action="add-floor"]').addEventListener('click', addNextFloor);
  ghostBtn && ghostBtn.addEventListener('click', () => {
    state.showFloorGhost = !state.showFloorGhost;
    ghostBtn.setAttribute('aria-pressed', String(state.showFloorGhost));
  });
  stackBtn && stackBtn.addEventListener('click', () => {
    state.stack3d = !state.stack3d;
    stackBtn.setAttribute('aria-pressed', String(state.stack3d));
  });
  const applyUnit = (u) => {
    state.plan.settings.unit = UNIT_META[u] ? u : 'mm';
    if (statusUnitSel) statusUnitSel.value = state.plan.settings.unit;
    const roomUnitSel = document.querySelector('[data-setting="unit"]');
    if (roomUnitSel) roomUnitSel.value = state.plan.settings.unit;
    commit(`Unit set to ${UNIT_META[state.plan.settings.unit].label}`);
  };
  statusUnitSel && statusUnitSel.addEventListener('change', (e) => applyUnit(e.target.value));
  document.querySelector('[data-setting="unit"]').addEventListener('change', (e) => applyUnit(e.target.value));
  document.querySelectorAll('[data-action="present"]').forEach((b) => b.addEventListener('click', togglePresentation));
  document.querySelector('[data-action="tour"]').addEventListener('click', startTour);
  document.querySelector('[data-action="palette"]').addEventListener('click', openCmdPalette);
  document.querySelector('[data-action="projects-menu"]').addEventListener('click', openProjects);
  document.querySelector('[data-action="fit-view"]').addEventListener('click', () => { fitView(); showToast('View centered'); });
  document.querySelector('[data-action="cancel-wall"]').addEventListener('click', () => { state.wallStart = null; wallLenForm.hidden = true; });
  document.querySelector('[data-action="start-wall-empty"]').addEventListener('click', () => setTool('wall'));

  document.querySelector('[data-action="toggle-ortho"]').addEventListener('click', () => {
    state.ortho = !state.ortho; orthoBtn.classList.toggle('is-on', state.ortho); showToast(state.ortho ? 'Ortho lock on' : 'Free angle drawing');
  });
  document.querySelector('[data-action="toggle-dims"]').addEventListener('click', () => {
    state.showDims = !state.showDims; dimsBtn.classList.toggle('is-on', state.showDims);
  });
  document.querySelector('[data-action="toggle-snap"]').addEventListener('click', () => {
    const steps = [10, 50, 100, 250];
    state.snap = steps[(steps.indexOf(state.snap) + 1) % steps.length];
    snapLabel.textContent = `${state.snap}mm`;
    showToast(`Snap set to ${state.snap} mm`);
  });
  document.querySelector('[data-action="toggle-panel"]').addEventListener('click', (e) => {
    const open = inspectorEl.classList.toggle('is-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  document.querySelector('[data-action="add-room"]').addEventListener('click', () => {
    const b = getBounds();
    state.plan.rooms.push({ id: uid('rm'), name: `Room ${state.plan.rooms.length + 1}`, type: 'Living', x: b.minX + 400, y: b.minY + 400, w: Math.min(2600, b.w * 0.45), h: Math.min(2400, b.h * 0.45) });
    commit('Added room label');
  });
  document.querySelector('[data-action="merge-rooms"]').addEventListener('click', () => {
    if (state.plan.rooms.length <= 1) return showToast('Need at least 2 rooms to merge');
    const last = state.plan.rooms.pop();
    const prev = state.plan.rooms[state.plan.rooms.length - 1];
    prev.w = Math.max(prev.x + prev.w, last.x + last.w) - Math.min(prev.x, last.x);
    prev.h = Math.max(prev.y + prev.h, last.y + last.h) - Math.min(prev.y, last.y);
    prev.x = Math.min(prev.x, last.x); prev.y = Math.min(prev.y, last.y);
    commit('Merged room labels');
  });

  // Settings
  titleInput.addEventListener('change', () => { state.plan.title = titleInput.value.trim() || 'Untitled plan'; saveLocal(); });
  document.querySelector('[data-setting="ceilingHeight"]').addEventListener('change', (e) => { state.plan.ceilingHeight = Math.max(2100, Math.min(4200, Number(e.target.value) || 2700)); commit(); });
  ['palette', 'floorType', 'northDeg', 'occupancy', 'targetAirflowLps'].forEach((k) => {
    const el = document.querySelector(`[data-setting="${k}"]`);
    el && el.addEventListener('change', () => { state.plan.settings[k] = el.value; commit(); });
  });

  // Underlay image import
  document.querySelectorAll('[data-action="import-underlay"]').forEach((b) => b.addEventListener('click', () => underlayInput.click()));
  underlayInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const b = getBounds();
      state.underlay = { img, url, opacity: 0.35, widthMm: Number(underlayWidth.value) || 8000, x: b.minX, y: b.minY };
      underlayClear.hidden = false; underlayControls.hidden = false;
      showToast('Tracing underlay imported (set width to calibrate)');
    };
    img.src = url; underlayInput.value = '';
  });
  underlayClear.addEventListener('click', () => {
    if (state.underlay && state.underlay.url) URL.revokeObjectURL(state.underlay.url);
    state.underlay = null; underlayClear.hidden = true; underlayControls.hidden = true;
  });
  underlayOpacity.addEventListener('input', () => { if (state.underlay) state.underlay.opacity = Number(underlayOpacity.value); });
  underlayWidth.addEventListener('change', () => { if (state.underlay) state.underlay.widthMm = Math.max(500, Number(underlayWidth.value) || 8000); });

  // Exports & Imports
  exportBtn.addEventListener('click', (e) => { e.stopPropagation(); const open = exportMenu.hidden; exportMenu.hidden = !open; exportBtn.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('click', () => { if (!exportMenu.hidden) { exportMenu.hidden = true; exportBtn.setAttribute('aria-expanded', 'false'); } });
  document.querySelector('[data-action="export-sheet"]').addEventListener('click', exportSheetPNG);
  document.querySelector('[data-action="export-struct-sheet"]')?.addEventListener('click', exportStructuralSheetPNG);
  document.querySelector('[data-action="export-svg"]').addEventListener('click', exportSVG);
  document.querySelector('[data-action="export-dxf"]').addEventListener('click', exportDXF);
  const slugTitle = () => (state.plan.title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = filename; a.href = url; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.querySelector('[data-action="export-ifc"]')?.addEventListener('click', () => {
    if (!window.EXTRUDE_CAD_EXPORT) return;
    syncActiveFloorToRoot();
    const ifc = window.EXTRUDE_CAD_EXPORT.buildIFC4(state.plan, state.topo, state.struct);
    triggerDownload(new Blob([ifc], { type: 'application/x-step' }), `${slugTitle()}.ifc`);
    showToast('Exported BIM IFC4 (walls, framing, openings & objects)');
  });
  document.querySelector('[data-action="export-stl"]')?.addEventListener('click', () => {
    if (!window.EXTRUDE_CAD_EXPORT) return;
    syncActiveFloorToRoot();
    const r = window.EXTRUDE_CAD_EXPORT.buildRoomSTL(state.plan, getBounds());
    triggerDownload(new Blob([r.stl], { type: 'model/stl' }), `${slugTitle()}-room-and-objects.stl`);
    showToast(`Exported STL (${r.wallSolids} wall solids + ${r.itemSolids} objects)`);
  });
  document.querySelectorAll('[data-action="export-openfoam"]').forEach((b) => b.addEventListener('click', () => {
    syncActiveFloorToRoot();
    if (window.EXTRUDE_CAD_EXPORT) {
      const z = window.EXTRUDE_CAD_EXPORT.buildOpenFOAMZip(state.plan, getBounds(), state.cfd3d.uInMs, state.airflow.windDeg);
      triggerDownload(new Blob([z.zipBytes], { type: 'application/zip' }), `${slugTitle()}-openfoam-case.zip`);
      showToast(`Exported OpenFOAM ZIP (${z.fileCount} files · ${z.itemSolids} house objects in STL)`);
      return;
    }
    if (!window.EXTRUDE_CFD3D) return;
    const txt = window.EXTRUDE_CFD3D.buildOpenFOAMCaseText(state.plan, getBounds(), state.cfd3d.uInMs, state.airflow.windDeg);
    triggerDownload(new Blob([txt], { type: 'text/plain' }), `${slugTitle()}-blockMeshDict`);
    showToast('Exported OpenFOAM blockMeshDict');
  }));
  glb3dToggle && glb3dToggle.addEventListener('click', () => {
    state.glb3d = !state.glb3d;
    glb3dToggle.setAttribute('aria-pressed', String(state.glb3d));
    if (!state.glb3d && window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.hide();
    showToast(state.glb3d ? 'Real CC0 3D GLB viewer enabled' : 'Classic cutaway 3D view');
  });
  cfd3dToggle && cfd3dToggle.addEventListener('click', () => {
    state.cfd3d.active = !state.cfd3d.active;
    cfd3dToggle.setAttribute('aria-pressed', String(state.cfd3d.active));
    cfd3dToggle.classList.toggle('is-active', state.cfd3d.active);
    if (cfd3dPanel) cfd3dPanel.hidden = !state.cfd3d.active || state.mode !== '3d';
    if (state.cfd3d.active) showToast('3D D3Q19 CFD solver running');
  });
  cfd3dSlice && cfd3dSlice.addEventListener('input', () => { state.cfd3d.slice = Number(cfd3dSlice.value) || 0.48; });
  cfd3dSpeed && cfd3dSpeed.addEventListener('input', () => {
    state.cfd3d.uInMs = Number(cfd3dSpeed.value) || 1.5;
    window.EXTRUDE_CFD3D?.ensure(state.plan, getBounds(), state.airflow.windDeg, state.airflow.reverse, state.cfd3d.uInMs, state.cfd3d.deltaTC);
  });
  cfd3dDt && cfd3dDt.addEventListener('input', () => {
    state.cfd3d.deltaTC = Number(cfd3dDt.value);
    window.EXTRUDE_CFD3D?.ensure(state.plan, getBounds(), state.airflow.windDeg, state.airflow.reverse, state.cfd3d.uInMs, state.cfd3d.deltaTC);
  });
  cfd3dColorModeBtn && cfd3dColorModeBtn.addEventListener('click', () => {
    const isTemp = state.cfd3d.colorMode !== 'temp';
    state.cfd3d.colorMode = isTemp ? 'temp' : 'speed';
    cfd3dColorModeBtn.textContent = isTemp ? 'Temp °C' : 'Speed';
    cfd3dColorModeBtn.setAttribute('aria-pressed', String(isTemp));
    if (cfd3dLegendEl) {
      cfd3dLegendEl.innerHTML = isTemp
        ? '<span><i class="af-dot" style="background:#74aed6"></i>Cool</span><span><i class="af-dot" style="background:#e8d4a6"></i>Mixed</span><span><i class="af-dot" style="background:#da706c"></i>Warm</span>'
        : '<span><i class="af-dot" style="background:#7eb886"></i>Low</span><span><i class="af-dot" style="background:#f2d494"></i>Mid</span><span><i class="af-dot" style="background:#da7a8c"></i>Fast</span>';
    }
  });
  document.querySelector('[data-cfd3d-reset]')?.addEventListener('click', () => {
    window.EXTRUDE_CFD3D?.reset();
    showToast('3D CFD solver reset');
  });
  document.querySelector('[data-action="print-pdf"]').addEventListener('click', printPDF);
  document.querySelector('[data-action="export-png"]').addEventListener('click', exportPNG);
  document.querySelector('[data-action="export-json"]').addEventListener('click', exportJSON);
  document.querySelector('[data-action="import-json"]').addEventListener('click', () => importInput.click());
  document.querySelectorAll('[data-action="duplicate-project"]').forEach((b) => b.addEventListener('click', () => {
    state.plan = { ...clone(state.plan), id: uid('proj'), title: `${state.plan.title} (copy)`, updatedAt: Date.now() };
    syncControlsFromPlan(); commit('Project duplicated'); closeProjects();
  }));
  document.querySelectorAll('[data-action="new-blank"]').forEach((b) => b.addEventListener('click', () => { loadTemplate('blank'); closeProjects(); }));

  importInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.walls) || !Array.isArray(parsed.items)) throw new Error('Invalid');
        state.plan = normalizePlan(parsed);
        state.selection = []; syncControlsFromPlan(); fitView(); commit(`Imported ${state.plan.title}`);
      } catch { showToast('Invalid JSON project file'); }
    };
    reader.readAsText(f); importInput.value = '';
  });

  // Search, Welcome, Projects, Tour, Palette
  catSearch.addEventListener('input', () => { state.searchQuery = catSearch.value; renderRecents(); renderCatalog(); });
  cmdInput.addEventListener('input', () => renderCmdList(cmdInput.value));
  cmdInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const first = cmdResults.querySelector('button'); first && first.click(); } });
  cmdBackdrop.addEventListener('click', closeCmdPalette);
  document.querySelector('[data-cmd-close]').addEventListener('click', closeCmdPalette);

  document.querySelector('[data-welcome-close]').addEventListener('click', closeWelcome);
  welcomeBackdrop.addEventListener('click', closeWelcome);
  document.querySelectorAll('[data-welcome-choice]').forEach((b) => b.addEventListener('click', () => {
    const ch = b.getAttribute('data-welcome-choice');
    if (ch === 'blank') { loadTemplate('blank'); closeWelcome(); }
    else if (ch === 'template') { loadTemplate('studio-retreat'); closeWelcome(); }
    else if (ch === 'tour') startTour();
  }));

  document.querySelector('[data-projects-close]').addEventListener('click', closeProjects);
  projectsBackdrop.addEventListener('click', closeProjects);

  document.querySelector('[data-tour-dismiss]').addEventListener('click', () => { tourCard.hidden = true; prefs.tourSeen = true; savePrefs(); });
  document.querySelector('[data-tour-prev]').addEventListener('click', () => { if (state.tourStep > 0) { state.tourStep--; renderTour(); } });
  document.querySelector('[data-tour-next]').addEventListener('click', () => {
    if (state.tourStep < TOUR_STEPS.length - 1) { state.tourStep++; renderTour(); }
    else { tourCard.hidden = true; prefs.tourSeen = true; savePrefs(); showToast('Tour complete — ready to design'); }
  });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdPalette.hidden ? openCmdPalette() : closeCmdPalette(); return; }
    if (e.key === 'Escape') {
      if (!exportMenu.hidden) { exportMenu.hidden = true; exportBtn.setAttribute('aria-expanded', 'false'); return; }
      if (!cmdPalette.hidden) return closeCmdPalette();
      if (!projectsModal.hidden) return closeProjects();
      if (!welcomeModal.hidden) return closeWelcome();
      if (appShell.classList.contains('is-presenting')) return togglePresentation();
      state.wallStart = null; wallLenForm.hidden = true; return;
    }
    if (typing) return;
    state.keys.add(e.key.toLowerCase());
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((mod && e.shiftKey && e.key.toLowerCase() === 'z') || (mod && e.key.toLowerCase() === 'y')) { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 'd' && state.selection.length) { e.preventDefault(); duplicateSelected(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (state.selection.length) { e.preventDefault(); deleteSelected(); } }
    else if (e.key.toLowerCase() === 'r' && state.selection.length === 1 && state.selection[0].kind === 'item') {
      const it = state.plan.items.find((x) => x.id === state.selection[0].id);
      if (it) { it.rot = ((it.rot || 0) + 90) % 360; commit('Rotated 90°'); }
    } else if (e.key.toLowerCase() === 'm' && state.selection.length === 1 && state.selection[0].kind === 'item') {
      const it = state.plan.items.find((x) => x.id === state.selection[0].id);
      if (it) { it.mirror = !it.mirror; commit('Mirrored'); }
    } else if (e.key.toLowerCase() === 'v') setTool('select');
    else if (e.key.toLowerCase() === 'w' && state.mode === '2d') setTool('wall');
    else if (e.key.toLowerCase() === 'd' && state.mode === '2d') setTool('door');
    else if (e.key.toLowerCase() === 'n' && state.mode === '2d') setTool('window');
    else if (e.key.toLowerCase() === 'l' && state.mode === '2d') setTool('light');
    else if (e.key.toLowerCase() === 'o') { state.ortho = !state.ortho; orthoBtn.classList.toggle('is-on', state.ortho); }
    else if (e.key.toLowerCase() === 'p') togglePresentation();
    else if (e.key.toLowerCase() === 'f') { fitView(); showToast('View centered'); }
  });
  document.addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));

  function resize() {
    if (window.EXTRUDE_GLB3D) window.EXTRUDE_GLB3D.resize();
    const rect = viewport.getBoundingClientRect();
    state.width = Math.max(240, Math.round(rect.width));
    state.height = Math.max(220, Math.round(rect.height));
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = state.width * state.dpr;
    canvas.height = state.height * state.dpr;
    moveModeIndicator();
  }

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(viewport);
  else window.addEventListener('resize', resize);

  /* ------------------------------------------------------------------------
     17. Panel Collapse / Expand, Drag Resize & Mobile Sheet Snap Heights
     ------------------------------------------------------------------------ */
  let panelState = { collapsed: false, width: 312, snapIdx: 1 };
  const SHEET_SNAPS = [
    { label: 'Low', h: '32vh' },
    { label: 'Half', h: '52vh' },
    { label: 'Full', h: '76vh' }
  ];
  try {
    const saved = localStorage.getItem(PANEL_KEY);
    if (saved) panelState = { ...panelState, ...JSON.parse(saved) };
  } catch { /* ignore */ }
  const savePanelState = () => {
    try { localStorage.setItem(PANEL_KEY, JSON.stringify(panelState)); } catch { /* ignore */ }
  };

  function applyPanelState() {
    inspectorEl.style.setProperty('--panel-w', `${panelState.width}px`);
    const snap = SHEET_SNAPS[panelState.snapIdx] || SHEET_SNAPS[1];
    inspectorEl.style.setProperty('--sheet-h', snap.h);
    if (panelSnapBtn) panelSnapBtn.textContent = snap.label;
    const isNarrow = window.innerWidth <= 900;
    if (isNarrow) {
      appShell.classList.remove('is-panel-collapsed');
      panelExpandBtn.hidden = true;
    } else {
      appShell.classList.toggle('is-panel-collapsed', Boolean(panelState.collapsed));
      panelExpandBtn.hidden = !panelState.collapsed;
    }
    requestAnimationFrame(resize);
  }

  function collapsePanel() {
    state.panelSavedScroll = panelBody.scrollTop;
    if (window.innerWidth <= 900) {
      inspectorEl.classList.remove('is-open');
      const tg = document.querySelector('[data-action="toggle-panel"]');
      tg && tg.setAttribute('aria-expanded', 'false');
    } else {
      panelState.collapsed = true;
      savePanelState();
      applyPanelState();
    }
  }

  function expandPanel() {
    if (window.innerWidth <= 900) {
      inspectorEl.classList.add('is-open');
      const tg = document.querySelector('[data-action="toggle-panel"]');
      tg && tg.setAttribute('aria-expanded', 'true');
    } else {
      panelState.collapsed = false;
      savePanelState();
      applyPanelState();
    }
    requestAnimationFrame(() => { panelBody.scrollTop = state.panelSavedScroll || 0; });
  }

  panelCollapseBtn && panelCollapseBtn.addEventListener('click', collapsePanel);
  panelExpandBtn && panelExpandBtn.addEventListener('click', expandPanel);
  panelSnapBtn && panelSnapBtn.addEventListener('click', () => {
    panelState.snapIdx = (panelState.snapIdx + 1) % SHEET_SNAPS.length;
    savePanelState();
    applyPanelState();
  });

  // Drag-to-resize handle (width on desktop, height on tablet/mobile bottom sheet)
  if (panelResizer) {
    panelResizer.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      panelResizer.classList.add('is-dragging');
      panelResizer.setPointerCapture && panelResizer.setPointerCapture(e.pointerId);
      const startX = e.clientX, startY = e.clientY;
      const startW = inspectorEl.getBoundingClientRect().width;
      const startH = inspectorEl.getBoundingClientRect().height;
      const isNarrow = window.innerWidth <= 900;

      const onMove = (ev) => {
        if (isNarrow) {
          const nextH = Math.max(window.innerHeight * 0.28, Math.min(window.innerHeight * 0.78, startH + (startY - ev.clientY)));
          inspectorEl.style.setProperty('--sheet-h', `${Math.round(nextH)}px`);
        } else {
          const nextW = Math.max(248, Math.min(480, startW + (startX - ev.clientX)));
          panelState.width = Math.round(nextW);
          inspectorEl.style.setProperty('--panel-w', `${panelState.width}px`);
          resize();
        }
      };
      const onUp = () => {
        panelResizer.classList.remove('is-dragging');
        panelResizer.removeEventListener('pointermove', onMove);
        panelResizer.removeEventListener('pointerup', onUp);
        panelResizer.removeEventListener('pointercancel', onUp);
        savePanelState();
        resize();
      };
      panelResizer.addEventListener('pointermove', onMove);
      panelResizer.addEventListener('pointerup', onUp);
      panelResizer.addEventListener('pointercancel', onUp);
    });
  }

  // Airflow controls (2D LBM solver + Streamlines fallback)
  afSpeedInput && afSpeedInput.addEventListener('input', () => {
    state.airflow.speed = Number(afSpeedInput.value) || 1;
  });
  afReverseBtn && afReverseBtn.addEventListener('click', () => {
    state.airflow.reverse = !state.airflow.reverse;
    afReverseBtn.textContent = state.airflow.reverse ? 'Reversed' : 'Normal';
    afReverseBtn.setAttribute('aria-pressed', String(state.airflow.reverse));
  });
  afModeBtn && afModeBtn.addEventListener('click', () => {
    state.airflow.useLBM = !state.airflow.useLBM;
    afModeBtn.textContent = state.airflow.useLBM ? 'LBM Field' : 'Streamlines';
    afModeBtn.setAttribute('aria-pressed', String(state.airflow.useLBM));
    if (afTitleEl) afTitleEl.textContent = state.airflow.useLBM ? '2D LBM solver' : 'Illustrative airflow';
    if (afStatsBox) afStatsBox.hidden = !state.airflow.useLBM;
  });
  afResetBtn && afResetBtn.addEventListener('click', () => {
    window.EXTRUDE_FLOW_ADAPTER?.reset?.();
    showToast('2D LBM solver reset');
  });
  afDeadBtn && afDeadBtn.addEventListener('click', () => {
    state.airflow.showDeadZones = !state.airflow.showDeadZones;
    afDeadBtn.textContent = state.airflow.showDeadZones ? 'Show' : 'Hide';
    afDeadBtn.setAttribute('aria-pressed', String(state.airflow.showDeadZones));
  });
  document.querySelectorAll('[data-wind-deg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.airflow.windDeg = Number(btn.getAttribute('data-wind-deg')) || 0;
      document.querySelectorAll('[data-wind-deg]').forEach((b) => b.classList.toggle('is-active', b === btn));
      window.EXTRUDE_FLOW_ADAPTER?.reset?.();
      showToast(`Prevailing wind: ${btn.textContent}`);
    });
  });
  const afParetoTabs = document.querySelector('[data-af-pareto-tabs]');
  const afParetoMeta = document.querySelector('[data-af-pareto-meta]');
  function renderParetoOption(opt, windLabel) {
    if (!opt || !afPropBox) return;
    state.airflow.proposal = opt;
    const bPct = opt.before ? `${opt.before.activePct}%` : '—';
    const aPct = opt.after ? `${opt.after.activePct}%` : '—';
    const sign = opt.deltaPct >= 0 ? `+${opt.deltaPct}%` : `${opt.deltaPct}%`;
    afPropScore.textContent = `${opt.title} (${windLabel}): ${bPct} → ${aPct} (${sign})`;
    if (afParetoMeta) {
      afParetoMeta.textContent = `WWR ${opt.wwrPct}% · Cuts ${opt.structuralCuts} · Load-bearing ${opt.loadBearingCuts}`;
    }
    afPropList.innerHTML = opt.actions.length
      ? opt.actions.map((a) => `<li>${a}</li>`).join('')
      : `<li>${opt.tagline}. Current layout already meets constraints.</li>`;
    afApplyBtn.hidden = opt.actions.length === 0;
  }

  afOptBtn && afOptBtn.addEventListener('click', () => {
    if (!window.EXTRUDE_VENT_OPTIMIZER) return;
    if (!state.overlays.airflow) toggleOverlay('airflow');
    const res = window.EXTRUDE_VENT_OPTIMIZER.generateParetoOptions(state.plan, getBounds(), state.airflow.windDeg);
    state.airflow.pareto = res;
    if (afPropBox) {
      afPropBox.hidden = false;
      if (afParetoTabs) {
        afParetoTabs.innerHTML = '';
        res.options.forEach((opt, idx) => {
          const tb = document.createElement('button');
          tb.type = 'button';
          tb.className = `af-pareto-tab${idx === 0 ? ' is-active' : ''}`;
          tb.textContent = opt.key === 'max-breeze' ? 'Breeze' : opt.key === 'balanced' ? 'Balanced' : 'Min Cuts';
          tb.title = `${opt.title} — ${opt.tagline}`;
          tb.addEventListener('click', () => {
            afParetoTabs.querySelectorAll('.af-pareto-tab').forEach((x) => x.classList.toggle('is-active', x === tb));
            renderParetoOption(opt, res.windLabel);
          });
          afParetoTabs.appendChild(tb);
        });
      }
      renderParetoOption(res.options[0], res.windLabel);
    }
  });
  afApplyBtn && afApplyBtn.addEventListener('click', () => {
    const prop = state.airflow.proposal;
    if (!prop || !prop.plan) return;
    state.plan = normalizePlan(clone(prop.plan));
    state.airflow.proposal = null;
    if (afPropBox) afPropBox.hidden = true;
    syncControlsFromPlan();
    window.EXTRUDE_FLOW_ADAPTER?.reset?.();
    commit(`Applied ${prop.actions.length} ventilation change(s)`);
  });
  afDiscardBtn && afDiscardBtn.addEventListener('click', () => {
    state.airflow.proposal = null;
    if (afPropBox) afPropBox.hidden = true;
  });

  const bindStructOpt = (el, key, isNum = false) => {
    el && el.addEventListener('change', () => {
      state.structOpts[key] = isNum ? Number(el.value) : el.value;
      refreshStructure();
    });
  };
  bindStructOpt(stStoreysEl, 'storeys', true);
  bindStructOpt(stCodeEl, 'code');
  bindStructOpt(stMatEl, 'wallMaterial');
  bindStructOpt(stGradeEl, 'concreteGrade');
  bindStructOpt(stSbcEl, 'sbcKpa', true);
  bindStructOpt(stSeismicEl, 'seismicZone');
  document.querySelectorAll('[data-st-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.structOpts.sheetMode = btn.getAttribute('data-st-sheet') || 'framing';
      document.querySelectorAll('[data-st-sheet]').forEach((x) => x.classList.toggle('is-active', x === btn));
    });
  });

  // Live Site Weather Connector (Open-Meteo, free, no API key)
  const wxCityInput = document.querySelector('[data-wx-city]');
  const wxStatusEl = document.querySelector('[data-wx-status]');
  document.querySelector('[data-action="fetch-weather"]')?.addEventListener('click', async () => {
    if (!window.EXTRUDE_WEATHER || !wxCityInput) return;
    const city = wxCityInput.value.trim();
    if (!city) { showToast('Enter a city name (e.g. Mumbai, London, Tokyo)'); return; }
    if (wxStatusEl) { wxStatusEl.hidden = false; wxStatusEl.textContent = 'Fetching live wind…'; }
    try {
      const wx = await window.EXTRUDE_WEATHER.fetchCityWeather(city);
      state.airflow.windDeg = wx.windDegSnapped;
      state.cfd3d.uInMs = wx.windMs;
      if (cfd3dSpeed) cfd3dSpeed.value = String(wx.windMs.toFixed(1));
      document.querySelectorAll('[data-wind-deg]').forEach((b) => b.classList.toggle('is-active', Number(b.getAttribute('data-wind-deg')) === wx.windDegSnapped));
      window.EXTRUDE_FLOW_ADAPTER?.reset?.();
      window.EXTRUDE_CFD3D?.ensure(state.plan, getBounds(), state.airflow.windDeg, state.airflow.reverse, state.cfd3d.uInMs, state.cfd3d.deltaTC, wx.tempC);
      if (wxStatusEl) wxStatusEl.textContent = `${wx.city}${wx.country ? ', ' + wx.country : ''} · ${wx.tempC.toFixed(1)}°C · ${wx.windMs.toFixed(1)} m/s ${wx.windCompass}`;
      showToast(`Live wind synced: ${wx.windMs.toFixed(1)} m/s ${wx.windCompass} (${wx.city})`);
    } catch (err) {
      if (wxStatusEl) wxStatusEl.textContent = err.message || 'Weather unavailable offline';
      showToast('Could not fetch live weather');
    }
  });

    // Boot CAD Workspace Command Line, Layers, Constraints & Public Plugin API
  if (window.EXTRUDE_INIT_CAD_WORKSPACE) {
    cadBridge = {
      getPlan: () => state.plan,
      getTopo: () => state.topo,
      getBounds: () => getBounds(),
      getSelection: () => state.selection,
      setSelection: (s) => { state.selection = s; renderInspector(); },
      setShowDims: (v) => { state.showDims = Boolean(v); dimsBtn.classList.toggle('is-on', state.showDims); },
      fitView: () => fitView(),
      commit: (msg) => commit(msg),
      undo: () => undo(),
      redo: () => redo(),
      onRefresh: null
    };
    window.EXTRUDE_INIT_CAD_WORKSPACE(cadBridge);
  }

  // Boot
  orthoBtn.classList.toggle('is-on', state.ortho);
  dimsBtn.classList.toggle('is-on', state.showDims);
  if (prefs.canvasTheme === 'light') { viewport.classList.add('canvas-light'); themeBtn.classList.add('is-on'); }
  renderCategories(); renderRecents(); renderCatalog();
  syncControlsFromPlan(); applyPanelState(); resize(); fitView(); updateUndoRedo(); saveLocal(); refreshAll();
  if (hadCorruptRecovery) showToast('Recovered from unreadable local save');
  if (showWelcomeOnStart) openWelcome();
  requestAnimationFrame(moveModeIndicator);
  requestAnimationFrame(tick);
})();
