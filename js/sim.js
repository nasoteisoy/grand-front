// Grand Front Simulation: Strict Chain of Command, Competent Officers, Hybrid On/Off-screen Combat
(function () {
  const GF = window.GF = window.GF || {};
  const { U, STYLES, REASONS, LOC_TYPES, dist, clamp } = GF;
  const S = GF.Sim = {};

  S.fx = [];       // transient visual FX (tracers, booms, pings)
  S.events = [];   // short event log for subtle feed
  let G = null;    // state
  let W = null;    // world

  const BLUE_GG_NAMES = ['GG. Kael', 'GG. Mireya', 'GG. Thorne', 'GG. Solis'];
  const RED_GG_NAMES  = ['GG. Vark', 'GG. Drax', 'GG. Orla', 'GG. Korr'];
  const BLUE_GEN_NAMES = ['Gen. Vance', 'Gen. Lira', 'Gen. Rook', 'Gen. Tessa', 'Gen. Bram', 'Gen. Yara', 'Gen. Holt', 'Gen. Nessa', 'Gen. Cole', 'Gen. Faye'];
  const RED_GEN_NAMES  = ['Gen. Krag', 'Gen. Vex', 'Gen. Marn', 'Gen. Syla', 'Gen. Dorn', 'Gen. Rask', 'Gen. Turo', 'Gen. Zira', 'Gen. Blek', 'Gen. Norn'];
  const STYLE_LIST = ['defender', 'spearhead', 'ambusher', 'flanker'];

  function nid() { return G.nid++; }
  function other(side) { return 1 - side; }

  // Cached lookups rebuilt each tick
  let C = null;
  function rebuildCache() {
    C = {
      off: Object.create(null),
      children: Object.create(null),
      squadsByCap: Object.create(null),
      capsByLoc: Object.create(null),
      gensByReg: Object.create(null),
      offStr: Object.create(null),
      offMaxStr: Object.create(null),
      offPos: Object.create(null),
      locStr: [],
      regStr: []
    };
    for (let i = 0; i < W.locs.length; i++) {
      C.capsByLoc[i] = [];
      C.locStr.push([0, 0]);
    }
    for (let i = 0; i < W.regions.length; i++) {
      C.gensByReg[i] = [];
      C.regStr.push([0, 0]);
    }
    for (const o of G.offs) {
      C.off[o.id] = o;
      C.children[o.id] = [];
      C.squadsByCap[o.id] = [];
      C.offStr[o.id] = 0;
      C.offMaxStr[o.id] = 0;
    }
    for (const o of G.offs) {
      if (o.up && C.children[o.up]) C.children[o.up].push(o);
      if (o.rank === 'gen' && o.region >= 0) C.gensByReg[o.region].push(o);
      if (o.rank === 'cap' && o.loc >= 0) C.capsByLoc[o.loc].push(o);
    }
    for (const u of G.units) {
      const list = C.squadsByCap[u.cap];
      if (!list) continue;
      list.push(u);
      const def = U[u.type];
      const s = def.str * (0.35 + 0.65 * clamp(u.hp / u.maxHp, 0, 1));
      C.offStr[u.cap] += s;
      C.offMaxStr[u.cap] += def.str;
    }
    // Roll up strength strictly along the chain: Squad -> Cap -> Gen -> GG
    for (const o of G.offs) {
      if (o.rank === 'cap') {
        const s = C.offStr[o.id];
        if (o.loc >= 0) C.locStr[o.loc][o.side] += s;
        if (o.region >= 0) C.regStr[o.region][o.side] += s;
        C.offPos[o.id] = { x: o.x, y: o.y };
        if (o.up) {
          C.offStr[o.up] = (C.offStr[o.up] || 0) + s;
          C.offMaxStr[o.up] = (C.offMaxStr[o.up] || 0) + C.offMaxStr[o.id];
        }
      }
    }
    for (const o of G.offs) {
      if (o.rank === 'gen') {
        const kids = C.children[o.id];
        if (kids.length) {
          let sx = 0, sy = 0;
          for (const k of kids) { sx += k.x; sy += k.y; }
          o.x = sx / kids.length; o.y = sy / kids.length;
        } else if (o.region >= 0) {
          o.x = W.regions[o.region].cx; o.y = W.regions[o.region].cy;
        }
        C.offPos[o.id] = { x: o.x, y: o.y };
        if (o.up) {
          C.offStr[o.up] = (C.offStr[o.up] || 0) + C.offStr[o.id];
          C.offMaxStr[o.up] = (C.offMaxStr[o.up] || 0) + C.offMaxStr[o.id];
        }
      }
    }
    for (const o of G.offs) {
      if (o.rank === 'gg') {
        const kids = C.children[o.id];
        const th = W.theaters[o.theater];
        if (kids.length) {
          let sx = 0, sy = 0;
          for (const k of kids) { sx += k.x; sy += k.y; }
          o.x = sx / kids.length; o.y = sy / kids.length;
        } else {
          o.x = o.side === 0 ? th.x0 + 1800 : th.x1 - 1800;
          o.y = th.cy;
        }
        C.offPos[o.id] = { x: o.x, y: o.y };
      }
    }
    return C;
  }
  S.cache = () => C || rebuildCache();

  function addEvent(text, side, x, y) {
    S.events.unshift({ t: G.time, text, side, x, y });
    if (S.events.length > 24) S.events.length = 24;
  }

  function makeCompanySquads(cap, types) {
    const n = types.length;
    for (let i = 0; i < n; i++) {
      const t = types[i], def = U[t];
      const ang = (i / Math.max(1, n)) * Math.PI * 2;
      const rad = 28 + (i % 2) * 18;
      const dx = Math.cos(ang) * rad, dy = Math.sin(ang) * rad;
      G.units.push({
        id: nid(),
        side: cap.side,
        type: t,
        cap: cap.id,
        x: cap.x + dx,
        y: cap.y + dy,
        dx, dy,
        hp: def.hp,
        maxHp: def.hp,
        cd: Math.random() * 0.6
      });
    }
  }

  function createCaptain(gen, locId, name, squadTypes) {
    const loc = W.locs[locId];
    const cap = {
      id: nid(),
      side: gen.side,
      rank: 'cap',
      name,
      style: gen.style,
      up: gen.id,
      theater: gen.theater,
      region: gen.region,
      loc: locId,
      targetLoc: locId,
      path: [],
      x: loc.x + (gen.side === 0 ? -24 : 24),
      y: loc.y + (Math.random() - 0.5) * 36,
      stance: 'hold',
      reason: null,
      hidden: false,
      ambushReady: false,
      inCombat: false,
      peakStr: 0,
      orderLock: 0
    };
    G.offs.push(cap);
    makeCompanySquads(cap, squadTypes);
    cap.peakStr = squadTypes.reduce((a, t) => a + U[t].str, 0);
    return cap;
  }

  S.newGame = function (seed) {
    W = GF.generateWorld(seed || 42);
    S.W = W;
    S.fx.length = 0;
    S.events.length = 0;

    G = S.G = {
      seed: W.seed,
      time: 0,
      nid: 1,
      speed: 0.5,       // slow default pace
      paused: false,
      calmUntil: 45,    // 45s calm opening
      supply: [220, 220],
      losses: [0, 0],
      offs: [],
      units: [],
      convoys: [],
      warnings: [],
      reserves: {},     // locId -> [{ type }]
      winner: -1,
      aiTimer: 0,
      offscreenTimer: 0,
      incTimer: 0,
      locsState: W.locs.map(l => ({ owner: l.owner, fort: l.fort, cap: l.cap })),
      regsOwner: W.regions.map(r => r.owner)
    };

    // Initialize reserves at every base
    for (const loc of W.locs) {
      if (loc.type === 'base') {
        G.reserves[loc.id] = [
          { type: 'inf' }, { type: 'inf' }, { type: 'veh' }, { type: 'arty' }
        ];
      }
    }

    // Create 4 Grand Generals per side (1 per Theater), 2 Generals per Theater per side, and Captains under them
    let bGenIdx = 0, rGenIdx = 0;
    for (let ti = 0; ti < 4; ti++) {
      const th = W.theaters[ti];
      const bStyle = STYLE_LIST[ti % STYLE_LIST.length];
      const rStyle = STYLE_LIST[(ti + 2) % STYLE_LIST.length];

      for (let side = 0; side < 2; side++) {
        const gg = {
          id: nid(),
          side,
          rank: 'gg',
          name: side === 0 ? BLUE_GG_NAMES[ti] : RED_GG_NAMES[ti],
          style: side === 0 ? bStyle : rStyle,
          up: 0,
          theater: ti,
          region: -1,
          x: side === 0 ? th.x0 + 1800 : th.x1 - 1800,
          y: th.cy,
          auto: side === 1, // Blue GG starts Manual (you in charge), Red GG is Auto
          stance: 'hold',
          targetReg: -1,
          reason: null,
          proposal: null,   // { targetReg, fromReg, genId, reason, createdAt }
          prepAttack: null, // Red warning before big attack
          needsHelp: false,
          helpComing: 0
        };
        G.offs.push(gg);

        // Rear General (col 0 for Blue, col 3 for Red) & Front General (col 1 for Blue, col 2 for Red)
        const rearRegId = th.regions[side === 0 ? 0 : 3];
        const frontRegId = th.regions[side === 0 ? 1 : 2];
        const genPairs = [
          { regId: rearRegId, isFront: false, style: STYLE_LIST[(ti + 1) % 4] },
          { regId: frontRegId, isFront: true, style: gg.style }
        ];

        for (const gp of genPairs) {
          const reg = W.regions[gp.regId];
          const gName = side === 0 ? BLUE_GEN_NAMES[bGenIdx++ % BLUE_GEN_NAMES.length] : RED_GEN_NAMES[rGenIdx++ % RED_GEN_NAMES.length];
          const gen = {
            id: nid(),
            side,
            rank: 'gen',
            name: gName,
            style: gp.style,
            up: gg.id,
            theater: ti,
            region: gp.regId,
            x: reg.cx,
            y: reg.cy,
            stance: 'hold',
            targetReg: gp.regId,
            targetLoc: reg.locs[0],
            reason: null,
            needsHelp: false,
            helpComing: 0,
            orderLock: 0
          };
          G.offs.push(gen);

          // Captains strictly under this General
          const capCount = gp.isFront ? 3 : 2;
          const compList = gp.isFront
            ? [
                ['inf', 'inf', 'veh', 'veh'],
                ['inf', 'inf', 'veh', 'arty'],
                ['inf', 'inf', 'inf', 'veh']
              ]
            : [
                ['inf', 'inf', 'veh'],
                ['inf', 'veh', 'arty']
              ];
          for (let ci = 0; ci < capCount; ci++) {
            const locId = reg.locs[ci % reg.locs.length];
            const cName = 'Capt. ' + ['A', 'B', 'C', 'D'][ci] + '-' + reg.name.slice(0, 3);
            createCaptain(gen, locId, cName, compList[ci]);
          }
        }
      }
    }

    // Give Theater 1 (Central Plains) Front Blue General a friendly slight need for reinforcements after 8s? No, start fair, let fights or user orders drive it.
    rebuildCache();
    addEvent('War begun. 45s calm opening — review your 4 Grand Generals.', 0, W.W * 0.5, W.H * 0.5);
    return G;
  };

  // ---------- Queries & Helpers ----------
  S.getOfficer = id => (C && C.off[id]) || G.offs.find(o => o.id === id) || null;
  S.getChildren = id => (C && C.children[id]) || [];
  S.getSquadsUnder = function (offId) {
    const o = S.getOfficer(offId);
    if (!o) return [];
    if (o.rank === 'cap') return C.squadsByCap[o.id] || [];
    const out = [];
    if (o.rank === 'gen') {
      for (const cap of (C.children[o.id] || [])) {
        for (const u of (C.squadsByCap[cap.id] || [])) out.push(u);
      }
    } else if (o.rank === 'gg') {
      for (const gen of (C.children[o.id] || [])) {
        for (const cap of (C.children[gen.id] || [])) {
          for (const u of (C.squadsByCap[cap.id] || [])) out.push(u);
        }
      }
    }
    return out;
  };

  S.getCaptainsUnder = function (offId) {
    const o = S.getOfficer(offId);
    if (!o) return [];
    if (o.rank === 'cap') return [o];
    if (o.rank === 'gen') return C.children[o.id] || [];
    const out = [];
    for (const gen of (C.children[o.id] || [])) {
      for (const cap of (C.children[gen.id] || [])) out.push(cap);
    }
    return out;
  };

  // Compute valid targets for an officer (used to light up tappable targets on map)
  S.getValidTargets = function (offId) {
    const o = S.getOfficer(offId);
    if (!o || o.side !== 0) return { regions: [], locs: [], officers: [] };
    if (o.rank === 'gg') {
      // Valid targets: regions in this theater + adjacent theater regions + enemy GGs in this theater
      const th = W.theaters[o.theater];
      const regs = new Set(th.regions);
      for (const rid of th.regions) {
        for (const adj of W.regions[rid].adj) regs.add(adj);
      }
      const officers = G.offs.filter(x => x.rank === 'gg' && x.id !== o.id && (x.theater === o.theater || Math.abs(x.theater - o.theater) === 1)).map(x => x.id);
      return { regions: Array.from(regs), locs: [], officers };
    }
    if (o.rank === 'gen') {
      const reg = W.regions[o.region];
      const regs = [o.region].concat(reg.adj);
      const locs = [];
      for (const rid of regs) for (const lid of W.regions[rid].locs) locs.push(lid);
      const officers = G.offs.filter(x => x.rank === 'gen' && x.id !== o.id && regs.includes(x.region)).map(x => x.id);
      return { regions: regs, locs, officers };
    }
    if (o.rank === 'cap') {
      const curLoc = W.locs[o.loc];
      const locs = new Set([o.loc].concat(curLoc.adj));
      for (const lid of W.regions[o.region].locs) locs.add(lid);
      const officers = G.offs.filter(x => x.rank === 'cap' && x.id !== o.id && locs.has(x.loc)).map(x => x.id);
      return { regions: [], locs: Array.from(locs), officers };
    }
    return { regions: [], locs: [], officers: [] };
  };

  // ---------- Direct Player Orders ----------
  S.toggleGGAuto = function (ggId) {
    const gg = S.getOfficer(ggId);
    if (!gg || gg.rank !== 'gg' || gg.side !== 0) return false;
    gg.auto = !gg.auto;
    if (gg.auto && gg.proposal) {
      S.approveProposal(gg.id);
    }
    return gg.auto;
  };

  S.approveProposal = function (ggId) {
    const gg = S.getOfficer(ggId);
    if (!gg || !gg.proposal) return false;
    const p = gg.proposal;
    gg.proposal = null;
    S.orderGrandGeneral(gg.id, 'attack', p.targetReg, p.reason);
    addEvent(gg.name + ' offensive approved (' + (REASONS[p.reason] ? REASONS[p.reason].label : 'Attack') + ')', 0, W.regions[p.targetReg].cx, W.regions[p.targetReg].cy);
    return true;
  };

  S.dismissProposal = function (ggId) {
    const gg = S.getOfficer(ggId);
    if (!gg) return;
    gg.proposal = null;
  };

  S.orderGrandGeneral = function (ggId, stance, targetRegId, reason) {
    const gg = S.getOfficer(ggId);
    if (!gg || gg.rank !== 'gg') return false;
    const reg = W.regions[targetRegId];
    if (!reg) return false;
    gg.stance = stance;
    gg.targetReg = targetRegId;
    gg.reason = reason || 'player';
    gg.proposal = null;

    // Assign front-most General under this GG to execute the order on targetReg
    const gens = C.children[gg.id] || [];
    if (!gens.length) return false;
    gens.sort((a, b) => dist(a.x, a.y, reg.cx, reg.cy) - dist(b.x, b.y, reg.cx, reg.cy));
    const leadGen = gens[0];
    S.orderGeneral(leadGen.id, stance, targetRegId, reg.locs[0], gg.reason);
    // If attacking and second general is strong & in rear, move them up to support the vacated front
    if (stance === 'attack' && gens.length > 1 && C.offStr[gens[1].id] >= 3) {
      const supportReg = leadGen.region;
      if (supportReg !== targetRegId && gens[1].region !== supportReg) {
        S.orderGeneral(gens[1].id, 'hold', supportReg, W.regions[supportReg].locs[0], 'timed');
      }
    }
    S.fx.push({ type: 'ping', x: reg.cx, y: reg.cy, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.9 });
    return true;
  };

  S.orderGeneral = function (genId, stance, targetRegId, targetLocId, reason) {
    const gen = S.getOfficer(genId);
    if (!gen || gen.rank !== 'gen') return false;
    const reg = W.regions[targetRegId >= 0 ? targetRegId : gen.region];
    if (!reg) return false;
    gen.stance = stance;
    gen.targetReg = reg.id;
    gen.targetLoc = targetLocId >= 0 ? targetLocId : reg.locs[0];
    gen.reason = reason || 'player';
    gen.orderLock = 18; // respect order for 18s before AI overrides

    // Move General's region assignment if targeting another region
    if (reg.id !== gen.region) {
      gen.region = reg.id;
    }

    const caps = C.children[gen.id] || [];
    if (!caps.length) return true;

    // Distribute Captains intelligently across key locations in target region
    const locs = reg.locs.slice();
    if (stance === 'attack' || stance === 'advance') {
      // Concentrate toward targetLoc first, flanker sends 1 captain to side loc
      const mainLoc = gen.targetLoc;
      const sideLocs = locs.filter(l => l !== mainLoc);
      caps.forEach((cap, i) => {
        const lid = (gen.style === 'flanker' && i === caps.length - 1 && sideLocs.length) ? sideLocs[0] : (i < 2 ? mainLoc : locs[i % locs.length]);
        S.orderCaptain(cap.id, stance, lid, gen.reason);
      });
    } else {
      // Hold / Hide / Ambush: spread across key locations, prioritizing crossings/hills/woods
      const sorted = locs.slice().sort((a, b) => {
        const la = W.locs[a], lb = W.locs[b];
        const score = l => (l.type === 'crossing' ? 4 : l.type === 'hill' ? 3 : l.type === 'woods' && gen.style === 'ambusher' ? 5 : l.type === 'base' ? 3 : 2);
        return score(lb) - score(la);
      });
      caps.forEach((cap, i) => {
        const lid = (targetLocId >= 0 && i === 0) ? targetLocId : sorted[i % sorted.length];
        S.orderCaptain(cap.id, stance, lid, gen.reason);
      });
    }
    const tl = W.locs[gen.targetLoc] || { x: reg.cx, y: reg.cy };
    S.fx.push({ type: 'ping', x: tl.x, y: tl.y, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.8 });
    return true;
  };

  S.orderCaptain = function (capId, stance, targetLocId, reason) {
    const cap = S.getOfficer(capId);
    if (!cap || cap.rank !== 'cap') return false;
    const loc = W.locs[targetLocId];
    if (!loc) return false;
    cap.stance = stance;
    cap.targetLoc = targetLocId;
    cap.region = loc.region;
    cap.reason = reason || 'player';
    cap.orderLock = 14;
    cap.path = W.locPath(cap.loc, targetLocId).slice(1);
    cap.hidden = (stance === 'hide' || stance === 'ambush');
    cap.ambushReady = (stance === 'ambush');
    cap.peakStr = Math.max(cap.peakStr, C.offStr[cap.id] || 1);
    S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.7 });
    return true;
  };

  // ---------- Reinforcements (Base Reserve or Officer -> Friendly Officer) ----------
  S.sendReinforcements = function (fromKind, fromId, toOffId) {
    const target = S.getOfficer(toOffId);
    if (!target) return false;

    // Resolve destination General (if target is GG, pick their most needy/front General; if Cap, use its Gen)
    let destGen = target;
    let destCap = null;
    if (target.rank === 'gg') {
      const gens = (C.children[target.id] || []).slice();
      if (!gens.length) return false;
      gens.sort((a, b) => (b.needsHelp ? 1 : 0) - (a.needsHelp ? 1 : 0) || (C.offStr[a.id] - C.offStr[b.id]));
      destGen = gens[0];
    } else if (target.rank === 'cap') {
      destCap = target;
      destGen = S.getOfficer(target.up) || target;
    }

    const destLocId = destCap ? destCap.loc : (destGen.targetLoc >= 0 ? destGen.targetLoc : W.regions[destGen.region].locs[0]);
    let squads = [];
    let startLocId = -1;
    let fromName = '';

    if (fromKind === 'base') {
      const loc = W.locs[fromId];
      if (!loc || loc.owner !== target.side) return false;
      const pool = G.reserves[fromId] || [];
      if (!pool.length) return false;
      const take = Math.min(4, pool.length);
      squads = pool.splice(0, take).map(s => ({ type: s.type }));
      startLocId = fromId;
      fromName = loc.name;
    } else if (fromKind === 'officer') {
      const src = S.getOfficer(fromId);
      if (!src || src.side !== target.side || src.id === target.id) return false;
      const caps = S.getCaptainsUnder(src.id);
      // Take up to 3 spare squads from the healthiest captain under src (leaving at least 2)
      caps.sort((a, b) => (C.squadsByCap[b.id].length) - (C.squadsByCap[a.id].length));
      for (const cap of caps) {
        const list = C.squadsByCap[cap.id];
        while (list.length > 2 && squads.length < 3) {
          const u = list.pop();
          const idx = G.units.indexOf(u);
          if (idx >= 0) G.units.splice(idx, 1);
          squads.push({ type: u.type, hp: u.hp });
          if (startLocId < 0) startLocId = cap.loc;
        }
        if (squads.length >= 3) break;
      }
      if (!squads.length) return false;
      fromName = src.name;
    }

    if (!squads.length || startLocId < 0) return false;
    const path = W.locPath(startLocId, destLocId);
    const startLoc = W.locs[startLocId];
    const convoy = {
      id: nid(),
      side: target.side,
      fromLocId: startLocId,
      fromName,
      toOffId: destGen.id,
      toCapId: destCap ? destCap.id : 0,
      toName: target.name,
      squads,
      path,
      pathIdx: 1,
      x: startLoc.x,
      y: startLoc.y,
      speed: 78
    };
    G.convoys.push(convoy);
    destGen.helpComing = (destGen.helpComing || 0) + squads.length;
    destGen.needsHelp = false;
    const gg = S.getOfficer(destGen.up);
    if (gg) gg.helpComing = (gg.helpComing || 0) + squads.length;

    addEvent('🚚 ' + squads.length + ' squads sent: ' + fromName + ' → ' + target.name, target.side, startLoc.x, startLoc.y);
    S.fx.push({ type: 'ping', x: destGen.x, y: destGen.y, col: '#7dffb0', t: 0, dur: 0.9 });
    return true;
  };

  // ---------- Minimal Economy: Recruit & Fortify ----------
  S.recruit = function (baseLocId, unitType) {
    const loc = W.locs[baseLocId];
    const def = U[unitType];
    if (!loc || loc.type !== 'base' || loc.owner !== 0 || !def) return false;
    if (G.supply[0] < def.cost) return false;
    G.supply[0] -= def.cost;
    if (!G.reserves[baseLocId]) G.reserves[baseLocId] = [];
    G.reserves[baseLocId].push({ type: unitType });
    S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: '#7dffb0', t: 0, dur: 0.6 });
    return true;
  };

  S.fortify = function (locId) {
    const loc = W.locs[locId];
    if (!loc || loc.owner !== 0 || loc.fort >= 2) return false;
    if (G.supply[0] < 60) return false;
    G.supply[0] -= 60;
    loc.fort++;
    G.locsState[locId].fort = loc.fort;
    S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: '#ffd166', t: 0, dur: 0.7 });
    return true;
  };

  // ---------- Competent Officer AI ----------
  function incomingConvoyETA(offId, side) {
    let best = 999;
    for (const cv of G.convoys) {
      if (cv.side === side && cv.toOffId === offId) {
        let rem = 0, px = cv.x, py = cv.y;
        for (let i = cv.pathIdx; i < cv.path.length; i++) {
          const l = W.locs[cv.path[i]];
          rem += dist(px, py, l.x, l.y);
          px = l.x; py = l.y;
        }
        best = Math.min(best, rem / cv.speed);
      }
    }
    return best;
  }

  function evaluateAttackReason(gen, targetRegId) {
    const side = gen.side, foe = other(side);
    const myStr = C.offStr[gen.id] || 0;
    const foeStr = C.regStr[targetRegId][foe] || 0;
    const st = STYLES[gen.style] || STYLES.defender;

    // 1. Clear advantage
    if (myStr >= Math.max(2.2, foeStr * st.atkRatio)) return 'edge';
    // 6. Seize key ground (unguarded or tiny garrison)
    if (myStr >= 2.0 && foeStr < 1.1) return 'seize';
    // Don't even consider exceptions if severely outnumbered (< 0.78x)
    if (myStr < foeStr * 0.78 || myStr < 1.8) return null;

    // 2. Timed with arriving reinforcements (friendly convoy within 22s)
    if (incomingConvoyETA(gen.id, side) < 22) return 'timed';

    // 5. Strike before enemy reinforcements arrive
    const foeGens = C.gensByReg[targetRegId].filter(g => g.side === foe);
    for (const fg of foeGens) {
      if (incomingConvoyETA(fg.id, foe) < 35) return 'preempt';
    }

    // 4. Catch enemy off guard (enemy general moving or retreating)
    if (foeGens.some(fg => fg.stance === 'advance' || fg.stance === 'retreat')) return 'offguard';

    // 3. Pinning enemy (an adjacent friendly general is attacking right now)
    const adjFriendAttacking = W.regions[gen.region].adj.some(rid =>
      C.gensByReg[rid].some(g => g.side === side && g.stance === 'attack')
    );
    if (adjFriendAttacking && myStr >= foeStr * 0.85) return 'pin';

    // 3b. Feint (flanker/ambusher with decent strength when theater has another push)
    if ((gen.style === 'flanker' || gen.style === 'ambusher') && adjFriendAttacking && myStr >= foeStr * 0.82) return 'feint';

    return null;
  }

  function stepOfficerAI() {
    const calm = G.time < G.calmUntil;

    // 1. Grand Generals (4 per side)
    for (const gg of G.offs) {
      if (gg.rank !== 'gg') continue;
      const side = gg.side, foe = other(side);
      const gens = C.children[gg.id] || [];
      if (!gens.length) continue;

      // Handle Red's 15-second pre-attack warning countdown
      if (gg.prepAttack) {
        if (G.time >= gg.prepAttack.launchAt) {
          const pa = gg.prepAttack;
          gg.prepAttack = null;
          S.orderGrandGeneral(gg.id, 'attack', pa.targetReg, pa.reason);
        }
        continue;
      }

      if (calm) {
        gg.stance = 'hold';
        continue;
      }

      // Check if any front general in this theater has a valid competent attack opportunity
      let bestOpp = null;
      for (const gen of gens) {
        if (gen.orderLock > 0 || gen.stance === 'retreat') continue;
        const reg = W.regions[gen.region];
        for (const adjId of reg.adj) {
          const adjReg = W.regions[adjId];
          if (adjReg.theater !== gg.theater) continue;
          if (adjReg.owner === side && C.regStr[adjId][foe] < 0.5) continue;
          const reason = evaluateAttackReason(gen, adjId);
          if (reason) {
            bestOpp = { gen, targetReg: adjId, reason };
            break;
          }
        }
        if (bestOpp) break;
      }

      if (bestOpp) {
        if (side === 0 && !gg.auto) {
          // Manual mode: PROPOSE offensive to player instead of launching without permission
          if (!gg.proposal || gg.proposal.targetReg !== bestOpp.targetReg) {
            gg.proposal = {
              targetReg: bestOpp.targetReg,
              fromReg: bestOpp.gen.region,
              genId: bestOpp.gen.id,
              reason: bestOpp.reason,
              createdAt: G.time
            };
          }
        } else if (side === 1) {
          // Red GG gives 15s warning before big theater attack
          const alreadyAttacking = gens.some(g => g.stance === 'attack');
          if (!alreadyAttacking) {
            gg.prepAttack = { targetReg: bestOpp.targetReg, reason: bestOpp.reason, launchAt: G.time + 15 };
            const tr = W.regions[bestOpp.targetReg];
            G.warnings.push({
              id: nid(),
              theater: gg.theater,
              regId: bestOpp.targetReg,
              text: '⚠️ Red massing at ' + W.theaters[gg.theater].name + ' (' + tr.name + ')',
              x: tr.cx, y: tr.cy,
              until: G.time + 15
            });
            addEvent('⚠️ Red massing for attack on ' + tr.name + '!', 1, tr.cx, tr.cy);
          }
        } else if (side === 0 && gg.auto) {
          S.orderGrandGeneral(gg.id, 'attack', bestOpp.targetReg, bestOpp.reason);
        }
      } else {
        // Expire stale proposals if conditions no longer hold
        if (gg.proposal && G.time - gg.proposal.createdAt > 40) gg.proposal = null;
      }

      // Red AI auto-recruits and sends reserves to needy Generals
      if (side === 1) {
        const rearBase = W.locs.find(l => l.theater === gg.theater && l.type === 'base' && l.owner === 1);
        if (rearBase) {
          if (G.supply[1] >= 50) {
            const pick = Math.random() < 0.45 ? 'inf' : (Math.random() < 0.7 ? 'veh' : 'arty');
            if (G.supply[1] >= U[pick].cost) {
              G.supply[1] -= U[pick].cost;
              if (!G.reserves[rearBase.id]) G.reserves[rearBase.id] = [];
              G.reserves[rearBase.id].push({ type: pick });
            }
          }
          const pool = G.reserves[rearBase.id] || [];
          const needy = gens.find(g => g.needsHelp && g.helpComing === 0);
          if (pool.length >= 3 && needy) {
            S.sendReinforcements('base', rearBase.id, needy.id);
          }
        }
      }
    }

    // 2. Generals: check reinforcement needs & early withdrawal
    for (const gen of G.offs) {
      if (gen.rank !== 'gen') continue;
      const side = gen.side, foe = other(side);
      const myStr = C.offStr[gen.id] || 0;
      const maxStr = Math.max(1, C.offMaxStr[gen.id] || 1);
      const regFoe = C.regStr[gen.region][foe] || 0;
      let adjFoe = 0;
      for (const rid of W.regions[gen.region].adj) {
        if (W.regions[rid].theater === gen.theater) adjFoe = Math.max(adjFoe, C.regStr[rid][foe] || 0);
      }
      const threat = Math.max(regFoe, adjFoe * 0.85);

      // Request reinforcements if facing equal/stronger foe or depleted, unless help is already coming
      gen.needsHelp = (gen.helpComing <= 0) && (myStr < threat * 1.15 || myStr < 3.0);

      // Early withdrawal if actively losing a fight in this region
      if (regFoe > 0.5 && myStr < regFoe * 0.70 && myStr < maxStr * 0.65 && gen.stance !== 'retreat') {
        const safeAdj = W.regions[gen.region].adj.find(rid => W.regions[rid].theater === gen.theater && W.regions[rid].owner === side && C.regStr[rid][foe] < 0.5);
        if (safeAdj >= 0) {
          gen.stance = 'retreat';
          gen.reason = null;
          gen.region = safeAdj;
          gen.targetReg = safeAdj;
          const safeLoc = W.regions[safeAdj].locs[0];
          for (const cap of (C.children[gen.id] || [])) {
            S.orderCaptain(cap.id, 'retreat', safeLoc, null);
          }
          addEvent('🔙 ' + gen.name + ' withdrew to ' + W.regions[safeAdj].name + ' (needs help)', side, gen.x, gen.y);
        }
      }
    }

    // 3. Captains: early withdrawal & tactical stance polish
    for (const cap of G.offs) {
      if (cap.rank !== 'cap') continue;
      const side = cap.side, foe = other(side);
      const myStr = C.offStr[cap.id] || 0;
      const foeStr = C.locStr[cap.loc][foe] || 0;

      // Early withdrawal if Captain is outnumbered and lost >45% strength
      if (foeStr > 0.5 && myStr > 0 && myStr < foeStr * 0.72 && myStr < cap.peakStr * 0.55 && cap.stance !== 'retreat') {
        const safeLoc = W.locs[cap.loc].adj.find(lid => W.locs[lid].owner === side && C.locStr[lid][foe] < 0.3);
        if (safeLoc >= 0) {
          S.orderCaptain(cap.id, 'retreat', safeLoc, null);
        }
      }

      // Ambusher captains automatically take ambush stance when holding in woods
      if (cap.stance === 'hold' && cap.style === 'ambusher' && W.locs[cap.loc].type === 'woods' && !cap.inCombat) {
        cap.hidden = true;
        cap.ambushReady = true;
      }

      // Once retreated and arrived at safe location, switch back to hold
      if (cap.stance === 'retreat' && cap.path.length === 0 && foeStr < 0.2) {
        cap.stance = 'hold';
        cap.peakStr = myStr;
      }
    }

    // Clean expired warnings
    G.warnings = G.warnings.filter(w => w.until > G.time);
  }

  // ---------- Convoys ----------
  function stepConvoys(dt) {
    for (let i = G.convoys.length - 1; i >= 0; i--) {
      const cv = G.convoys[i];
      if (cv.pathIdx >= cv.path.length) {
        // Arrived! Join target officer's command
        const destGen = S.getOfficer(cv.toOffId);
        if (destGen) {
          destGen.helpComing = Math.max(0, (destGen.helpComing || 0) - cv.squads.length);
          const gg = S.getOfficer(destGen.up);
          if (gg) gg.helpComing = Math.max(0, (gg.helpComing || 0) - cv.squads.length);

          let destCap = cv.toCapId ? S.getOfficer(cv.toCapId) : null;
          if (!destCap) {
            const caps = (C.children[destGen.id] || []).slice();
            caps.sort((a, b) => (C.squadsByCap[a.id].length) - (C.squadsByCap[b.id].length));
            destCap = caps[0] || null;
          }
          if (!destCap) {
            const locId = W.regions[destGen.region].locs[0];
            destCap = createCaptain(destGen, locId, 'Capt. R-' + destGen.name.slice(-3), []);
          }
          for (const sq of cv.squads) {
            const def = U[sq.type];
            const ang = Math.random() * Math.PI * 2;
            const dx = Math.cos(ang) * 34, dy = Math.sin(ang) * 34;
            G.units.push({
              id: nid(),
              side: cv.side,
              type: sq.type,
              cap: destCap.id,
              x: destCap.x + dx,
              y: destCap.y + dy,
              dx, dy,
              hp: sq.hp || def.hp,
              maxHp: def.hp,
              cd: 0.3
            });
          }
          destCap.peakStr += cv.squads.reduce((a, s) => a + U[s.type].str, 0);
          addEvent('✅ ' + cv.squads.length + ' reinforcements joined ' + cv.toName, cv.side, destCap.x, destCap.y);
          S.fx.push({ type: 'ping', x: destCap.x, y: destCap.y, col: '#7dffb0', t: 0, dur: 0.9 });
        }
        G.convoys.splice(i, 1);
        continue;
      }

      const nextLoc = W.locs[cv.path[cv.pathIdx]];
      const dx = nextLoc.x - cv.x, dy = nextLoc.y - cv.y;
      const d = Math.hypot(dx, dy);
      const step = cv.speed * dt;
      if (d <= step + 8) {
        cv.x = nextLoc.x; cv.y = nextLoc.y;
        cv.pathIdx++;
      } else {
        cv.x += (dx / d) * step;
        cv.y += (dy / d) * step;
      }
    }
  }

  // ---------- Captain Movement & Hybrid On-Screen / Off-Screen Combat ----------
  function isVisible(x, y, vr) {
    if (!vr) return true;
    return x >= vr.x0 - 500 && x <= vr.x1 + 500 && y >= vr.y0 - 500 && y <= vr.y1 + 500;
  }

  function stepCaptainMovement(cap, dt, visible) {
    const squads = C.squadsByCap[cap.id];
    if (!squads || !squads.length) return;

    // Move along road path if we have waypoints
    if (cap.path && cap.path.length > 0) {
      const nextLoc = W.locs[cap.path[0]];
      const dx = nextLoc.x - cap.x, dy = nextLoc.y - cap.y;
      const d = Math.hypot(dx, dy);
      // Speed is slowest unit in company + road bonus
      let minSpd = 46;
      for (const u of squads) if (U[u.type].speed < minSpd) minSpd = U[u.type].speed;
      const spd = minSpd * 1.25; // road movement
      if (d <= spd * dt + 14) {
        cap.x = nextLoc.x; cap.y = nextLoc.y;
        cap.loc = cap.path.shift();
        cap.region = W.locs[cap.loc].region;
      } else {
        cap.x += (dx / d) * spd * dt;
        cap.y += (dy / d) * spd * dt;
      }
    }

    // Move squads strictly toward their Captain's formation slot
    if (visible) {
      for (const u of squads) {
        const tx = cap.x + u.dx, ty = cap.y + u.dy;
        const dx = tx - u.x, dy = ty - u.y;
        const d = Math.hypot(dx, dy);
        if (d > 4) {
          const spd = U[u.type].speed * 1.45;
          const step = Math.min(d, spd * dt);
          u.x += (dx / d) * step;
          u.y += (dy / d) * step;
        }
      }
    } else {
      // Cheap off-screen snap
      for (const u of squads) {
        u.x = cap.x + u.dx;
        u.y = cap.y + u.dy;
      }
    }
  }

  function defenseMult(cap) {
    const loc = W.locs[cap.loc];
    let mult = 1.0;
    if (cap.stance === 'hold' || cap.stance === 'hide' || cap.stance === 'ambush') {
      mult *= (LOC_TYPES[loc.type] ? LOC_TYPES[loc.type].def : 1.0);
      mult *= (1 + loc.fort * 0.14);
    }
    const terr = W.terrainAt(cap.x, cap.y);
    if (terr.inWoods) mult *= 1.18;
    if (terr.onHill) mult *= 1.15;
    const st = STYLES[cap.style];
    if (st) mult *= st.defBonus;
    return mult;
  }

  function attackMult(cap) {
    let mult = 1.0;
    const st = STYLES[cap.style];
    if (st) mult *= st.atkBonus;
    if (cap.ambushReady) {
      mult *= 1.45 * (st ? st.ambushBonus : 1.0);
    }
    return mult;
  }

  function stepOnScreenCombat(dt, vr) {
    const visibleCaps = G.offs.filter(o => o.rank === 'cap' && isVisible(o.x, o.y, vr));
    for (const cap of visibleCaps) {
      cap.inCombat = false;
      const mySquads = C.squadsByCap[cap.id];
      if (!mySquads || !mySquads.length) continue;

      // Find nearby enemy captains
      let foeCaps = [];
      for (const oc of visibleCaps) {
        if (oc.side === cap.side) continue;
        if (dist(cap.x, cap.y, oc.x, oc.y) < 380) foeCaps.push(oc);
      }
      if (!foeCaps.length) continue;

      // Hidden captains hold fire until enemy is close (<= 210)
      if (cap.hidden) {
        const close = foeCaps.some(fc => dist(cap.x, cap.y, fc.x, fc.y) < 210);
        if (!close) continue;
        cap.hidden = false;
      }

      cap.inCombat = true;
      const atkM = attackMult(cap);
      let firedAmbush = false;

      for (const u of mySquads) {
        u.cd -= dt;
        if (u.cd > 0) continue;
        const def = U[u.type];
        // Pick nearest enemy squad in range
        let best = null, bestCap = null, bestD = def.range;
        for (const fc of foeCaps) {
          if (fc.hidden) continue;
          const fs = C.squadsByCap[fc.id];
          for (const eu of fs) {
            if (eu.hp <= 0) continue;
            const d = dist(u.x, u.y, eu.x, eu.y);
            if (d < bestD) { bestD = d; best = eu; bestCap = fc; }
          }
        }
        if (best && bestCap) {
          const defM = defenseMult(bestCap);
          const dmg = (def.dps * 0.85 * atkM) / defM;
          best.hp -= dmg;
          u.cd = 0.85 + Math.random() * 0.3;
          firedAmbush = true;
          S.fx.push({
            type: u.type === 'arty' ? 'shell' : 'tracer',
            x1: u.x, y1: u.y, x2: best.x, y2: best.y,
            side: u.side, t: 0, dur: u.type === 'arty' ? 0.45 : 0.22
          });
          if (best.hp <= 0) {
            S.fx.push({ type: 'boom', x: best.x, y: best.y, side: best.side, t: 0, dur: 0.45 });
            G.losses[best.side]++;
          }
        }
      }
      if (firedAmbush && cap.ambushReady) cap.ambushReady = false;
    }
  }

  function stepOffScreenCombat(dt, vr) {
    // Cheap Captain-vs-Captain resolution for off-screen locations
    for (let lid = 0; lid < W.locs.length; lid++) {
      const loc = W.locs[lid];
      if (isVisible(loc.x, loc.y, vr)) continue;
      const caps = C.capsByLoc[lid];
      if (!caps || caps.length < 2) continue;
      const blues = caps.filter(c => c.side === 0 && (C.squadsByCap[c.id].length > 0));
      const reds  = caps.filter(c => c.side === 1 && (C.squadsByCap[c.id].length > 0));
      if (!blues.length || !reds.length) continue;

      const applySide = (atks, defs) => {
        let totalDps = 0;
        for (const a of atks) {
          a.inCombat = true;
          a.hidden = false;
          const m = attackMult(a);
          for (const u of C.squadsByCap[a.id]) totalDps += U[u.type].dps * m;
          a.ambushReady = false;
        }
        const targetCap = defs[Math.floor(Math.random() * defs.length)];
        const dList = C.squadsByCap[targetCap.id];
        if (!dList || !dList.length) return;
        const dm = defenseMult(targetCap);
        let pool = (totalDps * dt) / dm;
        for (const u of dList) {
          if (pool <= 0) break;
          if (u.hp <= 0) continue;
          const take = Math.min(u.hp, pool);
          u.hp -= take;
          pool -= take;
          if (u.hp <= 0) G.losses[u.side]++;
        }
      };
      applySide(blues, reds);
      applySide(reds, blues);
    }
  }

  function stepCaptures(dt) {
    for (let i = 0; i < W.locs.length; i++) {
      const loc = W.locs[i];
      const bStr = C.locStr[i][0], rStr = C.locStr[i][1];
      if (bStr > 0.2 && rStr < 0.2 && loc.cap < 100) {
        loc.cap = clamp(loc.cap + dt * (10 + bStr * 3), -100, 100);
        if (loc.cap >= 100 && loc.owner !== 0) {
          loc.owner = 0;
          addEvent('🔵 Captured ' + loc.name + '!', 0, loc.x, loc.y);
          S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: '#3fa9ff', t: 0, dur: 1.0 });
        }
      } else if (rStr > 0.2 && bStr < 0.2 && loc.cap > -100) {
        loc.cap = clamp(loc.cap - dt * (10 + rStr * 3), -100, 100);
        if (loc.cap <= -100 && loc.owner !== 1) {
          loc.owner = 1;
          addEvent('🔴 Red captured ' + loc.name, 1, loc.x, loc.y);
          S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: '#ff4d5e', t: 0, dur: 1.0 });
        }
      }
      G.locsState[i].owner = loc.owner;
      G.locsState[i].cap = loc.cap;
    }

    // Region ownership follows majority of its key locations
    let blueRegs = 0, redRegs = 0;
    for (let ri = 0; ri < W.regions.length; ri++) {
      const reg = W.regions[ri];
      let b = 0, r = 0;
      for (const lid of reg.locs) {
        if (W.locs[lid].owner === 0) b++; else r++;
      }
      if (b >= 3) reg.owner = 0;
      else if (r >= 3) reg.owner = 1;
      G.regsOwner[ri] = reg.owner;
      if (reg.owner === 0) blueRegs++; else redRegs++;
    }
    if (blueRegs === W.regions.length) G.winner = 0;
    else if (redRegs === W.regions.length) G.winner = 1;
  }

  // ---------- Main Tick ----------
  S.step = function (rawDt, viewRect) {
    if (!G || G.paused || G.winner >= 0) return;
    const dt = Math.min(0.1, rawDt) * G.speed;
    G.time += dt;

    rebuildCache();

    // Decrement order locks
    for (const o of G.offs) {
      if (o.orderLock > 0) o.orderLock = Math.max(0, o.orderLock - dt);
    }

    // Move Captains & Squads
    for (const o of G.offs) {
      if (o.rank === 'cap') {
        stepCaptainMovement(o, dt, isVisible(o.x, o.y, viewRect));
      }
    }

    // Move Convoys
    stepConvoys(dt);

    // On-screen combat every frame
    stepOnScreenCombat(dt, viewRect);

    // Off-screen combat every 0.5s
    G.offscreenTimer += dt;
    if (G.offscreenTimer >= 0.5) {
      stepOffScreenCombat(G.offscreenTimer, viewRect);
      G.offscreenTimer = 0;
    }

    // Remove dead squads & empty captains
    G.units = G.units.filter(u => u.hp > 0);
    // Keep Generals & Grand Generals alive (they can receive reinforcements), remove empty Captains only if General still has >=1
    for (let i = G.offs.length - 1; i >= 0; i--) {
      const o = G.offs[i];
      if (o.rank === 'cap' && (!C.squadsByCap[o.id] || C.squadsByCap[o.id].length === 0)) {
        const siblings = C.children[o.up] || [];
        if (siblings.length > 1) G.offs.splice(i, 1);
      }
    }

    // Capture progress
    stepCaptures(dt);

    // Supply income every 2s
    G.incTimer += dt;
    if (G.incTimer >= 2.0) {
      let inc = [0, 0];
      for (const l of W.locs) inc[l.owner] += (LOC_TYPES[l.type] ? LOC_TYPES[l.type].inc : 1);
      G.supply[0] += inc[0] * 0.6;
      G.supply[1] += inc[1] * 0.6;
      G.incTimer = 0;
    }

    // Officer AI every 1.6s
    G.aiTimer += dt;
    if (G.aiTimer >= 1.6) {
      rebuildCache();
      stepOfficerAI();
      G.aiTimer = 0;
    }

    // Advance FX
    for (let i = S.fx.length - 1; i >= 0; i--) {
      S.fx[i].t += rawDt;
      if (S.fx[i].t >= S.fx[i].dur) S.fx.splice(i, 1);
    }
  };

  // ---------- Save / Load ----------
  S.serialize = function () {
    if (!G) return null;
    return JSON.stringify(G);
  };

  S.load = function (json) {
    try {
      const data = JSON.parse(json);
      if (!data || !data.seed || !Array.isArray(data.offs)) return false;
      W = GF.generateWorld(data.seed);
      S.W = W;
      if (data.locsState) {
        data.locsState.forEach((ls, i) => {
          if (W.locs[i]) { W.locs[i].owner = ls.owner; W.locs[i].fort = ls.fort; W.locs[i].cap = ls.cap; }
        });
      }
      if (data.regsOwner) {
        data.regsOwner.forEach((ow, i) => { if (W.regions[i]) W.regions[i].owner = ow; });
      }
      G = S.G = data;
      S.fx.length = 0;
      rebuildCache();
      return true;
    } catch (e) {
      return false;
    }
  };
})();
