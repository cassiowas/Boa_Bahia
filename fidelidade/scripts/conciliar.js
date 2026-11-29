#!/usr/bin/env node
'use strict';
// Concilia as compras registradas no caixa do Fidelidade com os cupons exportados do PDV (boali_cupons_*.json).
// Uso: node --no-warnings scripts/conciliar.js cupons.json [--campo controle] [--db data/fidelidade.db] [--lojas 101=butanta_shopping]
// Aponta: compra sem cupom no PDV, valor diferente, canal fora do Balcão, cupom cancelado e cupom de outro dia.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

function args(argv) {
  var o = { campo: 'controle', db: path.join(__dirname, '..', 'data', 'fidelidade.db'), lojas: {}, files: [] };
  for (var i = 0; i < argv.length; i++) {
    if (argv[i] === '--campo') o.campo = argv[++i];
    else if (argv[i] === '--db') o.db = argv[++i];
    else if (argv[i] === '--lojas') argv[++i].split(',').forEach(function (p) { var a = p.split('='); o.lojas[a[0]] = a[1]; });
    else o.files.push(argv[i]);
  }
  return o;
}

function lojaId(cupom, mapa) {
  if (mapa[String(cupom.loja)]) return mapa[String(cupom.loja)];
  var n = String(cupom.loja_nome || '').toUpperCase();
  if (n.indexOf('BUTANTA') >= 0) return 'butanta_shopping';
  if (n.indexOf('SANTA CRUZ') >= 0 || n.indexOf('SANCRUZ') >= 0) return 'shopping_metro_santa_cruz';
  return null;
}
const dia = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

// cupons: array de cupons do export; compras: linhas de purchases (com cupom). Retorna divergências.
function conciliar(cupons, compras, opt) {
  opt = opt || {};
  var campo = opt.campo || 'controle', mapa = opt.lojas || {};
  var idx = {};
  cupons.forEach(function (c) {
    var l = lojaId(c, mapa);
    if (l) idx[l + '|' + String(c[campo])] = c;
  });
  var out = { ok: 0, problemas: [] };
  compras.forEach(function (p) {
    if (!p.cupom) { out.problemas.push({ tipo: 'sem_cupom', compra: p }); return; }
    var c = idx[p.store_id + '|' + p.cupom];
    if (!c) { out.problemas.push({ tipo: 'cupom_nao_encontrado', compra: p }); return; }
    var prob = [];
    if (String(c.situacao || '').toLowerCase() !== 'finalizada') prob.push({ tipo: 'cupom_nao_finalizado', detalhe: c.situacao });
    if (String(c.canal || '').toLowerCase() !== 'balcão' && String(c.canal || '').toLowerCase() !== 'balcao') prob.push({ tipo: 'canal_fora_do_balcao', detalhe: c.canal });
    // valor digitado no caixa deve bater com o cupom (antes do desconto do prêmio: total do produto)
    var esperado = Number(c.total_produto != null ? c.total_produto : c.total);
    if (Math.abs(esperado - p.amount) > 0.01) prob.push({ tipo: 'valor_diferente', detalhe: 'caixa ' + p.amount + ' x PDV ' + esperado });
    if (c.data && c.data !== dia(p.created_at)) prob.push({ tipo: 'data_diferente', detalhe: c.data + ' x ' + dia(p.created_at) });
    if (prob.length) prob.forEach(function (x) { out.problemas.push(Object.assign({ compra: p }, x)); }); else out.ok++;
  });
  return out;
}

if (require.main === module) {
  var o = args(process.argv.slice(2));
  if (!o.files.length) { console.error('Informe o arquivo de cupons (boali_cupons_AAAA-MM-DD.json).'); process.exit(1); }
  var cupons = [];
  o.files.forEach(function (f) { cupons = cupons.concat(JSON.parse(fs.readFileSync(f, 'utf8')).cupons || []); });
  var dias = {}; cupons.forEach(function (c) { dias[c.data] = 1; });
  var db = new DatabaseSync(o.db, { readOnly: true });
  var compras = db.prepare('SELECT p.*, c.name FROM purchases p JOIN customers c ON c.id = p.customer_id').all()
    .filter(function (p) { return dias[dia(p.created_at)]; }); // só os dias cobertos pelos arquivos
  var r = conciliar(cupons, compras, o);
  console.log('Compras conferidas: ' + compras.length + ' · OK: ' + r.ok + ' · com problema: ' + r.problemas.length);
  r.problemas.forEach(function (x) {
    console.log('- [' + x.tipo + '] ' + x.compra.store_id + ' cupom ' + (x.compra.cupom || '(vazio)') + ' · ' + x.compra.name.split(' ')[0] + ' · R$ ' + x.compra.amount + (x.detalhe ? ' · ' + x.detalhe : ''));
  });
  process.exitCode = r.problemas.length ? 2 : 0;
}
module.exports = { conciliar, lojaId };
