// Grand Front UI: Direct Tap-Officer -> Tap-Target Orders, Contextual Choices, Touch/Pinch Zoom, Guided First Minute
(function () {
  const GF = window.GF = window.GF || {};
  const { U, STYLES, REASONS, LOC_TYPES, clamp, dist } = GF;
  const S = GF.Sim;
  const V = GF.View;
  const audio = GF.createAudio();

  const SAVE_KEY = 'grand-front-save-v2';
  const SPEEDS = [
    { v: 0.25, label: '🐌¼×' },
    { v: 0.5,  label: '🐢½×' },
    { v: 1.0,  label: '▶️1×' },
    { v: 2.0,  label: '⏩2×' }
  ];

  const $ = id => document.getElementById(id);
  const UI = GF.UI = {
    running: false,
    drawer: null, // 'build' | 'stats' | 'settings' | null
    tourStep: 0,  // 0..3 active, -1 dismissed
    lastSave: 0
  };

  let toastTimer = null;
  function showToast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 2800);
  }

  // ---------- Guided First Minute ----------
  const TOUR_STEPS = [
    '1/4: Tap a Blue ⭐ Grand General badge to highlight their army & plans',
    '2/4: Tap a glowing Red target to attack — or tap any spot for Hold / Ambush',
    '3/4: Pinch or tap ＋ to zoom into a Region and command Generals & Captains',
    '4/4: Tap a 🏛️ Base (+4), then tap any Blue officer to send reinforcements'
  ];

  function updateTour() {
    const el = $('tour');
    if (UI.tourStep < 0 || UI.tourStep >= TOUR_STEPS.length) {
      el.hidden = true;
      return;
    }
    $('tourTxt').textContent = TOUR_STEPS[UI.tourStep];
    el.hidden = false;
  }

  function advanceTour(expectedStep) {
    if (UI.tourStep === expectedStep) {
      UI.tourStep++;
      if (UI.tourStep >= TOUR_STEPS.length) UI.tourStep = -1;
      updateTour();
    }
  }

  // ---------- Selection Strip (Non-blocking!) ----------
  function renderSelBar() {
    const el = $('selBar');
    if (!V.sel || !S.G) { el.hidden = true; return; }
    const C = S.cache();

    if (V.sel.kind === 'base') {
      const loc = S.W.locs[V.sel.id];
      const cnt = (S.G.reserves[V.sel.id] || []).length;
      el.innerHTML = '<span>🏛️ ' + loc.name + ' · +' + cnt + ' reserves · Tap officer to send</span>'
        + '<button class="close" id="selX">✕</button>';
      el.hidden = false;
      $('selX').onclick = () => { V.sel = null; hideCtx(); renderSelBar(); };
      return;
    }

    const o = S.getOfficer(V.sel.id);
    if (!o) { V.sel = null; el.hidden = true; return; }
    const str = (C.offStr[o.id] || 0).toFixed(1);
    const st = STYLES[o.style] || STYLES.defender;
    let html = '<span>' + (o.rank === 'gg' ? '⭐' : o.rank === 'gen' ? '🎖️' : '🪖') + ' ' + o.name + ' ' + st.icon + ' · ' + str + '</span>';

    if (o.rank === 'gg' && o.side === 0) {
      html += '<button id="selAuto" class="' + (o.auto ? 'auto-on' : '') + '">' + (o.auto ? '🤖 Auto: ON' : '✋ Manual') + '</button>';
    }
    if (o.rank !== 'cap') {
      html += '<button id="selZoom">🔍</button>';
    }
    html += '<button class="close" id="selX">✕</button>';
    el.innerHTML = html;
    el.hidden = false;

    const bAuto = $('selAuto');
    if (bAuto) bAuto.onclick = () => {
      audio.tap();
      const on = S.toggleGGAuto(o.id);
      showToast(o.name + (on ? ': Auto ON (acts on own)' : ': Manual (proposes to you)'));
      renderSelBar();
    };
    const bZoom = $('selZoom');
    if (bZoom) bZoom.onclick = () => {
      audio.tap();
      V.focus(o.x, o.y, o.rank === 'gg' ? 0.19 : 0.52);
      advanceTour(2);
    };
    $('selX').onclick = () => { V.sel = null; hideCtx(); renderSelBar(); };
  }

  // ---------- Contextual Order Pills Next to Tapped Spot ----------
  function hideCtx() {
    $('ctx').hidden = true;
  }

  function showCtx(sx, sy, choices) {
    const el = $('ctx');
    el.innerHTML = '';
    const n = choices.length;
    // small pills arranged in an arc around the tapped spot
    const R = 62;
    const angles = n === 2 ? [-150, -30] : [-160, -90, -20];
    el.style.left = '0px'; el.style.top = '0px';
    choices.forEach((ch, i) => {
      const b = document.createElement('button');
      b.textContent = ch.label;
      if (ch.cls) b.className = ch.cls;
      b.onclick = (e) => {
        e.stopPropagation();
        audio.order();
        ch.run();
        hideCtx();
        saveGame();
      };
      el.appendChild(b);
      const a = angles[i] * Math.PI / 180;
      let px = sx + Math.cos(a) * R, py = sy + Math.sin(a) * R;
      px = clamp(px, 44, window.innerWidth - 44);
      py = clamp(py, 64, window.innerHeight - 90);
      b.style.left = px + 'px';
      b.style.top = py + 'px';
    });
    const dot = document.createElement('i');
    dot.className = 'ctxdot';
    dot.style.left = sx + 'px'; dot.style.top = sy + 'px';
    el.appendChild(dot);
    el.hidden = false;
  }

  // ---------- Direct Tap Handling ----------
  function handleTap(sx, sy) {
    audio.unlock();
    hideCtx();
    if (!S.G || !UI.running) return;
    const hit = V.hitTest(sx, sy);
    if (!hit) { V.sel = null; renderSelBar(); return; }

    // 1. On-map Proposal Approve / Dismiss
    if (hit.action === 'approve') {
      audio.approve();
      S.approveProposal(hit.ggId);
      showToast('Offensive approved!');
      saveGame();
      return;
    }
    if (hit.action === 'dismiss') {
      audio.tap();
      S.dismissProposal(hit.ggId);
      showToast('Proposal dismissed — holding line');
      return;
    }

    // 2. If a Base Reserve is currently selected -> tapping any friendly officer sends reinforcements!
    if (V.sel && V.sel.kind === 'base') {
      if (hit.kind === 'officer') {
        const target = S.getOfficer(hit.id);
        if (target && target.side === 0) {
          if (S.sendReinforcements('base', V.sel.id, target.id)) {
            audio.order();
            showToast('🚚 Reinforcements sent to ' + target.name + '!');
            advanceTour(3);
            V.sel = null;
            renderSelBar();
            saveGame();
            return;
          } else {
            showToast('No reserves left at this base — recruit in 🏗️ Build');
          }
        }
      }
      V.sel = null;
      renderSelBar();
    }

    // 3. If a friendly Officer is currently selected -> direct order to tapped target!
    const selOff = (V.sel && V.sel.kind === 'officer') ? S.getOfficer(V.sel.id) : null;
    if (selOff && selOff.side === 0) {
      // Tapped same officer -> deselect
      if (hit.kind === 'officer' && hit.id === selOff.id) {
        V.sel = null; renderSelBar(); return;
      }

      // Tapped an ENEMY officer -> direct Attack!
      if (hit.kind === 'officer') {
        const target = S.getOfficer(hit.id);
        if (target && target.side === 1) {
          audio.order();
          if (selOff.rank === 'gg') {
            const tr = target.region >= 0 ? target.region : S.W.theaters[target.theater].regions[2];
            S.orderGrandGeneral(selOff.id, 'attack', tr, 'player');
          } else if (selOff.rank === 'gen') {
            S.orderGeneral(selOff.id, 'attack', target.region, target.targetLoc, 'player');
          } else if (selOff.rank === 'cap') {
            S.orderCaptain(selOff.id, 'attack', target.loc, 'player');
          }
          showToast('⚔️ ' + selOff.name + ' attacking ' + target.name);
          advanceTour(1);
          saveGame();
          return;
        }
        // Tapped a FRIENDLY officer -> offer Reinforce OR Select that officer
        if (target && target.side === 0) {
          if (target.needsHelp || target.rank === selOff.rank) {
            showCtx(sx, sy, [
              { label: '🚚 Send Help', cls: 'hlp', run: () => {
                if (S.sendReinforcements('officer', selOff.id, target.id)) {
                  showToast('🚚 ' + selOff.name + ' sent troops to ' + target.name);
                  advanceTour(3);
                } else {
                  showToast(selOff.name + ' has no spare squads to send');
                }
              }},
              { label: '👆 Select ' + target.name.replace('GG. ', '').replace('Gen. ', ''), run: () => {
                V.sel = { kind: 'officer', id: target.id };
                renderSelBar();
              }}
            ]);
            return;
          }
          V.sel = { kind: 'officer', id: target.id };
          audio.tap();
          renderSelBar();
          return;
        }
      }

      // Tapped a Key Location -> enemy = Attack; friendly/contested = 2-3 contextual choices
      if (hit.kind === 'loc' || hit.kind === 'base') {
        const loc = S.W.locs[hit.id];
        if (loc.owner === 1) {
          audio.order();
          if (selOff.rank === 'gg') S.orderGrandGeneral(selOff.id, 'attack', loc.region, 'player');
          else if (selOff.rank === 'gen') S.orderGeneral(selOff.id, 'attack', loc.region, loc.id, 'player');
          else S.orderCaptain(selOff.id, 'attack', loc.id, 'player');
          showToast('⚔️ ' + selOff.name + ' attacking ' + loc.name);
          advanceTour(1);
          saveGame();
          return;
        }
        const choices = [
          { label: '🛡️ Hold here', run: () => issuePosOrder(selOff, 'hold', loc.region, loc.id) },
          { label: '🎯 Ambush here', run: () => issuePosOrder(selOff, 'ambush', loc.region, loc.id) },
          { label: '🌲 Hide here', run: () => issuePosOrder(selOff, 'hide', loc.region, loc.id) }
        ];
        showCtx(sx, sy, choices);
        advanceTour(1);
        return;
      }

      // Tapped a Region -> enemy = Attack; friendly = contextual choices
      if (hit.kind === 'region') {
        const reg = S.W.regions[hit.id];
        if (reg.owner === 1) {
          audio.order();
          if (selOff.rank === 'gg') S.orderGrandGeneral(selOff.id, 'attack', reg.id, 'player');
          else if (selOff.rank === 'gen') S.orderGeneral(selOff.id, 'attack', reg.id, reg.locs[0], 'player');
          else S.orderCaptain(selOff.id, 'attack', reg.locs[0], 'player');
          showToast('⚔️ ' + selOff.name + ' advancing on ' + reg.name);
          advanceTour(1);
          saveGame();
          return;
        }
        showCtx(sx, sy, [
          { label: '🛡️ Hold line', run: () => issuePosOrder(selOff, 'hold', reg.id, reg.locs[0]) },
          { label: '🎯 Ambush', run: () => issuePosOrder(selOff, 'ambush', reg.id, reg.locs[3] || reg.locs[0]) },
          { label: '⚔️ Advance', cls: 'atk', run: () => issuePosOrder(selOff, 'advance', reg.id, reg.locs[0]) }
        ]);
        advanceTour(1);
        return;
      }
    }

    // 4. Nothing selected -> select Officer or Base!
    if (hit.kind === 'officer') {
      const o = S.getOfficer(hit.id);
      if (o && o.side === 0) {
        audio.tap();
        V.sel = { kind: 'officer', id: o.id };
        renderSelBar();
        advanceTour(0);
        return;
      } else if (o && o.side === 1) {
        showToast('Red ' + o.name + ' (' + (STYLES[o.style] ? STYLES[o.style].name : '') + ') — select your officer first to attack');
        return;
      }
    }

    if (hit.kind === 'base') {
      const loc = S.W.locs[hit.id];
      if (loc && loc.owner === 0) {
        audio.tap();
        V.sel = { kind: 'base', id: loc.id };
        renderSelBar();
        showToast('Tap any Blue officer to send reserves from ' + loc.name);
        return;
      }
    }
  }

  function issuePosOrder(off, stance, regId, locId) {
    if (off.rank === 'gg') S.orderGrandGeneral(off.id, stance, regId, 'player');
    else if (off.rank === 'gen') S.orderGeneral(off.id, stance, regId, locId, 'player');
    else S.orderCaptain(off.id, stance, locId, 'player');
    showToast(off.name + ': ' + stance);
  }

  // ---------- Expandable Drawers (Build / Stats / Settings) ----------
  function toggleDrawer(name) {
    audio.tap();
    UI.drawer = (UI.drawer === name) ? null : name;
    $('bBuild').classList.toggle('on', UI.drawer === 'build');
    $('bStats').classList.toggle('on', UI.drawer === 'stats');
    $('bSet').classList.toggle('on', UI.drawer === 'settings');
    renderDrawer();
  }

  function renderDrawer() {
    const el = $('drawer');
    if (!UI.drawer || !S.G) { el.hidden = true; return; }
    el.hidden = false;
    const G = S.G, W = S.W, C = S.cache();

    if (UI.drawer === 'build') {
      const blueBases = W.locs.filter(l => l.type === 'base' && l.owner === 0);
      let selBaseId = (V.sel && V.sel.kind === 'base') ? V.sel.id : (blueBases[0] ? blueBases[0].id : -1);
      const base = selBaseId >= 0 ? W.locs[selBaseId] : null;
      const resCnt = base ? (G.reserves[base.id] || []).length : 0;

      let html = '<h3><span>🏗️ Recruit &amp; Fortify</span><button class="act" id="drX">✕</button></h3>';
      if (base) {
        html += '<div class="row"><span>Base: <b>' + base.name + '</b> (+' + resCnt + ' ready)</span>'
          + '<button class="act" id="bPickBase">Send 🚚</button></div>';
        for (const [k, def] of Object.entries(U)) {
          const can = G.supply[0] >= def.cost;
          html += '<div class="row"><span>' + def.icon + ' <b>' + def.name + '</b> (📦 ' + def.cost + ')</span>'
            + '<button class="act" data-rec="' + k + '" ' + (can ? '' : 'disabled') + '>+1</button></div>';
        }
        // Switch base shortcuts
        if (blueBases.length > 1) {
          html += '<div class="row" style="flex-wrap:wrap;gap:4px">';
          for (const bb of blueBases) {
            html += '<button class="act ' + (bb.id === base.id ? 'on' : '') + '" data-base="' + bb.id + '">' + bb.name.split(' ')[0] + ' (+' + (G.reserves[bb.id] || []).length + ')</button>';
          }
          html += '</div>';
        }
      }
      // Fortify nearest owned front crossing/hill
      const frontLoc = W.locs.find(l => l.owner === 0 && l.fort < 2 && (l.type === 'crossing' || l.type === 'hill'));
      if (frontLoc) {
        html += '<div class="row"><span>🛡️ Fortify ' + frontLoc.name + ' (📦 60)</span>'
          + '<button class="act" id="bFort" ' + (G.supply[0] >= 60 ? '' : 'disabled') + '>Fortify</button></div>';
      }
      el.innerHTML = html;
      $('drX').onclick = () => toggleDrawer(null);
      if ($('bPickBase')) $('bPickBase').onclick = () => {
        V.sel = { kind: 'base', id: base.id };
        V.focus(base.x, base.y, 0.14);
        toggleDrawer(null);
        renderSelBar();
        showToast('Tap any Blue officer to send reserves from ' + base.name);
      };
      el.querySelectorAll('[data-rec]').forEach(btn => {
        btn.onclick = () => {
          if (S.recruit(base.id, btn.dataset.rec)) {
            audio.tap();
            showToast('Recruited ' + U[btn.dataset.rec].name + ' at ' + base.name);
            renderDrawer();
          }
        };
      });
      el.querySelectorAll('[data-base]').forEach(btn => {
        btn.onclick = () => {
          V.sel = { kind: 'base', id: Number(btn.dataset.base) };
          renderDrawer();
        };
      });
      if ($('bFort')) $('bFort').onclick = () => {
        if (S.fortify(frontLoc.id)) {
          audio.order();
          showToast('Fortified ' + frontLoc.name + '!');
          renderDrawer();
        }
      };
      return;
    }

    if (UI.drawer === 'stats') {
      let html = '<h3><span>📊 Theaters &amp; Grand Generals</span><button class="act" id="drX">✕</button></h3>';
      for (const th of W.theaters) {
        const bGG = G.offs.find(o => o.rank === 'gg' && o.side === 0 && o.theater === th.id);
        const rGG = G.offs.find(o => o.rank === 'gg' && o.side === 1 && o.theater === th.id);
        const bS = bGG ? (C.offStr[bGG.id] || 0) : 0;
        const rS = rGG ? (C.offStr[rGG.id] || 0) : 0;
        const pct = (bS + rS) > 0 ? Math.round((bS / (bS + rS)) * 100) : 50;
        const st = bGG && STYLES[bGG.style] ? STYLES[bGG.style].icon : '';
        html += '<div class="row" style="flex-direction:column;align-items:stretch;gap:4px">'
          + '<div style="display:flex;justify-content:space-between;align-items:center">'
          + '<span><b>' + th.name + '</b> · ' + (bGG ? bGG.name.replace('GG. ', '') + ' ' + st : '') + '</span>'
          + (bGG ? '<button class="act ' + (bGG.auto ? 'on' : '') + '" data-ggauto="' + bGG.id + '">' + (bGG.auto ? '🤖 Auto' : '✋ Manual') + '</button>' : '')
          + '</div>'
          + '<div style="display:flex;align-items:center;gap:6px;font-size:11px">'
          + '<span>🔵 ' + bS.toFixed(0) + '</span>'
          + '<div class="bar-wrap"><div class="bar-b" style="width:' + pct + '%"></div><div class="bar-r" style="width:' + (100 - pct) + '%"></div></div>'
          + '<span>🔴 ' + rS.toFixed(0) + '</span></div></div>';
      }
      html += '<div class="row"><span>Squads lost</span><span>🔵 ' + G.losses[0] + ' · 🔴 ' + G.losses[1] + '</span></div>';
      el.innerHTML = html;
      $('drX').onclick = () => toggleDrawer(null);
      el.querySelectorAll('[data-ggauto]').forEach(btn => {
        btn.onclick = () => {
          S.toggleGGAuto(Number(btn.dataset.ggauto));
          renderDrawer();
          renderSelBar();
        };
      });
      return;
    }

    if (UI.drawer === 'settings') {
      let html = '<h3><span>⚙️ Settings &amp; Icon Key</span><button class="act" id="drX">✕</button></h3>';
      html += '<div class="row"><span>Sound</span><button class="act" id="bMute">' + (audio.muted ? '🔇 Muted' : '🔊 On') + '</button></div>';
      html += '<div class="row"><span>Save War</span><button class="act" id="bSaveNow">💾 Save</button></div>';
      html += '<div class="row"><span>Start Over</span><button class="act" id="bRestart">🔄 New War</button></div>';
      html += '<div class="row" style="flex-direction:column;align-items:flex-start;gap:4px;font-size:11px;color:#b8d4ee">'
        + '<b>Arrow Reason Icons:</b>'
        + '<span>💪 Clear edge · ⏱️ Timed w/ help · 📌 Pinning</span>'
        + '<span>🎭 Feint · ⚡ Off guard · 🏃 Strike first · ⛰️ Seize ground</span>'
        + '<b>Officer Styles (all competent):</b>'
        + '<span>⚡ Spearhead · 🛡️ Defender · 🌲 Ambusher · ↪️ Flanker</span>'
        + '</div>';
      el.innerHTML = html;
      $('drX').onclick = () => toggleDrawer(null);
      $('bMute').onclick = () => { audio.setMuted(!audio.muted); renderDrawer(); };
      $('bSaveNow').onclick = () => { saveGame(); showToast('War saved!'); };
      $('bRestart').onclick = () => { toggleDrawer(null); startNewWar(); };
    }
  }

  // ---------- Save / Load ----------
  function saveGame() {
    try {
      const json = S.serialize();
      if (json) localStorage.setItem(SAVE_KEY, json);
    } catch (_) {}
  }

  function hasSave() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; }
  }

  function startNewWar() {
    S.newGame(Math.floor(Date.now() % 100000));
    V.sel = null;
    V.fitContinent();
    UI.running = true;
    UI.tourStep = 0;
    $('start').hidden = true;
    $('win').hidden = true;
    $('hud').hidden = false;
    updateTour();
    renderSelBar();
    updatePaceUI();
    saveGame();
  }

  function continueWar() {
    try {
      const json = localStorage.getItem(SAVE_KEY);
      if (json && S.load(json)) {
        V.sel = null;
        V.fitContinent();
        UI.running = true;
        UI.tourStep = -1;
        $('start').hidden = true;
        $('win').hidden = true;
        $('hud').hidden = false;
        updateTour();
        renderSelBar();
        updatePaceUI();
        showToast('Resumed saved war');
        return;
      }
    } catch (_) {}
    startNewWar();
  }

  function updatePaceUI() {
    if (!S.G) return;
    $('bPause').textContent = S.G.paused ? '▶️' : '⏸';
    const sp = SPEEDS.find(x => Math.abs(x.v - S.G.speed) < 0.05) || SPEEDS[1];
    $('bSpeed').textContent = sp.label;
  }

  // ---------- Input: Mouse & Multi-Touch (Drag Pan + Pinch Zoom + Tap) ----------
  function bindInput(cv) {
    const ptrs = new Map();
    let downX = 0, downY = 0, moved = false, lastPinch = 0;

    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        downX = e.clientX; downY = e.clientY; moved = false;
      } else if (ptrs.size === 2) {
        const arr = Array.from(ptrs.values());
        lastPinch = dist(arr[0].x, arr[0].y, arr[1].x, arr[1].y);
        moved = true;
      }
    });

    cv.addEventListener('pointermove', e => {
      const prev = ptrs.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (ptrs.size === 1) {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) moved = true;
        if (moved) {
          V.tg.x = clamp(V.tg.x - dx / V.cam.z, 200, GF.WORLD_W - 200);
          V.tg.y = clamp(V.tg.y - dy / V.cam.z, 200, GF.WORLD_H - 200);
          V.cam.x = V.tg.x; V.cam.y = V.tg.y;
          hideCtx();
        }
      } else if (ptrs.size === 2) {
        const arr = Array.from(ptrs.values());
        const d = dist(arr[0].x, arr[0].y, arr[1].x, arr[1].y);
        if (lastPinch > 0 && d > 0) {
          const factor = d / lastPinch;
          V.tg.z = clamp(V.tg.z * factor, 0.03, 1.25);
          V.cam.z = V.tg.z;
          if (V.zoomTier() !== 'continent') advanceTour(2);
        }
        lastPinch = d;
      }
    });

    function up(e) {
      const wasSingle = ptrs.size === 1;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) lastPinch = 0;
      if (wasSingle && !moved) {
        handleTap(e.clientX, e.clientY);
      }
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
      const before = V.s2w(e.clientX, e.clientY);
      V.tg.z = clamp(V.tg.z * factor, 0.03, 1.25);
      V.cam.z = V.tg.z;
      const after = V.s2w(e.clientX, e.clientY);
      V.tg.x = V.cam.x = clamp(V.cam.x + (before.x - after.x), 200, GF.WORLD_W - 200);
      V.tg.y = V.cam.y = clamp(V.cam.y + (before.y - after.y), 200, GF.WORLD_H - 200);
      if (V.zoomTier() !== 'continent') advanceTour(2);
    }, { passive: false });
  }

  // ---------- HUD Buttons & Main Loop ----------
  function init() {
    const cv = $('cv');
    V.init(cv);
    bindInput(cv);
    window.addEventListener('resize', () => V.resize());

    if (hasSave()) $('bCont').hidden = false;
    $('bNew').onclick = () => { audio.unlock(); startNewWar(); };
    $('bCont').onclick = () => { audio.unlock(); continueWar(); };
    $('bAgain').onclick = () => { audio.unlock(); startNewWar(); };

    $('bBuild').onclick = () => toggleDrawer('build');
    $('bStats').onclick = () => toggleDrawer('stats');
    $('bSet').onclick = () => toggleDrawer('settings');
    $('tourX').onclick = () => { UI.tourStep = -1; updateTour(); };

    $('bPause').onclick = () => {
      if (!S.G) return;
      audio.tap();
      S.G.paused = !S.G.paused;
      updatePaceUI();
      saveGame();
    };

    $('bSpeed').onclick = () => {
      if (!S.G) return;
      audio.tap();
      const idx = SPEEDS.findIndex(x => Math.abs(x.v - S.G.speed) < 0.05);
      const next = SPEEDS[(idx + 1) % SPEEDS.length];
      S.G.speed = next.v;
      updatePaceUI();
    };

    $('bIn').onclick = () => {
      audio.tap();
      V.tg.z = clamp(V.tg.z * 1.65, 0.03, 1.25);
      advanceTour(2);
    };
    $('bOut').onclick = () => {
      audio.tap();
      V.tg.z = clamp(V.tg.z / 1.65, 0.03, 1.25);
    };
    $('bTier').onclick = () => {
      audio.tap();
      const tier = V.zoomTier();
      if (tier === 'continent') { V.tg.z = 0.19; advanceTour(2); }
      else if (tier === 'region') V.tg.z = 0.52;
      else V.fitContinent();
    };

    // Main animation loop
    let last = performance.now();
    let hudTick = 0;
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (UI.running && S.G) {
        S.step(dt, V.getViewRect());
        V.draw(dt);

        hudTick += dt;
        if (hudTick >= 0.35) {
          hudTick = 0;
          const G = S.G;
          $('pSup').textContent = '📦 ' + Math.floor(G.supply[0]);
          const bR = S.W.regions.filter(r => r.owner === 0).length;
          const rR = S.W.regions.length - bR;
          $('pReg').textContent = '🔵 ' + bR + ' · 🔴 ' + rR;

          const tier = V.zoomTier();
          $('bTier').textContent = tier === 'continent' ? '🗺️ Continent' : tier === 'region' ? '📍 Region' : '⚔️ Battle';

          // Warnings banner
          const wb = $('warnBar');
          if (G.warnings.length > 0) {
            const w = G.warnings[0];
            wb.textContent = w.text + ' (tap to view)';
            wb.hidden = false;
            wb.onclick = () => V.focus(w.x, w.y, 0.20);
          } else {
            wb.hidden = true;
          }

          // Autosave every 15s
          if (now - UI.lastSave > 15000) {
            UI.lastSave = now;
            saveGame();
          }

          // Victory / Defeat
          if (G.winner >= 0 && $('win').hidden) {
            $('winTitle').textContent = G.winner === 0 ? '🏆 Blue Victory!' : '🔴 Red Victory';
            $('winSub').textContent = G.winner === 0
              ? 'Your Grand Generals secured the continent!'
              : 'Red overran the continent. Ready for a rematch?';
            $('win').hidden = false;
          }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
