// Grand Front r2 renderer: natural continent, squad clusters, compact non-overlapping badges, clear plan arrows, front line.
(function () {
  const GF = window.GF = window.GF || {};
  const { U, STYLES, REASONS, LOC_TYPES, clamp, lerp, dist } = GF;
  const S = GF.Sim;

  const V = GF.View = {
    cam: { x: 3800, y: 5900, z: 0.06 },
    tg: { x: 3800, y: 5900, z: 0.06 },
    W: 800, H: 600, dpr: 1,
    sel: null, time: 0, hitBoxes: [], proposalBtns: [], badges: []
  };
  const COL = ['#3fa9ff', '#ff4d5e'], DK = ['#0f3560', '#5e1620'], LT = ['#cfeaff', '#ffd3d7'];
  let cv = null, g = null, terrainCanvas = null, terrainSeed = -1;
  const TS = 0.25; // terrain cache scale

  V.init = function (canvas) { cv = canvas; g = cv.getContext('2d'); V.resize(); };
  V.resize = function () {
    if (!cv) return;
    V.dpr = Math.min(2, window.devicePixelRatio || 1);
    V.W = window.innerWidth; V.H = window.innerHeight;
    cv.width = Math.round(V.W * V.dpr); cv.height = Math.round(V.H * V.dpr);
    cv.style.width = V.W + 'px'; cv.style.height = V.H + 'px';
  };
  V.fitContinent = function () {
    const Wd = GF.WORLD_W, Hd = GF.WORLD_H;
    const z = clamp(Math.min((V.W * 0.98) / Wd, (V.H * 0.86) / Hd), 0.025, 0.12);
    V.cam.x = V.tg.x = Wd / 2; V.cam.y = V.tg.y = Hd / 2;
    V.cam.z = V.tg.z = z;
  };
  V.minZoom = () => Math.min((V.W * 0.98) / GF.WORLD_W, (V.H * 0.86) / GF.WORLD_H) * 0.9;
  V.zoomTier = function () {
    const z = V.cam.z;
    if (z < 0.11) return 'continent';
    if (z < 0.36) return 'region';
    return 'battle';
  };
  V.w2s = (wx, wy) => ({ x: (wx - V.cam.x) * V.cam.z + V.W * 0.5, y: (wy - V.cam.y) * V.cam.z + V.H * 0.5 });
  V.s2w = (sx, sy) => ({ x: (sx - V.W * 0.5) / V.cam.z + V.cam.x, y: (sy - V.H * 0.5) / V.cam.z + V.cam.y });
  V.getViewRect = function () {
    const hw = V.W * 0.5 / V.cam.z, hh = V.H * 0.5 / V.cam.z;
    return { x0: V.cam.x - hw, y0: V.cam.y - hh, x1: V.cam.x + hw, y1: V.cam.y + hh };
  };
  V.focus = function (wx, wy, z) {
    V.tg.x = clamp(wx, 0, GF.WORLD_W); V.tg.y = clamp(wy, 0, GF.WORLD_H);
    if (z) V.tg.z = clamp(z, V.minZoom(), 1.4);
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function polyPath(ctx, pts, close) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const p = Array.isArray(pts[i]) ? V.w2s(pts[i][0], pts[i][1]) : V.w2s(pts[i].x, pts[i].y); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
    if (close) ctx.closePath();
  }
  function rawPoly(ctx, pts, close) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const p = pts[i]; const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    if (close) ctx.closePath();
  }

  // ---------- Terrain cache ----------
  function buildTerrain(W) {
    terrainSeed = W.seed;
    const c = document.createElement('canvas');
    c.width = Math.round(W.W * TS); c.height = Math.round(W.H * TS);
    const x = c.getContext('2d');
    x.scale(TS, TS);
    // ocean with depth bands
    x.fillStyle = '#0c2236'; x.fillRect(0, 0, W.W, W.H);
    for (let k = 3; k >= 1; k--) {
      x.strokeStyle = 'rgba(70,140,190,' + (0.06 * k) + ')'; x.lineWidth = 90 * k;
      rawPoly(x, W.coast, true); x.stroke();
    }
    x.save();
    rawPoly(x, W.coast, true); x.clip();
    // base land per theater by sampling: draw theater polygons via region polys
    for (const reg of W.regions) {
      const td = W.theaters[reg.theater].colors;
      x.fillStyle = td.land;
      rawPoly(x, reg.poly, true); x.fill();
    }
    const r = GF.rng(W.seed * 13 + 5);
    for (let i = 0; i < 260; i++) {
      const px = r() * W.W, py = r() * W.H;
      if (!W.onLand(px, py, 0)) continue;
      const td = W.theaters[W.theaterAt(px, py)].colors;
      x.fillStyle = td.land2; x.globalAlpha = 0.25;
      x.beginPath(); x.ellipse(px, py, 160 + r() * 380, 120 + r() * 260, r() * 3, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
    // hills
    for (const h of W.hills) {
      x.fillStyle = W.theaters[h.theater].colors.hill; x.globalAlpha = 0.38;
      x.beginPath(); x.arc(h.x, h.y, h.r, 0, Math.PI * 2); x.fill();
      x.globalAlpha = 0.3; x.beginPath(); x.arc(h.x - h.r * 0.12, h.y - h.r * 0.14, h.r * 0.6, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
    // forests: clusters of little tree dots
    for (const gr of W.groves) {
      const fc = W.theaters[gr.theater].colors.forest;
      x.fillStyle = fc; x.globalAlpha = 0.28;
      x.beginPath(); x.arc(gr.x, gr.y, gr.r, 0, Math.PI * 2); x.fill();
      x.globalAlpha = 0.75;
      const n = Math.round(gr.r / 22);
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * gr.r * 0.9;
        x.beginPath(); x.arc(gr.x + Math.cos(a) * d, gr.y + Math.sin(a) * d, 16 + r() * 12, 0, Math.PI * 2); x.fill();
      }
    }
    x.globalAlpha = 1;
    // mountains: shaded triangles with snow caps
    for (const m of W.mountains) {
      x.fillStyle = 'rgba(40,40,50,0.25)';
      x.beginPath(); x.moveTo(m.x - m.r * 0.9 + 30, m.y + m.r * 0.55 + 20); x.lineTo(m.x + 30, m.y - m.r * 0.8 + 20); x.lineTo(m.x + m.r * 0.9 + 30, m.y + m.r * 0.55 + 20); x.closePath(); x.fill();
      x.fillStyle = '#6d6b70';
      x.beginPath(); x.moveTo(m.x - m.r * 0.9, m.y + m.r * 0.55); x.lineTo(m.x, m.y - m.r * 0.8); x.lineTo(m.x + m.r * 0.9, m.y + m.r * 0.55); x.closePath(); x.fill();
      x.fillStyle = '#8a878c';
      x.beginPath(); x.moveTo(m.x, m.y - m.r * 0.8); x.lineTo(m.x + m.r * 0.9, m.y + m.r * 0.55); x.lineTo(m.x + m.r * 0.2, m.y + m.r * 0.55); x.closePath(); x.fill();
      x.fillStyle = '#e8eef4';
      x.beginPath(); x.moveTo(m.x, m.y - m.r * 0.8); x.lineTo(m.x + m.r * 0.25, m.y - m.r * 0.38); x.lineTo(m.x + m.r * 0.08, m.y - m.r * 0.45); x.lineTo(m.x - m.r * 0.1, m.y - m.r * 0.34); x.lineTo(m.x - m.r * 0.26, m.y - m.r * 0.4); x.closePath(); x.fill();
    }
    // rivers
    for (const riv of W.rivers) {
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.strokeStyle = '#1a4d74'; x.lineWidth = riv.width + 22; rawPoly(x, riv.pts); x.stroke();
      x.strokeStyle = '#2f7fb3'; x.lineWidth = riv.width; rawPoly(x, riv.pts); x.stroke();
      x.strokeStyle = 'rgba(190,235,255,0.25)'; x.lineWidth = riv.width * 0.28; rawPoly(x, riv.pts); x.stroke();
    }
    // roads
    for (const rd of W.roads) {
      const a = W.locs[rd.a], b = W.locs[rd.b];
      x.strokeStyle = rd.major ? 'rgba(238, 222, 184, 0.55)' : 'rgba(222, 206, 172, 0.32)';
      x.lineWidth = rd.major ? 20 : 11;
      x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
    }
    x.restore();
    // coast outline
    x.strokeStyle = 'rgba(225, 240, 255, 0.35)'; x.lineWidth = 16;
    rawPoly(x, W.coast, true); x.stroke();
    terrainCanvas = c;
  }

  // ---------- Front line ----------
  function frontLine(W) {
    const pts = [];
    for (let x = 0; x <= W.W; x += 120) {
      // find y where control changes: scan from south (bottom) upward using nearest location owner
      let prev = null, cross = null;
      for (let y = W.H; y >= 0; y -= 80) {
        let best = null, bd = 1e18;
        for (const l of W.locs) { const d = (l.x - x) * (l.x - x) + (l.y - y) * (l.y - y); if (d < bd) { bd = d; best = l; } }
        const own = best.owner;
        if (prev !== null && own !== prev) { cross = y + 40; break; }
        prev = own;
      }
      if (cross !== null && W.onLand(x, cross, 0)) pts.push([x, cross]);
      else if (pts.length) pts.push(null);
    }
    return pts;
  }
  let frontCache = null, frontT = -99;

  // ---------- Arrows ----------
  function arrow(x1, y1, x2, y2, color, dashed, reasonKey, width) {
    const p1 = V.w2s(x1, y1), p2 = V.w2s(x2, y2);
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
    if (len < 22) return null;
    const ux = dx / len, uy = dy / len;
    const sx = p1.x + ux * 16, sy = p1.y + uy * 16, ex = p2.x - ux * 22, ey = p2.y - uy * 22;
    // slight curve
    const mx = (sx + ex) / 2 - uy * len * 0.08, my = (sy + ey) / 2 + ux * len * 0.08;
    g.save();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = (width || 4) + 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
    g.strokeStyle = color; g.lineWidth = width || 4;
    if (dashed) { g.setLineDash([12, 8]); g.lineDashOffset = -V.time * 26; }
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
    g.setLineDash([]);
    const ang = Math.atan2(ey - my, ex - mx), hs = 13;
    g.fillStyle = color;
    g.beginPath(); g.moveTo(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6);
    g.lineTo(ex - Math.cos(ang - 0.45) * hs, ey - Math.sin(ang - 0.45) * hs);
    g.lineTo(ex - Math.cos(ang + 0.45) * hs, ey - Math.sin(ang + 0.45) * hs);
    g.closePath(); g.fill();
    if (reasonKey && REASONS[reasonKey]) {
      const ix = 0.25 * sx + 0.5 * mx + 0.25 * ex, iy = 0.25 * sy + 0.5 * my + 0.25 * ey;
      g.fillStyle = 'rgba(10, 18, 28, 0.9)'; g.strokeStyle = color; g.lineWidth = 1.6;
      g.beginPath(); g.arc(ix, iy, 11, 0, Math.PI * 2); g.fill(); g.stroke();
      g.font = '12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(REASONS[reasonKey].icon, ix, iy + 0.5);
    }
    g.restore();
    return { x: 0.25 * sx + 0.5 * mx + 0.25 * ex, y: 0.25 * sy + 0.5 * my + 0.25 * ey };
  }

  // ---------- Badges (compact, laid out without overlap) ----------
  function badgeSize(o) {
    if (o.rank === 'gg') return { w: 74, h: 26 };
    if (o.rank === 'gen') return { w: 68, h: 24 };
    return { w: 62, h: 22 };
  }
  function layoutBadges(list) {
    // place, then push apart vertically/horizontally
    for (let it = 0; it < 12; it++) {
      let moved = false;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const ox = (a.w + b.w) / 2 + 4 - Math.abs(a.bx - b.bx);
        const oy = (a.h + b.h) / 2 + 4 - Math.abs(a.by - b.by);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (oy < ox) { const s = (a.by <= b.by ? -1 : 1) * oy / 2; a.by += s; b.by -= s; }
          else { const s = (a.bx <= b.bx ? -1 : 1) * ox / 2; a.bx += s; b.bx -= s; }
        }
      }
      if (!moved) break;
    }
  }

  function drawBadge(b) {
    const o = b.o;
    const x = b.bx - b.w / 2, y = b.by - b.h / 2;
    if (Math.hypot(b.bx - b.ax, b.by - b.ay) > 6) {
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(b.bx, b.by); g.lineTo(b.ax, b.ay); g.stroke();
    }
    if (b.selected || b.valid || b.reinf) {
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 6);
      g.strokeStyle = b.selected ? '#ffffff' : b.reinf ? '#7dffb0' : (o.side === 1 ? '#ff7a86' : '#ffe08a');
      g.lineWidth = b.selected ? 3 : 2.4;
      g.globalAlpha = b.selected ? 1 : 0.5 + 0.5 * pulse;
      roundRect(g, x - 4, y - 4, b.w + 8, b.h + 8, 8); g.stroke();
      g.globalAlpha = 1;
    }
    g.fillStyle = o.side === 0 ? 'rgba(12, 36, 66, 0.94)' : 'rgba(66, 15, 25, 0.94)';
    g.strokeStyle = b.selected ? '#ffffff' : COL[o.side];
    g.lineWidth = b.selected ? 2.2 : 1.5;
    roundRect(g, x, y, b.w, b.h, 6); g.fill(); g.stroke();
    const st = STYLES[o.style] ? STYLES[o.style].icon : '';
    const rankIcon = o.rank === 'gg' ? '⭐' : o.rank === 'gen' ? '🎖' : (o.stance === 'ambush' ? '🎯' : o.stance === 'hide' ? '🌲' : o.stance === 'retreat' ? '↩' : '🪖');
    g.fillStyle = '#f2f7ff';
    g.font = '700 ' + (o.rank === 'cap' ? 10 : 11) + 'px system-ui, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(rankIcon + o.name, x + 4, y + b.h * 0.38);
    g.textAlign = 'right'; g.font = '10px sans-serif';
    let tag = st;
    if (o.rank === 'gg' && o.side === 0) tag = o.auto ? '🤖' : '✋';
    g.fillText(tag, x + b.w - 3, y + b.h * 0.38);
    // strength bar
    const bx = x + 4, by = y + b.h - 7, bw = b.w - 8, bh = 4;
    const ratio = clamp(b.max > 0 ? b.str / b.max : 0, 0, 1);
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(bx, by, bw, bh);
    g.fillStyle = ratio > 0.55 ? (o.side === 0 ? '#4dc3ff' : '#ff6b78') : ratio > 0.3 ? '#ffd166' : '#ff4d5e';
    g.fillRect(bx, by, bw * ratio, bh);

    // status tag above
    if (o.side === 0 && o.needsHelp && !o.helpComing) {
      g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText('🆘', b.bx + b.w / 2 - 2, y - 8);
    } else if (o.side === 0 && o.helpComing > 0) {
      g.font = '700 9px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillStyle = '#7dffb0'; g.fillText('🚚+' + o.helpComing, b.bx, y - 7);
    }
    V.hitBoxes.push({ kind: 'officer', id: o.id, rank: o.rank, x: x - 6, y: y - 6, w: b.w + 12, h: b.h + 12, cx: b.bx, cy: b.by });
  }

  // ---------- Squad clusters ----------
  function drawSquad(u, hl, battle, cap) {
    const p = V.w2s(u.x, u.y);
    if (p.x < -30 || p.x > V.W + 30 || p.y < -30 || p.y > V.H + 30) return;
    const z = V.cam.z;
    const hidden = cap && cap.hidden && u.side === 0;
    g.globalAlpha = hidden ? 0.55 : 1;
    if (u.type === 'inf') {
      const n = 6, spread = clamp(17 * z, 5, 15), dot = clamp(4.2 * z, 1.9, 3.6);
      g.fillStyle = COL[u.side];
      for (let i = 0; i < n; i++) {
        const a = i * 2.399 + u.seed, d = spread * (0.35 + 0.65 * ((i * 7) % 5) / 5);
        g.beginPath(); g.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, dot, 0, Math.PI * 2); g.fill();
      }
    } else if (u.type === 'veh') {
      const s = clamp(10 * z, 3.6, 8.5);
      g.fillStyle = COL[u.side]; g.strokeStyle = DK[u.side]; g.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * s * 2.3, oy = (i === 1 ? -1 : 1) * s * 0.7;
        g.fillRect(p.x + ox - s, p.y + oy - s * 0.65, s * 2, s * 1.3);
        if (z > 0.5) { g.fillStyle = LT[u.side]; g.fillRect(p.x + ox - s * 0.2, p.y + oy - s * 1.1, s * 0.4, s * 0.7); g.fillStyle = COL[u.side]; }
      }
    } else {
      const s = clamp(9 * z, 3.4, 7.5);
      g.fillStyle = COL[u.side];
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * s * 2.4;
        g.beginPath(); g.moveTo(p.x + ox, p.y - s); g.lineTo(p.x + ox + s, p.y + s * 0.8); g.lineTo(p.x + ox - s, p.y + s * 0.8); g.closePath(); g.fill();
      }
    }
    g.globalAlpha = 1;
    if (hl) {
      const rr = clamp(22 * z, 6, 18);
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.stroke();
    }
    if ((hl || battle) && u.hp < u.maxHp) {
      const bw = clamp(30 * z, 12, 26), by = p.y - clamp(24 * z, 7, 20);
      const ratio = clamp(u.hp / u.maxHp, 0, 1);
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(p.x - bw / 2, by, bw, 3);
      g.fillStyle = ratio > 0.5 ? '#7dffb0' : ratio > 0.25 ? '#ffd166' : '#ff4d5e';
      g.fillRect(p.x - bw / 2, by, bw * ratio, 3);
    }
  }

  // ---------- Main draw ----------
  V.draw = function (dt) {
    if (!g || !S.W || !S.G) return;
    V.time += dt;
    V.hitBoxes.length = 0; V.proposalBtns.length = 0;
    const k = Math.min(1, dt * 11);
    V.cam.x = lerp(V.cam.x, V.tg.x, k); V.cam.y = lerp(V.cam.y, V.tg.y, k); V.cam.z = lerp(V.cam.z, V.tg.z, k);
    const W = S.W, G = S.G, C = S.cache();
    if (!terrainCanvas || terrainSeed !== W.seed) buildTerrain(W);
    const tier = V.zoomTier();
    const selOff = V.sel && V.sel.kind === 'officer' ? S.getOfficer(V.sel.id) : null;
    const selBase = V.sel && V.sel.kind === 'base' ? W.locs[V.sel.id] : null;
    const valid = selOff ? S.getValidTargets(selOff.id) : { regions: [], locs: [], officers: [] };
    const hlCaps = new Set(selOff ? S.getCaptainsUnder(selOff.id).map(c => c.id) : []);
    const selChain = new Set();
    if (selOff) {
      selChain.add(selOff.id);
      for (const c of S.getChildren(selOff.id)) { selChain.add(c.id); for (const cc of S.getChildren(c.id)) selChain.add(cc.id); }
    }

    g.save();
    g.scale(V.dpr, V.dpr);
    g.fillStyle = '#0c2236'; g.fillRect(0, 0, V.W, V.H);
    const tl = V.w2s(0, 0), br = V.w2s(W.W, W.H);
    g.drawImage(terrainCanvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    // region ownership tint + irregular borders (clipped to land)
    g.save();
    polyPath(g, W.coast, true); g.clip();
    for (const reg of W.regions) {
      polyPath(g, reg.poly, true);
      g.fillStyle = reg.owner === 0 ? 'rgba(63,169,255,0.13)' : 'rgba(255,77,94,0.13)';
      g.fill();
      const isValid = valid.regions.includes(reg.id) && tier !== 'battle';
      if (isValid) {
        const pulse = 0.5 + 0.5 * Math.sin(V.time * 5);
        g.strokeStyle = reg.owner === 1 ? 'rgba(255,120,130,' + (0.55 + 0.45 * pulse) + ')' : 'rgba(140,255,190,' + (0.45 + 0.45 * pulse) + ')';
        g.lineWidth = 3.5; g.stroke();
      }
    }
    // region borders thin, theater borders stronger
    g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1;
    for (const reg of W.regions) { polyPath(g, reg.poly, true); g.stroke(); }
    g.restore();

    // theater borders
    g.save();
    polyPath(g, W.coast, true); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.38)'; g.lineWidth = 2; g.setLineDash([10, 7]);
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      for (let y = 0; y <= W.H; y += 100) { const p = V.w2s(W.theaterBorderX(k, y), y); if (y === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); }
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();

    // front line
    if (!frontCache || V.time - frontT > 1.5) { frontCache = frontLine(W); frontT = V.time; }
    g.save();
    g.lineWidth = tier === 'continent' ? 3 : 4; g.lineCap = 'round';
    g.strokeStyle = 'rgba(255, 214, 90, 0.9)';
    g.setLineDash([14, 9]);
    g.beginPath();
    let pen = false;
    for (const p of frontCache) {
      if (!p) { pen = false; continue; }
      const s = V.w2s(p[0], p[1]);
      if (!pen) { g.moveTo(s.x, s.y); pen = true; } else g.lineTo(s.x, s.y);
    }
    g.stroke(); g.setLineDash([]);
    g.restore();

    // labels
    if (tier === 'continent') {
      for (const th of W.theaters) {
        const regs = th.regions.map(i => W.regions[i]);
        const cx = regs.reduce((a, r) => a + r.cx, 0) / 4;
        const p = V.w2s(cx, W.H * 0.5);
        g.font = '800 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.55)';
        g.strokeText(th.name.toUpperCase(), p.x, p.y);
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillText(th.name.toUpperCase(), p.x, p.y);
      }
    } else {
      for (const reg of W.regions) {
        const p = V.w2s(reg.cx, reg.cy);
        if (p.x < -40 || p.x > V.W + 40 || p.y < -20 || p.y > V.H + 20) continue;
        g.font = '700 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.strokeText(reg.name, p.x, p.y - 40 * Math.min(1, V.cam.z * 3));
        g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText(reg.name, p.x, p.y - 40 * Math.min(1, V.cam.z * 3));
      }
    }

    // key locations
    for (const loc of W.locs) {
      const p = V.w2s(loc.x, loc.y);
      if (p.x < -40 || p.x > V.W + 40 || p.y < -40 || p.y > V.H + 40) continue;
      const isBase = loc.type === 'base';
      if (tier === 'continent' && !isBase) continue;
      const resCount = (G.reserves[loc.id] || []).length;
      const r = tier === 'continent' ? 11 : isBase ? 18 : 14;
      const isValidLoc = valid.locs.includes(loc.id);
      const isSelBase = selBase && selBase.id === loc.id;
      if (isValidLoc || isSelBase || (selBase && false)) {
        const pulse = 0.5 + 0.5 * Math.sin(V.time * 6);
        g.strokeStyle = isSelBase ? '#fff' : loc.owner === 1 ? '#ff7a86' : '#7dffb0';
        g.lineWidth = 2.6; g.globalAlpha = 0.5 + 0.5 * pulse;
        g.beginPath(); g.arc(p.x, p.y, r + 6, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
      }
      g.fillStyle = loc.owner === 0 ? 'rgba(22, 68, 122, 0.92)' : 'rgba(122, 26, 40, 0.92)';
      g.strokeStyle = COL[loc.owner]; g.lineWidth = 1.8;
      g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill(); g.stroke();
      g.font = (tier === 'continent' ? 11 : 13) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(LOC_TYPES[loc.type].icon, p.x, p.y + 0.5);
      if (loc.fort > 0 && tier === 'battle') { g.font = '9px sans-serif'; g.fillText('🛡️'.repeat(loc.fort), p.x, p.y - r - 7); }
      if (isBase && loc.owner === 0 && resCount > 0) {
        g.fillStyle = '#7dffb0'; roundRect(g, p.x + r - 5, p.y - r - 6, 22, 14, 7); g.fill();
        g.fillStyle = '#072216'; g.font = '700 9px system-ui, sans-serif'; g.fillText('+' + resCount, p.x + r + 6, p.y - r + 1);
      }
      if (tier === 'battle') {
        g.font = '600 10px system-ui, sans-serif'; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(loc.name, p.x, p.y + r + 10);
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillText(loc.name, p.x, p.y + r + 10);
      }
      if (isBase && loc.owner === 0) V.hitBoxes.push({ kind: 'base', id: loc.id, x: p.x - r - 8, y: p.y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, cx: p.x, cy: p.y });
      else if (tier !== 'continent') V.hitBoxes.push({ kind: 'loc', id: loc.id, x: p.x - r - 6, y: p.y - r - 6, w: (r + 6) * 2, h: (r + 6) * 2, cx: p.x, cy: p.y });
    }

    // squads
    const capById = C.off;
    for (const u of G.units) {
      const hl = hlCaps.has(u.cap);
      const cap = capById[u.cap];
      if (cap && cap.hidden && u.side === 1 && tier !== 'battle') continue;
      if (tier === 'battle' || hl) drawSquad(u, hl, tier === 'battle', cap);
      else if (tier === 'region') {
        const p = V.w2s(u.x, u.y);
        if (p.x >= -10 && p.x <= V.W + 10 && p.y >= -10 && p.y <= V.H + 10) {
          g.fillStyle = COL[u.side]; g.globalAlpha = 0.8;
          g.beginPath(); g.arc(p.x, p.y, 2.6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        }
      } else {
        // continent: faint mass
        const p = V.w2s(u.x, u.y);
        g.fillStyle = COL[u.side]; g.globalAlpha = 0.55;
        g.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4); g.globalAlpha = 1;
      }
    }

    // plan arrows
    const proposals = [];
    if (selOff) {
      // one arrow per direct subordinate
      const kids = selOff.rank === 'cap' ? [selOff] : S.getChildren(selOff.id);
      for (const k of kids) {
        let tx = null, ty = null, stance = k.stance, reason = k.reason;
        if (k.rank === 'gen') {
          const lid = k.targetLoc >= 0 ? k.targetLoc : W.regions[k.targetReg >= 0 ? k.targetReg : k.region].locs[0];
          tx = W.locs[lid].x; ty = W.locs[lid].y;
          if (k.stance === 'hold' && k.region === k.targetReg) {
            // holding: small shield marker instead of arrow
            const p = V.w2s(k.x, k.y); g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText('🛡️', p.x + 40, p.y - 16);
            continue;
          }
        } else {
          const lid = k.path.length ? k.path[k.path.length - 1] : k.targetLoc;
          tx = W.locs[lid].x; ty = W.locs[lid].y;
          if (!k.path.length && (k.stance === 'hold' || k.stance === 'ambush' || k.stance === 'hide')) {
            const p = V.w2s(k.x, k.y); g.font = '13px sans-serif'; g.textAlign = 'center';
            g.fillText(k.stance === 'ambush' ? '🎯' : k.stance === 'hide' ? '🌲' : '🛡️', p.x, p.y - 24);
            continue;
          }
        }
        const col = stance === 'attack' ? '#ffd166' : stance === 'retreat' ? '#ff9f6b' : '#8fffd0';
        arrow(k.x, k.y, tx, ty, col, stance === 'retreat', reason, 4);
      }
    } else {
      // no selection: show only active attacks at this tier, thin
      const rank = tier === 'continent' ? 'gen' : tier === 'region' ? 'gen' : 'cap';
      for (const o of G.offs) {
        if (o.rank !== rank || o.stance !== 'attack') continue;
        let tx, ty;
        if (o.rank === 'gen') { const lid = o.targetLoc >= 0 ? o.targetLoc : W.regions[o.region].locs[0]; tx = W.locs[lid].x; ty = W.locs[lid].y; }
        else { if (!o.path.length) continue; const lid = o.path[o.path.length - 1]; tx = W.locs[lid].x; ty = W.locs[lid].y; }
        g.globalAlpha = 0.7;
        arrow(o.x, o.y, tx, ty, o.side === 0 ? '#9fd4ff' : '#ffb3ba', false, o.reason, 2.5);
        g.globalAlpha = 1;
      }
    }
    for (const o of G.offs) {
      if (o.rank === 'gg' && o.side === 0 && o.proposal) {
        const tr = W.regions[o.proposal.targetReg];
        const mid = arrow(o.x, o.y, tr.cx, tr.cy, '#ffd166', true, o.proposal.reason, 4);
        proposals.push({ gg: o, mid: mid || V.w2s(tr.cx, tr.cy) });
      }
    }

    // convoys
    for (const cv of G.convoys) {
      const d = S.getOfficer(cv.toOffId);
      if (d) arrow(cv.x, cv.y, d.x, d.y, 'rgba(125,255,176,0.8)', true, null, 2);
      const p = V.w2s(cv.x, cv.y);
      if (p.x < -50 || p.x > V.W + 50 || p.y < -50 || p.y > V.H + 50) continue;
      g.fillStyle = cv.side === 0 ? '#16523e' : '#661a24'; g.strokeStyle = cv.side === 0 ? '#7dffb0' : '#ff8a96'; g.lineWidth = 1.6;
      roundRect(g, p.x - 34, p.y - 10, 68, 20, 10); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = '700 9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🚚' + cv.squads.length + '→' + cv.toName.slice(0, 6), p.x, p.y);
    }

    // warnings
    for (const w of G.warnings) {
      const p = V.w2s(w.x, w.y);
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 8);
      g.strokeStyle = '#ff4d5e'; g.lineWidth = 3; g.globalAlpha = 0.4 + 0.6 * pulse;
      g.beginPath(); g.arc(p.x, p.y, 30 + pulse * 12, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = '#ffd166'; g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText('⚠️ ' + Math.max(1, Math.ceil(w.until - G.time)) + 's', p.x, p.y - 40);
    }

    // badges for this tier
    const showRank = tier === 'continent' ? 'gg' : tier === 'region' ? 'gen' : 'cap';
    const list = [];
    for (const o of G.offs) {
      if (o.rank !== showRank && !(selOff && selOff.id === o.id)) continue;
      if (o.rank === 'cap' && o.side === 1 && o.hidden) continue;
      if (list.some(b => b.o.id === o.id)) continue;
      const p = V.w2s(o.x, o.y);
      if (p.x < -80 || p.x > V.W + 80 || p.y < -80 || p.y > V.H + 80) continue;
      const sz = badgeSize(o);
      const lift = o.rank === 'cap' ? sz.h / 2 + 30 : 0;
      list.push({ o, ax: p.x, ay: p.y, bx: p.x, by: p.y - lift, w: sz.w, h: sz.h,
        str: C.offStr[o.id] || 0, max: Math.max(C.offStr[o.id] || 0, C.offMax[o.id] || 1),
        selected: selOff && selOff.id === o.id,
        valid: valid.officers.includes(o.id),
        reinf: o.side === 0 && ((selBase) || (selOff && selOff.side === 0 && o.id !== selOff.id && o.needsHelp)) });
    }
    layoutBadges(list);
    for (const b of list) drawBadge(b);
    V.badges = list;

    // proposals on top
    for (const pp of proposals) {
      const mx = pp.mid.x, ay = pp.mid.y - 26;
      g.fillStyle = '#2ec4b6'; roundRect(g, mx - 46, ay - 13, 54, 26, 13); g.fill();
      g.fillStyle = '#061a1c'; g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('✅ Go', mx - 19, ay);
      V.proposalBtns.push({ action: 'approve', ggId: pp.gg.id, x: mx - 50, y: ay - 17, w: 62, h: 34 });
      g.fillStyle = 'rgba(14, 24, 38, 0.95)'; g.strokeStyle = '#ffd166'; g.lineWidth = 1.6;
      roundRect(g, mx + 12, ay - 13, 28, 26, 13); g.fill(); g.stroke();
      g.fillStyle = '#ffd166'; g.fillText('✕', mx + 26, ay);
      V.proposalBtns.push({ action: 'dismiss', ggId: pp.gg.id, x: mx + 10, y: ay - 17, w: 34, h: 34 });
    }

    // fx
    for (const fx of S.fx) {
      const a = 1 - fx.t / fx.dur;
      if (fx.type === 'tracer' || fx.type === 'shell') {
        const p1 = V.w2s(fx.x1, fx.y1), p2 = V.w2s(fx.x2, fx.y2);
        g.strokeStyle = fx.side === 0 ? '#9be0ff' : '#ff9aa4'; g.lineWidth = fx.type === 'shell' ? 2.4 : 1.2; g.globalAlpha = a;
        g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke(); g.globalAlpha = 1;
      } else if (fx.type === 'boom') {
        const p = V.w2s(fx.x, fx.y);
        g.fillStyle = '#ffb703'; g.globalAlpha = a * 0.85;
        g.beginPath(); g.arc(p.x, p.y, (1 - a) * 16 + 3, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      } else if (fx.type === 'ping') {
        const p = V.w2s(fx.x, fx.y);
        g.strokeStyle = fx.col || '#fff'; g.lineWidth = 3; g.globalAlpha = a;
        g.beginPath(); g.arc(p.x, p.y, 10 + (1 - a) * 34, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
      }
    }
    g.restore();
  };

  V.hitTest = function (sx, sy) {
    for (const b of V.proposalBtns) if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return b;
    let best = null, bestD = 1e9;
    for (let i = V.hitBoxes.length - 1; i >= 0; i--) {
      const h = V.hitBoxes[i];
      if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) {
        const d = Math.hypot(sx - h.cx, sy - h.cy);
        if (d < bestD) { bestD = d; best = h; }
      }
    }
    if (best) return best;
    const w = V.s2w(sx, sy);
    if (!S.W.onLand(w.x, w.y, 0)) return null;
    return { kind: 'region', id: S.W.regionAt(w.x, w.y), wx: w.x, wy: w.y };
  };
})();
