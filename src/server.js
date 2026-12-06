'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const VERSION = process.env.GAME_VERSION || '1.114.1';
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 19134);
const LOG_FILE = path.join(__dirname, '..', 'requests.log');
const MAX_LOG = 500;

let log = [];
function record(req, url, body, note) {
  const line = {
    t: new Date().toISOString(),
    m: req.method,
    p: url.pathname + (url.search || ''),
    host: req.headers.host || '-',
    ua: String(req.headers['user-agent'] || '-').slice(0, 90),
    len: req.headers['content-length'] || 0,
    body: String(body || '').slice(0, 400),
    note: note || '',
  };
  log.push(line);
  if (log.length > MAX_LOG) log = log.slice(-MAX_LOG);
  try { fs.appendFileSync(LOG_FILE, JSON.stringify(line) + '\n'); } catch (e) {}
  console.log('[probe]', JSON.stringify(line));
}

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  res.end(data);
}

function readRaw(req) {
  return new Promise(resolve => {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => resolve(raw));
    req.on('error', () => resolve(raw));
  });
}

// Contrato extraido do global-metadata.dat do cliente 1.114.1 (HttpVerInfo)
function verInfo() {
  return {
    ret_code: 0,
    remote_version: VERSION,
    remote_option_version: VERSION,
    remote_option_version_astc: VERSION,
    latest_release_version: VERSION,
    is_server_open: true,
    is_firewall_open: false,
    is_review_server: false,
    is_update_btn_show: false,
    force_to_restart_app: false,
    maintenance_announcement: '',
    maintenance_region: '',
    need_check_ip_list: false,
    billboard_cdn_url: '',
    billboard_bg_url: '',
    patchnote_url: '',
    appstore_url: '',
    backup_cdn_url: '',
    core_url: '',
    core_ip_list: [],
    img_cdn_url: '',
    test_url: '',
    network_log_server: '',
    web_log_server: '',
    login_failed_count: 0,
    gdpr_version: 0,
    min_hint_size: 0,
    use_multi_download: false,
    use_login_optional_download: false,
    use_background_download: false,
    gamevar: {},
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const raw = await readRaw(req);

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, { ok: true, service: 'ff114-lobby', version: VERSION, uptime: process.uptime(), logged: log.length });
  }

  if (req.method === 'GET' && url.pathname === '/__log') {
    return json(res, 200, { total: log.length, requests: log });
  }

  if (req.method === 'GET' && url.pathname === '/__clear') {
    log = [];
    try { fs.writeFileSync(LOG_FILE, ''); } catch (e) {}
    return json(res, 200, { ok: true });
  }

  // check de versao: e aqui que o localconfig.json aponta (verAddr)
  const verRoutes = ['/ver', '/version', '/verinfo', '/config', '/localconfig', '/api/version', '/checkversion'];
  if (url.pathname === '/' || verRoutes.includes(url.pathname)) {
    record(req, url, raw, 'version-check');
    return json(res, 200, verInfo());
  }

  if (url.pathname === '/api/lobby') {
    record(req, url, raw, 'lobby');
    return json(res, 200, { name: 'Lobby 1.114', version: VERSION, players: 0, max_players: 50, status: 'online' });
  }

  // Qualquer outra rota devolve o verInfo: o cliente pode montar o caminho
  // a partir do verAddr (ex: /live/, /live/?version=...) e precisa da resposta certa.
  record(req, url, raw, 'catch-all');
  return json(res, 200, verInfo());
});

server.listen(PORT, HOST, () => console.log('[lobby] ff114-lobby online em ' + HOST + ':' + PORT + ' v' + VERSION));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
