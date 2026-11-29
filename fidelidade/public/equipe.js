'use strict';
// Login e esqueleto comum do caixa/painel. Chama init(sessao, container) depois de autenticar.
function iniciarEquipe(titulo, papelExigido, init) {
  var app = document.getElementById('app');
  function sair() { api('/api/logout', { method: 'POST', body: {} }).finally(function () { location.reload(); }); }
  function telaLogin(erro) {
    var usuario = el('select', { id: 'usr' });
    var senha = el('input', { type: 'password', id: 'pwd', autocomplete: 'current-password' });
    var err = el('div', { class: 'msgbox erro', role: 'alert', text: erro || '' }); err.hidden = !erro;
    var form = el('form', { class: 'card' }, [
      el('h2', { text: titulo }),
      el('label', { class: 'lbl2', for: 'usr', text: 'Usuário' }), usuario,
      el('label', { class: 'lbl2', for: 'pwd', text: 'Senha' }), senha, err,
      el('button', { class: 'btn primary', type: 'submit', text: 'Entrar' })
    ]);
    api('/api/lojas').then(function (ls) {
      ls.concat([{ id: 'admin', nome: 'Administrador (painel)' }]).forEach(function (l) { usuario.appendChild(el('option', { value: l.id, text: l.nome })); });
      if (papelExigido === 'admin') usuario.value = 'admin';
    });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      try { await api('/api/login', { method: 'POST', body: { usuario: usuario.value, senha: senha.value } }); location.reload(); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    });
    app.replaceChildren(form);
  }
  api('/api/sessao').then(function (s) {
    if (papelExigido && s.role !== papelExigido && !(papelExigido === 'caixa' && s.role === 'admin')) {
      return app.replaceChildren(el('div', { class: 'card' }, [el('h2', { text: 'Sem acesso' }), el('p', { text: 'Este usuário não abre esta tela.' }), el('button', { class: 'btn', type: 'button', text: 'Trocar de usuário', onclick: sair })]));
    }
    var top = el('header', { class: 'top' }, [
      el('div', {}, [el('b', { text: titulo }), el('small', { text: s.lojaNome || 'Administrador' })]),
      el('button', { class: 'btn ghost', type: 'button', text: 'Sair', onclick: sair })
    ]);
    var corpo = el('div');
    app.replaceChildren(top, corpo);
    init(s, corpo);
  }).catch(function () { telaLogin(); });
}
function toast(t) {
  var n = el('div', { class: 'toast', role: 'status', text: t }); document.body.appendChild(n);
  setTimeout(function () { n.remove(); }, 3500);
}
