'use strict';
process.env.FIDELIDADE_DB = ':memory:';
process.env.FIDELIDADE_BASE_URL = 'http://localhost';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const cfg = require('../src/config');
const D = require('../src/db');
const { criarServidor } = require('../src/server');

let srv, base, db, cookie;
async function call(method, path, body, extra) {
  const r = await fetch(base + path, {
    method, headers: Object.assign({ 'Content-Type': 'application/json' }, cookie ? { Cookie: cookie } : {}, extra),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  let j = null; try { j = await r.json(); } catch (e) { /* vazio */ }
  return { status: r.status, body: j };
}
const webhook = (from, text) => call('POST', '/webhook/whatsapp', { entry: [{ changes: [{ value: { messages: [{ from, id: 'wamid.' + Math.random(), text: { body: text } }] } }] }] });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  db = D.open(':memory:');
  srv = criarServidor(db);
  await new Promise((r) => srv.listen(0, r));
  base = 'http://127.0.0.1:' + srv.address().port;
});
test.after(() => srv.close());

test('fluxo completo: cadastro → WhatsApp → cartão → caixa → exclusão', async () => {
  // sem aceite não cadastra
  assert.equal((await call('POST', '/api/participar', { nome: 'Marina Alves', aceite: false })).status, 400);
  const e = await call('POST', '/api/participar', { nome: 'Marina Alves', aceite: true });
  assert.equal(e.status, 200);
  assert.match(e.body.whatsapp, /^https:\/\/wa\.me\/\d+\?text=/);
  const code = e.body.codigo;
  assert.equal((await call('GET', '/api/participar/' + code)).body.status, 'aguardando');

  await webhook('5511987654321', e.body.mensagem);
  await esperar(100);
  const ok = (await call('GET', '/api/participar/' + code)).body;
  assert.equal(ok.status, 'ativo');
  assert.match(ok.token, /^[0-9a-f]{32}$/);

  let card = (await call('GET', '/api/cartao/' + ok.token)).body;
  assert.equal(card.nome, 'Marina');
  assert.equal(card.final, '4321');
  assert.ok(!JSON.stringify(card).includes('987654321'), 'cartão não expõe o telefone completo');

  // caixa exige login
  assert.equal((await call('GET', '/api/caixa/busca?q=4321')).status, 401);
  assert.equal((await call('POST', '/api/login', { usuario: 'butanta_shopping', senha: 'errada' })).status, 401);
  assert.equal((await call('POST', '/api/login', { usuario: 'butanta_shopping', senha: 'boali' })).status, 200);

  const busca = (await call('GET', '/api/caixa/busca?q=' + encodeURIComponent('(11) 98765-4321'))).body;
  assert.equal(busca.length, 1);
  const id = busca[0].id;

  // check-in: código rotativo do cartão acha o cliente
  const cod = (await call('GET', '/api/cartao/' + ok.token + '/codigo')).body;
  assert.match(cod.codigo, /^\d{6}$/);
  const ci = (await call('GET', '/api/caixa/busca?q=' + cod.codigo)).body;
  assert.equal(ci.length, 1);
  assert.equal(ci[0].checkin, true);
  assert.equal(ci[0].id, id);
  const errado = cod.codigo === '000000' ? '111111' : '000000';
  assert.equal(!!(await call('GET', '/api/caixa/busca?q=' + errado)).body.find((x) => x.checkin), false);

  // cupom obrigatório, sem repetição na mesma loja
  let r = await call('POST', '/api/caixa/compra', { clienteId: id, valor: '40' });
  assert.equal(r.status, 422);
  assert.match(r.body.erro, /cupom/i);
  r = await call('POST', '/api/caixa/compra', { clienteId: id, valor: '20', cupom: '68230' });
  assert.equal(r.status, 422);
  r = await call('POST', '/api/caixa/compra', { clienteId: id, valor: '40,00', cupom: '68230' });
  assert.equal(r.body.pago, 40);
  r = await call('POST', '/api/caixa/compra', { clienteId: id, valor: '40', cupom: '68231' });
  assert.equal(r.status, 422); // 1 por dia
  assert.match(r.body.erro, /hoje/);

  // painel é só do admin
  assert.equal((await call('GET', '/api/painel')).status, 403);
  await call('POST', '/api/login', { usuario: 'admin', senha: 'admin' });
  assert.equal((await call('GET', '/api/painel')).body.clientes, 1);
  assert.equal((await call('POST', '/api/caixa/compra', { clienteId: id, valor: '40' })).status, 403);

  // SAIR revoga o consentimento
  await webhook('5511987654321', 'SAIR');
  await esperar(100);
  assert.equal((await call('GET', '/api/cartao/' + ok.token)).body.participando, false);

  // exclusão apaga tudo
  assert.equal((await call('DELETE', '/api/caixa/cliente/' + id, {})).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM customers').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM purchases').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM consents').get().n, 0);
  assert.equal((await call('GET', '/api/cartao/' + ok.token)).status, 404);
});

test('código vencido ou reutilizado não ativa', async () => {
  const e = (await call('POST', '/api/participar', { nome: 'Outro Cliente', aceite: true })).body;
  await webhook('5511911112222', 'Código ' + e.codigo);
  await webhook('5511933334444', 'Código ' + e.codigo); // reuso
  await esperar(150);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM customers').get().n, 1);
  assert.equal(db.prepare('SELECT phone FROM customers').get().phone, '+5511911112222');
});

test('mesmo cupom não vale para dois clientes na mesma loja', async () => {
  const mk = async (tel, nome) => {
    const e = (await call('POST', '/api/participar', { nome, aceite: true })).body;
    await webhook(tel, 'Código ' + e.codigo); await esperar(100);
    return db.prepare('SELECT id FROM customers WHERE phone = ?').get('+' + tel).id;
  };
  await call('POST', '/api/login', { usuario: 'shopping_metro_santa_cruz', senha: 'boali' });
  const a = await mk('5511955550001', 'Ana Um'), b = await mk('5511955550002', 'Bia Dois');
  assert.equal((await call('POST', '/api/caixa/compra', { clienteId: a, valor: '30', cupom: '999' })).status, 200);
  const dup = await call('POST', '/api/caixa/compra', { clienteId: b, valor: '30', cupom: '999' });
  assert.equal(dup.status, 422);
  assert.match(dup.body.erro, /já foi usado/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM purchases WHERE customer_id = ?').get(b).n, 0);
});
