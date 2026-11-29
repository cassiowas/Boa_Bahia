'use strict';
// Simulador: quanto o programa precisa render. Usa Fid.simulate (src/logic.js, servido em /logic.js).
iniciarEquipe('Simulador · Fidelidade Boali', 'admin', function (sessao, root) {
  var F = window.Fid;
  var P = { members: 600, visits: 2, lift: 20, ticket: 40, cmv: 30, varPct: 20, redeem: 80, tool: 200, suco: 12, face3: 45, s2: 30, s3: 50 };
  var FIELDS = [
    ['members', 'Membros ativos', 'number', 0, 5000, 10, ''],
    ['visits', 'Visitas por mês por membro, sem o programa', 'number', 0.5, 8, 0.1, ''],
    ['lift', 'Aumento de frequência com o programa', 'range', 0, 50, 1, '%'],
    ['ticket', 'Ticket médio (R$)', 'number', 10, 200, 1, ''],
    ['cmv', 'CMV (% do preço)', 'number', 10, 60, 1, '%'],
    ['varPct', 'Outros custos variáveis (% do preço): impostos, royalties, taxas, embalagem', 'number', 0, 50, 1, '%'],
    ['redeem', 'Prêmios que chegam a ser usados', 'range', 20, 100, 5, '%'],
    ['tool', 'Ferramenta e mensagens por mês (R$)', 'number', 0, 2000, 10, ''],
    ['suco', 'Preço do suco do prêmio 2 (R$)', 'number', 5, 30, 1, ''],
    ['face3', 'Valor do crédito do prêmio 3 (R$)', 'number', 10, 100, 1, ''],
    ['s2', 'Prêmio 2: parte que substitui uma venda que já aconteceria', 'range', 0, 100, 5, '%'],
    ['s3', 'Prêmio 3: parte que substitui uma venda que já aconteceria', 'range', 0, 100, 5, '%']
  ];
  var pct = (n, d) => (n * 100).toLocaleString('pt-BR', { maximumFractionDigits: d == null ? 0 : d }) + '%';
  var inputs = {}, vals = {};
  var tiles = el('div', { class: 'tiles' }), chart = el('div'), read = el('p', { class: 'muted' }), costs = el('div'), fields = el('div', { class: 'fields' });

  function btnPreset(txt, f3, s3) { return el('button', { class: 'btn', type: 'button', text: txt, onclick: function () { P.face3 = f3; P.s3 = s3; sync(); render(); } }); }
  FIELDS.forEach(function (f) {
    var inp = el('input', { type: f[2], id: 'f_' + f[0], min: String(f[3]), max: String(f[4]), step: String(f[5]), value: String(P[f[0]]), inputmode: 'decimal' });
    inputs[f[0]] = inp;
    var lab = el('label', { class: 'lbl2', for: 'f_' + f[0], text: f[1] });
    if (f[2] === 'range') { vals[f[0]] = el('b'); lab.append(' · ', vals[f[0]]); }
    inp.addEventListener('input', function () { var v = parseFloat(inp.value); if (isFinite(v)) { P[f[0]] = v; render(); } });
    fields.append(el('div', { class: 'field' }, [lab, inp]));
  });
  function sync() { FIELDS.forEach(function (f) { inputs[f[0]].value = P[f[0]]; }); }

  root.append(
    el('div', { class: 'card' }, [
      el('h2', { text: 'Quanto o programa precisa render' }),
      el('p', { class: 'muted', text: 'Todas as premissas são estimativas para ajustar com os números reais da loja. O que o piloto precisa descobrir é o aumento de frequência.' }),
      el('div', { class: 'row' }, [btnPreset('Prêmios como definidos', 45, 50), btnPreset('Prêmio 3 só em compra de R$ 70 ou mais', 45, 20)]),
      fields
    ]),
    tiles,
    el('div', { class: 'card' }, [el('h3', { text: 'Resultado mensal conforme o aumento de frequência' }), chart, read]),
    el('div', { class: 'card' }, [el('h3', { text: 'Custo de cada prêmio (por ciclo de 11 compras)' }), costs])
  );

  function tile(cls, big, small) { return el('div', { class: 'tile ' + cls }, [el('b', { text: big }), el('span', { text: small })]); }

  function render() {
    FIELDS.forEach(function (f) { if (vals[f[0]]) vals[f[0]].textContent = P[f[0]] + f[6]; });
    var s = F.simulate({ members: P.members, visits: P.visits, lift: P.lift / 100, ticket: P.ticket, cmv: P.cmv / 100, varPct: P.varPct / 100,
      redeem: P.redeem / 100, tool: P.tool, suco: P.suco, face3: P.face3, s2: P.s2 / 100, s3: P.s3 / 100 });
    var good = s.netAt >= 0;
    tiles.replaceChildren(
      tile('', isFinite(s.breakEven) ? '+' + pct(s.breakEven, 1) : 'não empata', 'aumento de frequência para empatar'),
      tile(good ? 'good' : 'bad', (good ? '+' : '−') + brl(Math.abs(s.netAt)), 'resultado por mês com +' + P.lift + '% de frequência'),
      tile('', brl(s.costPerVisit), 'custo de prêmios por visita de membro'),
      tile('', brl(s.contrib), 'contribuição de cada visita extra')
    );
    // gráfico
    var W = 320, H = 150, L = 38, R = 8, T = 10, B = 24, maxL = 0.5, pts = [];
    for (var l = 0; l <= 50; l += 2) pts.push([l / 100, s.net(l / 100)]);
    var ys = pts.map(function (p) { return p[1]; });
    var yMin = Math.min.apply(null, ys.concat([0])), yMax = Math.max.apply(null, ys.concat([0]));
    if (yMax === yMin) yMax = yMin + 1;
    var padY = (yMax - yMin) * 0.08; yMin -= padY; yMax += padY;
    var X = (v) => L + (v / maxL) * (W - L - R), Y = (v) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join(' ');
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Resultado mensal por aumento de frequência">' +
      '<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(0).toFixed(1) + '" stroke="#586a5f" stroke-dasharray="3 3"/>' +
      '<path d="' + path + '" fill="none" stroke="#1b6b46" stroke-width="2.5"/>';
    if (isFinite(s.breakEven) && s.breakEven <= maxL) {
      svg += '<line x1="' + X(s.breakEven).toFixed(1) + '" y1="' + T + '" x2="' + X(s.breakEven).toFixed(1) + '" y2="' + (H - B) + '" stroke="#d99a00" stroke-width="1.5"/>' +
        '<text x="' + Math.min(W - 70, X(s.breakEven) + 4).toFixed(1) + '" y="' + (T + 10) + '">empate ' + pct(s.breakEven, 1) + '</text>';
    }
    svg += '<circle cx="' + X(Math.min(P.lift / 100, maxL)).toFixed(1) + '" cy="' + Y(s.netAt).toFixed(1) + '" r="4.5" fill="#1b6b46" stroke="#fff" stroke-width="2"/>';
    [0, 10, 20, 30, 40, 50].forEach(function (v) { svg += '<text x="' + X(v / 100).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + v + '%</text>'; });
    svg += '<text x="' + (L - 4) + '" y="' + (Y(yMax - padY) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(yMax - padY) + '</text>' +
      '<text x="' + (L - 4) + '" y="' + (Y(0) + 3).toFixed(1) + '" text-anchor="end">0</text>' +
      '<text x="' + (L - 4) + '" y="' + (Y(yMin + padY) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(yMin + padY) + '</text></svg>';
    chart.innerHTML = svg;
    chart.append(el('div', { class: 'muted', text: 'Eixo horizontal: aumento de frequência dos membros. Eixo vertical: resultado mensal em R$.' }));
    read.textContent = good
      ? 'Com +' + P.lift + '% de frequência, o programa gera cerca de ' + brl(s.netAt) + ' por mês depois de pagar os prêmios e a ferramenta. O ponto de empate é +' + pct(s.breakEven, 1) + '.'
      : 'Com +' + P.lift + '% de frequência, o programa perde cerca de ' + brl(-s.netAt) + ' por mês. Ele só empata com +' + (isFinite(s.breakEven) ? pct(s.breakEven, 1) : 'infinito') + '.';
    var faces = [P.ticket * F.CFG.discountPct, P.suco, P.face3];
    var tbl = el('table', {}, [el('tr', {}, [el('th', { text: 'Prêmio' }), el('th', { text: 'Valor' }), el('th', { text: 'Custo p/ a loja' })])]);
    [1, 2, 3].forEach(function (r, i) { tbl.append(el('tr', {}, [el('td', { text: F.REWARD_NAMES[r] }), el('td', { text: brl(faces[i]) }), el('td', { text: brl(s.costs[i]) })])); });
    tbl.append(el('tr', {}, [el('td', {}, [el('b', { text: 'Total do ciclo' })]), el('td'), el('td', {}, [el('b', { text: brl(s.cycleCost) })])]));
    costs.replaceChildren(tbl, el('p', { class: 'muted', text: 'Desconto de 15% custa o valor inteiro. Suco e crédito custam o CMV quando são consumo novo, e o valor inteiro quando trocam uma venda que já aconteceria.' }));
  }
  render();
});
