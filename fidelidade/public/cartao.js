'use strict';
var app = document.getElementById('app');
var token = location.pathname.split('/').pop();
var novo = /[?&]novo=1/.test(location.search);

function boxes(c) {
  var wrap = el('div', { class: 'boxes', role: 'img', 'aria-label': c.quadros + ' de 10 quadros preenchidos' });
  for (var i = 1; i <= 10; i++) {
    var gift = c.marcos.indexOf(i) >= 0, on = i <= c.quadros;
    var b = el('div', { class: 'box' + (gift ? ' gift' : '') + (on ? ' on' : '') });
    b.innerHTML = gift ? SVG_GIFT : (on ? SVG_CHECK : '');
    wrap.appendChild(b);
  }
  return wrap;
}
function render(c) {
  var kids = [];
  kids.push(el('h1', { text: novo ? 'Pronto, ' + c.nome + '! Seu cartão está ativo.' : 'Oi, ' + c.nome + '!' }));
  if (!c.participando) kids.push(el('div', { class: 'note', text: 'Você saiu do programa. Para voltar, fale com a gente no balcão.' }));
  if (c.premio) kids.push(el('div', { class: 'gift-banner' }, [
    el('b', { text: c.premio.nome + ' habilitado' }),
    el('span', { text: 'Na próxima compra, é só passar o telefone no caixa. Vale até ' + dataBR(c.premio.ate) + '.' })
  ]));
  else if (c.premioVencido) kids.push(el('div', { class: 'note', text: 'Seu prêmio (' + c.premioVencido + ') venceu. O próximo vem no quadro seguinte com presente.' }));
  if (c.participando) {
    kids.push(el('div', { class: 'note' }, [
      el('div', { text: 'No caixa, mostre este código:' }),
      el('div', { id: 'codigo', class: 'codigo', 'aria-live': 'off', text: '······' }),
      el('div', { id: 'validade', class: 'foot', text: '' })
    ]));
  }
  kids.push(el('div', { class: 'head' }, [el('b', { text: 'Seu cartão' }), el('span', { class: 'count', text: c.quadros + ' de 10' })]));
  kids.push(boxes(c));
  kids.push(el('ul', { class: 'legend' }, [
    el('li', {}, [el('i'), el('span', { text: '3º quadro: 15% de desconto' })]),
    el('li', {}, [el('i'), el('span', { text: '7º quadro: suco grátis' })]),
    el('li', {}, [el('i'), el('span', { text: '10º quadro: R$ 45 em consumo' })])
  ]));
  kids.push(el('p', { class: 'foot', text: 'Vale a compra no balcão a partir de R$ ' + c.minimo + ', uma por dia: saladas, wraps, bowls, crepes, sanduíches ou burritos. Cada prêmio vale por ' + c.validadeDias + ' dias. Cartão do telefone final ' + c.final + '.' }));
  kids.push(el('button', { class: 'link', type: 'button', text: 'Apagar meus dados', onclick: apagar }));
  app.replaceChildren.apply(app, kids);
}
async function apagar() {
  if (!confirm('Apagar seu cartão e seus dados? Isso não pode ser desfeito.')) return;
  try { await api('/api/cartao/' + token, { method: 'DELETE' }); app.replaceChildren(el('h1', { text: 'Dados apagados' }), el('p', { class: 'lead', text: 'Seu cartão e seus dados foram excluídos.' })); }
  catch (e) { alert(e.message); }
}
var tCodigo;
async function atualizaCodigo() {
  clearTimeout(tCodigo);
  var elc = document.getElementById('codigo');
  if (!elc) return;
  try {
    var r = await api('/api/cartao/' + token + '/codigo');
    elc.textContent = r.codigo.slice(0, 3) + ' ' + r.codigo.slice(3);
    document.getElementById('validade').textContent = 'Muda a cada 30 segundos.';
    tCodigo = setTimeout(atualizaCodigo, Math.max(2, r.expiraEm) * 1000);
  } catch (e) { tCodigo = setTimeout(atualizaCodigo, 5000); }
}
api('/api/cartao/' + token).then(function (c) { render(c); atualizaCodigo(); }).catch(function () {
  app.replaceChildren(el('h1', { text: 'Cartão não encontrado' }), el('p', { class: 'lead', text: 'Confira o link que a Boali enviou no WhatsApp ou peça um novo no balcão.' }));
});
