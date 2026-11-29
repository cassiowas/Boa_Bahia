'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Fid = require('../src/logic');

const dia = (n) => new Date(Date.UTC(2026, 10, 1, 15, 0, 0) + n * 86400000);
function compra(c, v, n, aplicar) {
  const r = Fid.register(c, v, dia(n), aplicar !== false);
  assert.ok(r.ok, r.error);
  return r;
}
const novo = () => Fid.newCustomer('Marina', '11 90000-0101', dia(0));

test('3ª compra habilita 15% e a 4ª aplica (R$ 40 vira R$ 34)', () => {
  let c = novo(), r;
  for (let i = 0; i < 3; i++) { r = compra(c, 30, i); c = r.customer; }
  assert.equal(r.unlocked, 1);
  assert.equal(c.pending, 1);
  r = compra(c, 40, 3); c = r.customer;
  assert.equal(r.paid, 34);
  assert.equal(r.applied.off, 6);
  assert.equal(c.pending, 0);
});

test('7ª habilita suco grátis; 10ª habilita R$ 45; 11ª usa o crédito (limitado à compra) e o cartão recomeça', () => {
  let c = novo(), r;
  for (let i = 0; i < 7; i++) { r = compra(c, 30, i, false); c = r.customer; }
  assert.equal(c.pending, 2);
  for (let i = 7; i < 10; i++) { r = compra(c, 30, i, false); c = r.customer; }
  assert.equal(c.pending, 3); // R$ 45 substitui o suco não usado
  r = compra(c, 30, 10); c = r.customer;
  assert.equal(r.applied.off, 30); // limitado ao valor da compra
  assert.equal(r.paid, 0);
  assert.equal(r.completed, true);
  assert.equal(c.cycle, 0);
  assert.equal(c.cycles, 1);
});

test('recusa: abaixo do mínimo, segunda compra no dia e cliente sem aceite', () => {
  let c = novo();
  assert.match(Fid.register(c, 24.9, dia(0)).error, /mínimo/);
  c = compra(c, 30, 0).customer;
  assert.match(Fid.register(c, 30, dia(0)).error, /hoje/);
  c.optIn = false;
  assert.match(Fid.register(c, 30, dia(1)).error, /consentimento/);
});

test('prêmio com mais de 15 dias não é aplicado e conta como vencido', () => {
  let c = novo();
  for (let i = 0; i < 3; i++) c = compra(c, 30, i).customer;
  assert.equal(Fid.activePending(c, dia(2 + 14)), 1);
  assert.equal(Fid.activePending(c, dia(2 + 16)), 0);
  const r = compra(c, 40, 2 + 16);
  assert.equal(r.applied, null);
  assert.equal(r.paid, 40);
  assert.equal(Fid.stats([c], dia(2 + 16)).expired, 1);
});

test('register é puro: não altera o cliente original', () => {
  const c = novo(), antes = JSON.stringify(c);
  compra(c, 30, 0);
  assert.equal(JSON.stringify(c), antes);
});

test('simulador: premissas padrão dão ponto de empate perto de 19% (BRIEF §9)', () => {
  const s = Fid.simulate({ members: 600, visits: 2, lift: 0.2, ticket: 40, cmv: 0.3, varPct: 0.2, redeem: 0.8, tool: 200, suco: 12, face3: 45, s2: 0.3, s3: 0.5 });
  assert.ok(s.breakEven > 0.18 && s.breakEven < 0.20, String(s.breakEven));
  assert.ok(Math.abs(s.net(s.breakEven)) < 0.01);
});
