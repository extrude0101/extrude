/* ==========================================================================
   EXTRUDE — Visual CAD Workspace Bridge (No Command Line)
   Powers: CAD Layers, Parametric Resize & Constraints, Option Revisions,
   Reusable Block Library, Pre-Export Audit, Schedules CSV, DXF Import,
   and View-Only Share Links (#view=...).
   ========================================================================== */
(() => {
  'use strict';

  const CON = window.EXTRUDE_CONSTRAINTS;
  const BLOCKS_KEY = 'extrude.blocks.v1';

  function loadBlocks() {
    try { return JSON.parse(localStorage.getItem(BLOCKS_KEY) || '[]'); } catch { return []; }
  }
  function saveBlocks(list) {
    try { localStorage.setItem(BLOCKS_KEY, JSON.stringify(list)); } catch {}
  }

  window.EXTRUDE_INIT_CAD_WORKSPACE = function initCadWorkspace(api) {
    if (!CON || !api) return;

    const layerListEl = document.querySelector('[data-cad-layer-list]');
    const paramW = document.querySelector('[data-param-w]');
    const paramD = document.querySelector('[data-param-d]');
    const constraintStatus = document.querySelector('[data-constraint-status]');
    const revListEl = document.querySelector('[data-cad-rev-list]');
    const blockListEl = document.querySelector('[data-cad-block-list]');
    const preExportMsg = document.querySelector('[data-pre-export-msg]');

    const uid = (p = 'cad') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const notify = (msg) => api.commit ? null : msg;

    function renderLayers() {
      if (!layerListEl) return;
      const layers = CON.ensureLayers(api.getPlan());
      layerListEl.innerHTML = '';
      layers.forEach((l) => {
        const li = document.createElement('li'); li.className = 'cad-layer-row';
        li.innerHTML = `<div class="cad-layer-meta"><span class="cad-layer-swatch" style="background:${l.color}"></span><span><strong>${l.id}</strong> ${l.name}</span></div>`;
        const btns = document.createElement('div'); btns.className = 'cad-layer-btns';
        const vis = document.createElement('button'); vis.type = 'button'; vis.className = `cad-mini-btn${l.visible ? ' is-on' : ''}`;
        vis.textContent = l.visible ? 'On' : 'Off';
        vis.addEventListener('click', () => { l.visible = !l.visible; renderLayers(); });
        const lck = document.createElement('button'); lck.type = 'button'; lck.className = `cad-mini-btn${l.locked ? ' is-on' : ''}`;
        lck.textContent = l.locked ? 'Lock' : 'Free';
        lck.addEventListener('click', () => { l.locked = !l.locked; renderLayers(); });
        btns.append(vis, lck); li.appendChild(btns); layerListEl.appendChild(li);
      });
    }

    function renderConstraintStatus() {
      if (!constraintStatus) return;
      const res = CON.analyzeConstraints(api.getPlan());
      if (!res.conflicts.length) {
        constraintStatus.textContent = res.active.length ? `${res.active.length} active constraint(s) · 0 conflicts.` : 'No constraint conflicts.';
        constraintStatus.style.color = '';
      } else {
        constraintStatus.textContent = `${res.conflicts.length} conflict(s): ${res.conflicts[0].title}`;
        constraintStatus.style.color = '#ff9ca3';
      }
      const b = api.getBounds();
      if (paramW && !paramW.matches(':focus')) paramW.placeholder = String(Math.round(b.w));
      if (paramD && !paramD.matches(':focus')) paramD.placeholder = String(Math.round(b.h));
    }

    function saveRevisionSnapshot(label) {
      const plan = api.getPlan();
      if (!Array.isArray(plan.revisions)) plan.revisions = [];
      const snap = JSON.parse(JSON.stringify({ walls: plan.walls, openings: plan.openings, items: plan.items, rooms: plan.rooms }));
      const b = api.getBounds();
      plan.revisions.unshift({
        id: uid('rev'), label: label || `Option ${plan.revisions.length + 1}`,
        ts: Date.now(), areaSqm: +((b.w * b.h) / 1e6).toFixed(1),
        items: plan.items.length, snap
      });
      plan.revisions = plan.revisions.slice(0, 6);
    }

    function renderRevisions() {
      if (!revListEl) return;
      const revs = api.getPlan().revisions || [];
      revListEl.innerHTML = '';
      revs.forEach((r) => {
        const li = document.createElement('li'); li.className = 'cad-rev-row';
        li.innerHTML = `<span><strong>${r.label}</strong> · ${r.areaSqm}m² · ${r.items}i</span>`;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'cad-mini-btn'; b.textContent = 'Restore';
        b.addEventListener('click', () => {
          const p = api.getPlan();
          p.walls = JSON.parse(JSON.stringify(r.snap.walls));
          p.openings = JSON.parse(JSON.stringify(r.snap.openings));
          p.items = JSON.parse(JSON.stringify(r.snap.items));
          p.rooms = JSON.parse(JSON.stringify(r.snap.rooms));
          api.commit(`Restored ${r.label}`);
        });
        li.appendChild(b); revListEl.appendChild(li);
      });
    }

    function renderBlocks() {
      if (!blockListEl) return;
      const blocks = loadBlocks();
      blockListEl.innerHTML = '';
      blocks.forEach((bl, idx) => {
        const li = document.createElement('li'); li.className = 'cad-rev-row';
        li.innerHTML = `<span>Block: <strong>${bl.name}</strong> (${bl.items.length})</span>`;
        const acts = document.createElement('div'); acts.className = 'cad-layer-btns';
        const ins = document.createElement('button'); ins.type = 'button'; ins.className = 'cad-mini-btn is-on'; ins.textContent = 'Insert';
        ins.addEventListener('click', () => {
          const p = api.getPlan();
          const b = api.getBounds();
          bl.items.forEach((it) => p.items.push({ ...JSON.parse(JSON.stringify(it)), id: uid('i'), x: Math.round(b.cx - it.w * 0.5), y: Math.round(b.cy - it.d * 0.5) }));
          api.commit(`Inserted block "${bl.name}"`);
        });
        const del = document.createElement('button'); del.type = 'button'; del.className = 'cad-mini-btn'; del.textContent = '×';
        del.addEventListener('click', () => { blocks.splice(idx, 1); saveBlocks(blocks); renderBlocks(); });
        acts.append(ins, del); li.appendChild(acts); blockListEl.appendChild(li);
      });
    }

    // Parametric UI Buttons
    document.querySelector('[data-action="param-resize"]')?.addEventListener('click', () => {
      const w = Number(paramW?.value) || null;
      const d = Number(paramD?.value) || null;
      if (!w && !d) return;
      const r = CON.resizePlanDimension(api.getPlan(), w, d);
      if (!r.ok) {
        if (constraintStatus) { constraintStatus.textContent = r.reason; constraintStatus.style.color = '#ff9ca3'; }
        return;
      }
      api.commit(`Parametric resize → ${r.widthMm}×${r.depthMm} mm`);
      api.fitView();
      renderConstraintStatus();
    });

    document.querySelector('[data-action="relax-constraints"]')?.addEventListener('click', () => {
      const n = CON.relaxConstraints(api.getPlan());
      api.commit(n ? `Relaxed ${n} constraint(s)` : 'No locked constraints to relax');
      renderConstraintStatus();
    });

    document.querySelector('[data-action="save-revision"]')?.addEventListener('click', () => {
      const revs = api.getPlan().revisions || [];
      saveRevisionSnapshot(`Option ${String.fromCharCode(65 + revs.length)}`);
      renderRevisions();
      api.commit('Saved revision snapshot');
    });

    document.querySelector('[data-action="save-block"]')?.addEventListener('click', () => {
      const items = api.getSelection().filter((s) => s.kind === 'item').map((s) => api.getPlan().items.find((i) => i.id === s.id)).filter(Boolean);
      if (!items.length) return;
      const list = loadBlocks();
      list.unshift({ name: items[0].name || `Block ${list.length + 1}`, items: JSON.parse(JSON.stringify(items)) });
      saveBlocks(list.slice(0, 12));
      renderBlocks();
      notify();
    });

    document.querySelector('[data-action="pre-export-check"]')?.addEventListener('click', () => {
      const res = CON.runPreExportCheck(api.getPlan(), api.getTopo());
      if (preExportMsg) {
        preExportMsg.hidden = false;
        preExportMsg.style.color = res.issues.some((i) => i.level === 'error') ? '#ff9ca3' : (res.issues.length ? '#f2cf94' : '#a3d1a7');
        preExportMsg.textContent = res.issues.length
          ? res.issues.map((i) => `• ${i.msg}`).join('  ')
          : 'Audit clean: no missing names, disconnected walls, or constraint conflicts.';
      }
    });

    document.querySelector('[data-action="export-csv"]')?.addEventListener('click', () => {
      const csv = CON.schedulesToCSV(api.getPlan(), api.getTopo());
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `${(api.getPlan().title || 'extrude').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-schedules.csv`;
      a.href = url; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // DXF Plan Import
    const dxfInput = document.querySelector('[data-dxf-file-input]');
    document.querySelector('[data-action="import-dxf"]')?.addEventListener('click', () => dxfInput && dxfInput.click());
    dxfInput && dxfInput.addEventListener('change', () => {
      const file = dxfInput.files && dxfInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = CON.importDXF(String(reader.result || ''));
        if (!res.ok) return;
        const p = api.getPlan();
        p.walls = res.walls;
        p.openings = [];
        api.commit(`Imported ${res.count} wall(s) from DXF`);
        api.fitView();
      };
      reader.readAsText(file);
      dxfInput.value = '';
    });

    // View-Only Client Share Link (#view=<base64>)
    document.querySelector('[data-action="copy-share-link"]')?.addEventListener('click', async () => {
      try {
        const p = api.getPlan();
        const slim = { title: p.title, ceilingHeight: p.ceilingHeight, walls: p.walls, openings: p.openings, items: p.items, rooms: p.rooms };
        const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(slim))));
        const url = `${window.location.origin}${window.location.pathname}#view=${b64}`;
        if (navigator.clipboard) await navigator.clipboard.writeText(url);
      } catch { /* ignore if too large */ }
    });

    if (window.location.hash && window.location.hash.startsWith('#view=')) {
      try {
        const decoded = JSON.parse(decodeURIComponent(escape(atob(window.location.hash.slice(6)))));
        if (decoded && Array.isArray(decoded.walls)) {
          const p = api.getPlan();
          p.title = `${decoded.title || 'Shared plan'} (view-only)`;
          p.walls = decoded.walls;
          p.openings = decoded.openings || [];
          p.items = decoded.items || [];
          p.rooms = decoded.rooms || [];
          if (decoded.ceilingHeight) p.ceilingHeight = decoded.ceilingHeight;
          api.commit('Opened shared view-only plan');
          api.fitView();
        }
      } catch { /* ignore invalid share hash */ }
    }

    api.onRefresh = () => {
      renderLayers();
      renderConstraintStatus();
      renderRevisions();
    };
    renderLayers();
    renderConstraintStatus();
    renderRevisions();
    renderBlocks();
  };
})();
