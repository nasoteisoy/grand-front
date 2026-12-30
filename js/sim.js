// Grand Front r2 simulation: large armies, strict chain of command, competent officers.
(function () {
  const GF = window.GF = window.GF || {};
  const { U, STYLES, REASONS, LOC_TYPES, dist, clamp } = GF;
  const S = GF.Sim = {};
  S.fx = [];
  S.events = [];
  let G = null, W = null, C = null;

  const GG_NAMES = [['Kael', 'Mireya', 'Thorne', 'Solis'], ['Vark', 'Drax', 'Orla', 'Korr']];
  const GEN_NAMES = [
    ['Vance', 'Lira', 'Rook', 'Tessa', 'Bram', 'Yara', 'Holt', 'Nessa'],
    ['Krag', 'Vex', 'Marn', 'Syla', 'Dorn', 'Rask', 'Turo', 'Zira']
  ];
  const CAP_NAMES = [
    ['Hale', 'Morrow', 'Pike', 'Sorrel', 'Dane', 'Ellis', 'Falk', 'Greer', 'Hart', 'Ives', 'Jory', 'Kest', 'Lorne', 'Maddox', 'Noll', 'Oakes',
     'Pryce', 'Quill', 'Rhys', 'Sten', 'Tamsin', 'Ulric', 'Voss', 'Wynn', 'Yorick', 'Zell', 'Arden', 'Bly', 'Corin', 'Dell', 'Ember', 'Fenn'],
    ['Grimm', 'Harrow', 'Iskra', 'Jarek', 'Kova', 'Lusk', 'Mordec', 'Nyx', 'Orrin', 'Pell', 'Quar', 'Riven', 'Skarn', 'Thane', 'Ulva', 'Vorn',
     'Wrait', 'Xan', 'Yarrow', 'Zeph', 'Brakk', 'Cinder', 'Draven', 'Esk', 'Falkor', 'Gorim', 'Helka', 'Ivor', 'Juno', 'Karn', 'Leth', 'Morg']
  ];
  const STYLE_LIST = ['defender', 'spearhead', 'ambusher', 'flanker'];

  const nid = () => G.nid++;
  const other = s => 1 - s;

  function rebuildCache() {
    C = { off: {}, kids: {}, squads: {}, offStr: {}, offMax: {}, offCount: {}, locStr: [], regStr: [], locCaps: [] };
    for (let i = 0; i < W.locs.length; i++) { C.locStr.push([0, 0]); C.locCaps.push([]); }
    for (let i = 0; i < W.regions.length; i++) C.regStr.push([0, 0]);
    for (const o of G.offs) { C.off[o.id] = o; C.kids[o.id] = []; C.squads[o.id] = []; C.offStr[o.id] = 0; C.offMax[o.id] = 0; C.offCount[o.id] = 0; }
    for (const o of G.offs) if (o.up && C.kids[o.up]) C.kids[o.up].push(o);
    for (const u of G.units) {
      const l = C.squads[u.cap]; if (!l) continue;
      l.push(u);
      const d = U[u.type];
      C.offStr[u.cap] += d.str * (0.35 + 0.65 * clamp(u.hp / u.maxHp, 0, 1));
      C.offMax[u.cap] += d.str;
      C.offCount[u.cap]++;
    }
    for (const o of G.offs) {
      if (o.rank !== 'cap') continue;
      const s = C.offStr[o.id];
      if (o.loc >= 0) { C.locStr[o.loc][o.side] += s; C.locCaps[o.loc].push(o); }
      if (o.region >= 0) C.regStr[o.region][o.side] += s;
      const g = C.off[o.up];
      if (g) { C.offStr[g.id] += s; C.offMax[g.id] += C.offMax[o.id]; C.offCount[g.id] += C.offCount[o.id]; }
    }
    for (const o of G.offs) {
      if (o.rank !== 'gen') continue;
      const kids = C.kids[o.id];
      if (kids.length) { let sx = 0, sy = 0, w = 0; for (const k of kids) { const ww = Math.max(0.5, C.offStr[k.id]); sx += k.x * ww; sy += k.y * ww; w += ww; } o.x = sx / w; o.y = sy / w; }
      else { o.x = W.regions[o.region].cx; o.y = W.regions[o.region].cy; }
      const gg = C.off[o.up];
      if (gg) { C.offStr[gg.id] += C.offStr[o.id]; C.offMax[gg.id] += C.offMax[o.id]; C.offCount[gg.id] += C.offCount[o.id]; }
    }
    for (const o of G.offs) {
      if (o.rank !== 'gg') continue;
      const kids = C.kids[o.id];
      if (kids.length) { let sx = 0, sy = 0; for (const k of kids) { sx += k.x; sy += k.y; } o.x = sx / kids.length; o.y = sy / kids.length; }
    }
    return C;
  }
  S.cache = () => C || rebuildCache();

  function addEvent(text, side, x, y) {
    S.events.unshift({ t: G.time, text, side, x, y });
    if (S.events.length > 30) S.events.length = 30;
  }
  S.log = addEvent;

  // ---------- Setup ----------
  const COMP_FRONT = [
    ['inf', 'inf', 'inf', 'veh', 'veh', 'arty'],
    ['inf', 'inf', 'inf', 'inf', 'veh', 'arty'],
    ['inf', 'inf', 'veh', 'veh', 'veh', 'inf'],
    ['inf', 'inf', 'inf', 'veh', 'arty', 'arty']
  ];
  const COMP_REAR = [
    ['inf', 'inf', 'inf', 'veh', 'veh'],
    ['inf', 'inf', 'inf', 'veh', 'arty'],
    ['inf', 'inf', 'inf', 'inf', 'veh']
  ];

  function addSquad(cap, type, hp) {
    const d = U[type];
    const u = { id: nid(), side: cap.side, type, cap: cap.id, x: cap.x, y: cap.y, hp: hp || d.hp, maxHp: d.hp, cd: Math.random() * 0.8, ox: 0, oy: 0, seed: Math.random() * 1000 };
    G.units.push(u);
    return u;
  }

  function createCaptain(gen, locId, comp) {
    const loc = W.locs[locId];
    const names = CAP_NAMES[gen.side];
    const cap = {
      id: nid(), side: gen.side, rank: 'cap', name: names[G.capNameIdx[gen.side]++ % names.length],
      style: gen.style, up: gen.id, theater: gen.theater, region: loc.region,
      loc: locId, targetLoc: locId, path: [], x: loc.x, y: loc.y,
      stance: 'hold', reason: null, hidden: false, ambushReady: false, inCombat: false,
      peakStr: comp.reduce((a, t) => a + U[t].str, 0), orderLock: 0, face: gen.side === 0 ? -Math.PI / 2 : Math.PI / 2,
      slot: 0, formKey: ''
    };
    G.offs.push(cap);
    for (const t of comp) addSquad(cap, t);
    return cap;
  }

  S.newGame = function (seed) {
    W = GF.generateWorld(seed || 42);
    S.W = W;
    S.fx.length = 0; S.events.length = 0;
    G = S.G = {
      v: 2, seed: W.seed, time: 0, nid: 1, speed: 0.5, paused: false, calmUntil: 60,
      supply: [260, 260], losses: [0, 0], offs: [], units: [], convoys: [], warnings: [],
      reserves: {}, winner: -1, aiTimer: 0, offTimer: 0, incTimer: 0, reinfTimer: 0,
      capNameIdx: [0, 0],
      locsState: W.locs.map(l => ({ owner: l.owner, fort: l.fort, cap: l.cap })),
      stats: { reasons: { 0: {}, 1: {} }, attacks: { 0: 0, 1: 0 }, badAttacks: { 0: 0, 1: 0 }, retreats: { 0: 0, 1: 0 }, proposals: 0, captures: { 0: 0, 1: 0 }, reinf: { 0: 0, 1: 0 } },
      blueMode: 'manual'
    };
    for (const loc of W.locs) if (loc.type === 'base') G.reserves[loc.id] = [{ type: 'inf' }, { type: 'inf' }, { type: 'veh' }, { type: 'arty' }, { type: 'inf' }, { type: 'veh' }];

    for (let ti = 0; ti < 4; ti++) {
      for (let side = 0; side < 2; side++) {
        const gg = {
          id: nid(), side, rank: 'gg', name: GG_NAMES[side][ti], style: STYLE_LIST[(ti + side * 2) % 4], up: 0,
          theater: ti, region: -1, x: 0, y: 0, auto: side === 1, stance: 'hold', targetReg: -1, reason: null,
          proposal: null, prepAttack: null, needsHelp: false, helpComing: 0, lastAttack: -999
        };
        G.offs.push(gg);
        // rear row: blue row 3, red row 0. front row: blue row 2, red row 1
        const rear = ti * 4 + (side === 0 ? 3 : 0);
        const front = ti * 4 + (side === 0 ? 2 : 1);
        [[rear, false], [front, true]].forEach(([rid, isFront], gi) => {
          const reg = W.regions[rid];
          const gen = {
            id: nid(), side, rank: 'gen', name: GEN_NAMES[side][ti * 2 + gi], style: isFront ? gg.style : STYLE_LIST[(ti + gi + 1) % 4],
            up: gg.id, theater: ti, region: rid, homeRegion: rid, x: reg.cx, y: reg.cy, stance: 'hold', targetReg: rid,
            targetLoc: reg.locs[0], reason: null, needsHelp: false, helpComing: 0, orderLock: 0, front: isFront, peakStr: 0, retreatUntil: 0
          };
          G.offs.push(gen);
          const n = isFront ? 4 : 3;
          const comps = isFront ? COMP_FRONT : COMP_REAR;
          // spread captains over the region's key locations, front captains prefer crossings/passes
          const order = reg.locs.slice().sort((a, b) => {
            const sc = l => (['crossing', 'pass'].includes(W.locs[l].type) ? 3 : W.locs[l].type === 'base' ? 2 : 1) + (isFront ? frontness(l, side) : 0);
            return sc(b) - sc(a);
          });
          for (let ci = 0; ci < n; ci++) {
            const cap = createCaptain(gen, order[ci % order.length], comps[ci % comps.length]);
            cap.slot = ci;
          }
        });
      }
    }
    rebuildCache();
    for (const o of G.offs) if (o.rank === 'gen') o.peakStr = C.offStr[o.id];
    layoutAll(true);
    addEvent('War begun. Calm opening: review your 4 Grand Generals.', 0, W.W / 2, W.H / 2);
    return G;
  };
  function frontness(lid, side) {
    // closer to the front river => higher
    const l = W.locs[lid];
    return -Math.abs(l.y - W.H * 0.5) / 1000;
  }

  // ---------- Queries ----------
  S.getOfficer = id => (C && C.off[id]) || (G && G.offs.find(o => o.id === id)) || null;
  S.getChildren = id => (C && C.kids[id]) || [];
  S.getCaptainsUnder = function (offId) {
    const o = S.getOfficer(offId);
    if (!o) return [];
    if (o.rank === 'cap') return [o];
    if (o.rank === 'gen') return (C.kids[o.id] || []).slice();
    const out = [];
    for (const g of (C.kids[o.id] || [])) for (const c of (C.kids[g.id] || [])) out.push(c);
    return out;
  };
  S.getSquadsUnder = function (offId) {
    const out = [];
    for (const c of S.getCaptainsUnder(offId)) for (const u of (C.squads[c.id] || [])) out.push(u);
    return out;
  };
  S.strength = id => (C && C.offStr[id]) || 0;

  S.getValidTargets = function (offId) {
    const o = S.getOfficer(offId);
    if (!o || o.side !== 0) return { regions: [], locs: [], officers: [] };
    if (o.rank === 'gg') {
      const regs = new Set(W.theaters[o.theater].regions);
      for (const rid of W.theaters[o.theater].regions) for (const a of W.regions[rid].adj) regs.add(a);
      const officers = G.offs.filter(x => x.rank === 'gg' && x.side === 1 && Math.abs(x.theater - o.theater) <= 1).map(x => x.id);
      return { regions: Array.from(regs), locs: [], officers };
    }
    if (o.rank === 'gen') {
      const regs = [o.region].concat(W.regions[o.region].adj);
      const locs = [];
      for (const rid of regs) for (const lid of W.regions[rid].locs) locs.push(lid);
      const officers = G.offs.filter(x => x.rank === 'gen' && x.side === 1 && regs.includes(x.region)).map(x => x.id);
      for (const x of G.offs) if (x.rank === 'cap' && x.side === 1 && regs.includes(x.region)) officers.push(x.id);
      return { regions: regs, locs, officers };
    }
    const regs = [o.region].concat(W.regions[o.region].adj);
    const locs = [];
    for (const rid of regs) for (const lid of W.regions[rid].locs) locs.push(lid);
    const officers = G.offs.filter(x => x.rank === 'cap' && x.side === 1 && regs.includes(x.region)).map(x => x.id);
    return { regions: regs, locs, officers };
  };

  // ---------- Orders ----------
  function setCapTarget(cap, stance, locId, reason) {
    const loc = W.locs[locId];
    if (!loc) return;
    cap.stance = stance;
    cap.reason = reason || null;
    if (cap.targetLoc !== locId || !cap.path.length) {
      if (cap.loc !== locId) cap.path = W.locPath(cap.loc, locId).slice(1);
      else cap.path = [];
    }
    cap.targetLoc = locId;
    cap.hidden = stance === 'hide' || stance === 'ambush';
    cap.ambushReady = stance === 'ambush' || (stance === 'hide' && cap.style === 'ambusher');
    cap.formKey = '';
  }

  function locScoreFor(gen, lid, stance) {
    const l = W.locs[lid];
    let s = 1;
    if (['crossing', 'pass'].includes(l.type)) s += 2.2;
    if (l.type === 'hill') s += 1.4;
    if (l.type === 'woods') s += gen.style === 'ambusher' ? 2.6 : 0.8;
    if (l.type === 'town') s += 0.8;
    if (l.type === 'base') s += 1.2;
    // prefer positions toward the enemy when front
    const frontY = W.H * 0.5;
    s += -Math.abs(l.y - frontY) / 1400;
    if (stance === 'ambush' && (l.type === 'woods' || W.terrainAt(l.x, l.y).inWoods)) s += 1.5;
    return s;
  }

  function assignCaptains(gen, stance, regionId, focusLoc, reason) {
    const caps = (C.kids[gen.id] || []).filter(c => c.rank === 'cap');
    if (!caps.length) return;
    const reg = W.regions[regionId];
    let locs = reg.locs.slice();
    if (stance === 'attack' || stance === 'advance') {
      const main = focusLoc >= 0 && locs.includes(focusLoc) ? focusLoc : locs.slice().sort((a, b) => locScoreFor(gen, b, stance) - locScoreFor(gen, a, stance))[0];
      const sides = locs.filter(l => l !== main);
      caps.forEach((cap, i) => {
        let lid = main;
        if (gen.style === 'flanker' && caps.length >= 3 && i === caps.length - 1 && sides.length) lid = sides[0];
        else if (gen.style === 'ambusher' && i === caps.length - 1 && sides.length) {
          const w = sides.find(l => W.locs[l].type === 'woods'); if (w !== undefined && stance === 'advance') lid = w;
        }
        else if (i === caps.length - 1 && caps.length >= 4 && sides.length > 1) lid = sides[sides.length - 1]; // one company guards the flank
        setCapTarget(cap, stance === 'advance' ? 'advance' : 'attack', lid, reason);
        cap.orderLock = 20;
      });
    } else {
      const sorted = locs.slice().sort((a, b) => locScoreFor(gen, b, stance) - locScoreFor(gen, a, stance));
      if (focusLoc >= 0 && sorted.includes(focusLoc)) { sorted.splice(sorted.indexOf(focusLoc), 1); sorted.unshift(focusLoc); }
      caps.forEach((cap, i) => {
        const lid = sorted[i % sorted.length];
        let st = stance;
        if (stance === 'hold' && gen.style === 'ambusher' && W.locs[lid].type === 'woods' && i === caps.length - 1) st = 'ambush';
        setCapTarget(cap, st, lid, reason);
        cap.orderLock = 20;
      });
    }
  }

  S.orderCaptain = function (capId, stance, targetLocId, reason) {
    const cap = S.getOfficer(capId);
    if (!cap || cap.rank !== 'cap') return false;
    setCapTarget(cap, stance, targetLocId, reason || 'player');
    cap.orderLock = 30;
    const loc = W.locs[targetLocId];
    S.fx.push({ type: 'ping', x: loc.x, y: loc.y, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.7 });
    return true;
  };

  S.orderGeneral = function (genId, stance, targetRegId, targetLocId, reason) {
    const gen = S.getOfficer(genId);
    if (!gen || gen.rank !== 'gen') return false;
    const reg = W.regions[targetRegId >= 0 ? targetRegId : gen.region];
    if (!reg) return false;
    gen.stance = stance; gen.targetReg = reg.id;
    gen.targetLoc = targetLocId >= 0 ? targetLocId : -1;
    gen.reason = reason || 'player';
    gen.orderLock = reason === 'player' || !reason ? 60 : 30;
    gen.region = reg.id;
    assignCaptains(gen, stance, reg.id, gen.targetLoc, gen.reason);
    const tl = gen.targetLoc >= 0 ? W.locs[gen.targetLoc] : { x: reg.cx, y: reg.cy };
    S.fx.push({ type: 'ping', x: tl.x, y: tl.y, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.8 });
    return true;
  };

  function enemyFrontRegion(theater, side) { return theater * 4 + (side === 0 ? 1 : 2); }
  function ownFrontRegion(theater, side) { return theater * 4 + (side === 0 ? 2 : 1); }

  S.orderGrandGeneral = function (ggId, stance, targetRegId, reason) {
    const gg = S.getOfficer(ggId);
    if (!gg || gg.rank !== 'gg') return false;
    const reg = W.regions[targetRegId];
    if (!reg) return false;
    gg.stance = stance; gg.targetReg = targetRegId; gg.reason = reason || 'player'; gg.proposal = null;
    const gens = (C.kids[gg.id] || []).slice();
    if (!gens.length) return false;
    gens.sort((a, b) => dist(a.x, a.y, reg.cx, reg.cy) - dist(b.x, b.y, reg.cx, reg.cy));
    const lead = gens.find(g => g.front) || gens[0];
    const focus = reg.locs.slice().sort((a, b) => locScoreFor(lead, b, stance) - locScoreFor(lead, a, stance))[0];
    S.orderGeneral(lead.id, stance, targetRegId, focus, gg.reason);
    lead.orderLock = 90;
    if (stance === 'attack') {
      gg.lastAttack = G.time;
      G.stats.attacks[gg.side]++;
      if (gg.reason !== 'player') {
        const lead = (C.kids[gg.id] || []).find(g => g.front);
        const mine = (C.kids[gg.id] || []).reduce((t, g) => t + (g.stance === 'attack' || g === lead ? C.offStr[g.id] : 0), 0);
        if (lead && mine < C.regStr[targetRegId][other(gg.side)] * 0.8) G.stats.badAttacks[gg.side]++;
      }
      const rc = G.stats.reasons[gg.side]; rc[gg.reason] = (rc[gg.reason] || 0) + 1;
      // supporting general moves up to the vacated front if it is safe
      const sup = gens.find(g => g !== lead);
      if (sup && !sup.front || (sup && sup.region !== ownFrontRegion(gg.theater, gg.side) && lead.region !== ownFrontRegion(gg.theater, gg.side))) {
        // no-op
      }
      if (sup && sup.region !== lead.homeRegion && lead.region !== sup.region && C.regStr[lead.homeRegion][other(gg.side)] < 1) {
        // keep reserve general home unless its own region is safe and front is empty
      }
    }
    S.fx.push({ type: 'ping', x: reg.cx, y: reg.cy, col: stance === 'attack' ? '#ff6b6b' : '#4ecdc4', t: 0, dur: 0.9 });
    return true;
  };

  S.toggleGGAuto = function (ggId) {
    const gg = S.getOfficer(ggId);
    if (!gg || gg.rank !== 'gg' || gg.side !== 0) return false;
    gg.auto = !gg.auto;
    if (gg.auto && gg.proposal) S.approveProposal(gg.id);
    return gg.auto;
  };
  S.setBlueMode = function (mode) {
    G.blueMode = mode;
    for (const o of G.offs) if (o.rank === 'gg' && o.side === 0) o.auto = mode === 'auto';
  };
  S.approveProposal = function (ggId) {
    const gg = S.getOfficer(ggId);
    if (!gg || !gg.proposal) return false;
    const p = gg.proposal; gg.proposal = null;
    S.orderGrandGeneral(gg.id, 'attack', p.targetReg, p.reason);
    if (p.supportId) commitSupport(S.getOfficer(p.supportId), p.targetReg, p.reason);
    addEvent(gg.name + ': offensive approved', 0, W.regions[p.targetReg].cx, W.regions[p.targetReg].cy);
    return true;
  };
  S.dismissProposal = function (ggId) { const gg = S.getOfficer(ggId); if (gg) { gg.proposal = null; gg.dismissedUntil = G.time + 60; } };

  // ---------- Reinforcements ----------
  function destGeneral(target) {
    if (target.rank === 'gg') {
      const gens = (C.kids[target.id] || []).slice();
      if (!gens.length) return null;
      gens.sort((a, b) => (b.needsHelp ? 1 : 0) - (a.needsHelp ? 1 : 0) || C.offStr[a.id] - C.offStr[b.id]);
      return gens[0];
    }
    if (target.rank === 'cap') return S.getOfficer(target.up);
    return target;
  }

  S.sendReinforcements = function (fromKind, fromId, toOffId) {
    const target = S.getOfficer(toOffId);
    if (!target) return false;
    const destGen = destGeneral(target);
    if (!destGen) return false;
    const destCap = target.rank === 'cap' ? target : null;
    const destLocId = destCap ? destCap.targetLoc : (destGen.targetLoc >= 0 ? destGen.targetLoc : W.regions[destGen.region].locs[0]);
    let squads = [], startLocId = -1, fromName = '';
    if (fromKind === 'base') {
      const loc = W.locs[fromId];
      if (!loc || loc.owner !== target.side) return false;
      const pool = G.reserves[fromId] || [];
      if (!pool.length) return false;
      squads = pool.splice(0, Math.min(6, pool.length)).map(s => ({ type: s.type }));
      startLocId = fromId; fromName = loc.name;
    } else if (fromKind === 'officer') {
      const src = S.getOfficer(fromId);
      if (!src || src.side !== target.side || src.id === target.id) return false;
      const caps = S.getCaptainsUnder(src.id).slice().sort((a, b) => C.squads[b.id].length - C.squads[a.id].length);
      for (const cap of caps) {
        const list = C.squads[cap.id];
        while (list.length > 3 && squads.length < 4) {
          const u = list.pop();
          const idx = G.units.indexOf(u); if (idx >= 0) G.units.splice(idx, 1);
          squads.push({ type: u.type, hp: u.hp });
          if (startLocId < 0) startLocId = cap.loc;
        }
        if (squads.length >= 4) break;
      }
      if (!squads.length) return false;
      fromName = src.name;
    }
    if (!squads.length || startLocId < 0) return false;
    const path = W.locPath(startLocId, destLocId);
    const st = W.locs[startLocId];
    G.convoys.push({ id: nid(), side: target.side, fromLocId: startLocId, fromName, toOffId: destGen.id, toCapId: destCap ? destCap.id : 0, toName: target.name, squads, path, pathIdx: Math.min(1, path.length - 1), x: st.x, y: st.y, speed: 95 });
    if (path.length <= 1) G.convoys[G.convoys.length - 1].pathIdx = 1;
    destGen.helpComing = (destGen.helpComing || 0) + squads.length;
    destGen.needsHelp = false;
    G.stats.reinf[target.side]++;
    addEvent(squads.length + ' squads sent: ' + fromName + ' → ' + target.name, target.side, st.x, st.y);
    return true;
  };

  S.recruit = function (baseLocId, unitType) {
    const loc = W.locs[baseLocId], d = U[unitType];
    if (!loc || loc.type !== 'base' || loc.owner !== 0 || !d) return false;
    if (G.supply[0] < d.cost) return false;
    G.supply[0] -= d.cost;
    (G.reserves[baseLocId] = G.reserves[baseLocId] || []).push({ type: unitType });
    return true;
  };
  S.fortify = function (locId) {
    const loc = W.locs[locId];
    if (!loc || loc.owner !== 0 || loc.fort >= 2 || G.supply[0] < 60) return false;
    G.supply[0] -= 60; loc.fort++; G.locsState[locId].fort = loc.fort;
    return true;
  };

  // ---------- Formations: captains place squads by order & style ----------
  function nearestEnemy(cap, maxD) {
    let best = null, bd = maxD;
    for (const o of G.offs) {
      if (o.rank !== 'cap' || o.side === cap.side) continue;
      const d = dist(cap.x, cap.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function computeFormation(cap) {
    const squads = C.squads[cap.id] || [];
    const n = squads.length;
    if (!n) return;
    // facing: toward target if moving, else toward nearest enemy, else toward enemy half
    let fx = 0, fy = cap.side === 0 ? -1 : 1;
    const moving = cap.path.length > 0;
    if (moving) {
      const t = W.locs[cap.path[0]]; fx = t.x - cap.x; fy = t.y - cap.y;
    } else {
      const e = nearestEnemy(cap, 1400);
      if (e) { fx = e.x - cap.x; fy = e.y - cap.y; }
      else if (cap.targetLoc !== cap.loc) { const t = W.locs[cap.targetLoc]; fx = t.x - cap.x; fy = t.y - cap.y; }
    }
    const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
    const want = Math.atan2(fy, fx);
    let df = want - cap.face; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
    cap.face += df * 0.25;
    fx = Math.cos(cap.face); fy = Math.sin(cap.face);
    const rx = -fy, ry = fx; // right vector

    const st = cap.stance, style = cap.style;
    const inf = squads.filter(u => u.type === 'inf'), veh = squads.filter(u => u.type === 'veh'), art = squads.filter(u => u.type === 'arty');
    const put = (u, lat, fwd) => { u.ox = rx * lat + fx * fwd; u.oy = ry * lat + fy * fwd; };
    const line = (arr, fwd, spacing) => { const m = arr.length; arr.forEach((u, i) => put(u, (i - (m - 1) / 2) * spacing, fwd)); };

    if (moving && st !== 'attack') {
      // column on the road
      squads.forEach((u, i) => put(u, ((i % 2) - 0.5) * 34, -Math.floor(i / 2) * 40 + 40));
    } else if (st === 'ambush' || st === 'hide') {
      // tucked into cover: compact, staggered, artillery hidden behind
      const all = inf.concat(veh);
      all.forEach((u, i) => { const a = i * 2.4; put(u, Math.cos(a) * (30 + i * 7), Math.sin(a) * (22 + i * 5) - 10); });
      line(art, -70, 50);
    } else if (st === 'attack' || (st === 'advance' && moving)) {
      if (style === 'flanker') {
        // arc swinging to one flank: infantry pin in front, tanks & some infantry on the arc
        line(inf.slice(0, Math.ceil(inf.length / 2)), 40, 46);
        const wing = inf.slice(Math.ceil(inf.length / 2)).concat(veh);
        const side = cap.slot % 2 === 0 ? 1 : -1;
        wing.forEach((u, i) => { const a = (i + 1) / (wing.length + 1) * 1.3; put(u, side * (90 + Math.sin(a) * 150), 30 + (1 - Math.cos(a)) * 60 + i * 8); });
        line(art, -110, 56);
      } else if (style === 'spearhead') {
        // wedge: tanks at the tip
        veh.forEach((u, i) => put(u, (i - (veh.length - 1) / 2) * 50, 80 - Math.abs(i - (veh.length - 1) / 2) * 20));
        inf.forEach((u, i) => { const side = i % 2 ? 1 : -1; const k = Math.floor(i / 2) + 1; put(u, side * k * 48, 40 - k * 34); });
        line(art, -130, 56);
      } else if (style === 'ambusher') {
        // loose skirmish line, tanks on edges
        inf.forEach((u, i) => put(u, (i - (inf.length - 1) / 2) * 62, 30 + (i % 2) * 26));
        veh.forEach((u, i) => put(u, (i % 2 ? 1 : -1) * (inf.length * 32 + 30), -10));
        line(art, -120, 56);
      } else {
        // defender: disciplined line, tanks in support just behind
        line(inf, 40, 46); line(veh, -20, 60); line(art, -120, 56);
      }
    } else if (st === 'retreat') {
      squads.forEach((u, i) => put(u, ((i % 3) - 1) * 36, -Math.floor(i / 3) * 36));
    } else {
      // hold: defensive line facing the enemy, tanks behind the infantry, artillery further back
      line(inf, 30, 44);
      line(veh, -40, 62);
      line(art, -125, 56);
      if (style === 'defender') { /* tighter */ inf.forEach(u => { u.ox *= 0.9; u.oy *= 0.9; }); }
    }
    cap.formKey = st + style + (moving ? 'm' : 's');
  }

  function layoutAll(snap) {
    for (const o of G.offs) if (o.rank === 'cap') {
      computeFormation(o);
      if (snap) for (const u of C.squads[o.id]) { u.x = o.x + u.ox; u.y = o.y + u.oy; }
    }
  }

  // ---------- Movement ----------
  function isVisible(x, y, vr) {
    if (!vr) return true;
    return x >= vr.x0 - 600 && x <= vr.x1 + 600 && y >= vr.y0 - 600 && y <= vr.y1 + 600;
  }

  function stepCapMove(cap, dt, visible) {
    const squads = C.squads[cap.id] || [];
    if (!squads.length) return;
    if (cap.path.length) {
      const nx = W.locs[cap.path[0]];
      const dx = nx.x - cap.x, dy = nx.y - cap.y, d = Math.hypot(dx, dy);
      let sp = 46; for (const u of squads) if (U[u.type].speed < sp) sp = U[u.type].speed;
      sp *= 1.3;
      if (cap.inCombat && cap.stance !== 'retreat') sp *= 0.35;
      if (d <= sp * dt + 12) { cap.x = nx.x; cap.y = nx.y; cap.loc = cap.path.shift(); cap.region = W.locs[cap.loc].region; }
      else { cap.x += dx / d * sp * dt; cap.y += dy / d * sp * dt; }
    } else {
      // spread companies sharing a location so they don't stack
      const mates = C.locCaps[cap.loc].filter(c => c.side === cap.side && !c.path.length);
      if (mates.length > 1) {
        const idx = mates.indexOf(cap);
        const l = W.locs[cap.loc];
        const a = (idx / mates.length) * Math.PI * 2 + cap.side * 0.7;
        const tx = l.x + Math.cos(a) * 150, ty = l.y + Math.sin(a) * 150;
        cap.x += (tx - cap.x) * Math.min(1, dt * 0.6);
        cap.y += (ty - cap.y) * Math.min(1, dt * 0.6);
      }
    }
    computeFormation(cap);
    if (visible) {
      for (const u of squads) {
        const tx = cap.x + u.ox, ty = cap.y + u.oy;
        const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
        if (d > 3) { const sp = U[u.type].speed * 1.5; const s = Math.min(d, sp * dt); u.x += dx / d * s; u.y += dy / d * s; }
      }
    } else {
      for (const u of squads) { u.x = cap.x + u.ox; u.y = cap.y + u.oy; }
    }
  }

  // ---------- Combat ----------
  function defenseMult(cap) {
    const loc = W.locs[cap.loc];
    let m = 1;
    const defending = cap.stance !== 'attack' && cap.stance !== 'advance' && !cap.path.length;
    if (defending) { m *= LOC_TYPES[loc.type].def; m *= 1 + loc.fort * 0.14; }
    const t = W.terrainAt(cap.x, cap.y);
    if (t.inWoods) m *= 1.15;
    if (t.onHill) m *= 1.12;
    m *= STYLES[cap.style].defBonus;
    return m;
  }
  function attackMult(cap) {
    let m = STYLES[cap.style].atkBonus;
    if (cap.ambushReady) m *= 1.45 * STYLES[cap.style].ambushBonus;
    return m;
  }
  const DMG = 0.42; // slow fights

  function stepCombat(dt, vr) {
    // spatial buckets of captains
    const caps = G.offs.filter(o => o.rank === 'cap' && C.squads[o.id].length);
    for (const c of caps) c.inCombat = false;
    for (const cap of caps) {
      const vis = isVisible(cap.x, cap.y, vr);
      const foes = [];
      for (const oc of caps) {
        if (oc.side === cap.side) continue;
        if (dist(cap.x, cap.y, oc.x, oc.y) < 520) foes.push(oc);
      }
      if (!foes.length) continue;
      if (cap.hidden) {
        if (!foes.some(f => dist(cap.x, cap.y, f.x, f.y) < 260)) continue;
        cap.hidden = false;
      }
      cap.inCombat = true;
      const am = attackMult(cap);
      let fired = false;
      for (const u of C.squads[cap.id]) {
        u.cd -= dt;
        if (u.cd > 0) continue;
        const d = U[u.type];
        let best = null, bestCap = null, bd = d.range + 80;
        for (const fc of foes) {
          if (fc.hidden) continue;
          for (const eu of C.squads[fc.id]) {
            const dd = dist(u.x, u.y, eu.x, eu.y);
            if (dd < bd) { bd = dd; best = eu; bestCap = fc; }
          }
        }
        if (!best) { u.cd = 0.3; continue; }
        best.hp -= d.dps * DMG * am / defenseMult(bestCap);
        u.cd = 0.9 + Math.random() * 0.3;
        fired = true;
        if (vis && S.fx.length < 160) S.fx.push({ type: u.type === 'arty' ? 'shell' : 'tracer', x1: u.x, y1: u.y, x2: best.x, y2: best.y, side: u.side, t: 0, dur: u.type === 'arty' ? 0.45 : 0.22 });
        if (best.hp <= 0 && !best.counted) { best.counted = true; G.losses[best.side]++; if (vis) S.fx.push({ type: 'boom', x: best.x, y: best.y, side: best.side, t: 0, dur: 0.45 }); }
      }
      if (fired && cap.ambushReady) cap.ambushReady = false;
    }
  }

  // ---------- Captures ----------
  function stepCaptures(dt) {
    for (let i = 0; i < W.locs.length; i++) {
      const loc = W.locs[i];
      const b = C.locStr[i][0], rr = C.locStr[i][1];
      if (b > 0.2 && rr < 0.2 && loc.cap < 100) {
        loc.cap = clamp(loc.cap + dt * (4 + b), -100, 100);
        if (loc.cap >= 100 && loc.owner !== 0) { loc.owner = 0; G.stats.captures[0]++; addEvent('Captured ' + loc.name, 0, loc.x, loc.y); }
      } else if (rr > 0.2 && b < 0.2 && loc.cap > -100) {
        loc.cap = clamp(loc.cap - dt * (4 + rr), -100, 100);
        if (loc.cap <= -100 && loc.owner !== 1) { loc.owner = 1; G.stats.captures[1]++; addEvent('Red captured ' + loc.name, 1, loc.x, loc.y); }
      }
      G.locsState[i].owner = loc.owner; G.locsState[i].cap = loc.cap; G.locsState[i].fort = loc.fort;
    }
    let cnt = [0, 0];
    for (const reg of W.regions) {
      let b = 0;
      for (const lid of reg.locs) if (W.locs[lid].owner === 0) b++;
      if (b >= 3) reg.owner = 0; else if (b <= 1) reg.owner = 1;
      cnt[reg.owner]++;
    }
    // win: hold 13+ regions, or all 4 enemy rear bases
    const rearBases = s => W.locs.filter(l => l.type === 'base' && W.regions[l.region].row === (s === 0 ? 3 : 0));
    if (cnt[0] >= 12 || rearBases(1).every(l => l.owner === 0)) G.winner = 0;
    else if (cnt[1] >= 12 || rearBases(0).every(l => l.owner === 1)) G.winner = 1;
    if (G.winner < 0 && G.time > 3600) G.winner = cnt[0] > cnt[1] ? 0 : cnt[1] > cnt[0] ? 1 : 2; // time limit: most regions
  }

  // ---------- Officer AI ----------
  function convoyETA(genId, side) {
    let best = 999;
    for (const cv of G.convoys) {
      if (cv.side !== side || cv.toOffId !== genId) continue;
      let rem = 0, px = cv.x, py = cv.y;
      for (let i = cv.pathIdx; i < cv.path.length; i++) { const l = W.locs[cv.path[i]]; rem += dist(px, py, l.x, l.y); px = l.x; py = l.y; }
      best = Math.min(best, rem / cv.speed);
    }
    return best;
  }

  // strength a side can bring to a region: generals in it + adjacent generals in same theater
  // Enemy strength that can defend region rid: troops standing in it, troops moving into it,
  // plus nearby enemy generals in the same theater (partial weight).
  function enemyDefenders(rid, foe) {
    let s = C.regStr[rid][foe];
    for (const c of G.offs) {
      if (c.rank !== 'cap' || c.side !== foe || !c.path.length) continue;
      const dest = W.locs[c.path[c.path.length - 1]];
      if (dest.region === rid && c.region !== rid) s += C.offStr[c.id];
    }
    let near = 0;
    for (const g of G.offs) {
      if (g.rank !== 'gen' || g.side !== foe || g.region === rid) continue;
      if (W.regions[rid].adj.includes(g.region) && W.regions[g.region].theater === W.regions[rid].theater) near += C.offStr[g.id];
    }
    return { here: s, total: s + near * 0.35 };
  }
  function forceNear(rid, side) { return enemyDefenders(rid, side).total; }

  function attackReason(gen, targetReg) {
    const side = gen.side, foe = other(side);
    const my = C.offStr[gen.id] || 0;
    const ed = enemyDefenders(targetReg, foe);
    const enemy = ed.total;
    const st = STYLES[gen.style];
    if (my < 3) return null;
    if (G.time < (gen.noAttackUntil || 0)) return null;
    if (ed.here < 1.5 && my >= 3 && my >= enemy * 1.0) return 'seize';
    if (my >= Math.max(4, enemy * st.atkRatio)) return 'edge';
    if (my < enemy * 0.85) return null; // never attack clearly outnumbered
    if (convoyETA(gen.id, side) < 30 && my + 3 >= enemy * 1.1) return 'timed';
    const foeGens = G.offs.filter(g => g.rank === 'gen' && g.side === foe && (g.region === targetReg || W.regions[targetReg].adj.includes(g.region)));
    if (foeGens.some(fg => convoyETA(fg.id, foe) < 40) && my >= enemy * 0.95) return 'preempt';
    const foeBasePool = W.locs.some(l => l.type === 'base' && l.owner === foe && l.theater === gen.theater && (G.reserves[l.id] || []).length >= 4);
    if (foeBasePool && foeGens.some(fg => fg.needsHelp) && my >= enemy * 1.0) return 'preempt';
    if (foeGens.some(fg => fg.stance === 'retreat') && my >= enemy * 0.9) return 'offguard';
    const friendAttacking = G.offs.some(g => g.rank === 'gen' && g.side === side && g.id !== gen.id && g.stance === 'attack' && Math.abs(g.theater - gen.theater) === 1);
    if (friendAttacking && my >= enemy * 0.95) return (gen.style === 'flanker' || gen.style === 'ambusher') ? 'feint' : 'pin';
    return null;
  }
  S.attackReason = attackReason;

  // Rear general joins a planned offensive when the front general alone has no edge.
  function supportFor(gg, gen) {
    return (C.kids[gg.id] || []).find(g => g !== gen && !g.front && g.stance !== 'retreat' && g.stance !== 'attack' && C.offStr[g.id] >= 4 && G.time >= (g.noAttackUntil || 0));
  }
  function planReason(gg, gen, tr) {
    const r0 = attackReason(gen, tr);
    if (r0) return { reason: r0, support: null };
    if (G.time < (gen.noAttackUntil || 0)) return null;
    const sup = supportFor(gg, gen);
    if (!sup || !gen.front) return null;
    const side = gen.side, foe = other(side);
    const my = C.offStr[gen.id] + C.offStr[sup.id] * 0.9;
    const enemy = enemyDefenders(tr, foe).total;
    if (my >= Math.max(4, enemy * Math.max(1.2, STYLES[gen.style].atkRatio - 0.08))) return { reason: enemyDefenders(tr, foe).here < 1.5 ? 'seize' : 'edge', support: sup };
    if (my + 3 >= enemy * 1.15 && convoyETA(gen.id, side) < 30) return { reason: 'timed', support: sup };
    return null;
  }

  function commitSupport(sup, targetReg, reason) {
    if (!sup) return;
    S.orderGeneral(sup.id, 'attack', targetReg, -1, reason);
    sup.orderLock = 90;
    sup.supporting = true;
  }
  function launchAttack(gg, gen, targetReg, reason, support) {
    if (gg.side === 0 && !gg.auto) {
      if (G.time < (gg.dismissedUntil || 0)) return;
      if (!gg.proposal || gg.proposal.targetReg !== targetReg) {
        gg.proposal = { targetReg, fromReg: gen.region, genId: gen.id, reason, supportId: support ? support.id : 0, createdAt: G.time };
        G.stats.proposals++;
      }
      return;
    }
    if (gg.side === 1 && !gg.prepAttack) {
      gg.prepAttack = { targetReg, reason, genId: gen.id, supportId: support ? support.id : 0, launchAt: G.time + 25 };
      const tr = W.regions[targetReg];
      G.warnings.push({ id: nid(), theater: gg.theater, regId: targetReg, text: '⚠️ Red massing at ' + tr.name, x: tr.cx, y: tr.cy, until: G.time + 25 });
      addEvent('Red massing for attack on ' + tr.name, 1, tr.cx, tr.cy);
      return;
    }
    if (gg.side === 1) return;
    S.orderGrandGeneral(gg.id, 'attack', targetReg, reason);
    if (support) commitSupport(support, targetReg, reason);
  }

  function stepAI() {
    const calm = G.time < G.calmUntil;
    for (const gg of G.offs) {
      if (gg.rank !== 'gg') continue;
      const side = gg.side, foe = other(side);
      const gens = C.kids[gg.id] || [];
      if (gg.prepAttack) {
        if (G.time >= gg.prepAttack.launchAt) {
          const pa = gg.prepAttack; gg.prepAttack = null;
          const gen = S.getOfficer(pa.genId);
          // re-check: don't launch if situation turned bad
          if (gen && (attackReason(gen, pa.targetReg) || (pa.supportId && planReason(gg, gen, pa.targetReg)))) {
            S.orderGrandGeneral(gg.id, 'attack', pa.targetReg, pa.reason);
            if (pa.supportId) commitSupport(S.getOfficer(pa.supportId), pa.targetReg, pa.reason);
          }
        }
        continue;
      }
      if (calm) continue;
      if (G.time - gg.lastAttack < 45) continue;
      let best = null;
      for (const gen of gens) {
        if (gen.stance === 'retreat' || gen.stance === 'attack') continue;
        if (gen.orderLock > 0 && gen.reason === 'player') continue;
        const cands = [enemyFrontRegion(gg.theater, side)].concat(W.regions[gen.region].adj.filter(r => W.regions[r].theater === gg.theater));
        for (const tr of cands) {
          if (tr === gen.region) continue;
          // only attack ground the enemy holds or contests
          const enemyThere = C.regStr[tr][foe] > 0.5 || W.regions[tr].locs.some(l => l.owner === foe);
          if (!enemyThere) continue;
          if (!gen.front && C.regStr[gen.region][foe] > 0.5) continue;
          const pr = planReason(gg, gen, tr);
          if (pr) { best = { gen, targetReg: tr, reason: pr.reason, support: pr.support }; break; }
        }
        if (best) break;
      }
      if (best) launchAttack(gg, best.gen, best.targetReg, best.reason, best.support);
      else if (gg.proposal && G.time - gg.proposal.createdAt > 50) gg.proposal = null;
      // proposal no longer valid?
      if (gg.proposal) { const g = S.getOfficer(gg.proposal.genId); if (!g || !(attackReason(g, gg.proposal.targetReg) || (gg.proposal.supportId && planReason(gg, g, gg.proposal.targetReg)))) gg.proposal = null; }
    }

    // Generals: help requests, attack outcomes, early withdrawal
    for (const gen of G.offs) {
      if (gen.rank !== 'gen') continue;
      const side = gen.side, foe = other(side);
      const my = C.offStr[gen.id] || 0;
      gen.peakStr = Math.max(gen.peakStr * 0.999, my);
      let threat = forceNear(gen.region, foe);
      gen.needsHelp = gen.helpComing <= 0 && (my < threat * 0.95 || my < gen.peakStr * 0.55);
      const enemyHere = C.regStr[gen.region][foe];

      if (gen.stance === 'attack') {
        // success: target region mostly ours and no enemy -> press on into the enemy rear if still strong, else hold
        const reg = W.regions[gen.region];
        const owned = reg.locs.filter(l => l.owner === side).length;
        if (gen.attackSince === undefined || gen.attackKey !== gen.targetReg) { gen.attackSince = G.time; gen.attackKey = gen.targetReg; }
        const rear = gen.theater * 4 + (side === 0 ? 0 : 3);
        if (gen.region === gen.targetReg && gen.region !== rear && enemyHere < 0.5 && owned >= 3 && my >= gen.peakStr * 0.7 && G.time > (gen.pressAt || 0)) {
          const enemyRearStr = C.regStr[rear][foe];
          if (my >= Math.max(4, enemyRearStr * 1.15)) {
            gen.targetReg = rear; gen.region = rear; gen.pressAt = G.time + 30;
            gen.targetLoc = W.regions[rear].locs.find(l => W.locs[l].type === 'base') ?? W.regions[rear].locs[0];
            assignCaptains(gen, 'attack', rear, gen.targetLoc, gen.reason || 'edge');
            addEvent(gen.name + ' presses on into ' + W.regions[rear].name, side, gen.x, gen.y);
            continue;
          }
        }
        // stalled attack: no progress for a long time -> stop and hold
        if (G.time - gen.attackSince > 240) {
          gen.stance = 'hold'; gen.reason = null; gen.attackSince = undefined;
          gen.targetReg = gen.region;
          assignCaptains(gen, 'hold', gen.region, -1, null);
          continue;
        }
        if (gen.region === gen.targetReg && enemyHere < 0.5 && owned >= 3) {
          gen.stance = 'hold'; gen.reason = null;
          assignCaptains(gen, 'hold', gen.region, -1, null);
          const gg = C.off[gen.up]; if (gg) { gg.stance = 'hold'; }
          addEvent(gen.name + ' took ' + reg.name + ' and holds it', side, gen.x, gen.y);
        }
        // failing attack: withdraw early
        if (enemyHere > 0.5 && (my < enemyHere * 0.72 || my < gen.peakStr * 0.6)) withdraw(gen, 'attack failed');
      } else if (gen.stance !== 'retreat') {
        if (enemyHere > 0.5 && my < enemyHere * 0.62 && my < gen.peakStr * 0.7) withdraw(gen, 'outnumbered');
      } else if (gen.stance === 'retreat') {
        const arrived = (C.kids[gen.id] || []).every(c => !c.path.length);
        if (arrived && G.time > gen.retreatUntil) { gen.stance = 'hold'; gen.peakStr = my; assignCaptains(gen, 'hold', gen.region, -1, null); }
      }
      // front generals that lost their region fall back: handled by withdraw
    }

    // Captains: local early withdrawal
    for (const cap of G.offs) {
      if (cap.rank !== 'cap') continue;
      const side = cap.side, foe = other(side);
      const my = C.offStr[cap.id] || 0;
      const foeS = C.locStr[cap.loc][foe];
      cap.peakStr = Math.max(cap.peakStr, my);
      if (foeS > 0.5 && my > 0 && my < foeS * 0.55 && my < cap.peakStr * 0.5 && cap.stance !== 'retreat' && !cap.path.length) {
        const safe = W.locs[cap.loc].adj.find(lid => W.locs[lid].owner === side && C.locStr[lid][foe] < 0.3 && W.regions[W.locs[lid].region].theater === cap.theater);
        if (safe !== undefined) { setCapTarget(cap, 'retreat', safe, null); G.stats.retreats[side]++; }
      }
      if (cap.stance === 'retreat' && !cap.path.length && foeS < 0.2) { cap.stance = 'hold'; cap.peakStr = my; }
    }

    G.warnings = G.warnings.filter(w => w.until > G.time);
  }

  function withdraw(gen, why) {
    const side = gen.side, foe = other(side);
    const opts = W.regions[gen.region].adj.filter(rid => W.regions[rid].theater === gen.theater && C.regStr[rid][foe] < 0.5 && W.regions[rid].locs.some(l => W.locs[l].owner === side));
    // prefer own rear
    opts.sort((a, b) => (side === 0 ? W.regions[b].cy - W.regions[a].cy : W.regions[a].cy - W.regions[b].cy));
    const to = opts.length ? opts[0] : gen.homeRegion;
    if (to === gen.region) return;
    gen.stance = 'retreat'; gen.reason = null; gen.region = to; gen.targetReg = to;
    gen.retreatUntil = G.time + 20;
    gen.noAttackUntil = G.time + 150;
    const safeLoc = W.regions[to].locs.slice().sort((a, b) => (W.locs[b].type === 'base' ? 1 : 0) - (W.locs[a].type === 'base' ? 1 : 0))[0];
    for (const cap of (C.kids[gen.id] || [])) setCapTarget(cap, 'retreat', safeLoc, null);
    gen.needsHelp = true;
    G.stats.retreats[side]++;
    addEvent(gen.name + ' withdrew to ' + W.regions[to].name + ' (' + why + ')', side, gen.x, gen.y);
  }

  // ---------- Auto reinforcements (both sides' rear bases feed needy generals) ----------
  function stepAutoReinforce() {
    for (let side = 0; side < 2; side++) {
      // recruit slowly at each owned base
      for (const l of W.locs) {
        if (l.type !== 'base' || l.owner !== side) continue;

        const pool = (G.reserves[l.id] = G.reserves[l.id] || []);
        if (G.supply[side] >= 110 && pool.length < 8) {
          const pick = Math.random() < 0.5 ? 'inf' : Math.random() < 0.6 ? 'veh' : 'arty';
          G.supply[side] -= U[pick].cost + 150; pool.push({ type: pick });
        }
        if (pool.length >= 4) {
          const gens = G.offs.filter(g => g.rank === 'gen' && g.side === side && g.theater === l.theater && g.needsHelp && g.helpComing <= 0);
          if (gens.length) { gens.sort((a, b) => C.offStr[a.id] - C.offStr[b.id]); S.sendReinforcements('base', l.id, gens[0].id); }
        }
      }
    }
  }

  // ---------- Convoys ----------
  function stepConvoys(dt) {
    for (let i = G.convoys.length - 1; i >= 0; i--) {
      const cv = G.convoys[i];
      if (cv.pathIdx >= cv.path.length) {
        const gen = S.getOfficer(cv.toOffId);
        if (gen) {
          gen.helpComing = Math.max(0, gen.helpComing - cv.squads.length);
          let cap = cv.toCapId ? S.getOfficer(cv.toCapId) : null;
          const caps = (C.kids[gen.id] || []).filter(c => c.rank === 'cap');
          if (!cap || !caps.includes(cap)) { caps.sort((a, b) => C.squads[a.id].length - C.squads[b.id].length); cap = caps[0]; }
          if (!cap) cap = createCaptain(gen, W.regions[gen.region].locs[0], []);
          for (const sq of cv.squads) { const u = addSquad(cap, sq.type, sq.hp); u.x = cap.x + (Math.random() - 0.5) * 60; u.y = cap.y + (Math.random() - 0.5) * 60; if (!C.squads[cap.id]) C.squads[cap.id] = []; C.squads[cap.id].push(u); }
          addEvent(cv.squads.length + ' reinforcements joined ' + cv.toName, cv.side, cap.x, cap.y);
        }
        G.convoys.splice(i, 1);
        continue;
      }
      const nl = W.locs[cv.path[cv.pathIdx]];
      const dx = nl.x - cv.x, dy = nl.y - cv.y, d = Math.hypot(dx, dy), s = cv.speed * dt;
      if (d <= s + 8) { cv.x = nl.x; cv.y = nl.y; cv.pathIdx++; } else { cv.x += dx / d * s; cv.y += dy / d * s; }
    }
  }

  // ---------- Step ----------
  S.step = function (rawDt, viewRect) {
    if (!G || G.paused || G.winner >= 0) return;
    const dt = Math.min(0.1, rawDt) * G.speed;
    G.time += dt;
    rebuildCache();
    for (const o of G.offs) if (o.orderLock > 0) o.orderLock = Math.max(0, o.orderLock - dt);
    for (const o of G.offs) if (o.rank === 'cap') stepCapMove(o, dt, isVisible(o.x, o.y, viewRect));
    stepConvoys(dt);
    stepCombat(dt, viewRect);

    const before = G.units.length;
    G.units = G.units.filter(u => u.hp > 0);
    if (G.units.length !== before) rebuildCache();
    for (const o of G.offs) if (o.rank === 'gen') {
      const reg = W.regions[o.region];
      // a general's region follows where most of its captains are
      const kids = C.kids[o.id] || [];
      if (kids.length) {
        const cnt = {};
        for (const k of kids) cnt[k.region] = (cnt[k.region] || 0) + 1;
        let best = o.region, bc = 0;
        for (const k in cnt) if (cnt[k] > bc) { bc = cnt[k]; best = +k; }
        if (o.stance !== 'retreat') o.region = best;
      }
    }

    stepCaptures(dt);

    G.incTimer += dt;
    if (G.incTimer >= 2) {
      const inc = [0, 0];
      for (const l of W.locs) inc[l.owner] += LOC_TYPES[l.type].inc;
      G.supply[0] += inc[0] * 0.35; G.supply[1] += inc[1] * 0.35;
      G.incTimer = 0;
    }
    G.aiTimer += dt;
    if (G.aiTimer >= 2) {
      rebuildCache();
      stepAI();
      G.reinfTimer += G.aiTimer;
      if (G.reinfTimer >= 12) { stepAutoReinforce(); G.reinfTimer = 0; }
      G.aiTimer = 0;
    }
    for (let i = S.fx.length - 1; i >= 0; i--) { S.fx[i].t += rawDt; if (S.fx[i].t >= S.fx[i].dur) S.fx.splice(i, 1); }
  };

  S.serialize = function () { return G ? JSON.stringify(G) : null; };
  S.load = function (json) {
    try {
      const data = JSON.parse(json);
      if (!data || data.v !== 2 || !Array.isArray(data.offs)) return false;
      W = GF.generateWorld(data.seed); S.W = W;
      (data.locsState || []).forEach((ls, i) => { if (W.locs[i]) { W.locs[i].owner = ls.owner; W.locs[i].fort = ls.fort; W.locs[i].cap = ls.cap; } });
      G = S.G = data;
      S.fx.length = 0;
      rebuildCache();
      return true;
    } catch (e) { return false; }
  };
})();
