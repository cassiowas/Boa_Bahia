'use strict';
iniciarEquipe('Caixa · Fidelidade Boali', 'caixa', function (sessao, root) {
  var selecionado = null, timer;
  var q = el('input', { type: 'search', id: 'q', autocomplete: 'off', placeholder: 'Código do cartão (6 dígitos), telefone ou nome' });
  var resultados = el('div', { class: 'list' });
  var area = el('div');
  var busca = el('div', { class: 'card' }, [el('h2', { text: 'Cliente no balcão' }), el('label', { class: 'lbl2', for: 'q', text: 'Peça o código do cartão do cliente (6 dígitos). Ou busque por telefone ou nome.' }), q, resultados,
    el('button', { class: 'btn ghost', type: 'button', text: 'Ativar cadastro pelo código (piloto manual)', onclick: formManual })]);
  root.append(busca, area);

  q.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(async function () {
      if (q.value.trim().length < 2) return resultados.replaceChildren();
      var lista = await api('/api/caixa/busca?q=' + encodeURIComponent(q.value)).catch(function () { return []; });
      resultados.replaceChildren.apply(resultados, lista.map(function (c) {
        return el('button', { class: 'item', type: 'button', 'aria-pressed': String(selecionado && selecionado.id === c.id), onclick: function () { escolher(c); } }, [
          el('span', {}, [el('b', { text: c.nome }), el('br'), el('small', { text: (c.checkin ? 'check-in confirmado · ' : '') + 'final ' + c.final + ' · quadro ' + c.cycle + ' de 10' })]),
          c.premio ? el('span', { class: 'tag', text: c.premio.nome }) : null
        ]);
      }));
      if (!lista.length) resultados.replaceChildren(el('p', { class: 'muted', text: 'Ninguém encontrado.' }));
    }, 250);
  });

  function escolher(c) {
    selecionado = c;
    var valor = el('input', { type: 'text', id: 'valor', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00' });
    var aplicar = el('input', { type: 'checkbox', id: 'aplicar', checked: 'checked' });
    var cupom = el('input', { type: 'text', id: 'cupom', inputmode: 'numeric', autocomplete: 'off', maxlength: '20', placeholder: 'Número do cupom do PDV' });
    var msg = el('div', { 'aria-live': 'polite' });
    var btn = el('button', { class: 'btn primary', type: 'button', text: 'Registrar compra' });
    var cabeca = el('div', {}, [el('h2', { text: c.nome }), el('p', { class: 'muted', text: 'Telefone final ' + c.final + ' · quadro ' + c.cycle + ' de 10' })]);
    var partes = [cabeca];
    if (!c.optIn) partes.push(el('div', { class: 'msgbox erro', text: 'Cliente saiu do programa. A compra não conta.' }));
    if (c.premio) partes.push(el('div', { class: 'msgbox ok', text: 'Prêmio disponível: ' + c.premio.nome + ' (até ' + dataBR(c.premio.ate) + ')' }));
    else if (c.vencido) partes.push(el('div', { class: 'msgbox erro', text: 'Prêmio vencido: ' + c.vencido + '. Não pode ser aplicado.' }));
    if (!c.checkin) partes.push(el('div', { class: 'msgbox erro', text: 'Sem check-in: o cliente não mostrou o código do cartão. Confira quem é antes de registrar.' }));
    partes.push(el('label', { class: 'lbl2', for: 'valor', text: 'Valor da compra (R$)' }), valor, el('label', { class: 'lbl2', for: 'cupom', text: 'Número do cupom (do PDV)' }), cupom);
    if (c.premio) partes.push(el('label', { class: 'row' }, [aplicar, el('span', { text: 'Aplicar o prêmio nesta compra' })]));
    partes.push(btn, msg, el('button', { class: 'btn danger', type: 'button', text: 'Excluir dados do cliente', onclick: excluir }));
    area.replaceChildren(el('div', { class: 'card' }, partes));
    valor.focus();
    btn.addEventListener('click', async function () {
      btn.disabled = true; msg.replaceChildren();
      try {
        var r = await api('/api/caixa/compra', { method: 'POST', body: { clienteId: c.id, valor: valor.value, cupom: cupom.value, aplicar: aplicar.checked } });
        var linhas = ['Compra registrada. Cliente paga ' + brl(r.pago) + ' (compra de ' + brl(r.valor) + ').'];
        if (r.aplicado) linhas.push('Prêmio usado: ' + r.aplicado.label + (r.aplicado.off ? ' (−' + brl(r.aplicado.off) + ')' : '') + '.');
        if (r.liberado) linhas.push('Prêmio liberado: ' + r.liberado.nome + ', válido por 15 dias.');
        if (r.cicloCompleto) linhas.push('Ciclo completo. O cartão recomeça.');
        msg.replaceChildren(el('div', { class: 'msgbox ok' }, linhas.map(function (t) { return el('div', { text: t }); })));
        selecionado = r.cliente; q.value = ''; resultados.replaceChildren();
        valor.disabled = true; cupom.disabled = true;
      } catch (e) { msg.replaceChildren(el('div', { class: 'msgbox erro', role: 'alert', text: e.message })); btn.disabled = false; }
    });
  }
  async function excluir() {
    if (!confirm('Excluir o cliente, as compras e os consentimentos? Não dá para desfazer.')) return;
    try { await api('/api/caixa/cliente/' + selecionado.id, { method: 'DELETE' }); area.replaceChildren(); toast('Dados excluídos.'); } catch (e) { toast(e.message); }
  }
  function formManual() {
    var cod = el('input', { type: 'text', id: 'cod', maxlength: '6', autocapitalize: 'characters', placeholder: 'Código da mensagem' });
    var tel = el('input', { type: 'tel', id: 'tel', inputmode: 'tel', placeholder: '(11) 9...' });
    var msg = el('div', { 'aria-live': 'polite' });
    area.replaceChildren(el('div', { class: 'card' }, [
      el('h2', { text: 'Ativar cadastro' }),
      el('p', { class: 'muted', text: 'Use quando a mensagem chegou no WhatsApp Business do celular da loja.' }),
      el('label', { class: 'lbl2', for: 'cod', text: 'Código' }), cod, el('label', { class: 'lbl2', for: 'tel', text: 'Telefone de quem enviou' }), tel,
      el('button', { class: 'btn primary', type: 'button', text: 'Ativar', onclick: async function () {
        try {
          var r = await api('/api/caixa/cadastro', { method: 'POST', body: { codigo: cod.value, telefone: tel.value } });
          msg.replaceChildren(el('div', { class: 'msgbox ok' }, [el('div', { text: 'Cadastro ativo. Envie este link no WhatsApp do cliente:' }), el('div', { text: r.link })]));
        } catch (e) { msg.replaceChildren(el('div', { class: 'msgbox erro', text: e.message })); }
      } }), msg]));
  }
});
