'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const Fid = require('./logic');

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  var db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,            -- E.164, ex.: +5511999999999
      name TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,            -- 128 bits, hex
      cycle INTEGER NOT NULL DEFAULT 0,
      pending_reward INTEGER NOT NULL DEFAULT 0,
      pending_until TEXT,
      cycles_completed INTEGER NOT NULL DEFAULT 0,
      opt_in INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      store_id TEXT NOT NULL,
      amount REAL NOT NULL,
      reward_applied INTEGER NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      free_item_value REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS purchases_customer ON purchases(customer_id, created_at);
    CREATE TABLE IF NOT EXISTS consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      text_version TEXT NOT NULL,
      message_id TEXT,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS enrollments (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aguardando',   -- aguardando | ativo
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      expires_at TEXT NOT NULL
    );
  `);
  // migração: nº do cupom do PDV por compra (conciliação e anti-duplicidade)
  var cols = db.prepare('PRAGMA table_info(purchases)').all().map(function (c) { return c.name; });
  if (cols.indexOf('cupom') < 0) db.exec('ALTER TABLE purchases ADD COLUMN cupom TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS purchases_cupom ON purchases(store_id, cupom) WHERE cupom IS NOT NULL');
  return db;
}

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I
function novoCodigo() {
  var b = crypto.randomBytes(6), s = '';
  for (var i = 0; i < 6; i++) s += ALFABETO[b[i] % ALFABETO.length];
  return s;
}
const novoToken = () => crypto.randomBytes(16).toString('hex');

// Converte linhas do banco para o formato que logic.js espera (histórico em c.history).
function toLogic(db, row) {
  var hist = db.prepare('SELECT created_at d, amount v, reward_applied r, discount off, free_item_value free ' +
    'FROM purchases WHERE customer_id = ? ORDER BY created_at, id').all(row.id);
  return {
    id: row.id, name: row.name, phone: row.phone, optIn: !!row.opt_in, since: row.created_at,
    cycle: row.cycle, cycles: row.cycles_completed, pending: row.pending_reward,
    pendingUntil: row.pending_until, history: hist.map(function (h) { return { d: h.d, v: h.v, r: h.r, off: h.off, free: h.free }; })
  };
}

function getByToken(db, token) {
  var r = db.prepare('SELECT * FROM customers WHERE token = ?').get(String(token));
  return r ? toLogic(db, r) : null;
}
function getById(db, id) {
  var r = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  return r ? toLogic(db, r) : null;
}
function all(db) {
  return db.prepare('SELECT * FROM customers').all().map(function (r) { return toLogic(db, r); });
}

// Normaliza para E.164 brasileiro. Aceita 10/11 dígitos (DDD+número) ou já com 55.
function e164(raw) {
  var d = Fid.digits(raw);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (!/^55\d{10,11}$/.test(d)) return null;
  return '+' + d;
}

function search(db, q) {
  q = String(q || '').trim();
  if (q.length < 2) return [];
  var d = Fid.digits(q), rows;
  if (d.length >= 3 && !/[a-zA-ZÀ-ÿ]/.test(q)) {
    rows = db.prepare("SELECT * FROM customers WHERE phone LIKE ? ORDER BY name LIMIT 8").all('%' + (d.length > 11 && d.startsWith('55') ? d.slice(2) : d) + '%');
  } else {
    rows = db.prepare("SELECT * FROM customers WHERE name LIKE ? ORDER BY name LIMIT 8").all('%' + q.replace(/[%_]/g, '') + '%');
  }
  return rows.map(function (r) { return toLogic(db, r); });
}

// Aplica o resultado de Fid.register() no banco, numa transação.
function savePurchase(db, before, res, storeId, now, cupom) {
  var n = res.customer, last = n.history[n.history.length - 1];
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO purchases (customer_id, store_id, amount, reward_applied, discount, free_item_value, created_at, cupom) VALUES (?,?,?,?,?,?,?,?)')
      .run(before.id, storeId, last.v, last.r, last.off, last.free, now.toISOString(), cupom || null);
    db.prepare('UPDATE customers SET cycle=?, pending_reward=?, pending_until=?, cycles_completed=? WHERE id=?')
      .run(n.cycle, n.pending, n.pendingUntil, n.cycles, before.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function deleteCustomer(db, id) {
  // ON DELETE CASCADE apaga compras e consentimentos; matrículas ficam sem vínculo.
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
}

module.exports = { open, novoCodigo, novoToken, toLogic, getByToken, getById, all, e164, search, savePurchase, deleteCustomer };
