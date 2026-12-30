// Grand Front r2: natural portrait continent.
// Blue holds the SOUTH, Red the NORTH, so the map fills a portrait phone.
// 4 theaters run west->east with winding borders; each has 4 regions south->north
// (Blue rear, Blue front, Red front, Red rear) with irregular borders.
// A winding front river crosses the middle with a few crossings; mountain ranges
// with passes separate some theaters. Each theater has its own layout.
(function () {
  const GF = window.GF = window.GF || {};

  GF.WORLD_W = 7600;
  GF.WORLD_H = 11800;

  GF.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  GF.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  GF.lerp = (a, b, t) => a + (b - a) * t;
  GF.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  GF.U = {
    inf:  { name: 'Squad',     icon: '●', cost: 25, hp: 110, speed: 34, range: 150, dps: 1.25, str: 0.5, r: 9,  dots: 6 },
    veh:  { name: 'Tank',      icon: '■', cost: 50, hp: 230, speed: 46, range: 190, dps: 2.3,  str: 1.0, r: 11, dots: 3 },
    arty: { name: 'Artillery', icon: '▲', cost: 60, hp: 95,  speed: 25, range: 340, dps: 2.6,  str: 1.0, r: 10, dots: 3 }
  };

  GF.STYLES = {
    spearhead: { id: 'spearhead', name: 'Spearhead', icon: '⚡', atkRatio: 1.28, defBonus: 1.00, atkBonus: 1.12, ambushBonus: 1.00 },
    defender:  { id: 'defender',  name: 'Defender',  icon: '🛡️', atkRatio: 1.46, defBonus: 1.18, atkBonus: 1.00, ambushBonus: 1.05 },
    ambusher:  { id: 'ambusher',  name: 'Ambusher',  icon: '🌲', atkRatio: 1.34, defBonus: 1.06, atkBonus: 1.04, ambushBonus: 1.25 },
    flanker:   { id: 'flanker',   name: 'Flanker',   icon: '↪️', atkRatio: 1.32, defBonus: 1.02, atkBonus: 1.08, ambushBonus: 1.08 }
  };

  GF.REASONS = {
    edge:     { icon: '💪', label: 'Clear advantage' },
    timed:    { icon: '⏱️', label: 'Timed with reinforcements' },
    pin:      { icon: '📌', label: 'Pinning enemy' },
    feint:    { icon: '🎭', label: 'Feint' },
    offguard: { icon: '⚡', label: 'Catching off guard' },
    preempt:  { icon: '🏃', label: 'Strike before enemy help' },
    seize:    { icon: '⛰️', label: 'Seize key ground' },
    player:   { icon: '🎯', label: 'Your order' }
  };

  GF.LOC_TYPES = {
    base:     { icon: '🏛️', name: 'Base',     inc: 5, def: 1.22, r: 60 },
    town:     { icon: '🏘️', name: 'Town',     inc: 3, def: 1.12, r: 50 },
    crossing: { icon: '🌉', name: 'Crossing', inc: 2, def: 1.26, r: 50 },
    hill:     { icon: '⛰️', name: 'Hill',     inc: 1, def: 1.28, r: 52 },
    woods:    { icon: '🌲', name: 'Woods',    inc: 1, def: 1.20, r: 52 },
    pass:     { icon: '🏔️', name: 'Pass',     inc: 2, def: 1.34, r: 52 }
  };

  GF.THEATER_DEFS = [
    { id: 0, name: 'Westmark',   biome: 'coast',  land: '#6f8a55', land2: '#81995f', forest: '#2f5533', hill: '#7a7660', layout: 'coast road & river mouth' },
    { id: 1, name: 'Highspine',  biome: 'mount',  land: '#7d8478', land2: '#8f9587', forest: '#3a5644', hill: '#6a6a66', layout: 'mountain passes' },
    { id: 2, name: 'Greenwood',  biome: 'woods',  land: '#4f7449', land2: '#5f8656', forest: '#21452b', hill: '#5d6b57', layout: 'deep forest & lakes' },
    { id: 3, name: 'Sunreach',   biome: 'desert', land: '#a98a5b', land2: '#bd9d6b', forest: '#6d7544', hill: '#8c6d48', layout: 'open steppe & mesas' }
  ];

  const REG_NAMES = [
    ['Northcape', 'Gullhaven', 'Tidegate', 'Saltmere'],
    ['Frostpeak', 'Greypass', 'Highpass', 'Stonefoot'],
    ['Deepbough', 'Fernbridge', 'Briarwood', 'Oakvale'],
    ['Sunspire', 'Dustford', 'Redmesa', 'Sunwell']
  ];
  const LOC_WORD = {
    base: ['Citadel', 'Depot', 'Fort'], town: ['Market', 'Mill', 'Haven'], crossing: ['Bridge', 'Ford'],
    hill: ['Heights', 'Crest'], woods: ['Glade', 'Thicket'], pass: ['Gate', 'Saddle']
  };

  // smooth 1D noise
  function noise1(r, n) {
    const v = []; for (let i = 0; i < n; i++) v.push(r() * 2 - 1);
    return t => {
      const x = GF.clamp(t, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i;
      const s = f * f * (3 - 2 * f);
      return GF.lerp(v[i], v[i + 1], s);
    };
  }

  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  GF.pointInPoly = pointInPoly;

  function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l2; t = GF.clamp(t, 0, 1);
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  GF.generateWorld = function (seed) {
    seed = seed || 42;
    const r = GF.rng(seed * 7 + 11);
    const W = GF.WORLD_W, H = GF.WORLD_H;

    // ---------- Coastline: irregular closed blob, portrait ----------
    const coast = [];
    const cn = [];
    for (let k = 0; k < 7; k++) cn.push(noise1(r, 6 + k));
    const N = 140;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const wob = 1 + 0.07 * Math.sin(a * 3 + r() * 0.2) + 0.045 * Math.sin(a * 5 + 1.7) + 0.03 * Math.sin(a * 9 + 0.4) + (r() - 0.5) * 0.02;
      const rx = W * 0.455 * wob, ry = H * 0.465 * wob;
      coast.push([Math.round(W / 2 + Math.cos(a) * rx), Math.round(H / 2 + Math.sin(a) * ry)]);
    }
    const onLand = (x, y, margin) => {
      if (!pointInPoly(x, y, coast)) return false;
      if (!margin) return true;
      for (let i = 0, j = coast.length - 1; i < coast.length; j = i++) {
        if (distToSeg(x, y, coast[j][0], coast[j][1], coast[i][0], coast[i][1]) < margin) return false;
      }
      return true;
    };

    // ---------- Theater borders: 3 winding vertical curves ----------
    const tbN = [noise1(r, 7), noise1(r, 7), noise1(r, 7)];
    const tbBase = [W * 0.27, W * 0.5, W * 0.735];
    function theaterBorderX(k, y) {
      const t = y / H;
      return tbBase[k] + tbN[k](t) * 330 + Math.sin(t * 11 + k * 2) * 90;
    }
    // ---------- Region row borders: 3 winding horizontal curves (front in middle) ----------
    const rbN = [noise1(r, 8), noise1(r, 9), noise1(r, 8)];
    const rbBase = [H * 0.335, H * 0.5, H * 0.665];
    function rowBorderY(k, x) {
      const t = x / W;
      return rbBase[k] + rbN[k](t) * 300 + Math.sin(t * 9 + k * 1.3) * 110;
    }

    function theaterAt(x, y) {
      let t = 0;
      for (let k = 0; k < 3; k++) if (x > theaterBorderX(k, y)) t = k + 1;
      return t;
    }
    function rowAt(x, y) {
      let k = 0;
      for (let j = 0; j < 3; j++) if (y > rowBorderY(j, x)) k = j + 1;
      return k; // 0 south (blue rear) .. 3 north (red rear)
    }

    // ---------- Front river: winding west->east, slightly north of the front border ----------
    const rivN = noise1(r, 11);
    const frontRiver = [];
    for (let i = 0; i <= 60; i++) {
      const x = (i / 60) * W;
      const y = rowBorderY(1, x) - 230 + rivN(i / 60) * 170 + Math.sin(i * 0.7) * 60;
      frontRiver.push({ x: Math.round(x), y: Math.round(y) });
    }
    function riverYAt(riv, x) {
      const pts = riv.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        if (x >= pts[i].x && x <= pts[i + 1].x) {
          const f = (x - pts[i].x) / Math.max(1, pts[i + 1].x - pts[i].x);
          return GF.lerp(pts[i].y, pts[i + 1].y, f);
        }
      }
      return pts[pts.length - 1].y;
    }
    const rivers = [{ name: 'Frontwater', width: 70, pts: frontRiver }];
    // A north-south tributary in Greenwood (theater 2) and a coastal river in Westmark
    const tribN = noise1(r, 7);
    const trib = [];
    for (let i = 0; i <= 30; i++) {
      const y = H * 0.5 + (i / 30) * H * 0.5;
      const x = (theaterBorderX(1, y) + theaterBorderX(2, y)) / 2 + 250 + tribN(i / 30) * 260;
      trib.push({ x: Math.round(x), y: Math.round(y) });
    }
    rivers.push({ name: 'Greenrun', width: 42, pts: trib });
    const coastRiv = [];
    for (let i = 0; i <= 24; i++) {
      const y = (i / 24) * H * 0.5;
      const x = theaterBorderX(0, y) * 0.45 + rivN(i / 24) * 200;
      coastRiv.push({ x: Math.round(x), y: Math.round(y) });
    }
    rivers.push({ name: 'Northbrook', width: 40, pts: coastRiv });

    // ---------- Mountains: ranges along theater borders 0|1 and 1|2 with passes ----------
    const mountains = [];
    const passes = [];
    for (const k of [0, 1]) {
      for (let i = 0; i <= 26; i++) {
        const y = H * 0.08 + (i / 26) * H * 0.84;
        const x = theaterBorderX(k, y) + (k === 0 ? -40 : 40);
        // leave gaps for passes near the front and in the rear
        const gap = Math.abs(y - rowBorderY(1, x)) < 520 || Math.abs(y - rowBorderY(0, x)) < 330 || Math.abs(y - rowBorderY(2, x)) < 330;
        if (gap) { if (Math.abs(y - rowBorderY(1, x)) < 120) passes.push({ x, y, k }); continue; }
        mountains.push({ x: x + (r() - 0.5) * 120, y, r: 150 + r() * 110, h: 0.6 + r() * 0.4 });
      }
    }
    // extra peaks in Highspine interior
    for (let i = 0; i < 10; i++) {
      const y = H * 0.12 + r() * H * 0.76;
      const x0 = theaterBorderX(0, y), x1 = theaterBorderX(1, y);
      const x = x0 + (x1 - x0) * (0.3 + r() * 0.4);
      if (Math.abs(y - rowBorderY(1, x)) < 600) continue;
      mountains.push({ x, y, r: 120 + r() * 90, h: 0.5 + r() * 0.5 });
    }

    // ---------- Regions & theaters ----------
    const theaters = [], regions = [], locs = [];
    let locId = 0;
    for (let ti = 0; ti < 4; ti++) {
      theaters.push({ id: ti, name: GF.THEATER_DEFS[ti].name, colors: GF.THEATER_DEFS[ti], regions: [] });
    }
    // region id = ti*4 + row (row 0 south)
    for (let ti = 0; ti < 4; ti++) {
      for (let row = 0; row < 4; row++) {
        const id = ti * 4 + row;
        regions.push({
          id, theater: ti, row, name: REG_NAMES[ti][row],
          owner: row >= 2 ? 0 : 1, locs: [], adj: [], poly: null, cx: 0, cy: 0
        });
        theaters[ti].regions.push(id);
      }
    }
    function regionAt(x, y) { return theaterAt(x, y) * 4 + rowAt(x, y); }

    // Region polygons by sampling borders
    for (const reg of regions) {
      const ti = reg.theater, row = reg.row;
      const pts = [];
      const S = 14;
      // bottom edge (south) left->right
      const xs = [];
      for (let i = 0; i <= S; i++) xs.push(i / S);
      const xAt = (f, y) => {
        const xl = ti === 0 ? -200 : theaterBorderX(ti - 1, y);
        const xr = ti === 3 ? W + 200 : theaterBorderX(ti, y);
        return GF.lerp(xl, xr, f);
      };
      const yBot = (x) => row === 0 ? H + 200 : rowBorderY(row - 1, x);
      const yTop = (x) => row === 3 ? -200 : rowBorderY(row, x);
      for (const f of xs) { const yGuess = H * (1 - (row + 0.5) / 4); const x = xAt(f, yGuess); pts.push([x, yBot(x)]); }
      for (const f of xs.slice().reverse()) { const yGuess = H * (1 - (row + 0.5) / 4); const x = xAt(f, yGuess); pts.push([x, yTop(x)]); }
      reg.poly = pts.map(p => [Math.round(p[0]), Math.round(p[1])]);
      let sx = 0, sy = 0, cnt = 0;
      // centroid via sampling inside polygon & land
      for (let i = 0; i < 400; i++) {
        const x = r() * W, y = r() * H;
        if (regionAt(x, y) === reg.id && onLand(x, y, 120)) { sx += x; sy += y; cnt++; }
      }
      reg.cx = cnt ? sx / cnt : W / 2; reg.cy = cnt ? sy / cnt : H / 2;
    }

    // region adjacency
    for (const reg of regions) {
      const ti = reg.theater, row = reg.row;
      if (ti < 3) reg.adj.push((ti + 1) * 4 + row);
      if (ti > 0) reg.adj.push((ti - 1) * 4 + row);
      if (row < 3) reg.adj.push(ti * 4 + row + 1);
      if (row > 0) reg.adj.push(ti * 4 + row - 1);
    }

    // ---------- Key locations ----------
    const groves = [], hills = [];
    function placeIn(reg, fx, fy, type, nameIdx) {
      // fx across theater 0..1 (west->east), fy across row 0..1 (south->north)
      let best = null;
      for (let tries = 0; tries < 60; tries++) {
        const jx = (r() - 0.5) * 0.12 * tries / 10, jy = (r() - 0.5) * 0.12 * tries / 10;
        const fxx = GF.clamp(fx + jx, 0.12, 0.88), fyy = GF.clamp(fy + jy, 0.14, 0.86);
        // estimate y from row borders at theater center x
        const txc = (ti_x(reg.theater, reg.cy));
        let y = Y(reg, fyy, txc);
        let x = xInTheater(reg.theater, fxx, y);
        y = Y(reg, fyy, x);
        x = xInTheater(reg.theater, fxx, y);
        if (regionAt(x, y) !== reg.id || !onLand(x, y, 260)) continue;
        if (locs.some(l => GF.dist(l.x, l.y, x, y) < 520)) continue;
        best = [x, y]; break;
      }
      if (!best) {
        // fallback: spiral from centroid
        for (let k = 0; k < 200 && !best; k++) {
          const a = k * 0.9, rr = 60 * k / 3;
          const x = reg.cx + Math.cos(a) * rr, y = reg.cy + Math.sin(a) * rr;
          if (regionAt(x, y) === reg.id && onLand(x, y, 200) && !locs.some(l => GF.dist(l.x, l.y, x, y) < 460)) best = [x, y];
        }
      }
      if (!best) best = [reg.cx, reg.cy];
      const words = LOC_WORD[type];
      const loc = {
        id: locId++, region: reg.id, theater: reg.theater, type,
        name: reg.name + ' ' + words[(nameIdx || 0) % words.length],
        x: Math.round(best[0]), y: Math.round(best[1]),
        owner: reg.owner, fort: type === 'base' ? 1 : 0, cap: reg.owner === 0 ? 100 : -100, adj: []
      };
      locs.push(loc); reg.locs.push(loc.id);
      return loc;
    }
    function ti_x(ti, y) {
      const xl = ti === 0 ? W * 0.06 : theaterBorderX(ti - 1, y);
      const xr = ti === 3 ? W * 0.94 : theaterBorderX(ti, y);
      return (xl + xr) / 2;
    }
    function xInTheater(ti, f, y) {
      const xl = ti === 0 ? W * 0.05 : theaterBorderX(ti - 1, y);
      const xr = ti === 3 ? W * 0.95 : theaterBorderX(ti, y);
      return GF.lerp(xl, xr, f);
    }
    function Y(reg, f, x) {
      const row = reg.row;
      const yb = row === 0 ? H * 0.07 : rowBorderY(row - 1, x);
      const yt = row === 3 ? H * 0.93 : rowBorderY(row, x);
      return GF.lerp(yb, yt, f);
    }

    // Per-theater layouts. Each spec: [fx, fy, type]
    const LAYOUTS = [
      // Westmark: coastal road, towns near the shore, river mouth crossing
      { rear: [[0.42, 0.35, 'base'], [0.25, 0.7, 'town'], [0.7, 0.62, 'hill'], [0.55, 0.18, 'woods']],
        front: [[0.5, 0.8, 'crossing'], [0.24, 0.4, 'town'], [0.74, 0.36, 'hill'], [0.5, 0.25, 'woods']] },
      // Highspine: mountain passes
      { rear: [[0.5, 0.35, 'base'], [0.28, 0.68, 'town'], [0.74, 0.6, 'hill'], [0.5, 0.8, 'pass']],
        front: [[0.5, 0.78, 'pass'], [0.3, 0.42, 'crossing'], [0.72, 0.45, 'hill'], [0.5, 0.2, 'town']] },
      // Greenwood: deep forest
      { rear: [[0.5, 0.3, 'base'], [0.26, 0.66, 'woods'], [0.74, 0.64, 'woods'], [0.5, 0.78, 'town']],
        front: [[0.46, 0.8, 'crossing'], [0.22, 0.36, 'woods'], [0.76, 0.4, 'woods'], [0.5, 0.3, 'hill']] },
      // Sunreach: open steppe & mesas
      { rear: [[0.52, 0.32, 'base'], [0.3, 0.7, 'town'], [0.72, 0.66, 'hill'], [0.5, 0.12, 'town']],
        front: [[0.52, 0.82, 'crossing'], [0.26, 0.42, 'hill'], [0.76, 0.38, 'town'], [0.5, 0.2, 'hill']] }
    ];

    for (let ti = 0; ti < 4; ti++) {
      const L = LAYOUTS[ti];
      for (let row = 0; row < 4; row++) {
        const reg = regions[ti * 4 + row];
        const rear = row === 0 || row === 3;
        const specs = rear ? L.rear : L.front;
        const mirror = row < 2; // north side mirrored so both sides start alike
        specs.forEach((sp, k) => {
          let fy = sp[1];
          if (mirror) fy = 1 - fy;
          let type = sp[2];
          // snap crossings onto the front river
          const loc = placeIn(reg, sp[0], fy, type, k);
          if (type === 'crossing') {
            const ry = riverYAt(rivers[0], loc.x);
            const ny = ry + (row >= 2 ? 150 : -150);
            if (regionAt(loc.x, ny) === reg.id && onLand(loc.x, ny, 200)) loc.y = Math.round(ny);
          }
        });
      }
    }

    // terrain features
    for (const loc of locs) {
      if (loc.type === 'hill') hills.push({ x: loc.x, y: loc.y, r: 230, theater: loc.theater });
      if (loc.type === 'woods') groves.push({ x: loc.x, y: loc.y, r: 250, theater: loc.theater });
    }
    for (let ti = 0; ti < 4; ti++) {
      const td = GF.THEATER_DEFS[ti];
      const ng = td.biome === 'woods' ? 26 : td.biome === 'desert' ? 6 : 14;
      for (let g = 0; g < ng; g++) {
        const x = r() * W, y = r() * H;
        if (theaterAt(x, y) !== ti || !onLand(x, y, 200)) continue;
        if (locs.some(l => l.type !== 'woods' && GF.dist(l.x, l.y, x, y) < 260)) continue;
        groves.push({ x: Math.round(x), y: Math.round(y), r: Math.round(130 + r() * 150), theater: ti });
      }
      const nh = td.biome === 'mount' ? 10 : td.biome === 'desert' ? 12 : 7;
      for (let h = 0; h < nh; h++) {
        const x = r() * W, y = r() * H;
        if (theaterAt(x, y) !== ti || !onLand(x, y, 200)) continue;
        hills.push({ x: Math.round(x), y: Math.round(y), r: Math.round(150 + r() * 140), theater: ti });
      }
    }

    // ---------- Roads ----------
    const roads = [];
    const roadSet = new Set();
    function link(a, b, major) {
      if (a === b) return;
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (roadSet.has(key)) return;
      roadSet.add(key);
      locs[a].adj.push(b); locs[b].adj.push(a);
      roads.push({ a, b, major: !!major });
    }
    for (const reg of regions) {
      const L = reg.locs;
      // connect each to its nearest two in the region
      for (const a of L) {
        const others = L.filter(b => b !== a).sort((p, q) => GF.dist(locs[a].x, locs[a].y, locs[p].x, locs[p].y) - GF.dist(locs[a].x, locs[a].y, locs[q].x, locs[q].y));
        for (let k = 0; k < Math.min(2, others.length); k++) link(a, others[k], k === 0);
      }
    }
    for (const reg of regions) {
      for (const bid of reg.adj) {
        if (bid < reg.id) continue;
        const other = regions[bid];
        const acrossFront = (reg.row < 2) !== (other.row < 2) && reg.theater === other.theater;
        const pairs = [];
        for (const la of reg.locs) for (const lb of other.locs) pairs.push({ a: la, b: lb, d: GF.dist(locs[la].x, locs[la].y, locs[lb].x, locs[lb].y) });
        pairs.sort((p, q) => p.d - q.d);
        if (acrossFront) {
          // only roads through crossings/passes cross the front: pick pair with a crossing or pass if possible
          let pick = pairs.find(p => ['crossing', 'pass'].includes(locs[p.a].type) || ['crossing', 'pass'].includes(locs[p.b].type)) || pairs[0];
          link(pick.a, pick.b, true);
          if (pairs[1] && pairs[1].d < pick.d * 1.25) link(pairs[1].a, pairs[1].b, false);
        } else {
          link(pairs[0].a, pairs[0].b, true);
          if (pairs[1]) link(pairs[1].a, pairs[1].b, false);
        }
      }
    }
    // ensure connectivity: connect any unreachable loc to nearest reachable
    function reachable() {
      const seen = new Set([0]), q = [0];
      while (q.length) { const a = q.shift(); for (const b of locs[a].adj) if (!seen.has(b)) { seen.add(b); q.push(b); } }
      return seen;
    }
    for (let guard = 0; guard < 20; guard++) {
      const seen = reachable();
      if (seen.size === locs.length) break;
      let best = null;
      for (const l of locs) if (!seen.has(l.id)) for (const s of seen) {
        const d = GF.dist(l.x, l.y, locs[s].x, locs[s].y);
        if (!best || d < best.d) best = { a: l.id, b: s, d };
      }
      if (best) link(best.a, best.b, false);
    }

    function terrainAt(x, y) {
      let inWoods = false, onHill = false;
      for (const g of groves) { const dx = x - g.x, dy = y - g.y; if (dx * dx + dy * dy <= g.r * g.r) { inWoods = true; break; } }
      for (const h of hills) { const dx = x - h.x, dy = y - h.y; if (dx * dx + dy * dy <= h.r * h.r) { onHill = true; break; } }
      return { inWoods, onHill };
    }

    const pathCache = new Map();
    function locPath(fromId, toId) {
      if (fromId === toId) return [fromId];
      const ck = fromId * 1000 + toId;
      if (pathCache.has(ck)) return pathCache.get(ck).slice();
      const n = locs.length;
      const d = new Float64Array(n).fill(1e12), prev = new Int32Array(n).fill(-1), used = new Uint8Array(n);
      d[fromId] = 0;
      for (let step = 0; step < n; step++) {
        let u = -1, best = 1e12;
        for (let i = 0; i < n; i++) if (!used[i] && d[i] < best) { best = d[i]; u = i; }
        if (u < 0 || u === toId) break;
        used[u] = 1;
        for (const v of locs[u].adj) {
          const nd = best + GF.dist(locs[u].x, locs[u].y, locs[v].x, locs[v].y);
          if (nd < d[v]) { d[v] = nd; prev[v] = u; }
        }
      }
      let path;
      if (prev[toId] < 0) path = [fromId, toId];
      else { path = []; for (let c = toId; c >= 0; c = prev[c]) path.push(c); path.reverse(); }
      pathCache.set(ck, path);
      return path.slice();
    }

    return {
      seed, W, H, coast, theaters, regions, locs, roads, rivers, groves, hills, mountains, passes,
      theaterBorderX, rowBorderY, theaterAt, rowAt, regionAt, onLand,
      terrainAt, locPath
    };
  };
})();
