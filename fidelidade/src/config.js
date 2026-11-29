'use strict';
// Toda configuração vem de variáveis de ambiente. Valores do programa (mínimo, validade,
// prêmios) ficam em logic.js (CFG) e podem ser sobrescritos por FIDELIDADE_* abaixo.
const path = require('path');
const crypto = require('crypto');

function parseLojas(s) {
  // "butanta_shopping:Butantã Shopping:senha;shopping_metro_santa_cruz:Shopping Metro Santa Cruz:senha"
  return String(s).split(';').filter(Boolean).map(function (p) {
    var a = p.split(':');
    return { id: a[0].trim(), nome: a[1].trim(), senha: a.slice(2).join(':') };
  });
}

var dev = process.env.NODE_ENV !== 'production';
var secret = process.env.FIDELIDADE_SECRET || (dev ? 'dev-secret-nao-usar-em-producao' : '');
if (!secret) throw new Error('Defina FIDELIDADE_SECRET em produção.');

module.exports = {
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.FIDELIDADE_DB || path.join(__dirname, '..', 'data', 'fidelidade.db'),
  baseUrl: (process.env.FIDELIDADE_BASE_URL || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/$/, ''),
  secret: secret,
  textVersion: 'v1-2026-11',
  lojas: parseLojas(process.env.FIDELIDADE_LOJAS ||
    (dev ? 'butanta_shopping:Butantã Shopping:boali;shopping_metro_santa_cruz:Shopping Metro Santa Cruz:boali' : '')),
  adminSenha: process.env.FIDELIDADE_ADMIN_SENHA || (dev ? 'admin' : crypto.randomBytes(12).toString('hex')),
  // WhatsApp Business: número da loja (só dígitos, com 55) para o link wa.me.
  waNumero: (process.env.WHATSAPP_NUMERO || '5511999999999').replace(/\D/g, ''),
  // Cloud API (produção). Sem token, o servidor só registra a resposta no log (piloto manual).
  waToken: process.env.WHATSAPP_TOKEN || '',
  waPhoneId: process.env.WHATSAPP_PHONE_ID || '',
  waVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',
  waAppSecret: process.env.WHATSAPP_APP_SECRET || '',
  enrollTtlMin: 30,
  // Nº do cupom do PDV obrigatório no caixa (conciliação com a exportação do Degust). Use 0 para relaxar.
  exigeCupom: process.env.FIDELIDADE_EXIGE_CUPOM !== '0'
};
