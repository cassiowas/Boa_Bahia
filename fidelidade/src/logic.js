(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fid = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CFG = {
    minPurchase: 25,
    expiryDays: 15,
    cycleLen: 11,
    oneADay: true,
    milestones: { 3: 1, 7: 2, 10: 3 },
    discountPct: 0.15,
    sucoPrice: 12,
    creditCap: 45,
    tz: 'America/Sao_Paulo'
  };
  var REWARD_NAMES = { 1: '15% de desconto', 2: 'Suco grátis', 3: 'R$ 45 em consumo' };
  var REWARD_SHORT = { 1: '15%', 2: 'Suco', 3: 'R$ 45' };

  function r2(n) { return Math.round(n * 100) / 100; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }
  function daysSince(iso, now) { return Math.floor((now.getTime() - new Date(iso).getTime()) / 86400000); }
  function dayKey(d, tz) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || CFG.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  function newCustomer(name, phone, now) {
    return {
      id: 'c' + now.getTime().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      name: String(name).trim(),
      phone: digits(phone),
      optIn: true,
      consentAt: now.toISOString(),
      since: now.toISOString(),
      cycle: 0,
      cycles: 0,
      pending: 0,
      pendingUntil: null,
      history: []
    };
  }

  function activePending(c, now) {
    if (!c.pending) return 0;
    if (c.pendingUntil && new Date(c.pendingUntil).getTime() < now.getTime()) return 0;
    return c.pending;
  }

  function rewardFor(r, value, cfg) {
    if (r === 1) return { off: r2(value * cfg.discountPct), free: 0, label: REWARD_NAMES[1] };
    if (r === 2) return { off: 0, free: cfg.sucoPrice, label: REWARD_NAMES[2] };
    if (r === 3) return { off: r2(Math.min(cfg.creditCap, value)), free: 0, label: REWARD_NAMES[3] };
    return { off: 0, free: 0, label: '' };
  }

  // Pure: returns a new customer, never mutates the input.
  function register(c, value, now, applyReward, cfg) {
    cfg = cfg || CFG;
    value = Number(value);
    if (!(value > 0)) return { ok: false, error: 'Informe o valor da compra.' };
    if (!c.optIn) return { ok: false, error: 'Cliente sem consentimento para o programa.' };
    if (value < cfg.minPurchase) {
      return { ok: false, error: 'Compra abaixo do mínimo de R$ ' + cfg.minPurchase + ' para contar no programa.' };
    }
    if (cfg.oneADay) {
      var today = dayKey(now, cfg.tz);
      var dup = c.history.some(function (h) { return dayKey(new Date(h.d), cfg.tz) === today; });
      if (dup) return { ok: false, error: 'Este cliente já comprou hoje (limite de 1 compra por dia no programa).' };
    }
    var pend = activePending(c, now);
    var n = clone(c);
    var applied = null;
    if (pend && applyReward) {
      var rv = rewardFor(pend, value, cfg);
      applied = { r: pend, off: rv.off, free: rv.free, label: rv.label };
    }
    n.history.push({ d: now.toISOString(), v: value, r: applied ? applied.r : 0, off: applied ? applied.off : 0, free: applied ? applied.free : 0 });
    n.cycle = c.cycle + 1;
    if (applied || !pend) { n.pending = 0; n.pendingUntil = null; }
    var unlocked = 0;
    var m = cfg.milestones[n.cycle];
    if (m) { n.pending = m; n.pendingUntil = addDays(now, cfg.expiryDays).toISOString(); unlocked = m; }
    var completed = false;
    if (n.cycle >= cfg.cycleLen) {
      n.cycle = 0; n.cycles = (c.cycles || 0) + 1; n.pending = 0; n.pendingUntil = null; completed = true;
    }
    return {
      ok: true, customer: n, applied: applied, unlocked: unlocked, completed: completed,
      value: value, paid: r2(value - (applied ? applied.off : 0))
    };
  }

  function lastPurchase(c) {
    return c.history.length ? c.history[c.history.length - 1].d : null;
  }

  function stats(list, now, cfg) {
    cfg = cfg || CFG;
    var t30 = now.getTime() - 30 * 86400000;
    var s = {
      customers: list.length, purchases30: 0, revenue30: 0, redeemed: 0, given: 0,
      byReward: { 1: 0, 2: 0, 3: 0 }, available: 0, expired: 0,
      stages: { s0: 0, s3: 0, s7: 0, s10: 0 }, reactivation: []
    };
    list.forEach(function (c) {
      c.history.forEach(function (h) {
        var t = new Date(h.d).getTime();
        if (t > t30 && t <= now.getTime()) { s.purchases30++; s.revenue30 += h.v; }
        if (h.r) { s.redeemed++; s.byReward[h.r]++; s.given += (h.off || 0) + (h.free || 0); }
      });
      var ap = activePending(c, now);
      if (ap) s.available++;
      else if (c.pending) s.expired++;
      if (c.cycle >= 10) s.stages.s10++;
      else if (c.cycle >= 7) s.stages.s7++;
      else if (c.cycle >= 3) s.stages.s3++;
      else s.stages.s0++;
      var lp = lastPurchase(c);
      if (lp && c.optIn) {
        var d = daysSince(lp, now);
        if (d >= 20) s.reactivation.push({ c: c, days: d });
      }
    });
    s.reactivation.sort(function (a, b) { return b.days - a.days; });
    s.revenue30 = r2(s.revenue30);
    s.given = r2(s.given);
    return s;
  }

  function goodsCost(face, cmv, subst) { return face * (cmv + (1 - cmv) * subst); }

  function simulate(p) {
    var cmv = p.cmv, cycleLen = p.cycleLen || CFG.cycleLen;
    var costs = [
      p.ticket * CFG.discountPct,
      goodsCost(p.suco, cmv, p.s2),
      goodsCost(p.face3, cmv, p.s3)
    ];
    var cycleCost = costs[0] + costs[1] + costs[2];
    var costPerVisit = cycleCost * p.redeem / cycleLen;
    var contrib = p.ticket * (1 - cmv - p.varPct);
    var base = p.members * p.visits;
    var edge = contrib - costPerVisit;
    var breakEven = edge > 0 ? (costPerVisit + (base > 0 ? p.tool / base : 0)) / edge : Infinity;
    function net(lift) {
      var extra = base * lift;
      return extra * contrib - (base + extra) * costPerVisit - p.tool;
    }
    return {
      costs: costs, cycleCost: cycleCost, costPerVisit: costPerVisit, contrib: contrib,
      base: base, breakEven: breakEven, net: net, netAt: net(p.lift),
      extraVisits: base * p.lift, rewardsCost: (base + base * p.lift) * costPerVisit,
      gain: base * p.lift * contrib
    };
  }

  function genDemo(now) {
    var s = 7;
    function rnd() { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }
    // nome, telefone, compras, intervalo (dias), última compra (dias atrás)
    var spec = [
      ['Marina Alves', '11900000101', 3, 5, 2],
      ['Rafael Costa', '11900000102', 7, 4, 3],
      ['Beatriz Lima', '11900000103', 10, 3, 1],
      ['Lucas Ferreira', '11900000104', 5, 6, 5],
      ['Camila Souza', '11900000105', 13, 4, 2],
      ['João Pedro Nunes', '11900000106', 2, 8, 27],
      ['Aline Duarte', '11900000107', 4, 6, 24],
      ['Thiago Martins', '11900000108', 9, 5, 4],
      ['Fernanda Rocha', '11900000109', 1, 5, 9],
      ['Gabriel Santos', '11900000110', 6, 7, 12],
      ['Patrícia Gomes', '11900000111', 8, 5, 6],
      ['Diego Barros', '11900000112', 3, 6, 16],
      ['Larissa Pinto', '11900000113', 11, 4, 8],
      ['Henrique Dias', '11900000114', 2, 4, 3]
    ];
    var cfg = {};
    Object.keys(CFG).forEach(function (k) { cfg[k] = CFG[k]; });
    cfg.oneADay = false;
    return spec.map(function (x, i) {
      var n = x[2], gap = x[3], last = x[4];
      var t0 = addDays(now, -(last + (n - 1) * gap));
      var c = newCustomer(x[0], x[1], t0);
      c.id = 'demo-' + (i < 9 ? '0' : '') + (i + 1);
      for (var k = 0; k < n; k++) {
        var t = addDays(now, -(last + (n - 1 - k) * gap));
        var v = 30 + Math.floor(rnd() * 28);
        var res = register(c, v, t, true, cfg);
        c = res.customer;
      }
      return c;
    });
  }

  return {
    CFG: CFG, REWARD_NAMES: REWARD_NAMES, REWARD_SHORT: REWARD_SHORT,
    newCustomer: newCustomer, activePending: activePending, rewardFor: rewardFor,
    register: register, lastPurchase: lastPurchase, stats: stats, simulate: simulate,
    genDemo: genDemo, daysSince: daysSince, addDays: addDays, digits: digits, dayKey: dayKey
  };
});
