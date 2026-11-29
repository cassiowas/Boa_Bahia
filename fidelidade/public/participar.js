'use strict';
var app = document.getElementById('app');
var KEY = 'fidelidade_matricula';

function telaCadastro(erro) {
  var nome = el('input', { type: 'text', id: 'nome', autocomplete: 'given-name', maxlength: '60', placeholder: 'Seu nome' });
  var aceite = el('input', { type: 'checkbox', id: 'aceite' });
  var err = el('div', { class: 'err', role: 'alert', text: erro || '' }); err.hidden = !erro;
  var btn = el('button', { class: 'cta', type: 'submit', text: 'Entrar pelo WhatsApp' });
  var form = el('form', { novalidate: 'novalidate' }, [
    el('label', { class: 'lbl', for: 'nome', text: 'Como podemos te chamar?' }), nome,
    el('label', { class: 'check', for: 'aceite' }, [aceite, el('span', { text: 'Aceito participar do Fidelidade Boali e receber ofertas da Boali por WhatsApp. Posso sair quando quiser, respondendo SAIR.' })]),
    err, btn
  ]);
  form.addEventListener('submit', async function (ev) {
    ev.preventDefault(); err.hidden = true; btn.disabled = true;
    try {
      var r = await api('/api/participar', { method: 'POST', body: { nome: nome.value, aceite: aceite.checked } });
      try { sessionStorage.setItem(KEY, r.codigo); } catch (e) { /* opcional */ }
      window.open(r.whatsapp, '_blank', 'noopener');
      telaEspera(r);
    } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
  });
  app.replaceChildren(
    el('h1', { text: 'Fidelidade Boali' }),
    el('p', { class: 'lead', text: 'Compre 10 vezes e ganhe prêmios. No caixa, é só dizer seu telefone.' }),
    form,
    el('details', {}, [el('summary', { text: 'Como funciona' }), el('p', { text: 'Cada compra a partir de R$ 25 no balcão (uma por dia) preenche um quadro. No 3º você ganha 15% de desconto, no 7º um suco grátis e no 10º R$ 45 em consumo. Cada prêmio vale por 15 dias.' })]),
    el('details', {}, [el('summary', { text: 'Seus dados' }), el('p', { text: 'Guardamos só seu nome e o telefone do WhatsApp, para o programa e as ofertas da Boali. Você pode pedir a exclusão no balcão ou por mensagem. Veja a ' }), el('p', {}, [el('a', { href: '/privacidade', text: 'política de privacidade' })])])
  );
}

function telaEspera(r) {
  var inicio = Date.now(), timer;
  var abrir = el('a', { class: 'cta ghost', href: r.whatsapp, target: '_blank', rel: 'noopener', text: 'Abrir o WhatsApp de novo' });
  app.replaceChildren(
    el('h1', { text: 'Falta enviar a mensagem' }),
    el('p', { class: 'lead', text: 'No WhatsApp, toque em enviar a mensagem que já está pronta. Aqui o seu cartão aparece sozinho.' }),
    el('div', { class: 'spin', role: 'status', 'aria-label': 'Aguardando o WhatsApp' }),
    el('div', { class: 'note', text: 'Código ' + r.codigo }),
    abrir
  );
  async function consulta() {
    try {
      var s = await api('/api/participar/' + r.codigo);
      if (s.status === 'ativo') { location.href = '/c/' + s.token + '?novo=1'; return; }
      if (s.status === 'expirado') return telaCadastro('O código venceu. Preencha de novo.');
    } catch (e) { /* tenta de novo */ }
    if (Date.now() - inicio > 60000) return telaDemora(r);
    timer = setTimeout(consulta, 2000);
  }
  timer = setTimeout(consulta, 2000);
}
function telaDemora(r) {
  app.replaceChildren(
    el('h1', { text: 'Ainda não recebemos' }),
    el('p', { class: 'lead', text: 'Confira se você enviou a mensagem no WhatsApp. Se enviou, a equipe ativa seu cartão em instantes e manda o link por lá.' }),
    el('a', { class: 'cta', href: r.whatsapp, target: '_blank', rel: 'noopener', text: 'Abrir o WhatsApp' }),
    el('button', { class: 'cta ghost', type: 'button', text: 'Verificar de novo', onclick: function () { telaEspera(r); } })
  );
}
telaCadastro();
