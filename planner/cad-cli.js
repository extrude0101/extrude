/* ==========================================================================
   EXTRUDE — AutoCAD-Style Command Line, Natural-Language Translator,
   Macros, Custom Aliases & Stable Plugin API (window.EXTRUDE_API)
   Supports: WALL, ROOM, DOOR, WINDOW, MOVE, COPY, OFFSET, ROTATE, MIRROR,
   ARRAY, TRIM, EXTEND, FILLET, CENTER, DELETE, DIST, FIT, UNDO, REDO,
   LAYER, HIDE, ISOLATE, MACRO, HELP + NL -> previewable command translation.
   ========================================================================== */
(function (root) {
  'use strict';

  const DEFAULT_ALIASES = {
    L: 'WALL', W: 'WALL', LINE: 'WALL',
    RM: 'ROOM', REC: 'ROOM',
    DR: 'DOOR', D: 'DOOR',
    WIN: 'WINDOW',
    M: 'MOVE',
    CO: 'COPY', CP: 'COPY',
    O: 'OFFSET',
    RO: 'ROTATE',
    MI: 'MIRROR',
    AR: 'ARRAY',
    TR: 'TRIM',
    EX: 'EXTEND',
    F: 'FILLET',
    C: 'CENTER',
    DI: 'DIST', MEASURE: 'DIST',
    E: 'DELETE', DEL: 'DELETE', ERASE: 'DELETE',
    Z: 'FIT', ZOOM: 'FIT',
    U: 'UNDO',
    RE: 'REDO',
    LA: 'LAYER',
    HI: 'HIDE',
    ISO: 'ISOLATE',
    H: 'HELP', '?': 'HELP'
  };

  const RECIPES = [
    { id: 'dim-ext', label: 'Dim exterior walls', cmd: 'DIMS ON', desc: 'Turn on linked exterior wall dimensions' },
    { id: 'center-win', label: 'Center window/door', cmd: 'CENTER', desc: 'Center selected opening along its host wall' },
    { id: 'chairs-6', label: '6 chairs around table', cmd: 'ARRAY_CHAIRS 6', desc: 'Place 6 dining chairs evenly around selected table' },
    { id: 'label-rooms', label: 'Label rooms w/ area', cmd: 'SYNC_ROOMS', desc: 'Extract rooms from walls with exact m² area' },
    { id: 'option-b', label: 'Option B (+15% width)', cmd: 'OPTION_B', desc: 'Save current snapshot and create a wider option' }
  ];

  // Parse natural-language prompt -> previewable CAD command string!
  function translateNaturalLanguage(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const low = text.toLowerCase();

    // "add a 900 mm door in the north wall, 600 mm from the corner"
    let m = low.match(/(?:add|place|put).{0,16}?(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*(door|window).{0,24}?(north|south|east|west)(?:.{0,24}?(\d+(?:\.\d+)?)\s*(mm|cm|m)?)?/);
    if (m) {
      const unitToMm = (val, u) => Math.round(Number(val) * (u === 'm' ? 1000 : u === 'cm' ? 10 : 1));
      const wMm = unitToMm(m[1], m[2] || 'mm');
      const kind = m[3].toUpperCase();
      const wall = m[4];
      const offMm = m[5] ? ` ${unitToMm(m[5], m[6] || 'mm')}` : '';
      return {
        isNatural: true,
        input: text,
        cmd: `${kind} ${wMm} ${wall}${offMm}`,
        summary: `Attach ${wMm} mm ${m[3]} on ${wall} wall${m[5] ? `, ${offMm.trim()} mm from start` : ' (centered)'}`
      };
    }

    // "make room 4.2 m wide" / "resize width to 5200 mm"
    m = low.match(/(?:make|set|resize).{0,18}?(\d+(?:\.\d+)?)\s*(mm|cm|m|ft)?\s*(wide|width|deep|depth)/);
    if (m) {
      const factor = m[2] === 'm' ? 1000 : m[2] === 'cm' ? 10 : m[2] === 'ft' ? 304.8 : 1;
      const val = Math.round(Number(m[1]) * factor);
      const axis = /wide|width/.test(m[3]) ? 'WIDTH' : 'DEPTH';
      return {
        isNatural: true,
        input: text,
        cmd: `RESIZE ${axis} ${val}`,
        summary: `Parametrically resize plan ${axis.toLowerCase()} to ${val} mm (preserves openings & furniture)`
      };
    }

    // "place 6 chairs evenly around this table"
    m = low.match(/(\d+)\s*chairs?.{0,20}?table/);
    if (m) {
      return {
        isNatural: true,
        input: text,
        cmd: `ARRAY_CHAIRS ${Math.max(2, Math.min(12, Number(m[1])))}`,
        summary: `Array ${m[1]} dining chairs evenly around the selected table`
      };
    }

    // "center this window/door on the wall"
    if (/center.{0,20}(window|door|opening)/.test(low)) {
      return { isNatural: true, input: text, cmd: 'CENTER', summary: 'Center the selected opening along its host wall' };
    }

    // "dimension all exterior walls"
    if (/dimension.{0,20}wall/.test(low)) {
      return { isNatural: true, input: text, cmd: 'DIMS ON', summary: 'Show live linked exterior wall dimensions' };
    }

    // "label each room with its area"
    if (/label.{0,20}room/.test(low)) {
      return { isNatural: true, input: text, cmd: 'SYNC_ROOMS', summary: 'Sync room boundaries & exact m² area tags from wall topology' };
    }

    // "create a second option with a larger kitchen"
    if (/second option|option b|larger/.test(low)) {
      return { isNatural: true, input: text, cmd: 'OPTION_B', summary: 'Save snapshot "Option A" and widen plan by +15% as Option B' };
    }

    // "draw a 4200 wall at 90"
    m = low.match(/draw.{0,12}?(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*wall.{0,16}?(\d+(?:\.\d+)?)\s*(?:deg|°)?/);
    if (m) {
      const factor = m[2] === 'm' ? 1000 : m[2] === 'cm' ? 10 : 1;
      const len = Math.round(Number(m[1]) * factor);
      return { isNatural: true, input: text, cmd: `WALL ${len} < ${m[3]}`, summary: `Draw ${len} mm wall at ${m[3]}°` };
    }

    return null;
  }

  function resolveCommand(raw, customAliases = {}) {
    const clean = String(raw || '').trim();
    if (!clean) return { cmd: '', args: [], raw: '' };
    const tokens = clean.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
    const head = tokens[0].toUpperCase();
    const map = { ...DEFAULT_ALIASES, ...customAliases };
    const cmd = map[head] || head;
    return { cmd, args: tokens.slice(1).map((t) => t.replace(/^"|"$/g, '')), raw: clean };
  }

  function createCommandHost(adapter) {
    const customCommands = new Map();
    const actionLog = [];
    const history = [];
    let macros = {};
    let aliases = {};
    try {
      const rawA = typeof localStorage !== 'undefined' ? localStorage.getItem('extrude.aliases.v1') : null;
      if (rawA) aliases = JSON.parse(rawA);
      const rawM = typeof localStorage !== 'undefined' ? localStorage.getItem('extrude.macros.v1') : null;
      if (rawM) macros = JSON.parse(rawM);
    } catch { /* ignore */ }

    const saveAliases = () => { try { localStorage.setItem('extrude.aliases.v1', JSON.stringify(aliases)); } catch {} };
    const saveMacros = () => { try { localStorage.setItem('extrude.macros.v1', JSON.stringify(macros)); } catch {} };

    function runSingle(rawLine) {
      const { cmd, args, raw } = resolveCommand(rawLine, aliases);
      if (!cmd) return { ok: false, msg: 'Empty command' };

      // Check plugin/custom registered commands first
      if (customCommands.has(cmd)) {
        const res = customCommands.get(cmd)(args, adapter);
        actionLog.push({ raw, ts: Date.now(), ok: true });
        return res || { ok: true, msg: `Ran custom command ${cmd}` };
      }

      // Check saved macro name
      if (cmd === 'RUN' && args[0] && macros[args[0].toLowerCase()]) {
        return execChain(macros[args[0].toLowerCase()]);
      }
      if (macros[cmd.toLowerCase()]) {
        return execChain(macros[cmd.toLowerCase()]);
      }

      const res = adapter.execute(cmd, args, raw);
      if (res && res.ok) actionLog.push({ raw, ts: Date.now(), ok: true });
      return res;
    }

    function execChain(line) {
      const trimmed = String(line || '').trim();
      if (!trimmed) return { ok: false, msg: 'Type a command (try HELP or WALL 3200 < 0)' };
      history.push(trimmed);
      if (history.length > 60) history.shift();

      // Macro definition: MACRO name cmd1; cmd2; ...
      const macroMatch = trimmed.match(/^MACRO\s+([a-zA-Z0-9_-]+)\s+(.+)$/i);
      if (macroMatch) {
        const name = macroMatch[1].toLowerCase();
        macros[name] = macroMatch[2].trim();
        saveMacros();
        return { ok: true, msg: `Saved macro "${name}" — run with: RUN ${name}` };
      }

      // Chained commands separated by ";"
      const parts = trimmed.split(';').map((s) => s.trim()).filter(Boolean);
      const msgs = [];
      let allOk = true;
      for (const p of parts) {
        const r = runSingle(p);
        if (!r || !r.ok) allOk = false;
        if (r && r.msg) msgs.push(r.msg);
      }
      return { ok: allOk, msg: msgs.join(' · ') };
    }

    return {
      exec: execChain,
      translateNaturalLanguage,
      registerCommand(name, fn) { customCommands.set(String(name).toUpperCase(), fn); },
      getHistory: () => [...history],
      getLog: () => [...actionLog],
      getAliases: () => ({ ...DEFAULT_ALIASES, ...aliases }),
      setAlias(alias, target) {
        const k = String(alias || '').trim().toUpperCase();
        const v = String(target || '').trim().toUpperCase();
        if (!k || !v) return false;
        aliases[k] = v; saveAliases(); return true;
      },
      getMacros: () => ({ ...macros }),
      deleteMacro(name) { delete macros[name.toLowerCase()]; saveMacros(); },
      RECIPES,
      DEFAULT_ALIASES
    };
  }

  const api = { DEFAULT_ALIASES, RECIPES, translateNaturalLanguage, resolveCommand, createCommandHost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EXTRUDE_CLI = api;
})(typeof window !== 'undefined' ? window : globalThis);
