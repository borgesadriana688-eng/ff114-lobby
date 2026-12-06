const http = require('http');

const config = {
  version: process.env.GAME_VERSION || '1.114.0',
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 19134),
  name: process.env.LOBBY_NAME || 'Lobby 1.114',
  maxPlayers: Number(process.env.MAX_PLAYERS || 50),
};

const startedAt = new Date().toISOString();
const players = new Map();

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'access-control-allow-origin': '*',
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, { ok: true, service: 'lobby', version: config.version, uptime: process.uptime() });
  }

  if (req.method === 'GET' && url.pathname === '/api/version') {
    return json(res, 200, { game_version: config.version, protocol: '1.114-placeholder' });
  }

  if (req.method === 'GET' && url.pathname === '/api/lobby') {
    return json(res, 200, {
      name: config.name,
      version: config.version,
      players: players.size,
      max_players: config.maxPlayers,
      status: 'online',
      started_at: startedAt,
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/lobby/join') {
    try {
      const body = await readBody(req);
      const id = String(body.id || body.open_id || `guest-${Date.now()}`);
      if (!players.has(id) && players.size >= config.maxPlayers) {
        return json(res, 429, { ok: false, error: 'lobby_full' });
      }
      const player = { id, name: String(body.name || 'Guest'), joined_at: new Date().toISOString() };
      players.set(id, player);
      return json(res, 200, { ok: true, lobby: config.name, version: config.version, player });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/lobby/leave') {
    try {
      const body = await readBody(req);
      players.delete(String(body.id || body.open_id || ''));
      return json(res, 200, { ok: true });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  // ---------- MODO SONDA ----------
  // Registra toda requisicao que o cliente fizer e ainda nao tem rota,
  // para voce implementar uma por uma depois.
  if (req.method === 'GET' && url.pathname === '/__log') {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(__dirname, '..', 'requests.log');
    const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const lines = raw.trim() ? raw.trim().split('\n') : [];
    return json(res, 200, { total: lines.length, requests: lines });
  }

  {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(__dirname, '..', 'requests.log');
    let body = '';
    try { body = JSON.stringify(await readBody(req)); } catch (e) { body = '<binario ou invalido>'; }
    const line = [
      new Date().toISOString(),
      req.method,
      url.pathname + (url.search || ''),
      'host=' + (req.headers.host || '-'),
      'len=' + (req.headers['content-length'] || 0),
      'body=' + String(body).slice(0, 300),
    ].join(' ');
    try { fs.appendFileSync(file, line + '\n'); } catch (e) {}
    console.log('[probe] ' + line);
    return json(res, 200, {});
  }

  return json(res, 404, { ok: false, error: 'not_found' });
});

server.listen(config.port, config.host, () => {
  console.log(`[lobby] ${config.name} online em ${config.host}:${config.port} — cliente ${config.version}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
