// Shared Commander Brain: evaluates splits of subordinate forces across tasks.
(function () {
  window.GF = window.GF || {};
  const W = { cov: 0.26, prio: 0.22, conc: 0.16, res: 0.12, terr: 0.10, risk: 0.14 };
  const RES = -1;

  function plan(units, tasks, reserve, travel, opt) {
    opt = opt || {};
    const n = units.length;
    if (!n || !tasks.length) return [];
    // Keep combinatorial search fast even on phones
    if (n > 5 || tasks.length > 6) {
      // Greedy fallback for large commands
      const assign = new Array(n).fill(0);
      const load = new Array(tasks.length).fill(0);
      const order = units.map((u, i) => ({ u, i })).sort((a, b) => b.u.str - a.u.str);
      for (const item of order) {
        let best = 0, bestScore = -1e9;
        for (let k = 0; k < tasks.length; k++) {
          const t = tasks[k];
          const need = Math.max(0.5, t.need || 1) - load[k];
          const d = travel(item.u.x, item.u.y, t.x, t.y);
          const keep = item.u.prev === t.key ? 0.35 : 0;
          const sc = t.prio * 1.4 + need * 0.9 + (t.q || 0) * 0.4 - d * 0.0005 + keep;
          if (sc > bestScore) { bestScore = sc; best = k; }
        }
        assign[item.i] = best;
        load[best] += item.u.str;
      }
      return [{ a: assign, score: 1 }];
    }

    const slots = tasks.map((_, i) => i);
    if (reserve && n > 1) slots.push(RES);
    const tt = units.map(u => tasks.map(t => travel(u.x, u.y, t.x, t.y)));
    const tr = units.map(u => reserve ? travel(u.x, u.y, reserve.x, reserve.y) : 0);
    const near = tasks.map(a => tasks.map(b => travel(a.x, a.y, b.x, b.y)));
    const total = units.reduce((s, u) => s + u.str, 0) || 1;
    const wsum = tasks.reduce((s, t) => s + t.prio, 0) || 1;
    const cur = new Array(n).fill(0), out = [];

    function evaluate() {
      const str = new Array(tasks.length).fill(0), cnt = new Array(tasks.length).fill(0);
      let rc = 0;
      for (let i = 0; i < n; i++) {
        const a = cur[i];
        if (a === RES) rc++;
        else { str[a] += units[i].str; cnt[a]++; }
      }
      let cov = 0, prio = 0, pw = 0, conc = 0, terr = 0, risk = 0, move = 0, keep = 0;
      for (let k = 0; k < tasks.length; k++) {
        const t = tasks[k];
        const ratio = t.need > 0 ? Math.min(1, str[k] / t.need) : (cnt[k] ? 1 : 0);
        cov += ratio * t.prio;
        if (t.prio >= 2) { prio += ratio; pw++; }
        if (str[k] > 0) {
          const r = t.threat > 0.01 ? str[k] / t.threat : 2;
          risk += Math.min(1, r / 1.35) * t.prio;
        } else {
          risk += (t.opt ? 0.7 : 0.25) * t.prio;
        }
      }
      for (let i = 0; i < n; i++) {
        const a = cur[i], key = a === RES ? 'R' : tasks[a].key;
        if (units[i].prev === key) keep++;
        if (a === RES) { conc += 0.8; terr += reserve.q || 0.5; move += tr[i]; continue; }
        terr += tasks[a].q || 0.5;
        move += tt[i][a];
        let s = cnt[a] >= 2 ? 1 : 0.5;
        if (s < 1) {
          for (let k = 0; k < tasks.length; k++) {
            if (k !== a && cnt[k] && near[a][k] < (opt.support || 900)) s = 0.85;
          }
        }
        conc += s;
      }
      const res = rc ? 0.75 : 0.45;
      const f = {
        cov: cov / wsum,
        prio: pw ? prio / pw : 0.7,
        conc: conc / n,
        res,
        terr: terr / n,
        risk: risk / wsum
      };
      let score = 0;
      for (const k in W) score += W[k] * f[k];
      score -= Math.min(0.14, (move / n) * 0.00004);
      score += 0.1 * keep / n;
      out.push({ a: cur.slice(), score, f });
    }

    (function rec(i) {
      if (i === n) return evaluate();
      for (const s of slots) { cur[i] = s; rec(i + 1); }
    })(0);
    out.sort((x, y) => y.score - x.score);
    return out.slice(0, 3);
  }

  window.GF.Brain = { plan, W, RES };
})();
