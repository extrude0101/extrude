/* ==========================================================================
   EXTRUDE — Phase 3 CAD / BIM / CFD Export Suite (Zero External Dependencies)
   1. Watertight ASCII STL (walls with real window/door cutouts + rotated 3D furniture)
   2. Complete Runnable OpenFOAM Case ZIP (blockMeshDict + snappyHexMeshDict +
      0/U,p,k,epsilon + constant/transport,turbulence + triSurface STL + Allrun)
   3. IFC4 BIM STEP Export (IFCWALL, IFCDOOR, IFCWINDOW, IFCSPACE, IFCFURNISHINGELEMENT)
   ========================================================================== */
(function (root) {
  'use strict';

  const FLAT_SKIP = new Set(['rug', 'lamp', 'light-ceiling', 'light-pendant', 'light-sconce', 'light-strip']);

  /* ------------------------------------------------------------------------
     CRC32 & Pure-JS Stored ZIP Builder (works offline in browser & Node)
     ------------------------------------------------------------------------ */
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function strToBytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    return Uint8Array.from(Buffer.from(str, 'utf8'));
  }

  function buildZip(files) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    const pushU16 = (arr, v) => arr.push(v & 0xff, (v >>> 8) & 0xff);
    const pushU32 = (arr, v) => arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);

    for (const f of files) {
      const nameBytes = strToBytes(f.name);
      const dataBytes = typeof f.content === 'string' ? strToBytes(f.content) : f.content;
      const crc = crc32(dataBytes);

      const lh = [];
      pushU32(lh, 0x04034b50); // Local file header signature
      pushU16(lh, 20); pushU16(lh, 0); pushU16(lh, 0); // ver, flags, method=store
      pushU16(lh, 0); pushU16(lh, 0); // mod time/date
      pushU32(lh, crc); pushU32(lh, dataBytes.length); pushU32(lh, dataBytes.length);
      pushU16(lh, nameBytes.length); pushU16(lh, 0);
      locals.push(new Uint8Array(lh), nameBytes, dataBytes);

      const ch = [];
      pushU32(ch, 0x02014b50); // Central directory signature
      pushU16(ch, 20); pushU16(ch, 20); pushU16(ch, 0); pushU16(ch, 0);
      pushU16(ch, 0); pushU16(ch, 0);
      pushU32(ch, crc); pushU32(ch, dataBytes.length); pushU32(ch, dataBytes.length);
      pushU16(ch, nameBytes.length); pushU16(ch, 0); pushU16(ch, 0);
      pushU16(ch, 0); pushU16(ch, 0); pushU32(ch, 0);
      pushU32(ch, offset);
      centrals.push(new Uint8Array(ch), nameBytes);

      offset += lh.length + nameBytes.length + dataBytes.length;
    }

    let cdSize = 0;
    for (const c of centrals) cdSize += c.length;

    const eocd = [];
    pushU32(eocd, 0x06054b50);
    pushU16(eocd, 0); pushU16(eocd, 0);
    pushU16(eocd, files.length); pushU16(eocd, files.length);
    pushU32(eocd, cdSize); pushU32(eocd, offset);
    pushU16(eocd, 0);

    const totalLen = offset + cdSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const a of locals) { out.set(a, pos); pos += a.length; }
    for (const a of centrals) { out.set(a, pos); pos += a.length; }
    out.set(new Uint8Array(eocd), pos);
    return out;
  }

  /* ------------------------------------------------------------------------
     1. Watertight ASCII STL Generator (Walls w/ Openings + 3D House Objects)
     ------------------------------------------------------------------------ */
  function facet(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const fmt = (v) => v.toFixed(4);
    return `  facet normal ${fmt(nx)} ${fmt(ny)} ${fmt(nz)}\n    outer loop\n      vertex ${fmt(a[0])} ${fmt(a[1])} ${fmt(a[2])}\n      vertex ${fmt(b[0])} ${fmt(b[1])} ${fmt(b[2])}\n      vertex ${fmt(c[0])} ${fmt(c[1])} ${fmt(c[2])}\n    endloop\n  endfacet\n`;
  }

  function addOrientedBox(buf, cx, cy, z0, z1, len, thick, rad) {
    const ca = Math.cos(rad), sa = Math.sin(rad);
    const hl = len * 0.5, ht = thick * 0.5;
    const pt = (lx, ly, z) => [cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, z];
    const p0 = pt(-hl, -ht, z0), p1 = pt(hl, -ht, z0), p2 = pt(hl, ht, z0), p3 = pt(-hl, ht, z0);
    const p4 = pt(-hl, -ht, z1), p5 = pt(hl, -ht, z1), p6 = pt(hl, ht, z1), p7 = pt(-hl, ht, z1);
    buf.push(
      facet(p0, p2, p1), facet(p0, p3, p2), // bottom
      facet(p4, p5, p6), facet(p4, p6, p7), // top
      facet(p0, p1, p5), facet(p0, p5, p4), // front
      facet(p1, p2, p6), facet(p1, p6, p5), // right
      facet(p2, p3, p7), facet(p2, p7, p6), // back
      facet(p3, p0, p4), facet(p3, p4, p7)  // left
    );
  }

  function buildRoomSTL(plan, bounds) {
    const buf = ['solid extrude_room_and_furniture\n'];
    const chM = (plan.ceilingHeight || 2700) * 0.001;
    const ox = bounds.minX * 0.001, oy = bounds.minY * 0.001;
    let wallSolids = 0, itemSolids = 0;

    // 1. Walls split cleanly around door/window opening cutouts (sill + header)
    for (const w of plan.walls || []) {
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const lenMm = Math.hypot(dx, dy);
      if (lenMm < 50) continue;
      const ang = Math.atan2(dy, dx);
      const tM = (w.t || 160) * 0.001;
      const ops = (plan.openings || []).filter((o) => o.wallId === w.id).sort((a, b) => a.tPos - b.tPos);

      const segPt = (t) => [
        (w.x1 + dx * t) * 0.001 - ox,
        (bounds.maxY - (w.y1 + dy * t)) * 0.001 // Y-up architectural coords
      ];
      let cursor = 0;
      for (const op of ops) {
        const halfT = (op.width * 0.5) / lenMm;
        const t0 = Math.max(cursor, op.tPos - halfT);
        const t1 = Math.min(1, op.tPos + halfT);
        if (t0 > cursor + 0.01) {
          const [cx, cy] = segPt((cursor + t0) * 0.5);
          addOrientedBox(buf, cx, cy, 0, chM, (t0 - cursor) * lenMm * 0.001, tM, -ang);
          wallSolids++;
        }
        const [ocx, ocy] = segPt((t0 + t1) * 0.5);
        const opLenM = (t1 - t0) * lenMm * 0.001;
        const sillM = (op.sill || 0) * 0.001;
        const headM = Math.min(chM, ((op.sill || 0) + (op.height || 2060)) * 0.001);
        if (sillM > 0.05) { addOrientedBox(buf, ocx, ocy, 0, sillM, opLenM, tM, -ang); wallSolids++; }
        if (headM < chM - 0.05) { addOrientedBox(buf, ocx, ocy, headM, chM, opLenM, tM, -ang); wallSolids++; }
        cursor = Math.max(cursor, t1);
      }
      if (cursor < 0.99) {
        const [cx, cy] = segPt((cursor + 1) * 0.5);
        addOrientedBox(buf, cx, cy, 0, chM, (1 - cursor) * lenMm * 0.001, tM, -ang);
        wallSolids++;
      }
    }

    // 2. Real 3D house objects / furniture (with rotation + tabletop gap!)
    for (const it of plan.items || []) {
      if (it.hidden || FLAT_SKIP.has(it.type)) continue;
      const cxM = (it.x + it.w * 0.5) * 0.001 - ox;
      const cyM = (bounds.maxY - (it.y + it.d * 0.5)) * 0.001;
      const wM = it.w * 0.001, dM = it.d * 0.001, hM = (it.h || 500) * 0.001;
      const rad = -((it.rot || 0) * Math.PI) / 180;
      const isTable = /table|desk|console/i.test(`${it.type || ''} ${it.name || ''}`);
      if (isTable && hM > 0.45) {
        // Tabletop slab + 4 corner legs so OpenFOAM meshes realistic under-table airflow!
        addOrientedBox(buf, cxM, cyM, hM - 0.045, hM, wM, dM, rad);
        const legOffX = Math.max(0.05, wM * 0.42), legOffY = Math.max(0.05, dM * 0.42);
        const ca = Math.cos(rad), sa = Math.sin(rad);
        for (const [lx, ly] of [[-legOffX, -legOffY], [legOffX, -legOffY], [legOffX, legOffY], [-legOffX, legOffY]]) {
          addOrientedBox(buf, cxM + lx * ca - ly * sa, cyM + lx * sa + ly * ca, 0, hM - 0.045, 0.055, 0.055, rad);
        }
        itemSolids++;
      } else {
        addOrientedBox(buf, cxM, cyM, 0, hM, wM, dM, rad);
        itemSolids++;
      }
    }

    buf.push('endsolid extrude_room_and_furniture\n');
    return { stl: buf.join(''), wallSolids, itemSolids };
  }

  /* ------------------------------------------------------------------------
     2. Complete Runnable OpenFOAM Case ZIP (simpleFoam + snappyHexMesh)
     ------------------------------------------------------------------------ */
  function buildOpenFOAMZip(plan, bounds, uInMs = 1.5, windDeg = 0) {
    const padM = 0.4;
    const lx = (bounds.w * 0.001 + padM * 2).toFixed(3);
    const ly = (bounds.h * 0.001 + padM * 2).toFixed(3);
    const lz = ((plan.ceilingHeight || 2700) * 0.001).toFixed(3);
    const rad = (windDeg * Math.PI) / 180;
    const vx = (-Math.sin(rad) * uInMs).toFixed(3);
    const vy = (Math.cos(rad) * uInMs).toFixed(3);
    const nx = Math.max(24, Math.round((bounds.w * 0.001 + padM * 2) * 6));
    const ny = Math.max(18, Math.round((bounds.h * 0.001 + padM * 2) * 6));
    const nz = Math.max(12, Math.round(((plan.ceilingHeight || 2700) * 0.001) * 6));
    const { stl, wallSolids, itemSolids } = buildRoomSTL(plan, bounds);
    const turbK = (1.5 * Math.pow(Math.max(0.2, uInMs) * 0.05, 2)).toFixed(6);
    const turbEps = (Math.pow(0.09, 0.75) * Math.pow(Number(turbK), 1.5) / 0.15).toFixed(6);
    const hdr = (cls, obj) => `FoamFile\n{\n    version     2.0;\n    format      ascii;\n    class       ${cls};\n    object      ${obj};\n}\n`;

    const files = [
      {
        name: 'constant/triSurface/room_and_furniture.stl',
        content: stl
      },
      {
        name: 'system/blockMeshDict',
        content: `${hdr('dictionary', 'blockMeshDict')}
scale 1;
vertices (
    (-${padM} -${padM} 0) (${(bounds.w * 0.001 + padM).toFixed(3)} -${padM} 0) (${(bounds.w * 0.001 + padM).toFixed(3)} ${(bounds.h * 0.001 + padM).toFixed(3)} 0) (-${padM} ${(bounds.h * 0.001 + padM).toFixed(3)} 0)
    (-${padM} -${padM} ${lz}) (${(bounds.w * 0.001 + padM).toFixed(3)} -${padM} ${lz}) (${(bounds.w * 0.001 + padM).toFixed(3)} ${(bounds.h * 0.001 + padM).toFixed(3)} ${lz}) (-${padM} ${(bounds.h * 0.001 + padM).toFixed(3)} ${lz})
);
blocks ( hex (0 1 2 3 4 5 6 7) (${nx} ${ny} ${nz}) simpleGrading (1 1 1) );
boundary (
    inlet  { type patch; faces ((0 1 5 4) (3 0 4 7)); }
    outlet { type patch; faces ((1 2 6 5) (2 3 7 6)); }
    floorCeiling { type wall; faces ((0 3 2 1) (4 5 6 7)); }
);\n`
      },
      {
        name: 'system/snappyHexMeshDict',
        content: `${hdr('dictionary', 'snappyHexMeshDict')}
castellatedMesh true;
snap true;
addLayers false;
geometry {
    room_and_furniture.stl { type triSurfaceMesh; name roomAndFurniture; }
}
castellatedMeshControls {
    maxLocalCells 200000;
    maxGlobalCells 1000000;
    minRefinementCells 10;
    nCellsBetweenLevels 2;
    features ();
    refinementSurfaces { roomAndFurniture { level (1 2); } }
    resolveFeatureAngle 30;
    refinementRegions {}
    locationInMesh (${(bounds.w * 0.0005).toFixed(3)} ${(bounds.h * 0.0005).toFixed(3)} ${((plan.ceilingHeight || 2700) * 0.0005).toFixed(3)});
    allowFreeStandingZoneFaces true;
}
snapControls { nSmoothPatch 3; tolerance 2.0; nSolveIter 30; nRelaxIter 5; }
addLayersControls { relativeSizes true; layers {} expansionRatio 1.2; finalLayerThickness 0.3; minThickness 0.1; nGrow 0; featureAngle 60; nRelaxIter 3; nSmoothSurfaceNormals 1; nSmoothNormals 3; nSmoothThickness 10; maxFaceThicknessRatio 0.5; maxThicknessToMedialRatio 0.3; minMedianAxisAngle 90; nBufferCellsNoExtrude 0; nLayerIter 50; }
meshQualityControls { maxNonOrtho 65; maxBoundarySkewness 20; maxInternalSkewness 4; maxConcave 80; minVol 1e-13; minTetQuality 1e-30; minArea -1; minTwist 0.02; minDeterminant 0.001; minFaceWeight 0.02; minVolRatio 0.01; minTriangleTwist -1; nSmoothScale 4; errorReduction 0.75; }
mergeTolerance 1e-6;\n`
      },
      {
        name: 'system/controlDict',
        content: `${hdr('dictionary', 'controlDict')}
application simpleFoam;
startFrom startTime;
startTime 0;
stopAt endTime;
endTime 500;
deltaT 1;
writeControl timeStep;
writeInterval 100;
writeFormat ascii;
writePrecision 6;\n`
      },
      {
        name: 'system/fvSchemes',
        content: `${hdr('dictionary', 'fvSchemes')}
ddtSchemes { default steadyState; }
gradSchemes { default Gauss linear; }
divSchemes {
    default none;
    div(phi,U) bounded Gauss linearUpwind grad(U);
    div(phi,k) bounded Gauss upwind;
    div(phi,epsilon) bounded Gauss upwind;
    div((nuEff*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }\n`
      },
      {
        name: 'system/fvSolution',
        content: `${hdr('dictionary', 'fvSolution')}
solvers {
    p { solver GAMG; tolerance 1e-6; relTol 0.1; smoother GaussSeidel; }
    "(U|k|epsilon)" { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-5; relTol 0.1; }
}
SIMPLE {
    nNonOrthogonalCorrectors 1;
    consistent yes;
    residualControl { p 1e-4; U 1e-4; "(k|epsilon)" 1e-4; }
}
relaxationFactors { equations { U 0.7; k 0.7; epsilon 0.7; } }\n`
      },
      {
        name: 'constant/transportProperties',
        content: `${hdr('dictionary', 'transportProperties')}
transportModel Newtonian;
nu [0 2 -1 0 0 0 0] 1.5e-05;\n`
      },
      {
        name: 'constant/turbulenceProperties',
        content: `${hdr('dictionary', 'turbulenceProperties')}
simulationType RAS;
RAS { RASModel kEpsilon; turbulence on; printCoeffs on; }\n`
      },
      {
        name: '0/U',
        content: `${hdr('volVectorField', 'U')}
dimensions [0 1 -1 0 0 0 0];
internalField uniform (${vx} ${vy} 0);
boundaryField {
    inlet  { type fixedValue; value uniform (${vx} ${vy} 0); }
    outlet { type pressureInletOutletVelocity; value uniform (0 0 0); }
    floorCeiling { type noSlip; }
    roomAndFurniture { type noSlip; }
}\n`
      },
      {
        name: '0/p',
        content: `${hdr('volScalarField', 'p')}
dimensions [0 2 -2 0 0 0 0];
internalField uniform 0;
boundaryField {
    inlet  { type zeroGradient; }
    outlet { type fixedValue; value uniform 0; }
    floorCeiling { type zeroGradient; }
    roomAndFurniture { type zeroGradient; }
}\n`
      },
      {
        name: '0/k',
        content: `${hdr('volScalarField', 'k')}
dimensions [0 2 -2 0 0 0 0];
internalField uniform ${turbK};
boundaryField {
    inlet  { type fixedValue; value uniform ${turbK}; }
    outlet { type zeroGradient; }
    floorCeiling { type kqRWallFunction; value uniform ${turbK}; }
    roomAndFurniture { type kqRWallFunction; value uniform ${turbK}; }
}\n`
      },
      {
        name: '0/epsilon',
        content: `${hdr('volScalarField', 'epsilon')}
dimensions [0 2 -3 0 0 0 0];
internalField uniform ${turbEps};
boundaryField {
    inlet  { type fixedValue; value uniform ${turbEps}; }
    outlet { type zeroGradient; }
    floorCeiling { type epsilonWallFunction; value uniform ${turbEps}; }
    roomAndFurniture { type epsilonWallFunction; value uniform ${turbEps}; }
}\n`
      },
      {
        name: 'Allrun',
        content: `#!/bin/sh\nset -e\nblockMesh\nsnappyHexMesh -overwrite\nsimpleFoam\n`
      },
      {
        name: 'README.txt',
        content: `EXTRUDE OpenFOAM Case (${plan.title || 'Untitled'})\nDomain: ${lx} m x ${ly} m x ${lz} m | Wind: ${windDeg} deg @ ${uInMs} m/s\nIncluded STL geometry: ${wallSolids} wall/header/sill solids + ${itemSolids} interior house objects (tables include under-table leg clearance).\n\nRun with OpenFOAM (WSL / Linux / Docker):\n  chmod +x Allrun && ./Allrun\nThen open in ParaView: paraFoam\n`
      }
    ];

    return { zipBytes: buildZip(files), fileCount: files.length, wallSolids, itemSolids };
  }

  /* ------------------------------------------------------------------------
     3. IFC4 BIM STEP Exporter (Walls, Doors, Windows, Spaces, House Objects)
     ------------------------------------------------------------------------ */
  function buildIFC4(plan, topo = null, struct = null) {
    let eid = 1;
    const lines = [];
    const add = (expr) => { const id = eid++; lines.push(`#${id}=${expr};`); return `#${id}`; };
    const esc = (s) => String(s || 'Item').replace(/'/g, "''");
    const guid = (seed) => {
      const h = (String(seed) + '0000000000000000000000').replace(/[^A-Za-z0-9]/g, 'X').slice(0, 22);
      return h.padEnd(22, '0');
    };

    const ts = new Date().toISOString().slice(0, 19);
    const chM = (plan.ceilingHeight || 2700) * 0.001;

    const pt0 = add('IFCCARTESIANPOINT((0.,0.,0.))');
    const dirZ = add('IFCDIRECTION((0.,0.,1.))');
    const dirX = add('IFCDIRECTION((1.,0.,0.))');
    const wcs = add(`IFCAXIS2PLACEMENT3D(${pt0},${dirZ},${dirX})`);
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,${wcs},$)`);
    const uLen = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    const uArea = add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)');
    const uVol = add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)');
    const units = add(`IFCUNITASSIGNMENT((${uLen},${uArea},${uVol}))`);
    const proj = add(`IFCPROJECT('${guid('proj' + plan.id)}',$,'${esc(plan.title || 'EXTRUDE Plan')}',$,$,$,$,(${ctx}),${units})`);
    const sitePlace = add(`IFCLOCALPLACEMENT($,${wcs})`);
    const site = add(`IFCSITE('${guid('site')}',$,'Site',$,$,${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
    const bldgPlace = add(`IFCLOCALPLACEMENT(${sitePlace},${wcs})`);
    const bldg = add(`IFCBUILDING('${guid('bldg')}',$,'Building',$,$,${bldgPlace},$,$,.ELEMENT.,$,$,$)`);
    const stryPlace = add(`IFCLOCALPLACEMENT(${bldgPlace},${wcs})`);
    const stry = add(`IFCBUILDINGSTOREY('${guid('storey')}',$,'Level 0',$,$,${stryPlace},$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${guid('agg1')}',$,$,$,${proj},(${site}))`);
    add(`IFCRELAGGREGATES('${guid('agg2')}',$,$,$,${site},(${bldg}))`);
    add(`IFCRELAGGREGATES('${guid('agg3')}',$,$,$,${bldg},(${stry}))`);

    const contained = [];
    const makeBoxProduct = (ifcClass, tagId, name, cxM, cyM, z0M, lenM, widM, htM, rad = 0) => {
      const pPt = add(`IFCCARTESIANPOINT((${cxM.toFixed(4)},${cyM.toFixed(4)},${z0M.toFixed(4)}))`);
      const pDir = add(`IFCDIRECTION((${Math.cos(rad).toFixed(5)},${Math.sin(rad).toFixed(5)},0.))`);
      const pAx = add(`IFCAXIS2PLACEMENT3D(${pPt},${dirZ},${pDir})`);
      const pl = add(`IFCLOCALPLACEMENT(${stryPlace},${pAx})`);
      const zero2d = add('IFCCARTESIANPOINT((0.,0.))');
      const ax2d = add(`IFCAXIS2PLACEMENT2D(${zero2d},$)`);
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ax2d},${lenM.toFixed(4)},${widM.toFixed(4)})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(${prof},${wcs},${dirZ},${htM.toFixed(4)})`);
      const rep = add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solid}))`);
      const pds = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
      const ent = add(`${ifcClass}('${guid(tagId)}',$,'${esc(name)}',$,$,${pl},${pds},$)`);
      contained.push(ent);
      return ent;
    };

    // Walls
    for (const w of plan.walls || []) {
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const lenM = Math.hypot(dx, dy) * 0.001;
      if (lenM < 0.05) continue;
      makeBoxProduct('IFCWALL', w.id, w.isExterior ? 'Exterior Wall' : 'Interior Wall', (w.x1 + dx * 0.5) * 0.001, -(w.y1 + dy * 0.5) * 0.001, 0, lenM, (w.t || 160) * 0.001, chM, -Math.atan2(dy, dx));
    }
    // Doors & Windows
    for (const op of plan.openings || []) {
      const w = (plan.walls || []).find((x) => x.id === op.wallId);
      if (!w) continue;
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const cxM = (w.x1 + dx * op.tPos) * 0.001;
      const cyM = -(w.y1 + dy * op.tPos) * 0.001;
      const sillM = (op.sill || 0) * 0.001;
      const cls = op.type === 'window' ? 'IFCWINDOW' : 'IFCDOOR';
      makeBoxProduct(cls, op.id, op.type === 'window' ? 'Window' : 'Door', cxM, cyM, sillM, (op.width || 900) * 0.001, ((w.t || 160) + 20) * 0.001, (op.height || 2060) * 0.001, -Math.atan2(dy, dx));
    }
    // House Objects / Furniture
    for (const it of plan.items || []) {
      if (it.hidden || FLAT_SKIP.has(it.type)) continue;
      makeBoxProduct('IFCFURNISHINGELEMENT', it.id, it.name || it.type, (it.x + it.w * 0.5) * 0.001, -(it.y + it.d * 0.5) * 0.001, 0, it.w * 0.001, it.d * 0.001, (it.h || 500) * 0.001, -((it.rot || 0) * Math.PI) / 180);
    }
    // Structural Framing Entities (IFCCOLUMN, IFCBEAM, IFCFOOTING)
    if (struct && Array.isArray(struct.columns)) {
      for (const c of struct.columns) {
        makeBoxProduct('IFCCOLUMN', c.id, c.mark || 'Column', c.x * 0.001, -c.y * 0.001, 0, c.bMm * 0.001, c.dMm * 0.001, chM, 0);
      }
      for (const bm of struct.beams || []) {
        const dx = bm.x2 - bm.x1, dy = bm.y2 - bm.y1;
        const lenM = Math.hypot(dx, dy) * 0.001;
        if (lenM < 0.05) continue;
        makeBoxProduct('IFCBEAM', bm.id, bm.mark || 'Beam', (bm.x1 + dx * 0.5) * 0.001, -(bm.y1 + dy * 0.5) * 0.001, Math.max(0, chM - bm.dMm * 0.001), lenM, bm.bMm * 0.001, bm.dMm * 0.001, -Math.atan2(dy, dx));
      }
      for (const f of struct.footings || []) {
        makeBoxProduct('IFCFOOTING', f.id, f.mark || 'Footing', f.x * 0.001, -f.y * 0.001, -0.45, f.sideMm * 0.001, f.sideMm * 0.001, 0.45, 0);
      }
    }
    // Spaces (auto-rooms or saved rooms)
    const rms = (topo && topo.rooms && topo.rooms.length) ? topo.rooms : (plan.rooms || []);
    const spaces = [];
    rms.forEach((rm, idx) => {
      const name = rm.name || `Space ${idx + 1}`;
      const sp = add(`IFCSPACE('${guid('sp' + idx)}',$,'${esc(name)}',$,$,${stryPlace},$,$,.ELEMENT.,.INTERNAL.,$)`);
      spaces.push(sp);
    });
    if (spaces.length) add(`IFCRELAGGREGATES('${guid('aggsp')}',$,$,$,${stry},(${spaces.join(',')}))`);
    if (contained.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid('cnt')}',$,$,$,(${contained.join(',')}),${stry})`);

    return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('${esc(plan.title || 'extrude')}.ifc','${ts}',('EXTRUDE'),('EXTRUDE'),'EXTRUDE CAD/BIM','EXTRUDE','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  }

  const api = { buildRoomSTL, buildOpenFOAMZip, buildIFC4 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EXTRUDE_CAD_EXPORT = api;
})(typeof window !== 'undefined' ? window : globalThis);
