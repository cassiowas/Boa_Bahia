'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Fid = require('./logic');
const D = require('./db');
const cfg = require('./config');

const PUBLIC = path.join(__dirname, '..', 'public');

// ---------- utilidades ----------
function send(res, status, body, headers) {
  var isObj = body !== null && typeof body === 'object';
  res.writeHead(status, Object.assign({
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
  }, headers));
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit) {
  return new Promise(function (resolve, reject) {
    var chunks = [], size = 0;
    req.on('data', function (c) { size += c.length; if (size > (limit || 100000)) { reject(new Error('grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', function () { resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}
async function readJson(req) {
  var buf = await readBody(req);
  try { return { raw: buf, json: JSON.parse(buf.toString('utf8') || '{}') }; } catch (e) { return { raw: buf, json: null }; }
}
const eq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const hmac = (s) => crypto.createHmac('sha256', cfg.secret).update(s).digest('base64url');

// Limite simples por IP+chave (memória do processo; suficiente para piloto de uma instância).
const hits = new Map();
function limited(req, key, max, windowMs) {
  var k = key + '|' + (req.socket.remoteAddress || '');
  var now = Date.now(), arr = (hits.get(k) || []).filter(function (t) { return now - t < windowMs; });
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}

// ---------- sessão (cookie assinado) ----------
function makeSession(s) {
  var p = Buffer.from(JSON.stringify(Object.assign({ exp: Date.now() + 12 * 3600e3 }, s))).toString('base64url');
  return p + '.' + hmac(p);
}
function getSession(req) {
  var m = /(?:^|;\s*)sess=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  var parts = m[1].split('.');
  if (parts.length !== 2 || !eq(parts[1], hmac(parts[0]))) return null;
  try {
    var s = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return s.exp > Date.now() ? s : null;
  } catch (e) { return null; }
}
const cookie = (v, maxAge) => 'sess=' + v + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAge + (cfg.baseUrl.startsWith('https') ? '; Secure' : '');

// ---------- WhatsApp ----------
async function responderWhatsApp(phoneE164, texto) {
  if (!cfg.waToken || !cfg.waPhoneId) { console.log('[whatsapp:piloto] enviar para', phoneE164, '→', texto); return; }
  try {
    var r = await fetch('https://graph.facebook.com/v21.0/' + cfg.waPhoneId + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + cfg.waToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: phoneE164.replace('+', ''), type: 'text', text: { body: texto, preview_url: true } })
    });
    if (!r.ok) console.error('[whatsapp] falha', r.status, await r.text());
  } catch (e) { console.error('[whatsapp] erro', e.message); }
}
const linkCartao = (token) => cfg.baseUrl + '/c/' + token;
const primeiroNome = (n) => String(n).trim().split(/\s+/)[0];

// Ativa uma matrícula a partir do código recebido por mensagem. Retorna o cliente ou null.
function ativarMatricula(db, code, phoneRaw, messageId, now) {
  var enr = db.prepare('SELECT * FROM enrollments WHERE code = ?').get(String(code).toUpperCase());
  if (!enr || enr.status !== 'aguardando' || new Date(enr.expires_at) < now) return null;
  var phone = D.e164(phoneRaw);
  if (!phone) return null;
  var row = db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone), id;
  db.exec('BEGIN');
  try {
    if (row) {
      id = row.id;
      db.prepare('UPDATE customers SET opt_in = 1 WHERE id = ?').run(id);
    } else {
      id = crypto.randomUUID();
      db.prepare('INSERT INTO customers (id, phone, name, token, created_at) VALUES (?,?,?,?,?)')
        .run(id, phone, enr.name, D.novoToken(), now.toISOString());
    }
    db.prepare('INSERT INTO consents (customer_id, channel, text_version, message_id, created_at) VALUES (?,?,?,?,?)')
      .run(id, 'whatsapp', cfg.textVersion, messageId || null, now.toISOString());
    db.prepare("UPDATE enrollments SET status='ativo', customer_id=? WHERE code=?").run(id, enr.code);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return D.getById(db, id);
}

function revogar(db, phoneRaw, now) {
  var phone = D.e164(phoneRaw);
  var row = phone && db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone);
  if (!row) return null;
  db.prepare('UPDATE customers SET opt_in = 0 WHERE id = ?').run(row.id);
  db.prepare('UPDATE consents SET revoked_at = ? WHERE customer_id = ? AND revoked_at IS NULL').run(now.toISOString(), row.id);
  return row;
}

async function tratarWebhook(db, body) {
  var msgs = [];
  ((body && body.entry) || []).forEach(function (e) {
    (e.changes || []).forEach(function (ch) {
      ((ch.value && ch.value.messages) || []).forEach(function (m) { msgs.push(m); });
    });
  });
  for (var m of msgs) {
    var texto = m.text && m.text.body ? String(m.text.body) : '';
    var now = new Date();
    if (/^\s*sair\s*$/i.test(texto)) {
      var r = revogar(db, m.from, now);
      if (r) await responderWhatsApp('+' + m.from, 'Pronto, você saiu do Fidelidade Boali e não recebe mais ofertas. Para apagar seus dados, é só pedir aqui ou no balcão.');
      continue;
    }
    var mc = /c[óo]digo\s*:?\s*([A-Za-z0-9]{6})\b/i.exec(texto);
    if (!mc) continue;
    var c = ativarMatricula(db, mc[1], m.from, m.id, now);
    if (c) {
      var tk = db.prepare('SELECT token FROM customers WHERE id = ?').get(c.id).token;
      await responderWhatsApp('+' + m.from, 'Pronto, ' + primeiroNome(c.name) + '! Seu cartão do Fidelidade Boali está ativo: ' + linkCartao(tk) + '\nPara sair, responda SAIR.');
    }
  }
}

// ---------- check-in: código rotativo do cartão ----------
// O cliente abre o cartão no celular e mostra o código de 6 dígitos (muda a cada 30 s). Só quem está com o
// link do cartão na mão vê o código; saber o telefone de outra pessoa não basta.
const JANELA_S = 30;
function codigoCheckin(token, janela) {
  var h = crypto.createHmac('sha256', cfg.secret).update('checkin:' + token + ':' + janela).digest();
  return String(h.readUInt32BE(0) % 1000000).padStart(6, '0');
}
const janelaAtual = () => Math.floor(Date.now() / (JANELA_S * 1000));
function clientePorCodigo(db, code) {
  var j = janelaAtual();
  var rows = db.prepare('SELECT * FROM customers WHERE opt_in = 1').all();
  for (var r of rows) {
    for (var k = 0; k <= 2; k++) { // aceita a janela atual e as duas anteriores (até ~90 s)
      if (eq(codigoCheckin(r.token, j - k), code)) return D.toLogic(db, r);
    }
  }
  return null;
}

// ---------- visões públicas ----------
function cartaoView(c, token) {
  var now = new Date(), ap = Fid.activePending(c, now);
  var expirado = !!c.pending && !ap;
  return {
    nome: primeiroNome(c.name),
    final: c.phone.slice(-4),
    quadros: c.cycle, total: Fid.CFG.cycleLen - 1,
    ciclosCompletos: c.cycles,
    marcos: Object.keys(Fid.CFG.milestones).map(Number),
    premio: ap ? { nome: Fid.REWARD_NAMES[ap], ate: c.pendingUntil } : null,
    premioVencido: expirado ? Fid.REWARD_NAMES[c.pending] : null,
    participando: c.optIn,
    minimo: Fid.CFG.minPurchase, validadeDias: Fid.CFG.expiryDays
  };
}
function clienteCaixa(c) {
  var now = new Date(), ap = Fid.activePending(c, now), lp = Fid.lastPurchase(c);
  return {
    id: c.id, nome: c.name, final: c.phone.slice(-4), cycle: c.cycle, optIn: c.optIn,
    premio: ap ? { codigo: ap, nome: Fid.REWARD_NAMES[ap], ate: c.pendingUntil } : null,
    vencido: c.pending && !ap ? Fid.REWARD_NAMES[c.pending] : null,
    ultimaCompra: lp, compras: c.history.length
  };
}
function mensagemReativacao(c, days) {
  return 'Oi, ' + primeiroNome(c.name) + '! Faz ' + days + ' dias que a gente não te vê na Boali. Seu cartão do Fidelidade está te esperando: ' +
    'você está no quadro ' + c.cycle + ' de 10. Para parar de receber mensagens, responda SAIR.';
}

// ---------- rotas ----------
function criarServidor(db) {
  async function api(req, res, url) {
    var p = url.pathname, m = req.method;
    if (m !== 'GET' && m !== 'HEAD' && !/^application\/json/.test(req.headers['content-type'] || '') && p !== '/webhook/whatsapp') {
      return send(res, 415, { erro: 'Envie JSON.' });
    }

    // Cliente: cadastro
    if (m === 'POST' && p === '/api/participar') {
      if (limited(req, 'enroll', 10, 600e3)) return send(res, 429, { erro: 'Muitas tentativas. Tente de novo em alguns minutos.' });
      var b = (await readJson(req)).json || {};
      var nome = String(b.nome || '').trim().replace(/\s+/g, ' ');
      if (nome.length < 2 || nome.length > 60) return send(res, 400, { erro: 'Escreva seu nome (2 a 60 letras).' });
      if (b.aceite !== true) return send(res, 400, { erro: 'Marque o aceite para participar.' });
      var code = D.novoCodigo();
      db.prepare('INSERT INTO enrollments (code, name, expires_at) VALUES (?,?,?)')
        .run(code, nome, new Date(Date.now() + cfg.enrollTtlMin * 60000).toISOString());
      var texto = 'Quero participar do Fidelidade Boali. Meu nome é ' + nome + '. Código ' + code;
      return send(res, 200, { codigo: code, whatsapp: 'https://wa.me/' + cfg.waNumero + '?text=' + encodeURIComponent(texto), mensagem: texto });
    }
    var mp = /^\/api\/participar\/([A-Za-z0-9]{6})$/.exec(p);
    if (m === 'GET' && mp) {
      if (limited(req, 'poll', 120, 600e3)) return send(res, 429, { erro: 'Muitas consultas.' });
      var e = db.prepare('SELECT * FROM enrollments WHERE code = ?').get(mp[1].toUpperCase());
      if (!e) return send(res, 404, { erro: 'Código não encontrado.' });
      if (e.status === 'ativo' && e.customer_id) {
        var cu = db.prepare('SELECT token, name FROM customers WHERE id = ?').get(e.customer_id);
        return send(res, 200, { status: 'ativo', nome: primeiroNome(cu.name), token: cu.token });
      }
      return send(res, 200, { status: new Date(e.expires_at) < new Date() ? 'expirado' : 'aguardando' });
    }
    var mc = /^\/api\/cartao\/([0-9a-f]{32})$/.exec(p);
    if (m === 'GET' && mc) {
      var c = D.getByToken(db, mc[1]);
      return c ? send(res, 200, cartaoView(c)) : send(res, 404, { erro: 'Cartão não encontrado.' });
    }
    var mk = /^\/api\/cartao\/([0-9a-f]{32})\/codigo$/.exec(p);
    if (m === 'GET' && mk) {
      if (limited(req, 'codigo', 60, 600e3)) return send(res, 429, { erro: 'Muitas consultas.' });
      var ck = D.getByToken(db, mk[1]);
      if (!ck) return send(res, 404, { erro: 'Cartão não encontrado.' });
      var jj = janelaAtual();
      return send(res, 200, { codigo: codigoCheckin(mk[1], jj), expiraEm: (jj + 1) * JANELA_S - Math.floor(Date.now() / 1000) });
    }
    if (m === 'DELETE' && mc) { // o cliente pede exclusão pelo próprio cartão
      var c2 = D.getByToken(db, mc[1]);
      if (!c2) return send(res, 404, { erro: 'Cartão não encontrado.' });
      D.deleteCustomer(db, c2.id);
      return send(res, 200, { ok: true });
    }

    // WhatsApp webhook
    if (p === '/webhook/whatsapp') {
      if (m === 'GET') { // verificação da Meta
        var q = url.searchParams;
        if (cfg.waVerifyToken && q.get('hub.mode') === 'subscribe' && eq(q.get('hub.verify_token') || '', cfg.waVerifyToken)) {
          return send(res, 200, q.get('hub.challenge') || '');
        }
        return send(res, 403, 'proibido');
      }
      if (m === 'POST') {
        var rb = await readJson(req);
        if (cfg.waAppSecret) {
          var sig = 'sha256=' + crypto.createHmac('sha256', cfg.waAppSecret).update(rb.raw).digest('hex');
          if (!eq(req.headers['x-hub-signature-256'] || '', sig)) return send(res, 401, 'assinatura inválida');
        } else if (!cfg.waToken) { /* piloto/dev: sem segredo configurado */ }
        send(res, 200, 'ok'); // responder rápido; a Meta reenvia se demorar
        tratarWebhook(db, rb.json).catch(function (err) { console.error('[webhook]', err); });
        return;
      }
    }

    // Login
    if (m === 'POST' && p === '/api/login') {
      if (limited(req, 'login', 10, 600e3)) return send(res, 429, { erro: 'Muitas tentativas. Aguarde alguns minutos.' });
      var l = (await readJson(req)).json || {};
      var sess = null;
      if (l.usuario === 'admin' && eq(l.senha || '', cfg.adminSenha)) sess = { role: 'admin', loja: null };
      else {
        var loja = cfg.lojas.find(function (x) { return x.id === l.usuario; });
        if (loja && loja.senha && eq(l.senha || '', loja.senha)) sess = { role: 'caixa', loja: loja.id };
      }
      if (!sess) return send(res, 401, { erro: 'Usuário ou senha incorretos.' });
      return send(res, 200, { ok: true, role: sess.role, loja: sess.loja }, { 'Set-Cookie': cookie(makeSession(sess), 12 * 3600) });
    }
    if (m === 'POST' && p === '/api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
    if (m === 'GET' && p === '/api/lojas') return send(res, 200, cfg.lojas.map(function (x) { return { id: x.id, nome: x.nome }; }));

    // A partir daqui: autenticado
    var s = getSession(req);
    if (!s) return send(res, 401, { erro: 'Entre para continuar.' });
    if (m === 'GET' && p === '/api/sessao') {
      var lj = cfg.lojas.find(function (x) { return x.id === s.loja; });
      return send(res, 200, { role: s.role, loja: s.loja, lojaNome: lj ? lj.nome : null });
    }

    if (m === 'GET' && p === '/api/caixa/busca') {
      var qq = String(url.searchParams.get('q') || '').trim();
      if (/^\d{6}$/.test(qq)) { // check-in pelo código do cartão
        if (limited(req, 'checkin', 40, 600e3)) return send(res, 429, { erro: 'Muitas tentativas. Aguarde.' });
        var ci = clientePorCodigo(db, qq);
        if (ci) return send(res, 200, [Object.assign(clienteCaixa(ci), { checkin: true })]);
      }
      return send(res, 200, D.search(db, qq).map(clienteCaixa));
    }
    if (m === 'POST' && p === '/api/caixa/cadastro') { // piloto manual: equipe vê a mensagem no app e informa código + telefone
      var cb = (await readJson(req)).json || {};
      if (!D.e164(cb.telefone)) return send(res, 400, { erro: 'Telefone inválido. Use DDD + número.' });
      var cli = ativarMatricula(db, String(cb.codigo || ''), cb.telefone, 'manual:' + (s.loja || 'admin'), new Date());
      if (!cli) return send(res, 400, { erro: 'Código inválido, já usado ou vencido.' });
      var tk = db.prepare('SELECT token FROM customers WHERE id = ?').get(cli.id).token;
      return send(res, 200, { cliente: clienteCaixa(cli), link: linkCartao(tk) });
    }
    if (m === 'POST' && p === '/api/caixa/compra') {
      if (s.role !== 'caixa') return send(res, 403, { erro: 'Registre compras com o usuário da loja.' });
      var pb = (await readJson(req)).json || {};
      var cl = D.getById(db, String(pb.clienteId || ''));
      if (!cl) return send(res, 404, { erro: 'Cliente não encontrado.' });
      var valor = typeof pb.valor === 'number' ? pb.valor : Number(String(pb.valor).replace(',', '.'));
      var cupom = String(pb.cupom || '').trim();
      if (cfg.exigeCupom && !cupom) return send(res, 422, { erro: 'Informe o número do cupom do PDV.' });
      if (cupom && !/^[A-Za-z0-9-]{1,20}$/.test(cupom)) return send(res, 422, { erro: 'Número do cupom inválido (use só letras, números e hífen).' });
      var now = new Date();
      var r = Fid.register(cl, valor, now, pb.aplicar !== false, Fid.CFG);
      if (!r.ok) return send(res, 422, { erro: r.error });
      try { D.savePurchase(db, cl, r, s.loja, now, cupom); }
      catch (e) {
        if (/UNIQUE/i.test(String(e.message))) return send(res, 422, { erro: 'Este cupom já foi usado no programa (cupom ' + cupom + ').' });
        throw e;
      }
      return send(res, 200, {
        pago: r.paid, valor: r.value, aplicado: r.applied, liberado: r.unlocked ? { codigo: r.unlocked, nome: Fid.REWARD_NAMES[r.unlocked] } : null,
        cicloCompleto: r.completed, cliente: clienteCaixa(D.getById(db, cl.id))
      });
    }
    var md = /^\/api\/caixa\/cliente\/([\w-]+)$/.exec(p);
    if (m === 'DELETE' && md) {
      if (!D.getById(db, md[1])) return send(res, 404, { erro: 'Cliente não encontrado.' });
      D.deleteCustomer(db, md[1]);
      return send(res, 200, { ok: true });
    }

    if (m === 'GET' && p === '/api/painel') {
      if (s.role !== 'admin') return send(res, 403, { erro: 'Só o administrador vê o painel.' });
      var st = Fid.stats(D.all(db), new Date(), Fid.CFG);
      return send(res, 200, {
        clientes: st.customers, compras30: st.purchases30, receita30: st.revenue30, resgatados: st.redeemed, valorConcedido: st.given,
        porPremio: st.byReward, disponiveis: st.available, vencidos: st.expired, etapas: st.stages,
        reativacao: st.reactivation.map(function (x) {
          return { id: x.c.id, nome: x.c.name, final: x.c.phone.slice(-4), dias: x.days, mensagem: mensagemReativacao(x.c, x.days) };
        })
      });
    }
    return send(res, 404, { erro: 'Não encontrado.' });
  }

  return http.createServer(async function (req, res) {
    try {
      var url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/') || url.pathname === '/webhook/whatsapp') return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido');
      var file = {
        '/': 'participar.html', '/participar': 'participar.html', '/caixa': 'caixa.html', '/painel': 'painel.html', '/privacidade': 'privacidade.html', '/simulador': 'simulador.html'
      }[url.pathname] || (/^\/c\/[0-9a-f]{32}$/.test(url.pathname) ? 'cartao.html' : null);
      if (!file && /^\/[\w.-]+\.(css|js|svg)$/.test(url.pathname)) file = url.pathname.slice(1);
      if (!file) return send(res, 404, 'Página não encontrada');
      var types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
      // /logic.js é a mesma fonte das regras do servidor (sem duplicar no front)
      var body = fs.readFileSync(file === 'logic.js' ? path.join(__dirname, 'logic.js') : path.join(PUBLIC, file));
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)], 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Cache-Control': file.endsWith('.html') ? 'no-store' : 'public, max-age=300',
        'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'"
      });
      res.end(body);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 500, { erro: 'Algo deu errado. Tente de novo.' }); else res.end();
    }
  });
}

if (require.main === module) {
  var db = D.open(cfg.dbPath);
  criarServidor(db).listen(cfg.port, function () {
    console.log('Fidelidade Boali em ' + cfg.baseUrl + ' (lojas: ' + cfg.lojas.map(function (l) { return l.id; }).join(', ') + ')');
  });
}
module.exports = { criarServidor, ativarMatricula, revogar, tratarWebhook };
