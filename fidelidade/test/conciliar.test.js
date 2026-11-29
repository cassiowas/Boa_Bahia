'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { conciliar } = require('../scripts/conciliar');

const cupom = (o) => Object.assign({ loja: 101, loja_nome: 'BUTANTA SHOPPING [101]', data: '2026-11-28', canal: 'Balcão', controle: 68230, total_produto: 44.9, situacao: 'Finalizada' }, o);
const compra = (o) => Object.assign({ store_id: 'butanta_shopping', amount: 44.9, cupom: '68230', created_at: '2026-11-28T15:00:00.000Z' }, o);
const tipos = (r) => r.problemas.map((p) => p.tipo);

test('compra que bate com o cupom do PDV fica OK', () => {
  const r = conciliar([cupom()], [compra()]);
  assert.equal(r.ok, 1); assert.deepEqual(tipos(r), []);
});
test('aponta cupom inexistente, valor diferente, canal e loja trocados', () => {
  assert.deepEqual(tipos(conciliar([cupom()], [compra({ cupom: '1' })])), ['cupom_nao_encontrado']);
  assert.deepEqual(tipos(conciliar([cupom()], [compra({ amount: 60 })])), ['valor_diferente']);
  assert.deepEqual(tipos(conciliar([cupom({ canal: 'Delivery' })], [compra()])), ['canal_fora_do_balcao']);
  assert.deepEqual(tipos(conciliar([cupom()], [compra({ store_id: 'shopping_metro_santa_cruz' })])), ['cupom_nao_encontrado']);
  assert.deepEqual(tipos(conciliar([cupom()], [compra({ cupom: null })])), ['sem_cupom']);
});
