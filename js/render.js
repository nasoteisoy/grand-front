// Grand Front Renderer: Cached Continent Terrain, Smooth Zoom Tiers, EAW Highlights & Plan Arrows
(function () {
  const GF = window.GF = window.GF || {};
  const { U, STYLES, REASONS, LOC_TYPES, clamp, lerp, dist } = GF;
  const S = GF.Sim;

  const V = GF.View = {
    cam: { x: 6000, y: 4000, z: 0.065 },
    tg:  { x: 6000, y: 4000, z: 0.065 },
    W: 800, H: 600,
    dpr: 1,
    sel: null,        // { kind: 'officer'|'base', id: number }
    hover: null,
    time: 0,
    hitBoxes: [],     // rebuilt each frame for accurate touch hit-testing
    proposalBtns: []  // on-map approve/dismiss hitboxes
  };

  const COL = ['#3fa9ff', '#ff4d5e'];
  const DK  = ['#123b66', '#661822'];
  const LT  = ['#bfe3ff', '#ffc4ca'];

  let cv = null, g = null;
  let terrainCanvas = null;
  let terrainSeed = -1;

  V.init = function (canvas) {
    cv = canvas;
    g = cv.getContext('2d');
    V.resize();
  };

  V.resize = function () {
    if (!cv) return;
    V.dpr = Math.min(2, window.devicePixelRatio || 1);
    V.W = window.innerWidth;
    V.H = window.innerHeight;
    cv.width = Math.round(V.W * V.dpr);
    cv.height = Math.round(V.H * V.dpr);
    cv.style.width = V.W + 'px';
    cv.style.height = V.H + 'px';
  };

  V.fitContinent = function () {
    const zx = (V.W * 0.94) / GF.WORLD_W;
    const zy = (V.H * 0.84) / GF.WORLD_H;
    const z = clamp(Math.min(zx, zy), 0.032, 0.10);
    V.cam.x = V.tg.x = GF.WORLD_W * 0.5;
    V.cam.y = V.tg.y = GF.WORLD_H * 0.5;
    V.cam.z = V.tg.z = z;
  };

  V.zoomTier = function () {
    if (V.cam.z < 0.105) return 'continent';
    if (V.cam.z < 0.34) return 'region';
    return 'battle';
  };

  V.w2s = function (wx, wy) {
    return {
      x: (wx - V.cam.x) * V.cam.z + V.W * 0.5,
      y: (wy - V.cam.y) * V.cam.z + V.H * 0.5
    };
  };

  V.s2w = function (sx, sy) {
    return {
      x: (sx - V.W * 0.5) / V.cam.z + V.cam.x,
      y: (sy - V.H * 0.5) / V.cam.z + V.cam.y
    };
  };

  V.getViewRect = function () {
    const hw = (V.W * 0.5) / V.cam.z;
    const hh = (V.H * 0.5) / V.cam.z;
    return { x0: V.cam.x - hw, y0: V.cam.y - hh, x1: V.cam.x + hw, y1: V.cam.y + hh };
  };

  V.focus = function (wx, wy, z) {
    V.tg.x = clamp(wx, 200, GF.WORLD_W - 200);
    V.tg.y = clamp(wy, 200, GF.WORLD_H - 200);
    if (z) V.tg.z = clamp(z, 0.03, 1.25);
  };

  // ---------- Pre-render Static Continent Terrain ----------
  function buildTerrainCache(W) {
    terrainSeed = W.seed;
    const scale = 0.2; // 12000x8000 -> 2400x1600
    const cw = Math.round(W.W * scale), ch = Math.round(W.H * scale);
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const x = c.getContext('2d');
    x.scale(scale, scale);

    // Deep ocean
    x.fillStyle = '#0e2438';
    x.fillRect(0, 0, W.W, W.H);

    // Coastal shelf glow
    x.fillStyle = '#173a57';
    roundRect(x, 380, 280, W.W - 760, W.H - 560, 260);
    x.fill();

    // Continent landmass clip
    x.save();
    roundRect(x, 480, 360, W.W - 960, W.H - 720, 210);
    x.clip();

    // 4 Theater biome bands
    for (const th of W.theaters) {
      const grad = x.createLinearGradient(th.x0, th.y0, th.x1, th.y1);
      grad.addColorStop(0, th.colors.land);
      grad.addColorStop(0.5, th.colors.land2);
      grad.addColorStop(1, th.colors.land);
      x.fillStyle = grad;
      x.fillRect(0, th.y0 - 40, W.W, (th.y1 - th.y0) + 80);
    }

    // Subtle organic terrain patches
    const r = GF.rng(W.seed * 19 + 7);
    for (let i = 0; i < 140; i++) {
      const px = 500 + r() * (W.W - 1000);
      const py = 400 + r() * (W.H - 800);
      const pr = 180 + r() * 320;
      const ti = clamp(Math.floor((py - 420) / ((W.H - 840) / 4)), 0, 3);
      x.fillStyle = r() < 0.5 ? W.theaters[ti].colors.accent : W.theaters[ti].colors.land;
      x.globalAlpha = 0.14;
      x.beginPath(); x.arc(px, py, pr, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;

    // Hills (layered elevation rings)
    for (const h of W.hills) {
      const hc = W.theaters[h.theater].colors.hill;
      x.fillStyle = hc;
      x.globalAlpha = 0.45;
      x.beginPath(); x.arc(h.x, h.y, h.r, 0, Math.PI * 2); x.fill();
      x.globalAlpha = 0.35;
      x.beginPath(); x.arc(h.x - h.r * 0.1, h.y - h.r * 0.1, h.r * 0.62, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.16)';
      x.lineWidth = 6;
      x.beginPath(); x.arc(h.x, h.y, h.r * 0.78, 0, Math.PI * 2); x.stroke();
    }
    x.globalAlpha = 1;

    // Forests (groves)
    for (const gr of W.groves) {
      const fc = W.theaters[gr.theater].colors.forest;
      x.fillStyle = fc;
      x.globalAlpha = 0.55;
      x.beginPath(); x.arc(gr.x, gr.y, gr.r, 0, Math.PI * 2); x.fill();
      // Cluster bumps
      x.globalAlpha = 0.65;
      for (let k = 0; k < 5; k++) {
        const a = k * 1.25 + gr.x * 0.01;
        x.beginPath();
        x.arc(gr.x + Math.cos(a) * gr.r * 0.42, gr.y + Math.sin(a) * gr.r * 0.42, gr.r * 0.44, 0, Math.PI * 2);
        x.fill();
      }
    }
    x.globalAlpha = 1;

    // Rivers
    for (const riv of W.rivers) {
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.strokeStyle = '#1b5078';
      x.lineWidth = riv.width + 18;
      strokePoly(x, riv.pts);
      x.strokeStyle = '#2c79ad';
      x.lineWidth = riv.width;
      strokePoly(x, riv.pts);
      x.strokeStyle = 'rgba(180,230,255,0.22)';
      x.lineWidth = riv.width * 0.3;
      strokePoly(x, riv.pts);
    }

    // Roads
    for (const rd of W.roads) {
      const a = W.locs[rd.a], b = W.locs[rd.b];
      x.strokeStyle = rd.major ? 'rgba(235, 220, 185, 0.52)' : 'rgba(215, 200, 170, 0.30)';
      x.lineWidth = rd.major ? 18 : 10;
      x.lineCap = 'round';
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
    }

    x.restore();

    // Coastline rim
    x.strokeStyle = 'rgba(220, 240, 255, 0.25)';
    x.lineWidth = 14;
    roundRect(x, 480, 360, W.W - 960, W.H - 720, 210);
    x.stroke();

    terrainCanvas = c;
  }

  function strokePoly(ctx, pts) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- Arrow Drawing with Tactical Reason Icon ----------
  function drawPlanArrow(x1, y1, x2, y2, color, dashed, reasonKey, pulse) {
    const p1 = V.w2s(x1, y1), p2 = V.w2s(x2, y2);
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 16) return;
    const ux = dx / len, uy = dy / len;
    const sx = p1.x + ux * 18, sy = p1.y + uy * 18;
    const ex = p2.x - ux * 20, ey = p2.y - uy * 20;

    g.save();
    g.strokeStyle = color;
    g.lineWidth = pulse ? 4.5 : 3.2;
    g.lineCap = 'round';
    if (dashed) {
      g.setLineDash([10, 7]);
      g.lineDashOffset = -V.time * 28;
    }
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(ex, ey);
    g.stroke();
    g.setLineDash([]);

    // Arrowhead
    const ang = Math.atan2(dy, dx);
    const hs = 11;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(ex + ux * 4, ey + uy * 4);
    g.lineTo(ex - Math.cos(ang - 0.5) * hs, ey - Math.sin(ang - 0.5) * hs);
    g.lineTo(ex - Math.cos(ang + 0.5) * hs, ey - Math.sin(ang + 0.5) * hs);
    g.closePath();
    g.fill();

    // Small reason icon pill at midpoint
    if (reasonKey && REASONS[reasonKey]) {
      const mx = (sx + ex) * 0.5, my = (sy + ey) * 0.5;
      g.fillStyle = 'rgba(10, 18, 28, 0.88)';
      g.strokeStyle = color;
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(mx, my, 12, 0, Math.PI * 2); g.fill(); g.stroke();
      g.font = '13px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(REASONS[reasonKey].icon, mx, my + 0.5);
    }
    g.restore();
  }

  // ---------- Officer Badge (Big, Clear, Strength Bar, Style Icon) ----------
  function drawOfficerBadge(o, str, maxStr, selected, validTarget, isReinforceTarget) {
    const p = V.w2s(o.x, o.y);
    if (p.x < -80 || p.x > V.W + 80 || p.y < -80 || p.y > V.H + 80) return;

    const isGG = o.rank === 'gg', isGen = o.rank === 'gen', isCap = o.rank === 'cap';
    const compact = V.W < 500;
    const w = isGG ? (compact ? 94 : 116) : isGen ? (compact ? 92 : 104) : (compact ? 78 : 86);
    const h = isGG ? (compact ? 36 : 44) : isGen ? (compact ? 34 : 38) : 28;
    const bx = p.x - w * 0.5;
    const by = isCap ? (p.y - h - 26) : (p.y - h * 0.5);
    if (isCap) {
      g.strokeStyle = COL[o.side];
      g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(p.x, by + h); g.lineTo(p.x, p.y - 10); g.stroke();
    }

    // Pulse ring if selected or valid target
    if (selected || validTarget || isReinforceTarget) {
      const pulse = 0.55 + 0.45 * Math.sin(V.time * 6);
      g.save();
      g.strokeStyle = selected ? '#ffffff' : isReinforceTarget ? '#7dffb0' : (o.side === 1 ? '#ff6b6b' : '#ffd166');
      g.lineWidth = selected ? 3.5 : 2.8;
      g.globalAlpha = selected ? 0.95 : 0.45 + 0.5 * pulse;
      roundRect(g, bx - 5, by - 5, w + 10, h + 10, 12);
      g.stroke();
      g.restore();
    }

    // Badge body
    g.fillStyle = o.side === 0 ? 'rgba(13, 38, 68, 0.92)' : 'rgba(68, 16, 26, 0.92)';
    g.strokeStyle = selected ? '#ffffff' : COL[o.side];
    g.lineWidth = selected ? 2.6 : 1.8;
    roundRect(g, bx, by, w, h, 9);
    g.fill(); g.stroke();

    // Rank + Style icon + Name
    const stIcon = STYLES[o.style] ? STYLES[o.style].icon : '';
    const rankIcon = isGG ? '⭐' : isGen ? '🎖️' : (o.stance === 'ambush' ? '🎯' : o.stance === 'hide' ? '🌲' : o.stance === 'retreat' ? '🔙' : '🪖');
    g.fillStyle = '#f2f7ff';
    g.font = (isGG ? '700 12px' : isGen ? '700 11px' : '600 10px') + ' system-ui, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    const label = rankIcon + ' ' + o.name.replace('GG. ', '').replace('Gen. ', '').replace('Capt. ', '');
    g.fillText(label.slice(0, 12), bx + 6, by + (isGG ? 14 : 12));

    // Right-side status icon (Style / Auto / Help)
    g.textAlign = 'right';
    g.font = '11px sans-serif';
    let rightTag = stIcon;
    if (isGG && o.side === 0) rightTag = (o.auto ? '🤖' : '✋') + stIcon;
    g.fillText(rightTag, bx + w - 5, by + (isGG ? 14 : 12));

    // Empire at War-style Strength Bar
    const barX = bx + 6, barY = by + h - (isGG ? 13 : 11), barW = w - 12, barH = isGG ? 7 : 6;
    const ratio = clamp(maxStr > 0 ? str / maxStr : 0, 0, 1);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(g, barX, barY, barW, barH, 3); g.fill();
    g.fillStyle = ratio > 0.55 ? (o.side === 0 ? '#4dc3ff' : '#ff6b78') : (ratio > 0.3 ? '#ffd166' : '#ff4d5e');
    if (ratio > 0.02) {
      roundRect(g, barX, barY, Math.max(4, barW * ratio), barH, 3); g.fill();
    }

    // Strength number tiny pill above/beside
    if (o.needsHelp && o.side === 0 && !o.helpComing) {
      const ny = by - 11;
      g.fillStyle = '#ff9f1c';
      roundRect(g, p.x - 32, ny - 8, 64, 16, 8); g.fill();
      g.fillStyle = '#111';
      g.font = '700 10px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🆘 Help!', p.x, ny);
    } else if (o.helpComing > 0 && o.side === 0) {
      const ny = by - 11;
      g.fillStyle = '#2ec4b6';
      roundRect(g, p.x - 36, ny - 8, 72, 16, 8); g.fill();
      g.fillStyle = '#081b1e';
      g.font = '700 10px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🚚 +' + o.helpComing + ' on way', p.x, ny);
    }

    // Register generous touch hitbox
    V.hitBoxes.push({
      kind: 'officer',
      id: o.id,
      rank: o.rank,
      x: bx - 8, y: by - 8, w: w + 16, h: h + 16,
      cx: p.x, cy: p.y
    });
  }

  // ---------- Squad Rendering ----------
  function drawSquad(u, highlighted, inBattle) {
    const p = V.w2s(u.x, u.y);
    if (p.x < -30 || p.x > V.W + 30 || p.y < -30 || p.y > V.H + 30) return;
    const def = U[u.type];
    const sz = clamp(def.r * V.cam.z * 1.15, 3.5, 13);

    if (highlighted) {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, sz + 4, 0, Math.PI * 2); g.stroke();
    }

    g.fillStyle = COL[u.side];
    g.strokeStyle = DK[u.side];
    g.lineWidth = 1.4;

    if (u.type === 'inf') {
      g.beginPath(); g.arc(p.x, p.y, sz, 0, Math.PI * 2); g.fill(); g.stroke();
    } else if (u.type === 'veh') {
      g.fillRect(p.x - sz, p.y - sz * 0.72, sz * 2, sz * 1.44);
      g.strokeRect(p.x - sz, p.y - sz * 0.72, sz * 2, sz * 1.44);
      // Turret dot
      g.fillStyle = LT[u.side];
      g.beginPath(); g.arc(p.x, p.y, sz * 0.4, 0, Math.PI * 2); g.fill();
    } else {
      // Artillery triangle
      g.beginPath();
      g.moveTo(p.x, p.y - sz * 1.15);
      g.lineTo(p.x + sz, p.y + sz * 0.85);
      g.lineTo(p.x - sz, p.y + sz * 0.85);
      g.closePath();
      g.fill(); g.stroke();
    }

    // Empire at War-style strength bar over squad when highlighted or damaged in close view
    if (highlighted || (inBattle && u.hp < u.maxHp)) {
      const bw = Math.max(16, sz * 2.4), bh = 3.5;
      const bx = p.x - bw * 0.5, by = p.y - sz - 8;
      const ratio = clamp(u.hp / u.maxHp, 0, 1);
      g.fillStyle = 'rgba(0,0,0,0.65)';
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = ratio > 0.5 ? '#7dffb0' : (ratio > 0.25 ? '#ffd166' : '#ff4d5e');
      g.fillRect(bx, by, bw * ratio, bh);
    }
  }

  // ---------- Main Render Loop ----------
  V.draw = function (dt) {
    if (!g || !S.W || !S.G) return;
    V.time += dt;
    V.hitBoxes.length = 0;
    V.proposalBtns.length = 0;

    // Smooth camera interpolation
    const k = Math.min(1, dt * 11);
    V.cam.x = lerp(V.cam.x, V.tg.x, k);
    V.cam.y = lerp(V.cam.y, V.tg.y, k);
    V.cam.z = lerp(V.cam.z, V.tg.z, k);

    const W = S.W, G = S.G, C = S.cache();
    if (!terrainCanvas || terrainSeed !== W.seed) buildTerrainCache(W);

    const tier = V.zoomTier();
    const selOff = (V.sel && V.sel.kind === 'officer') ? S.getOfficer(V.sel.id) : null;
    const selBase = (V.sel && V.sel.kind === 'base') ? W.locs[V.sel.id] : null;
    const valid = selOff ? S.getValidTargets(selOff.id) : { regions: [], locs: [], officers: [] };
    const highlightedCaps = new Set(selOff ? S.getCaptainsUnder(selOff.id).map(c => c.id) : []);
    const pendingProposals = [];

    g.save();
    g.scale(V.dpr, V.dpr);
    g.fillStyle = '#0e2438';
    g.fillRect(0, 0, V.W, V.H);

    // 1. Draw cached continent terrain
    const tl = V.w2s(0, 0);
    const br = V.w2s(W.W, W.H);
    g.drawImage(terrainCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    // 2. Region Ownership Tints & Borders
    for (const reg of W.regions) {
      const p0 = V.w2s(reg.x0, reg.y0), p1 = V.w2s(reg.x1, reg.y1);
      const rw = p1.x - p0.x, rh = p1.y - p0.y;
      if (p1.x < 0 || p0.x > V.W || p1.y < 0 || p0.y > V.H) continue;

      const isValidReg = valid.regions.includes(reg.id);
      g.fillStyle = reg.owner === 0 ? 'rgba(63, 169, 255, 0.11)' : 'rgba(255, 77, 94, 0.11)';
      g.fillRect(p0.x, p0.y, rw, rh);

      // Glowing valid target border
      if (isValidReg && (tier === 'continent' || tier === 'region')) {
        const pulse = 0.4 + 0.4 * Math.sin(V.time * 5);
        g.strokeStyle = reg.owner === 1 ? 'rgba(255, 107, 107, ' + (0.5 + pulse * 0.5) + ')' : 'rgba(125, 255, 176, ' + (0.4 + pulse * 0.4) + ')';
        g.lineWidth = 3;
        g.strokeRect(p0.x + 2, p0.y + 2, rw - 4, rh - 4);
      } else {
        g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        g.lineWidth = 1;
        g.strokeRect(p0.x, p0.y, rw, rh);
      }

      // Region Name in Region/Continent view
      if (tier === 'region' || (tier === 'continent' && V.W > 520)) {
        g.fillStyle = 'rgba(255,255,255,0.52)';
        g.font = '600 ' + (tier === 'region' ? '12px' : '10px') + ' system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'top';
        g.fillText(reg.name, (p0.x + p1.x) * 0.5, p0.y + 6);
      }
    }

    // 3. Theater Dividers & Labels (Continent & Region views)
    for (const th of W.theaters) {
      const p0 = V.w2s(th.x0, th.y0), p1 = V.w2s(th.x1, th.y1);
      g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      g.lineWidth = 2;
      g.setLineDash([8, 6]);
      g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p0.y); g.stroke();
      g.setLineDash([]);

      if (tier === 'continent') {
        g.fillStyle = 'rgba(255, 255, 255, 0.78)';
        g.font = '700 13px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'top';
        g.fillText(th.name.toUpperCase(), (p0.x + p1.x) * 0.5, p0.y + 8);
      }
    }

    // 4. Key Locations (Region & Battle views, plus Bases in Continent view if reserves > 0)
    for (const loc of W.locs) {
      const p = V.w2s(loc.x, loc.y);
      if (p.x < -50 || p.x > V.W + 50 || p.y < -50 || p.y > V.H + 50) continue;
      const resCount = (G.reserves[loc.id] || []).length;
      const isBase = loc.type === 'base';

      if (tier === 'continent' && !isBase) continue;

      const isValidLoc = valid.locs.includes(loc.id);
      const isSelBase = selBase && selBase.id === loc.id;
      const r = tier === 'continent' ? 14 : (isBase ? 20 : 16);

      if (isValidLoc || isSelBase) {
        const pulse = 0.5 + 0.5 * Math.sin(V.time * 6);
        g.strokeStyle = isSelBase ? '#ffffff' : (loc.owner === 1 ? '#ff6b6b' : '#7dffb0');
        g.lineWidth = 3;
        g.globalAlpha = 0.5 + 0.5 * pulse;
        g.beginPath(); g.arc(p.x, p.y, r + 6, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }

      // Location circle
      g.fillStyle = loc.owner === 0 ? 'rgba(24, 72, 128, 0.88)' : 'rgba(128, 28, 42, 0.88)';
      g.strokeStyle = COL[loc.owner];
      g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill(); g.stroke();

      // Icon
      g.font = (tier === 'continent' ? '13px' : '15px') + ' sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(LOC_TYPES[loc.type].icon, p.x, p.y + 0.5);

      // Fortification pips
      if (loc.fort > 0 && tier !== 'continent') {
        g.fillStyle = '#ffd166';
        g.font = '700 10px sans-serif';
        g.fillText('🛡️'.repeat(loc.fort), p.x, p.y - r - 8);
      }

      // Reserve count badge on Bases (tappable to send reinforcements!)
      if (isBase && loc.owner === 0 && resCount > 0) {
        g.fillStyle = '#7dffb0';
        roundRect(g, p.x + r - 6, p.y - r - 6, 26, 16, 8); g.fill();
        g.fillStyle = '#072216';
        g.font = '700 10px system-ui, sans-serif';
        g.fillText('+' + resCount, p.x + r + 7, p.y - r + 2);
      }

      // Location name in battle view
      if (tier === 'battle') {
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.font = '600 10px system-ui, sans-serif';
        g.fillText(loc.name, p.x, p.y + r + 11);
      }

      // Register Base/Location hitbox
      if (isBase && loc.owner === 0) {
        V.hitBoxes.push({ kind: 'base', id: loc.id, x: p.x - r - 8, y: p.y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, cx: p.x, cy: p.y });
      } else if (tier !== 'continent') {
        V.hitBoxes.push({ kind: 'loc', id: loc.id, x: p.x - r - 8, y: p.y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, cx: p.x, cy: p.y });
      }
    }

    // 5. Squads (always draw highlighted squads under selected officer; otherwise draw in battle view, and soft dots in region view)
    for (const u of G.units) {
      const hl = highlightedCaps.has(u.cap);
      if (tier === 'battle' || hl) {
        drawSquad(u, hl, tier === 'battle');
      } else if (tier === 'region') {
        const p = V.w2s(u.x, u.y);
        if (p.x >= -10 && p.x <= V.W + 10 && p.y >= -10 && p.y <= V.H + 10) {
          g.fillStyle = COL[u.side];
          g.globalAlpha = 0.7;
          g.beginPath(); g.arc(p.x, p.y, 2.8, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
      }
    }

    // 6. Plan Arrows (always shown for selected officer & their subordinates; plus active attacks at current zoom)
    for (const o of G.offs) {
      const isSelChain = selOff && (o.id === selOff.id || highlightedCaps.has(o.id) || o.up === selOff.id);

      // Grand General Proposals (arrow now, buttons drawn on top after badges)
      if (o.rank === 'gg' && o.side === 0 && o.proposal && (tier === 'continent' || isSelChain)) {
        const tr = W.regions[o.proposal.targetReg];
        drawPlanArrow(o.x, o.y, tr.cx, tr.cy, '#ffd166', true, o.proposal.reason, true);
        pendingProposals.push({ gg: o, tr });
      }

      // Active orders arrows
      if (o.rank === 'gg' && (tier === 'continent' || isSelChain) && o.targetReg >= 0 && o.stance !== 'hold') {
        const tr = W.regions[o.targetReg];
        drawPlanArrow(o.x, o.y, tr.cx, tr.cy, o.stance === 'attack' ? COL[o.side] : '#7dffb0', false, o.reason, isSelChain);
      } else if (o.rank === 'gen' && (tier === 'region' || isSelChain) && o.targetLoc >= 0 && o.stance !== 'hold') {
        const tl = W.locs[o.targetLoc];
        drawPlanArrow(o.x, o.y, tl.x, tl.y, o.stance === 'attack' ? COL[o.side] : '#7dffb0', o.stance === 'retreat', o.reason, isSelChain);
      } else if (o.rank === 'cap' && (tier === 'battle' || isSelChain) && o.path && o.path.length > 0) {
        const tl = W.locs[o.path[o.path.length - 1]];
        drawPlanArrow(o.x, o.y, tl.x, tl.y, o.stance === 'attack' ? COL[o.side] : '#7dffb0', o.stance === 'retreat', o.reason, isSelChain);
      }
    }

    // 7. Visible Reinforcement Convoys (from -> to + count)
    for (const cv of G.convoys) {
      const destOff = S.getOfficer(cv.toOffId);
      if (destOff) {
        drawPlanArrow(cv.x, cv.y, destOff.x, destOff.y, '#7dffb0', true, null, false);
      }
      const p = V.w2s(cv.x, cv.y);
      if (p.x < -60 || p.x > V.W + 60 || p.y < -60 || p.y > V.H + 60) continue;
      g.fillStyle = cv.side === 0 ? '#16523e' : '#661a24';
      g.strokeStyle = cv.side === 0 ? '#7dffb0' : '#ff8a96';
      g.lineWidth = 2;
      roundRect(g, p.x - 42, p.y - 12, 84, 24, 12); g.fill(); g.stroke();
      g.fillStyle = '#ffffff';
      g.font = '700 10px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🚚 ' + cv.squads.length + ' → ' + cv.toName.replace('Gen. ', '').replace('GG. ', '').slice(0, 7), p.x, p.y);
    }

    // 8. Red Big Attack Warnings on Map
    for (const w of G.warnings) {
      const p = V.w2s(w.x, w.y);
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 8);
      g.save();
      g.strokeStyle = '#ff4d5e';
      g.lineWidth = 3.5;
      g.globalAlpha = 0.4 + 0.6 * pulse;
      g.beginPath(); g.arc(p.x, p.y, 34 + pulse * 14, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(120, 14, 24, 0.92)';
      roundRect(g, p.x - 62, p.y - 46, 124, 22, 11); g.fill();
      g.fillStyle = '#ffd166';
      g.font = '700 10px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const sec = Math.max(1, Math.ceil(w.until - G.time));
      g.fillText('⚠️ Attack in ' + sec + 's', p.x, p.y - 35);
      g.restore();
    }

    // 9. Officer Badges for Current Zoom Tier
    const showRank = tier === 'continent' ? 'gg' : tier === 'region' ? 'gen' : 'cap';
    for (const o of G.offs) {
      if (o.rank !== showRank) continue;
      if (o.rank === 'cap' && o.side === 1 && o.hidden) continue; // hidden enemy ambusher!
      const str = C.offStr[o.id] || 0;
      const maxStr = Math.max(str, C.offMaxStr[o.id] || 1);
      const isSel = selOff && selOff.id === o.id;
      const isValid = valid.officers.includes(o.id);
      const isReinforce = (selBase && o.side === 0) || (selOff && selOff.side === 0 && o.side === 0 && o.id !== selOff.id && o.needsHelp);
      drawOfficerBadge(o, str, maxStr, isSel, isValid, isReinforce);
    }

    // 9b. Proposal Approve/Dismiss pills (always on top of badges!)
    for (const pp of pendingProposals) {
      const mp = V.w2s((pp.gg.x + pp.tr.cx) * 0.5, (pp.gg.y + pp.tr.cy) * 0.5);
      const ay = mp.y - 26;
      g.fillStyle = '#2ec4b6';
      roundRect(g, mp.x - 44, ay - 13, 56, 26, 13); g.fill();
      g.fillStyle = '#061a1c';
      g.font = '700 11px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('✅ Go', mp.x - 16, ay);
      V.proposalBtns.push({ action: 'approve', ggId: pp.gg.id, x: mp.x - 48, y: ay - 17, w: 64, h: 34 });

      g.fillStyle = 'rgba(14, 24, 38, 0.95)';
      g.strokeStyle = '#ffd166';
      g.lineWidth = 1.6;
      roundRect(g, mp.x + 16, ay - 13, 28, 26, 13); g.fill(); g.stroke();
      g.fillStyle = '#ffd166';
      g.fillText('✕', mp.x + 30, ay);
      V.proposalBtns.push({ action: 'dismiss', ggId: pp.gg.id, x: mp.x + 14, y: ay - 17, w: 34, h: 34 });
    }

    // 10. Battle FX (tracers, artillery shells, explosions, order pings)
    for (const fx of S.fx) {
      const a = 1 - fx.t / fx.dur;
      if (fx.type === 'tracer' || fx.type === 'shell') {
        const p1 = V.w2s(fx.x1, fx.y1), p2 = V.w2s(fx.x2, fx.y2);
        g.strokeStyle = fx.side === 0 ? '#9be0ff' : '#ff9aa4';
        g.lineWidth = fx.type === 'shell' ? 2.8 : 1.6;
        g.globalAlpha = a;
        g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
        g.globalAlpha = 1;
      } else if (fx.type === 'boom') {
        const p = V.w2s(fx.x, fx.y);
        g.fillStyle = '#ffb703';
        g.globalAlpha = a * 0.85;
        g.beginPath(); g.arc(p.x, p.y, (1 - a) * 18 + 4, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (fx.type === 'ping') {
        const p = V.w2s(fx.x, fx.y);
        g.strokeStyle = fx.col || '#fff';
        g.lineWidth = 3;
        g.globalAlpha = a;
        g.beginPath(); g.arc(p.x, p.y, 10 + (1 - a) * 34, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
    }

    g.restore();
  };

  // ---------- Touch/Click Hit-Testing ----------
  V.hitTest = function (sx, sy) {
    // 1. On-map proposal buttons
    for (const b of V.proposalBtns) {
      if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return b;
    }
    // 2. Officer badges & Bases (search reverse so top-drawn wins)
    let best = null, bestD = 1e9;
    for (let i = V.hitBoxes.length - 1; i >= 0; i--) {
      const h = V.hitBoxes[i];
      if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) {
        const d = Math.hypot(sx - h.cx, sy - h.cy);
        if (d < bestD) { bestD = d; best = h; }
      }
    }
    if (best) return best;

    // 3. Fallback: Region under point
    const w = V.s2w(sx, sy);
    for (const reg of S.W.regions) {
      if (w.x >= reg.x0 && w.x <= reg.x1 && w.y >= reg.y0 && w.y <= reg.y1) {
        return { kind: 'region', id: reg.id, wx: w.x, wy: w.y };
      }
    }
    return null;
  };
})();
