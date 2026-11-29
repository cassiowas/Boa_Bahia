'use strict';
iniciarEquipe('Painel · Fidelidade Boali', 'admin', async function (sessao, root) {
  var d = await api('/api/painel');
  root.append(el('a', { class: 'btn', href: '/simulador', text: 'Abrir simulador' }));
  function kpi(v, t) { return el('div', { class: 'kpi' }, [el('b', { text: String(v) }), el('span', { text: t })]); }
  root.append(el('div', { class: 'kpis' }, [kpi(d.clientes, 'clientes'), kpi(d.compras30, 'compras em 30 dias'), kpi(d.resgatados, 'prêmios concedidos'), kpi(d.vencidos, 'prêmios vencidos')]));
  var max = Math.max(1, d.etapas.s0, d.etapas.s3, d.etapas.s7, d.etapas.s10);
  function barraPreenchida(f) { var i = el('i'); i.style.width = Math.round(f * 100) + '%'; return i; }
  function barra(nome, n) { return el('div', { class: 'bar' }, [el('span', { text: nome }), el('div', { class: 'track' }, [barraPreenchida(n / max)]), el('b', { text: String(n) })]); }
  root.append(el('div', { class: 'card' }, [el('h3', { text: 'Onde estão os clientes no ciclo' }), barra('0 a 2 quadros', d.etapas.s0), barra('3 a 6 quadros', d.etapas.s3), barra('7 a 9 quadros', d.etapas.s7), barra('10 quadros', d.etapas.s10)]));
  root.append(el('div', { class: 'card' }, [el('h3', { text: 'Prêmios concedidos' }), el('table', {}, [
    el('tr', {}, [el('th', { text: 'Prêmio' }), el('th', { text: 'Usados' })]),
    el('tr', {}, [el('td', { text: '15% de desconto' }), el('td', { text: String(d.porPremio[1]) })]),
    el('tr', {}, [el('td', { text: 'Suco grátis' }), el('td', { text: String(d.porPremio[2]) })]),
    el('tr', {}, [el('td', { text: 'R$ 45 em consumo' }), el('td', { text: String(d.porPremio[3]) })])
  ]), el('p', { class: 'muted', text: 'Valor concedido: ' + brl(d.valorConcedido) + ' · receita em 30 dias: ' + brl(d.receita30) })]));
  var lista = el('div', { class: 'list' });
  if (!d.reativacao.length) lista.append(el('p', { class: 'muted', text: 'Ninguém parado há 20 dias ou mais.' }));
  d.reativacao.forEach(function (r) {
    lista.append(el('div', { class: 'item' }, [el('span', {}, [el('b', { text: r.nome }), el('br'), el('small', { text: 'final ' + r.final + ' · ' + r.dias + ' dias sem comprar' })]),
      el('button', { class: 'btn', type: 'button', text: 'Copiar mensagem', onclick: function () { navigator.clipboard.writeText(r.mensagem).then(function () { toast('Mensagem copiada.'); }); } })]));
  });
  root.append(el('div', { class: 'card' }, [el('h3', { text: 'Reativação: 20 dias ou mais sem comprar' }), lista]));
});
