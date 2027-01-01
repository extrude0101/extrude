/* ==========================================================================
   EXTRUDE — Curated Architectural Catalog & Normalized 2D/3D Asset Pipeline
   First-party procedural assets (no external hotlinks or unclear licenses).
   Units: millimetres (mm), origin at top-left floor plane (z = 0).
   ========================================================================== */
(() => {
  'use strict';

  const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'favorites', label: 'Saved' },
    { id: 'beds', label: 'Beds' },
    { id: 'sofas', label: 'Sofas' },
    { id: 'chairs', label: 'Chairs' },
    { id: 'tables', label: 'Tables' },
    { id: 'storage', label: 'Storage' },
    { id: 'kitchen', label: 'Kitchen' },
    { id: 'bathroom', label: 'Bath' },
    { id: 'lighting', label: 'Lighting' },
    { id: 'plants', label: 'Plants' },
    { id: 'decor', label: 'Decor' }
  ];

  const FINISH_PALETTES = {
    default: {
      label: 'Studio Ash',
      wallTop: '#eee8e5', wallA: '#353033', wallB: '#292528', wallEdge: '#584f53',
      floor: '#211e20', woodTop: '#645955', woodA: '#483f3d', woodB: '#332d2f',
      fabricTop: '#4e474a', fabricA: '#3a3437', fabricB: '#2d282b',
      linenTop: '#e3dcd6', linenA: '#bdb5ae', accentTop: '#a3556a', accentA: '#7d3e50',
      ceramicTop: '#d7d1cc', ceramicA: '#a49c97', metal: '#1d1a1c', foliage: '#5c6b58'
    },
    limestone: {
      label: 'Warm Limestone',
      wallTop: '#f3eee8', wallA: '#554f4b', wallB: '#443f3c', wallEdge: '#7a716c',
      floor: '#38332f', woodTop: '#8e7762', woodA: '#6c5949', woodB: '#514236',
      fabricTop: '#867e77', fabricA: '#6b645e', fabricB: '#524c48',
      linenTop: '#e9e2da', linenA: '#c8bfb5', accentTop: '#8d465a', accentA: '#6e3545',
      ceramicTop: '#e6dfd7', ceramicA: '#bdb4aa', metal: '#2b2724', foliage: '#627358'
    },
    charcoal: {
      label: 'Monolith Slate',
      wallTop: '#dcd8d6', wallA: '#2a272a', wallB: '#1f1c1f', wallEdge: '#4f4a4f',
      floor: '#1a181b', woodTop: '#474140', woodA: '#342f2f', woodB: '#242020',
      fabricTop: '#3e3a3e', fabricA: '#2d292d', fabricB: '#211e21',
      linenTop: '#cbc6c2', linenA: '#9f9995', accentTop: '#bc7183', accentA: '#8d465a',
      ceramicTop: '#c4bfbb', ceramicA: '#8e8884', metal: '#171517', foliage: '#4a5a49'
    }
  };

  const ITEM_FINISHES = {
    default: { label: 'Default', tint: null },
    wine: { label: 'Wine accent', tint: '#9c5267', side: '#7d3e50' },
    ash: { label: 'Warm ash', tint: '#c9c0b8', side: '#999089' },
    walnut: { label: 'Smoked walnut', tint: '#5a483f', side: '#3f322c' },
    sage: { label: 'Muted sage', tint: '#5e6d5a', side: '#445041' },
    slate: { label: 'Charcoal slate', tint: '#464145', side: '#302c2f' }
  };

  const SOURCE_META = 'EXTRUDE procedural geometry (first-party)';

  const ITEMS = [
    // Beds
    {
      id: 'bed-double', type: 'bed', name: 'Double bed', category: 'beds',
      w: 1600, d: 2000, h: 520, massKg: 68, defaultFinish: 'wine',
      variants: [{ label: 'Double 1600', w: 1600, d: 2000 }, { label: 'Queen 1640', w: 1640, d: 2040 }, { label: 'King 1800', w: 1800, d: 2040 }],
      keywords: 'sleep mattress queen king', source: SOURCE_META
    },
    {
      id: 'bed-single', type: 'bed', name: 'Single bed', category: 'beds',
      w: 960, d: 1960, h: 500, massKg: 42, defaultFinish: 'default',
      variants: [{ label: 'Single 960', w: 960, d: 1960 }, { label: 'Twin XL', w: 1000, d: 2050 }],
      keywords: 'twin sleep daybed guest', source: SOURCE_META
    },
    // Sofas
    {
      id: 'sofa-3', type: 'sofa', name: '3-seat sofa', category: 'sofas',
      w: 2200, d: 860, h: 780, massKg: 64, defaultFinish: 'default',
      variants: [{ label: '2200 mm', w: 2200, d: 860 }, { label: '2450 mm', w: 2450, d: 900 }],
      keywords: 'couch living seating lounge', source: SOURCE_META
    },
    {
      id: 'sofa-2', type: 'sofa', name: '2-seat sofa', category: 'sofas',
      w: 1820, d: 820, h: 780, massKg: 48, defaultFinish: 'default',
      variants: [{ label: '1650 mm', w: 1650, d: 800 }, { label: '1820 mm', w: 1820, d: 820 }],
      keywords: 'loveseat couch living', source: SOURCE_META
    },
    {
      id: 'sofa-l', type: 'sofa-l', name: 'Chaise sofa', category: 'sofas',
      w: 2400, d: 1520, h: 780, massKg: 82, defaultFinish: 'default',
      variants: [{ label: '2400×1520', w: 2400, d: 1520 }, { label: '2650×1600', w: 2650, d: 1600 }],
      keywords: 'sectional corner couch lounge', source: SOURCE_META
    },
    // Chairs
    {
      id: 'chair-lounge', type: 'chair', name: 'Lounge chair', category: 'chairs',
      w: 680, d: 660, h: 720, massKg: 18, defaultFinish: 'wine',
      variants: [{ label: 'Standard', w: 680, d: 660 }, { label: 'Wide', w: 780, d: 740 }],
      keywords: 'armchair accent reading', source: SOURCE_META
    },
    {
      id: 'chair-dining', type: 'chair', name: 'Dining chair', category: 'chairs',
      w: 440, d: 440, h: 800, massKg: 7, defaultFinish: 'default',
      keywords: 'seat desk stool', source: SOURCE_META
    },
    {
      id: 'chair-office', type: 'chair-office', name: 'Task chair', category: 'chairs',
      w: 580, d: 580, h: 960, massKg: 14, defaultFinish: 'slate',
      keywords: 'desk swivel office study', source: SOURCE_META
    },
    // Tables
    {
      id: 'table-coffee', type: 'table', name: 'Coffee table', category: 'tables',
      w: 1100, d: 560, h: 380, massKg: 22, defaultFinish: 'default',
      variants: [{ label: '1100×560', w: 1100, d: 560 }, { label: '1300×650', w: 1300, d: 650 }],
      keywords: 'living low center table', source: SOURCE_META
    },
    {
      id: 'table-dining', type: 'table', name: 'Dining table', category: 'tables',
      w: 1460, d: 860, h: 750, massKg: 46, defaultFinish: 'default',
      variants: [{ label: '4-seat 1460', w: 1460, d: 860 }, { label: '6-seat 1850', w: 1850, d: 900 }, { label: '2-seat 1100', w: 1100, d: 720 }],
      keywords: 'eat kitchen dinner', source: SOURCE_META
    },
    {
      id: 'table-round', type: 'table-round', name: 'Round table', category: 'tables',
      w: 1000, d: 1000, h: 740, massKg: 28, defaultFinish: 'default',
      variants: [{ label: 'Ø 900', w: 900, d: 900 }, { label: 'Ø 1100', w: 1100, d: 1100 }],
      keywords: 'bistro cafe circle dining', source: SOURCE_META
    },
    {
      id: 'table-desk', type: 'desk', name: 'Work desk', category: 'tables',
      w: 1200, d: 620, h: 740, massKg: 26, defaultFinish: 'default',
      variants: [{ label: '1200×620', w: 1200, d: 620 }, { label: '1500×700', w: 1500, d: 700 }],
      keywords: 'office study laptop workstation', source: SOURCE_META
    },
    // Storage
    {
      id: 'wardrobe', type: 'wardrobe', name: 'Wardrobe', category: 'storage',
      w: 1200, d: 580, h: 2020, massKg: 84, defaultFinish: 'default',
      variants: [{ label: '1200 mm', w: 1200, d: 580 }, { label: '1760 mm', w: 1760, d: 600 }],
      keywords: 'closet cabinet clothes', source: SOURCE_META
    },
    {
      id: 'bookshelf', type: 'shelf', name: 'Bookshelf', category: 'storage',
      w: 1400, d: 340, h: 1750, massKg: 58, defaultFinish: 'default',
      variants: [{ label: '1000 mm', w: 1000, d: 320 }, { label: '1400 mm', w: 1400, d: 340 }, { label: '1800 mm', w: 1800, d: 340 }],
      keywords: 'shelf bookcase divider storage', source: SOURCE_META
    },
    {
      id: 'nightstand', type: 'box', name: 'Nightstand', category: 'storage',
      w: 450, d: 420, h: 480, massKg: 14, defaultFinish: 'default',
      keywords: 'bedside table drawer', source: SOURCE_META
    },
    {
      id: 'console', type: 'console', name: 'Media console', category: 'storage',
      w: 1680, d: 380, h: 520, massKg: 42, defaultFinish: 'walnut',
      keywords: 'tv sideboard credenza cabinet', source: SOURCE_META
    },
    // Kitchen
    {
      id: 'kitchen-run', type: 'kitchen', name: 'Kitchen counter', category: 'kitchen',
      w: 1820, d: 620, h: 880, massKg: 115, defaultFinish: 'default',
      variants: [{ label: '1820 mm', w: 1820, d: 620 }, { label: '2220 mm', w: 2220, d: 620 }, { label: '2600 mm', w: 2600, d: 620 }],
      keywords: 'sink stove hob cooktop counter', source: SOURCE_META
    },
    {
      id: 'kitchen-island', type: 'island', name: 'Kitchen island', category: 'kitchen',
      w: 1600, d: 860, h: 900, massKg: 135, defaultFinish: 'default',
      keywords: 'prep bar counter', source: SOURCE_META
    },
    {
      id: 'fridge', type: 'fridge', name: 'Fridge / pantry', category: 'kitchen',
      w: 660, d: 640, h: 1960, massKg: 92, defaultFinish: 'slate',
      keywords: 'refrigerator tall unit appliance', source: SOURCE_META
    },
    // Bathroom
    {
      id: 'bath-shower', type: 'shower', name: 'Shower enclosure', category: 'bathroom',
      w: 920, d: 920, h: 90, massKg: 45, defaultFinish: 'default',
      variants: [{ label: '900×900', w: 900, d: 900 }, { label: '1200×920', w: 1200, d: 920 }],
      keywords: 'walk-in bath wetroom', source: SOURCE_META
    },
    {
      id: 'bath-tub', type: 'tub', name: 'Bathtub', category: 'bathroom',
      w: 1650, d: 740, h: 560, massKg: 185, defaultFinish: 'ash',
      keywords: 'soaking bath tub', source: SOURCE_META
    },
    {
      id: 'bath-toilet', type: 'toilet', name: 'Toilet (WC)', category: 'bathroom',
      w: 400, d: 520, h: 780, massKg: 34, defaultFinish: 'default',
      keywords: 'wc lavatory bathroom', source: SOURCE_META
    },
    {
      id: 'bath-vanity', type: 'vanity', name: 'Vanity sink', category: 'bathroom',
      w: 860, d: 460, h: 840, massKg: 38, defaultFinish: 'default',
      variants: [{ label: '640 mm', w: 640, d: 440 }, { label: '860 mm', w: 860, d: 460 }, { label: '1100 mm', w: 1100, d: 480 }],
      keywords: 'basin mirror bathroom wash', source: SOURCE_META
    },
    // Lighting
    {
      id: 'light-downlight', type: 'light-ceiling', name: 'Ceiling downlight', category: 'lighting',
      w: 220, d: 220, h: 80, massKg: 1, defaultFinish: 'ash',
      isLight: true, kelvin: 3000, intensity: 0.85, spreadMm: 1900, lightOn: true,
      keywords: 'recessed spot led ceiling light', source: SOURCE_META
    },
    {
      id: 'light-pendant', type: 'light-pendant', name: 'Pendant light', category: 'lighting',
      w: 440, d: 440, h: 320, massKg: 3, defaultFinish: 'wine',
      isLight: true, kelvin: 2700, intensity: 0.9, spreadMm: 2200, lightOn: true,
      keywords: 'hanging chandelier dining ceiling light', source: SOURCE_META
    },
    {
      id: 'light-sconce', type: 'light-sconce', name: 'Wall sconce', category: 'lighting',
      w: 200, d: 140, h: 280, massKg: 2, defaultFinish: 'ash',
      isLight: true, kelvin: 2700, intensity: 0.65, spreadMm: 1400, lightOn: true,
      keywords: 'wall lamp accent light', source: SOURCE_META
    },
    {
      id: 'light-strip', type: 'light-strip', name: 'LED cove strip', category: 'lighting',
      w: 1600, d: 80, h: 40, massKg: 1, defaultFinish: 'ash',
      isLight: true, kelvin: 3000, intensity: 0.75, spreadMm: 1500, lightOn: true,
      keywords: 'linear strip ambient light', source: SOURCE_META
    },
    {
      id: 'lamp-floor', type: 'lamp', name: 'Floor lamp', category: 'lighting',
      w: 380, d: 380, h: 1580, massKg: 6, defaultFinish: 'wine',
      isLight: true, kelvin: 2700, intensity: 0.8, spreadMm: 1800, lightOn: true,
      keywords: 'light standing reading lamp', source: SOURCE_META
    },
    {
      id: 'lamp-table', type: 'lamp', name: 'Table lamp', category: 'lighting',
      w: 280, d: 280, h: 480, massKg: 3, defaultFinish: 'ash',
      isLight: true, kelvin: 2700, intensity: 0.6, spreadMm: 1200, lightOn: true,
      keywords: 'light desk bedside', source: SOURCE_META
    },
    // Plants
    {
      id: 'plant-large', type: 'plant', name: 'Indoor tree', category: 'plants',
      w: 560, d: 560, h: 1480, massKg: 18, defaultFinish: 'sage',
      keywords: 'fiddle fig pot greenery', source: SOURCE_META
    },
    {
      id: 'plant-small', type: 'plant', name: 'Potted plant', category: 'plants',
      w: 340, d: 340, h: 680, massKg: 7, defaultFinish: 'sage',
      keywords: 'planter herb fern', source: SOURCE_META
    },
    // Decor & Circulation
    {
      id: 'stair-straight', type: 'stair', name: 'Straight staircase', category: 'decor',
      w: 960, d: 2800, h: 2700, massKg: 210, defaultFinish: 'walnut',
      variants: [{ label: '960×2800', w: 960, d: 2800 }, { label: '1100×3200', w: 1100, d: 3200 }],
      keywords: 'stairs steps floor level circulation', source: SOURCE_META
    },
    {
      id: 'rug-rect', type: 'rug', name: 'Area rug', category: 'decor',
      w: 2050, d: 1560, h: 16, massKg: 9, defaultFinish: 'wine',
      variants: [{ label: '2050×1560', w: 2050, d: 1560 }, { label: '2600×1950', w: 2600, d: 1950 }],
      keywords: 'carpet runner woven mat', source: SOURCE_META
    },
    {
      id: 'ottoman', type: 'ottoman', name: 'Ottoman pouf', category: 'decor',
      w: 620, d: 620, h: 420, massKg: 11, defaultFinish: 'wine',
      keywords: 'footrest stool accent', source: SOURCE_META
    }
  ];

  function getItemById(id) {
    return ITEMS.find((i) => i.id === id) || null;
  }

  function findByTypeAndName(type, name) {
    const n = (name || '').toLowerCase();
    return ITEMS.find((i) => i.type === type && i.name.toLowerCase() === n) || ITEMS.find((i) => i.type === type) || null;
  }

  /* ------------------------------------------------------------------------
     Detailed Top-Down Architectural 2D Symbol Renderer (centered at 0,0)
     ------------------------------------------------------------------------ */
  function drawSymbol2D(ctx, item, pw, pd, theme) {
    const dark = !theme || theme !== 'light';
    const strokeMain = dark ? '#cfc8c3' : '#262124';
    const strokeSub = dark ? '#7e7673' : '#736a66';
    const fillBase = item.finish === 'wine' || item.accent
      ? (dark ? 'rgba(141, 70, 90, 0.34)' : 'rgba(141, 70, 90, 0.2)')
      : item.finish === 'sage'
        ? (dark ? 'rgba(94, 109, 90, 0.32)' : 'rgba(94, 109, 90, 0.22)')
        : (dark ? '#231f22' : '#e6dfd7');
    const accent = '#bc7183';
    const hw = pw / 2, hd = pd / 2;

    if (item.type === 'rug') {
      ctx.fillStyle = dark ? '#241d21' : '#e8dfe1';
      ctx.fillRect(-hw, -hd, pw, pd);
      ctx.strokeStyle = dark ? '#6e4552' : '#9c5a6c';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(-hw, -hd, pw, pd);
      ctx.setLineDash([]);
      ctx.strokeRect(-hw + Math.min(8, pw * 0.06), -hd + Math.min(8, pd * 0.06), Math.max(0, pw - Math.min(16, pw * 0.12)), Math.max(0, pd - Math.min(16, pd * 0.12)));
      return;
    }

    if (item.type === 'table-round') {
      const r = Math.min(hw, hd);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = fillBase; ctx.fill();
      ctx.strokeStyle = strokeMain; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
      ctx.strokeStyle = strokeSub; ctx.lineWidth = 0.8; ctx.stroke();
      return;
    }

    if (item.type === 'lamp' || item.type === 'light-ceiling' || item.type === 'light-pendant' || item.type === 'light-sconce') {
      const r = Math.min(hw, hd);
      const isOn = item.lightOn !== false;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(4, r), 0, Math.PI * 2);
      ctx.fillStyle = isOn ? 'rgba(242, 206, 152, 0.24)' : (dark ? 'rgba(90,82,85,0.16)' : 'rgba(90,82,85,0.12)');
      ctx.fill();
      ctx.strokeStyle = isOn ? '#e8bd84' : strokeSub;
      ctx.lineWidth = item.type === 'light-pendant' ? 1.3 : 1;
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, Math.max(2, r * 0.24), 0, Math.PI * 2);
      ctx.fillStyle = isOn ? '#f5d29c' : strokeSub;
      ctx.fill();
      if (item.type === 'light-ceiling' || item.type === 'lamp') {
        ctx.strokeStyle = isOn ? 'rgba(232,189,132,0.65)' : strokeSub;
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-r * 0.75, 0); ctx.lineTo(r * 0.75, 0); ctx.moveTo(0, -r * 0.75); ctx.lineTo(0, r * 0.75); ctx.stroke();
      }
      return;
    }
    if (item.type === 'light-strip') {
      const isOn = item.lightOn !== false;
      ctx.fillStyle = isOn ? 'rgba(245, 210, 156, 0.52)' : fillBase;
      ctx.fillRect(-hw, -hd, pw, pd);
      ctx.strokeStyle = isOn ? '#e8bd84' : strokeSub;
      ctx.lineWidth = 1;
      ctx.strokeRect(-hw, -hd, pw, pd);
      return;
    }

    if (item.type === 'plant') {
      const r = Math.min(hw, hd);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#2f292b' : '#d2c7bd'; ctx.fill();
      ctx.strokeStyle = strokeSub; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.fillStyle = dark ? 'rgba(94, 120, 92, 0.55)' : 'rgba(84, 114, 82, 0.48)';
      ctx.strokeStyle = dark ? '#7e9b7c' : '#4a6b48';
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * r * 0.42, Math.sin(ang) * r * 0.42, r * 0.46, r * 0.22, ang, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      return;
    }

    if (item.type === 'ottoman') {
      const r = Math.min(hw, hd);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = fillBase; ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
      ctx.strokeStyle = strokeSub; ctx.setLineDash([2, 3]); ctx.stroke(); ctx.setLineDash([]);
      return;
    }

    // Standard rectangular base
    ctx.fillStyle = fillBase;
    ctx.fillRect(-hw, -hd, pw, pd);
    ctx.strokeStyle = item.accent || item.finish === 'wine' ? accent : strokeMain;
    ctx.lineWidth = 1.05;
    ctx.strokeRect(-hw, -hd, pw, pd);

    ctx.strokeStyle = strokeSub;
    ctx.lineWidth = 0.85;

    if (item.type === 'bed') {
      // Headboard bar
      ctx.fillStyle = dark ? '#3c3437' : '#b7aba1';
      ctx.fillRect(-hw, -hd, pw, Math.max(3, pd * 0.055));
      // Pillows
      if (pw >= pd * 0.6) {
        const ph = pd * 0.16, py = -hd + pd * 0.09, gap = pw * 0.07;
        const ppw = (pw - gap * 3) / 2;
        ctx.strokeStyle = strokeMain;
        ctx.strokeRect(-hw + gap, py, ppw, ph);
        ctx.strokeRect(-hw + gap * 2 + ppw, py, ppw, ph);
      } else {
        ctx.strokeStyle = strokeMain;
        ctx.strokeRect(-hw + pw * 0.14, -hd + pd * 0.09, pw * 0.72, pd * 0.15);
      }
      // Duvet fold + wine throw
      ctx.strokeStyle = strokeSub;
      ctx.beginPath(); ctx.moveTo(-hw, -hd + pd * 0.34); ctx.lineTo(hw, -hd + pd * 0.34); ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-hw, hd - pd * 0.24); ctx.lineTo(hw, hd - pd * 0.24); ctx.stroke();
    } else if (item.type === 'sofa') {
      const back = pd * 0.28, arm = Math.max(3, pw * 0.08);
      ctx.strokeRect(-hw, -hd, pw, back);
      ctx.strokeRect(-hw, -hd + back, arm, pd - back);
      ctx.strokeRect(hw - arm, -hd + back, arm, pd - back);
      const cushions = pw > 200 ? 3 : 2;
      const cw = (pw - arm * 2) / cushions;
      for (let i = 1; i < cushions; i++) {
        ctx.beginPath(); ctx.moveTo(-hw + arm + cw * i, -hd + back); ctx.lineTo(-hw + arm + cw * i, hd); ctx.stroke();
      }
    } else if (item.type === 'sofa-l') {
      const seatD = pd * 0.56, arm = Math.max(3, pw * 0.06), back = seatD * 0.3;
      ctx.strokeRect(-hw, -hd, pw, back);
      ctx.strokeRect(-hw, -hd + back, arm, seatD - back);
      ctx.strokeRect(-hw + arm, -hd + back, pw * 0.62, seatD - back);
      ctx.strokeRect(hw - pw * 0.32, -hd + back, pw * 0.32, pd - back);
    } else if (item.type === 'chair') {
      ctx.strokeRect(-hw, -hd, pw, pd * 0.24);
      ctx.strokeRect(-hw + pw * 0.1, -hd + pd * 0.24, pw * 0.8, pd * 0.68);
    } else if (item.type === 'chair-office') {
      const r = Math.min(hw, hd);
      ctx.strokeStyle = strokeSub;
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * r * 0.9, Math.sin(ang) * r * 0.9); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
      ctx.fillStyle = fillBase; ctx.fill(); ctx.strokeStyle = strokeMain; ctx.stroke();
    } else if (item.type === 'desk') {
      ctx.strokeRect(-hw * 0.65, -hd * 0.62, pw * 0.5, pd * 0.22); // monitor outline
      ctx.strokeRect(-hw * 0.3, hd * 0.1, pw * 0.4, pd * 0.28); // keyboard pad
    } else if (item.type === 'stair') {
      const steps = 11;
      for (let i = 1; i < steps; i++) {
        const yy = -hd + (pd * i) / steps;
        ctx.beginPath(); ctx.moveTo(-hw, yy); ctx.lineTo(hw, yy); ctx.stroke();
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, hd - 10); ctx.lineTo(0, -hd + 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, -hd + 18); ctx.lineTo(0, -hd + 9); ctx.lineTo(5, -hd + 18); ctx.stroke();
    } else if (item.type === 'wardrobe') {
      ctx.beginPath(); ctx.moveTo(-hw, -hd); ctx.lineTo(hw, hd); ctx.moveTo(hw, -hd); ctx.lineTo(-hw, hd); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -hd); ctx.lineTo(0, hd); ctx.stroke();
    } else if (item.type === 'shelf') {
      const divs = 4;
      for (let i = 1; i < divs; i++) {
        ctx.beginPath(); ctx.moveTo(-hw + (pw * i) / divs, -hd); ctx.lineTo(-hw + (pw * i) / divs, hd); ctx.stroke();
      }
    } else if (item.type === 'console') {
      ctx.beginPath(); ctx.moveTo(-hw / 3, -hd); ctx.lineTo(-hw / 3, hd); ctx.moveTo(hw / 3, -hd); ctx.lineTo(hw / 3, hd); ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.beginPath(); ctx.moveTo(-hw * 0.5, -hd + 3); ctx.lineTo(hw * 0.5, -hd + 3); ctx.stroke();
    } else if (item.type === 'kitchen') {
      const horiz = pw >= pd;
      if (horiz) {
        // Sink
        ctx.strokeRect(-hw + pw * 0.1, -hd + pd * 0.18, pw * 0.22, pd * 0.64);
        ctx.beginPath(); ctx.arc(-hw + pw * 0.21, 0, Math.min(pw, pd) * 0.06, 0, Math.PI * 2); ctx.stroke();
        // Induction hob
        const hx = hw - pw * 0.32, hw2 = pw * 0.24, hh2 = pd * 0.64;
        ctx.strokeRect(hx, -hh2 / 2, hw2, hh2);
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(hx + hw2 * 0.3, -hh2 * 0.22, hh2 * 0.15, 0, Math.PI * 2);
        ctx.arc(hx + hw2 * 0.72, hh2 * 0.22, hh2 * 0.15, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(-hw + pw * 0.18, -hd + pd * 0.1, pw * 0.64, pd * 0.22);
        ctx.strokeStyle = accent;
        ctx.beginPath(); ctx.arc(0, hd - pd * 0.22, Math.min(pw, pd) * 0.18, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (item.type === 'island') {
      ctx.strokeRect(-hw * 0.78, -hd * 0.65, pw * 0.78, pd * 0.65);
    } else if (item.type === 'fridge') {
      ctx.beginPath(); ctx.moveTo(-hw, hd - 3); ctx.lineTo(hw, hd - 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-hw, -hd); ctx.lineTo(hw, hd); ctx.stroke();
    } else if (item.type === 'shower') {
      ctx.beginPath();
      ctx.moveTo(-hw, -hd); ctx.lineTo(hw, hd);
      ctx.moveTo(hw, -hd); ctx.lineTo(-hw, hd);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, Math.max(2.5, Math.min(pw, pd) * 0.08), 0, Math.PI * 2);
      ctx.strokeStyle = accent; ctx.stroke();
    } else if (item.type === 'tub') {
      const m = Math.min(pw, pd) * 0.14;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-hw + m, -hd + m, pw - m * 2, pd - m * 2, Math.min(pw, pd) * 0.35) : ctx.rect(-hw + m, -hd + m, pw - m * 2, pd - m * 2);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(hw - m * 1.9, 0, Math.max(2, m * 0.32), 0, Math.PI * 2);
      ctx.strokeStyle = accent; ctx.stroke();
    } else if (item.type === 'toilet') {
      ctx.strokeRect(-hw * 0.72, hd * 0.25, pw * 0.72, hd * 0.72);
      ctx.beginPath(); ctx.ellipse(0, -hd * 0.2, pw * 0.34, hd * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (item.type === 'vanity') {
      ctx.beginPath(); ctx.ellipse(0, 0, pw * 0.24, pd * 0.3, 0, 0, Math.PI * 2);
      ctx.strokeStyle = strokeMain; ctx.stroke();
    }
  }

  /* ------------------------------------------------------------------------
     Inline SVG Thumbnail Generator for Catalog Cards
     ------------------------------------------------------------------------ */
  function createThumbnailSVG(entry) {
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs = {}) => {
      const n = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    const svg = el('svg', { viewBox: '0 0 40 32', width: 40, height: 32, 'aria-hidden': 'true' });
    const aspect = entry.w / Math.max(1, entry.d);
    let rw = 28, rh = 20;
    if (aspect > 1.4) { rw = 30; rh = Math.max(8, rw / aspect); }
    else if (aspect < 0.85) { rh = 24; rw = Math.max(10, rh * aspect); }
    else { rh = 20; rw = Math.min(28, rh * aspect); }
    const x = (40 - rw) / 2, y = (32 - rh) / 2;
    const isWine = entry.defaultFinish === 'wine';
    const stroke = isWine ? '#bc7183' : '#cfc8c3';
    const fill = isWine ? 'rgba(141,70,90,0.28)' : entry.defaultFinish === 'sage' ? 'rgba(94,120,92,0.34)' : '#252124';

    if (entry.type === 'table-round' || entry.type === 'lamp' || entry.type === 'plant' || entry.type === 'ottoman') {
      svg.appendChild(el('circle', { cx: 20, cy: 16, r: Math.min(rw, rh) / 2, fill, stroke, 'stroke-width': 1.1 }));
      if (entry.type === 'lamp') svg.appendChild(el('circle', { cx: 20, cy: 16, r: 2.2, fill: '#bc7183' }));
      if (entry.type === 'plant') svg.appendChild(el('circle', { cx: 20, cy: 16, r: 4, fill: '#4f6d4c' }));
    } else {
      svg.appendChild(el('rect', { x, y, width: rw, height: rh, fill, stroke, 'stroke-width': 1.1, 'stroke-dasharray': entry.type === 'rug' ? '2 2' : 'none' }));
      if (entry.type === 'bed') {
        svg.appendChild(el('line', { x1: x, y1: y + rh * 0.34, x2: x + rw, y2: y + rh * 0.34, stroke: '#bc7183', 'stroke-width': 0.9 }));
      } else if (entry.type === 'sofa' || entry.type === 'sofa-l') {
        svg.appendChild(el('line', { x1: x, y1: y + rh * 0.32, x2: x + rw, y2: y + rh * 0.32, stroke: '#8e8683', 'stroke-width': 0.9 }));
      } else if (entry.type === 'shower' || entry.type === 'wardrobe') {
        svg.appendChild(el('line', { x1: x, y1: y, x2: x + rw, y2: y + rh, stroke: '#7a7270', 'stroke-width': 0.7 }));
      } else if (entry.type === 'kitchen') {
        svg.appendChild(el('circle', { cx: x + rw * 0.75, cy: y + rh * 0.5, r: 2.2, fill: 'none', stroke: '#bc7183', 'stroke-width': 0.9 }));
      }
    }
    return svg;
  }

  /* ------------------------------------------------------------------------
     Normalized Multi-Part 3D Furniture Builder (returns prism list in metres)
     ------------------------------------------------------------------------ */
  function buildBoxes3D(item, bCx, bCy, pal) {
    const fin = ITEM_FINISHES[item.finish] || ITEM_FINISHES.default;
    const x0 = (item.x - bCx) * 0.001;
    const x1 = (item.x + item.w - bCx) * 0.001;
    const y0 = (bCy - (item.y + item.d)) * 0.001;
    const y1 = (bCy - item.y) * 0.001;
    const h = Math.max(0.02, (item.h || 500) * 0.001);
    const w = x1 - x0, d = y1 - y0;
    const isRug = item.type === 'rug';

    const topCol = fin.tint || (item.accent ? pal.accentTop : pal.woodTop);
    const sideA = fin.side || (item.accent ? pal.accentA : pal.woodA);
    const sideB = fin.side || pal.woodB;

    const box = (bx0, bx1, by0, by1, z0, z1, top, sA, sB, edge = '#1c181a', extra = {}) => ({
      x0: bx0, x1: bx1, y0: by0, y1: by1, z0, z1, top, sideA: sA, sideB: sB, edge, itemId: item.id, ...extra
    });

    if (isRug) {
      return [box(x0, x1, y0, y1, 0, 0.016, fin.tint || '#292225', '#211c1f', '#211c1f', '#6f4250', { isRug: true })];
    }
    if (item.type === 'bed') {
      const m = [];
      // Headboard (north edge y1)
      m.push(box(x0, x1, y1 - 0.08, y1, 0, 0.96, pal.woodTop, pal.woodA, pal.woodB));
      // Base frame
      m.push(box(x0, x1, y0, y1 - 0.08, 0, 0.24, pal.woodB, pal.woodB, pal.woodB));
      // Mattress/duvet
      m.push(box(x0 + 0.03, x1 - 0.03, y0 + 0.03, y1 - 0.1, 0.24, h, pal.linenTop, pal.linenA, '#a89f98'));
      // Wine/accent throw
      m.push(box(x0 + 0.02, x1 - 0.02, y0 + 0.04, y0 + d * 0.34, 0.27, h + 0.03, fin.tint || pal.accentTop, fin.side || pal.accentA, '#6b3545'));
      // Pillows
      if (w > 1.2) {
        const pw = (w - 0.28) / 2;
        m.push(box(x0 + 0.09, x0 + 0.09 + pw, y1 - 0.44, y1 - 0.13, h, h + 0.11, '#f1ece8', pal.linenA, pal.linenA));
        m.push(box(x1 - 0.09 - pw, x1 - 0.09, y1 - 0.44, y1 - 0.13, h, h + 0.11, '#f1ece8', pal.linenA, pal.linenA));
      } else {
        m.push(box(x0 + 0.1, x1 - 0.1, y1 - 0.42, y1 - 0.13, h, h + 0.11, '#f1ece8', pal.linenA, pal.linenA));
      }
      return m;
    }
    if (item.type === 'sofa') {
      const fT = fin.tint || pal.fabricTop, fA = fin.side || pal.fabricA, fB = pal.fabricB;
      return [
        box(x0, x1, y1 - 0.22, y1, 0, h, fT, fA, fB),
        box(x0, x1, y0, y1 - 0.22, 0, 0.42, fT, fA, fB),
        box(x0, x0 + 0.16, y0, y1 - 0.22, 0.42, 0.63, fT, fA, fB),
        box(x1 - 0.16, x1, y0, y1 - 0.22, 0.42, 0.63, fT, fA, fB)
      ];
    }
    if (item.type === 'table' || item.type === 'desk' || item.type === 'table-round') {
      const leg = 0.055;
      return [
        box(x0, x1, y0, y1, h - 0.06, h, topCol, sideA, sideB),
        box(x0 + 0.04, x0 + 0.04 + leg, y0 + 0.04, y0 + 0.04 + leg, 0, h - 0.06, pal.metal, pal.metal, pal.metal),
        box(x1 - 0.04 - leg, x1 - 0.04, y0 + 0.04, y0 + 0.04 + leg, 0, h - 0.06, pal.metal, pal.metal, pal.metal),
        box(x0 + 0.04, x0 + 0.04 + leg, y1 - 0.04 - leg, y1 - 0.04, 0, h - 0.06, pal.metal, pal.metal, pal.metal),
        box(x1 - 0.04 - leg, x1 - 0.04, y1 - 0.04 - leg, y1 - 0.04, 0, h - 0.06, pal.metal, pal.metal, pal.metal)
      ];
    }
    if (item.type === 'chair' || item.type === 'chair-office') {
      const fT = fin.tint || (item.accent ? pal.accentTop : pal.fabricTop);
      const fA = fin.side || (item.accent ? pal.accentA : pal.fabricA);
      return [
        box(x0, x1, y0, y1, 0, Math.min(0.44, h * 0.56), fT, fA, pal.fabricB),
        box(x0, x1, y1 - 0.09, y1, Math.min(0.44, h * 0.56), h, fT, fA, pal.fabricB)
      ];
    }
    if (item.type === 'kitchen') {
      const m = [box(x0, x1, y0, y1, 0, h, pal.ceramicTop, pal.wallA, pal.wallB)];
      if (w >= d) {
        m.push(box(x0 + w * 0.12, x0 + w * 0.34, y0 + d * 0.2, y1 - d * 0.2, h, h + 0.02, '#282426', '#282426', '#282426', '#8d8581'));
        m.push(box(x1 - w * 0.32, x1 - w * 0.08, y0 + d * 0.2, y1 - d * 0.2, h, h + 0.02, '#171517', '#171517', '#171517', '#bc7183'));
      }
      return m;
    }
    if (item.type === 'shower') {
      return [
        box(x0, x1, y0, y1, 0, 0.08, '#2b2629', '#1e1b1d', '#1e1b1d', '#6d6466'),
        box(x0, x0 + 0.03, y0, y1, 0.08, 1.98, 'rgba(238,233,229,0.16)', 'rgba(238,233,229,0.22)', 'rgba(238,233,229,0.22)', 'rgba(238,233,229,0.38)', { isWin: true })
      ];
    }
    if (item.type === 'toilet') {
      return [
        box(x0 + 0.02, x1 - 0.02, y1 - d * 0.42, y1, 0, h, pal.ceramicTop, pal.ceramicA, pal.ceramicA),
        box(x0 + 0.04, x1 - 0.04, y0 + 0.03, y1 - d * 0.38, 0, 0.42, pal.ceramicTop, pal.ceramicA, pal.ceramicA)
      ];
    }
    if (item.type === 'vanity') {
      return [
        box(x0, x1, y0, y1, 0, h, pal.ceramicTop, pal.woodB, '#241f21'),
        box(x0 + w * 0.24, x1 - w * 0.24, y0 + d * 0.24, y1 - d * 0.24, h, h + 0.02, '#2a2628', '#2a2628', '#2a2628', '#908884')
      ];
    }
    if (item.type === 'light-ceiling' || item.type === 'light-pendant' || item.type === 'light-sconce') {
      const isOn = item.lightOn !== false;
      const zTop = item.type === 'light-sconce' ? 1.65 : (item.type === 'light-pendant' ? 2.15 : 2.62);
      const shadeT = isOn ? '#f6dfb8' : '#4a4548';
      const shadeA = isOn ? '#d9b27c' : '#353134';
      const out = [box(x0, x1, y0, y1, zTop - h, zTop, shadeT, shadeA, shadeA, isOn ? '#f2cb91' : '#262225')];
      if (item.type === 'light-pendant') {
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        out.push(box(mx - 0.015, mx + 0.015, my - 0.015, my + 0.015, zTop, 2.68, pal.metal, pal.metal, pal.metal));
      }
      return out;
    }
    if (item.type === 'light-strip') {
      const isOn = item.lightOn !== false;
      return [box(x0, x1, y0, y1, 2.45, 2.51, isOn ? '#f6dfb8' : '#464144', isOn ? '#dfb984' : '#353134', isOn ? '#dfb984' : '#353134', isOn ? '#f5d29c' : '#252124')];
    }
    if (item.type === 'lamp') {
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const isOn = item.lightOn !== false;
      return [
        box(mx - 0.09, mx + 0.09, my - 0.09, my + 0.09, 0, 0.04, pal.metal, pal.metal, pal.metal),
        box(mx - 0.02, mx + 0.02, my - 0.02, my + 0.02, 0.04, h - 0.28, pal.metal, pal.metal, pal.metal),
        box(x0, x1, y0, y1, h - 0.28, h, isOn ? '#f5d8ad' : (fin.tint || pal.linenTop), isOn ? '#d4ac76' : (fin.side || pal.linenA), pal.linenA, isOn ? '#e8bd84' : '#1c181a')
      ];
    }
    if (item.type === 'plant') {
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      return [
        box(mx - w * 0.24, mx + w * 0.24, my - d * 0.24, my + d * 0.24, 0, Math.min(0.42, h * 0.35), '#3c3436', '#2a2426', '#2a2426'),
        box(x0 + w * 0.08, x1 - w * 0.08, y0 + d * 0.08, y1 - d * 0.08, Math.min(0.42, h * 0.35), h, pal.foliage, '#455442', '#394637')
      ];
    }

    if (item.type === 'sofa-l') {
      const fT = fin.tint || pal.fabricTop, fA = fin.side || pal.fabricA, fB = pal.fabricB;
      return [
        box(x0, x1, y1 - 0.22, y1, 0, h, fT, fA, fB),
        box(x0, x1, y1 - d * 0.56, y1 - 0.22, 0, 0.42, fT, fA, fB),
        box(x1 - w * 0.34, x1, y0, y1 - d * 0.56, 0, 0.42, fT, fA, fB),
        box(x0, x0 + 0.16, y1 - d * 0.56, y1 - 0.22, 0.42, 0.63, fT, fA, fB)
      ];
    }
    if (item.type === 'stair') {
      const steps = 10;
      const m = [];
      for (let i = 0; i < steps; i++) {
        const yS0 = y0 + (d * i) / steps;
        const yS1 = y0 + (d * (i + 1)) / steps;
        const zS = (h * (i + 1)) / steps;
        m.push(box(x0, x1, yS0, yS1, Math.max(0, zS - 0.16), zS, topCol, sideA, sideB));
      }
      return m;
    }
    if (item.type === 'wardrobe' || item.type === 'fridge') {
      const cT = item.type === 'fridge' ? '#4a4549' : topCol;
      const cA = item.type === 'fridge' ? '#363235' : sideA;
      const cB = item.type === 'fridge' ? '#292528' : sideB;
      return [
        box(x0, x1, y0, y1, 0, h, cT, cA, cB),
        box(x0 + w * 0.04, x0 + w * 0.49, y0 - 0.015, y0, 0.08, h - 0.06, cT, cA, cB, '#181517'),
        box(x0 + w * 0.51, x1 - w * 0.04, y0 - 0.015, y0, 0.08, h - 0.06, cT, cA, cB, '#181517')
      ];
    }
    if (item.type === 'shelf') {
      const m = [
        box(x0, x0 + 0.04, y0, y1, 0, h, topCol, sideA, sideB),
        box(x1 - 0.04, x1, y0, y1, 0, h, topCol, sideA, sideB)
      ];
      for (let i = 0; i <= 4; i++) {
        const z = 0.06 + ((h - 0.12) * i) / 4;
        m.push(box(x0, x1, y0, y1, z, z + 0.035, topCol, sideA, sideB));
      }
      return m;
    }
    if (item.type === 'tub') {
      return [
        box(x0, x1, y0, y1, 0, h, pal.ceramicTop, pal.ceramicA, '#8d8581'),
        box(x0 + 0.1, x1 - 0.1, y0 + 0.1, y1 - 0.1, h - 0.06, h + 0.01, '#2d282b', '#231f22', '#231f22', '#706866')
      ];
    }
    if (item.type === 'console') {
      return [
        box(x0 + 0.05, x0 + 0.1, y0 + 0.05, y1 - 0.05, 0, 0.16, pal.metal, pal.metal, pal.metal),
        box(x1 - 0.1, x1 - 0.05, y0 + 0.05, y1 - 0.05, 0, 0.16, pal.metal, pal.metal, pal.metal),
        box(x0, x1, y0, y1, 0.16, h, topCol, sideA, sideB)
      ];
    }
    if (item.type === 'island') {
      return [
        box(x0 + 0.06, x1 - 0.06, y0 + 0.14, y1 - 0.04, 0, h - 0.04, sideA, sideB, sideB),
        box(x0, x1, y0, y1, h - 0.04, h, pal.ceramicTop, pal.ceramicA, pal.ceramicA)
      ];
    }
    return [box(x0, x1, y0, y1, 0, h, topCol, sideA, sideB)];
  }

  // Local CC0 1.0 Kenney Furniture Kit .glb mapping (zero hotlinking)
  const GLB_MAP = {
    'bed-double': 'bedDouble.glb',
    'bed-single': 'bedSingle.glb',
    'sofa-3': 'loungeSofa.glb',
    'sofa-2': 'loungeDesignSofa.glb',
    'sofa-l': 'loungeSofaCorner.glb',
    'chair-lounge': 'loungeChair.glb',
    'chair-dining': 'chairCushion.glb',
    'chair-office': 'chairDesk.glb',
    'table-coffee': 'tableCoffee.glb',
    'table-dining': 'table.glb',
    'table-round': 'tableRound.glb',
    'table-desk': 'desk.glb',
    'wardrobe': 'bookcaseClosedWide.glb',
    'bookshelf': 'bookcaseOpen.glb',
    'nightstand': 'cabinetBedDrawer.glb',
    'console': 'cabinetTelevision.glb',
    'kitchen-run': 'kitchenCabinet.glb',
    'kitchen-island': 'kitchenBar.glb',
    'fridge': 'kitchenFridgeLarge.glb',
    'bath-shower': 'shower.glb',
    'bath-tub': 'bathtub.glb',
    'bath-toilet': 'toilet.glb',
    'bath-vanity': 'bathroomSink.glb',
    'light-downlight': 'lampSquareCeiling.glb',
    'light-sconce': 'lampWall.glb',
    'lamp-floor': 'lampRoundFloor.glb',
    'lamp-table': 'lampRoundTable.glb',
    'plant-large': 'pottedPlant.glb',
    'plant-small': 'plantSmall1.glb',
    'rug-rect': 'rugRectangle.glb',
    'ottoman': 'loungeSofaOttoman.glb'
  };
  for (const it of ITEMS) {
    if (GLB_MAP[it.id]) {
      it.modelPath = `../assets/kenney-furniture/${GLB_MAP[it.id]}`;
      it.assetKind = 'cc0-glb';
      it.source = 'Kenney Furniture Kit (CC0 1.0 Public Domain)';
    } else {
      it.modelPath = null;
      it.assetKind = 'procedural-3d';
    }
  }

  window.EXTRUDE_CATALOG = {
    CATEGORIES,
    FINISH_PALETTES,
    ITEM_FINISHES,
    ITEMS,
    getItemById,
    findByTypeAndName,
    drawSymbol2D,
    createThumbnailSVG,
    buildBoxes3D
  };
})();
