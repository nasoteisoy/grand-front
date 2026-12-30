// Grand Front: Huge Continent Generator (12000 x 8000)
// 4 Theaters stacked North->South, 4 Regions each West (Blue) -> East (Red) = 16 Regions, 64 Key Locations.
(function () {
  const GF = window.GF = window.GF || {};

  GF.WORLD_W = 12000;
  GF.WORLD_H = 8000;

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

  // Same ground units as Orbit Command, tuned for slower, readable land battles
  GF.U = {
    inf:  { name: 'Squad',     icon: '●', cost: 25, hp: 110, speed: 34, range: 155, dps: 1.35, str: 0.5, r: 9,  shape: 'inf'  },
    veh:  { name: 'Tank',      icon: '■', cost: 50, hp: 220, speed: 46, range: 190, dps: 2.35, str: 1.0, r: 11, shape: 'veh'  },
    arty: { name: 'Artillery', icon: '▲', cost: 60, hp: 95,  speed: 25, range: 330, dps: 2.55, str: 1.0, r: 10, shape: 'arty', vsFort: 1.7 }
  };

  // Tactical Styles (all competent, no bad officers)
  GF.STYLES = {
    spearhead: { id: 'spearhead', name: 'Spearhead', icon: '⚡', desc: 'Masses tanks & artillery for decisive pushes', atkRatio: 1.30, defBonus: 1.00, atkBonus: 1.12, ambushBonus: 1.00 },
    defender:  { id: 'defender',  name: 'Defender',  icon: '🛡️', desc: 'Fortifies hills & bridges, holds firm',         atkRatio: 1.48, defBonus: 1.18, atkBonus: 1.00, ambushBonus: 1.05 },
    ambusher:  { id: 'ambusher',  name: 'Ambusher',  icon: '🌲', desc: 'Uses forests & cover for sudden strikes',       atkRatio: 1.36, defBonus: 1.06, atkBonus: 1.04, ambushBonus: 1.24 },
    flanker:   { id: 'flanker',   name: 'Flanker',   icon: '↪️', desc: 'Pins front & swings around open roads',         atkRatio: 1.34, defBonus: 1.02, atkBonus: 1.08, ambushBonus: 1.08 }
  };

  // 6 Competent Attack Exceptions (shown as small icon on plan arrow)
  GF.REASONS = {
    edge:      { icon: '💪', label: 'Clear advantage' },
    timed:     { icon: '⏱️', label: 'Timed with reinforcements' },
    pin:       { icon: '📌', label: 'Pinning enemy' },
    feint:     { icon: '🎭', label: 'Feint' },
    offguard:  { icon: '⚡', label: 'Catching off guard' },
    preempt:   { icon: '🏃', label: 'Strike before enemy help' },
    seize:     { icon: '⛰️', label: 'Seize key ground' },
    player:    { icon: '🎯', label: 'Your order' }
  };

  // Key Location Types
  GF.LOC_TYPES = {
    base:     { icon: '🏛️', name: 'Base',     inc: 5, def: 1.22, r: 62 },
    town:     { icon: '🏘️', name: 'Town',     inc: 3, def: 1.12, r: 52 },
    crossing: { icon: '🌉', name: 'Crossing', inc: 2, def: 1.26, r: 50 },
    hill:     { icon: '⛰️', name: 'Hill',     inc: 1, def: 1.28, r: 54 },
    woods:    { icon: '🌲', name: 'Woods',    inc: 1, def: 1.20, r: 54 }
  };

  GF.THEATER_DEFS = [
    { id: 0, name: 'North Ridge',      biome: 'frost',  land: '#7f939a', land2: '#95a8af', accent: '#c4d5dc', forest: '#3d5e58', hill: '#66757d' },
    { id: 1, name: 'Central Plains',   biome: 'plains', land: '#638050', land2: '#75945e', accent: '#9bb274', forest: '#2d5432', hill: '#7d7a64' },
    { id: 2, name: 'Whispering Woods', biome: 'woods',  land: '#4b6e49', land2: '#5c8258', accent: '#7fa16d', forest: '#21452b', hill: '#5d6b57' },
    { id: 3, name: 'Sunbelt',          biome: 'desert', land: '#a98a5b', land2: '#bd9d6b', accent: '#d6ba88', forest: '#6d7544', hill: '#8c6d48' }
  ];

  const REG_NAMES = [
    ['Frostholm', 'Glacier Pass', 'Cragwatch', 'Whitepeak'],
    ['Westmarch', 'Heartland', 'Ironford', 'Eastgate'],
    ['Mossvale', 'Briarwood', 'Fernbridge', 'Deepbough'],
    ['Oasisfall', 'Redmesa', 'Dustford', 'Sunspire']
  ];

  const LOC_NAMES = {
    base: ['Citadel', 'Depot', 'Fort', 'Command'],
    town: ['Milltown', 'Crossway', 'Haven', 'Market', 'Vard'],
    crossing: ['Bridge', 'Ford', 'Span', 'Lock'],
    hill: ['Heights', 'Crest', 'Overlook', 'Spur'],
    woods: ['Glade', 'Thicket', 'Hollow', 'Pines']
  };

  GF.generateWorld = function (seed) {
    const r = GF.rng(seed || 42);
    const W = GF.WORLD_W, H = GF.WORLD_H;
    const padX = 550, padY = 420;
    const usableW = W - padX * 2;
    const usableH = H - padY * 2;
    const thH = usableH / 4;
    const regW = usableW / 4;

    // Two winding North-South rivers separating west-front/center and center/east-front
    // Main river runs right down the middle (x ~ 6000), secondary rivers near x ~ 3350 and x ~ 8650
    function makeRiver(baseX, amp, freq, phase) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const y = (i / 40) * H;
        const x = baseX + Math.sin(i * freq + phase) * amp + Math.cos(i * freq * 0.55) * (amp * 0.45);
        pts.push({ x: Math.round(x), y: Math.round(y) });
      }
      return pts;
    }
    const rivers = [
      { name: 'Westbrook', width: 34, pts: makeRiver(padX + regW * 1.0, 140, 0.32, 0.4) },
      { name: 'Grand River', width: 54, pts: makeRiver(W * 0.5, 190, 0.28, 1.3) },
      { name: 'Eastbrook', width: 34, pts: makeRiver(padX + regW * 3.0, 140, 0.32, 2.2) }
    ];

    function riverXAt(riv, y) {
      const t = GF.clamp(y / H, 0, 1) * (riv.pts.length - 1);
      const i = Math.min(riv.pts.length - 2, Math.floor(t));
      const f = t - i;
      return GF.lerp(riv.pts[i].x, riv.pts[i + 1].x, f);
    }

    const theaters = [];
    const regions = [];
    const locs = [];
    const roads = [];
    const groves = [];
    const hills = [];

    let regId = 0, locId = 0;

    for (let ti = 0; ti < 4; ti++) {
      const td = GF.THEATER_DEFS[ti];
      const y0 = padY + ti * thH;
      const y1 = y0 + thH;
      const theater = {
        id: ti,
        name: td.name,
        biome: td.biome,
        colors: td,
        x0: padX, x1: W - padX, y0, y1,
        cx: W * 0.5, cy: (y0 + y1) * 0.5,
        regions: []
      };
      theaters.push(theater);

      for (let ri = 0; ri < 4; ri++) {
        const x0 = padX + ri * regW;
        const x1 = x0 + regW;
        const cx = (x0 + x1) * 0.5;
        const cy = (y0 + y1) * 0.5;
        const startOwner = ri < 2 ? 0 : 1; // 0 = Blue (West), 1 = Red (East)

        const reg = {
          id: regId++,
          theater: ti,
          col: ri,
          name: REG_NAMES[ti][ri],
          x0, x1, y0, y1, cx, cy,
          owner: startOwner,
          locs: [],
          adj: []
        };
        regions.push(reg);
        theater.regions.push(reg.id);

        // 4 Key Locations per Region (symmetric roles so Blue & Red start balanced)
        // Rear regions (col 0, 3): Base, Town, Hill, Woods
        // Front regions (col 1, 2): Crossing (near Grand River), Town, Hill, Woods
        const isFront = ri === 1 || ri === 2;
        const dir = ri < 2 ? 1 : -1; // toward center

        let specs;
        if (!isFront) {
          const bx = ri === 0 ? x0 + regW * 0.28 : x1 - regW * 0.28;
          const fx = ri === 0 ? x1 - regW * 0.24 : x0 + regW * 0.24;
          specs = [
            { type: 'base',  x: bx, y: cy + (r() - 0.5) * 260 },
            { type: 'town',  x: cx + (r() - 0.5) * 180, y: cy - thH * 0.26 + (r() - 0.5) * 120 },
            { type: 'hill',  x: fx, y: cy + thH * 0.25 + (r() - 0.5) * 120 },
            { type: 'woods', x: cx + dir * 240, y: cy - thH * 0.04 + (r() - 0.5) * 160 }
          ];
        } else {
          // Place crossing right on the Grand River approach
          const crossY = cy + (ti % 2 === 0 ? -120 : 120) + (r() - 0.5) * 140;
          const gRx = riverXAt(rivers[1], crossY);
          const crossX = gRx + (ri === 1 ? -140 : 140);
          const backX = ri === 1 ? x0 + regW * 0.26 : x1 - regW * 0.26;
          specs = [
            { type: 'crossing', x: crossX, y: crossY },
            { type: 'town',     x: backX, y: cy + (ti % 2 === 0 ? 150 : -150) + (r() - 0.5) * 120 },
            { type: 'hill',     x: cx + (r() - 0.5) * 220, y: y0 + thH * 0.23 + (r() - 0.5) * 90 },
            { type: 'woods',    x: cx + (r() - 0.5) * 220, y: y1 - thH * 0.23 + (r() - 0.5) * 90 }
          ];
        }

        // Prevent overlap & clamp inside region
        for (let k = 0; k < specs.length; k++) {
          const sp = specs[k];
          sp.x = Math.round(GF.clamp(sp.x, x0 + 180, x1 - 180));
          sp.y = Math.round(GF.clamp(sp.y, y0 + 160, y1 - 160));
          const pool = LOC_NAMES[sp.type];
          const label = reg.name.split(' ')[0] + ' ' + pool[(ti * 3 + ri + k) % pool.length];
          const loc = {
            id: locId++,
            region: reg.id,
            theater: ti,
            type: sp.type,
            name: label,
            x: sp.x,
            y: sp.y,
            owner: startOwner,
            fort: sp.type === 'base' ? 1 : 0, // fortification level 0..2
            cap: startOwner === 0 ? 100 : -100, // +100 Blue, -100 Red
            adj: []
          };
          locs.push(loc);
          reg.locs.push(loc.id);

          // Add matching terrain features around hill/woods locations
          if (sp.type === 'hill') hills.push({ x: sp.x, y: sp.y, r: 170 + r() * 60, theater: ti });
          if (sp.type === 'woods') groves.push({ x: sp.x, y: sp.y, r: 185 + r() * 70, theater: ti });
        }

        // Decorative/tactical extra forests & hills in each region
        const extraGroves = td.biome === 'woods' ? 5 : td.biome === 'desert' ? 1 : 3;
        for (let g = 0; g < extraGroves; g++) {
          const gx = x0 + 200 + r() * (regW - 400);
          const gy = y0 + 180 + r() * (thH - 360);
          groves.push({ x: Math.round(gx), y: Math.round(gy), r: Math.round(115 + r() * 95), theater: ti });
        }
        const extraHills = td.biome === 'frost' ? 4 : 2;
        for (let h = 0; h < extraHills; h++) {
          const hx = x0 + 200 + r() * (regW - 400);
          const hy = y0 + 180 + r() * (thH - 360);
          hills.push({ x: Math.round(hx), y: Math.round(hy), r: Math.round(125 + r() * 85), theater: ti });
        }
      }
    }

    // Region adjacency (horizontal within theater + vertical between adjacent theaters)
    for (let ti = 0; ti < 4; ti++) {
      for (let ri = 0; ri < 4; ri++) {
        const a = regions[ti * 4 + ri];
        if (ri < 3) {
          const b = regions[ti * 4 + ri + 1];
          a.adj.push(b.id); b.adj.push(a.id);
        }
        if (ti < 3) {
          const c = regions[(ti + 1) * 4 + ri];
          a.adj.push(c.id); c.adj.push(a.id);
        }
      }
    }

    // Connect locations with roads
    const roadSet = new Set();
    function link(aId, bId, major) {
      const key = aId < bId ? aId + ':' + bId : bId + ':' + aId;
      if (roadSet.has(key)) return;
      roadSet.add(key);
      locs[aId].adj.push(bId);
      locs[bId].adj.push(aId);
      roads.push({ a: aId, b: bId, major: !!major });
    }

    // Intra-region roads (ring + spine)
    for (const reg of regions) {
      const L = reg.locs;
      link(L[0], L[1], true);
      link(L[0], L[2], false);
      link(L[0], L[3], false);
      link(L[1], L[2], false);
      link(L[1], L[3], false);
      link(L[2], L[3], false);
    }

    // Inter-region roads: connect closest 2 pairs across each adjacent region border
    for (const reg of regions) {
      for (const bid of reg.adj) {
        if (bid < reg.id) continue;
        const other = regions[bid];
        const sameTheater = reg.theater === other.theater;
        const pairs = [];
        for (const la of reg.locs) {
          for (const lb of other.locs) {
            pairs.push({ a: la, b: lb, d: GF.dist(locs[la].x, locs[la].y, locs[lb].x, locs[lb].y) });
          }
        }
        pairs.sort((p, q) => p.d - q.d);
        const count = sameTheater ? 2 : 1;
        for (let k = 0; k < Math.min(count, pairs.length); k++) {
          link(pairs[k].a, pairs[k].b, sameTheater && k === 0);
        }
      }
    }

    // Helper: terrain bonus at (x, y)
    function terrainAt(x, y) {
      let inWoods = false, onHill = false;
      for (let i = 0; i < groves.length; i++) {
        const g = groves[i];
        const dx = x - g.x, dy = y - g.y;
        if (dx * dx + dy * dy <= g.r * g.r) { inWoods = true; break; }
      }
      for (let i = 0; i < hills.length; i++) {
        const h = hills[i];
        const dx = x - h.x, dy = y - h.y;
        if (dx * dx + dy * dy <= h.r * h.r) { onHill = true; break; }
      }
      return { inWoods, onHill };
    }

    // Shortest path between two key locations (BFS weighted by distance)
    function locPath(fromId, toId) {
      if (fromId === toId) return [fromId];
      const n = locs.length;
      const distArr = new Float64Array(n).fill(1e12);
      const prev = new Int32Array(n).fill(-1);
      const used = new Uint8Array(n);
      distArr[fromId] = 0;
      for (let step = 0; step < n; step++) {
        let u = -1, best = 1e12;
        for (let i = 0; i < n; i++) if (!used[i] && distArr[i] < best) { best = distArr[i]; u = i; }
        if (u < 0 || u === toId) break;
        used[u] = 1;
        const lu = locs[u];
        for (const v of lu.adj) {
          const d = best + GF.dist(lu.x, lu.y, locs[v].x, locs[v].y);
          if (d < distArr[v]) { distArr[v] = d; prev[v] = u; }
        }
      }
      if (prev[toId] < 0) return [fromId, toId];
      const path = [];
      for (let cur = toId; cur >= 0; cur = prev[cur]) path.push(cur);
      path.reverse();
      return path;
    }

    return { seed: seed || 42, W, H, theaters, regions, locs, roads, rivers, groves, hills, terrainAt, locPath };
  };
})();
