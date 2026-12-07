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

// Espelha o ver.php oficial e ajusta o que interessa.
// O cliente chama {verAddr}ver.php?version=..&release_version=OB50&...
const https = require('https');
const crypto = require('crypto');

const TEMPLATE = {
  code: 2,
  is_server_open: true,
  is_firewall_open: false,
  cdn_url: 'https://dl.cdn.freefiremobile.com/live/ABHotUpdates/',
  backup_cdn_url: 'https://dl.cdn.freefiremobile.com/live/ABHotUpdates/',
  abhotupdate_cdn_url: 'https://dl-core.cdn.freefiremobile.com/live/ABHotUpdates/',
  img_cdn_url: 'https://dl.cdn.freefiremobile.com/common/',
  login_download_optionalpack: '',
  need_track_hotupdate: false,
  abhotupdate_check: '',
  latest_release_version: 'OB50',
  min_hint_size: 1,
  space_required_in_GB: 1.48,
  should_check_ab_load: false,
  force_refresh_restype: '',
  use_login_optional_download: false,
  use_background_download: false,
  use_background_download_lobby: false,
  country_code: 'BR',
  gdpr_version: 0,
  billboard_cdn_url: '',
  billboard_msg: '',
  web_url: '',
  billboard_bg_url: '',
  max_store: '',
  max_web: '',
  max_video: '',
  patchnote_url: '',
  multi_region: '',
  need_check_ip_list: [],
  network_log_server: '',
  web_log_server: '',
  login_failed_count: 0,
  test_url: '',
  core_url: '',
  core_ip_list: [],
  appstore_url: 'http://play.google.com/store/apps/details?id=com.dts.freefireth',
  backup_appstore_url: '',
  garena_login: false,
  garena_hint: false,
  gop_url: '',
  gamevar: 'var_name,comment,var_type,var_value,var_region,var_platform\nvar_name,comment,var_type,var_value,var_region,var_platform\n',
  remote_option_version: '',
  remote_option_version_astc: '',
  device_whitelist_version: '1.7.0',
  whitelist_mask: 0,
  device_whitelist_sp_version: '1.0.0',
  whitelist_sp_mask: 0,
  ggp_url: '',
};

function fetchOficial(qs) {
  return new Promise(resolve => {
    const url = 'https://version.common.redflamenco.com/live/ver.php?' + qs;
    const req = https.get(url, { headers: { 'user-agent': 'Dalvik/2.1.0 (Linux; U; Android 13)' }, timeout: 8000 }, r => {
      let b = '';
      r.on('data', c => b += c);
      r.on('end', () => {
        try { resolve(JSON.parse(b)); } catch (e) { resolve(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function verInfo(searchParams) {
  const qs = new URLSearchParams(searchParams);
  const rv = qs.get('release_version') || 'OB50';
  const ver = qs.get('version') || '1.114.1';
  const oficial = await fetchOficial(qs.toString());

  // parte da resposta OFICIAL, sem inventar campo que o servidor da Garena nao manda
  const base = oficial && oficial.code !== undefined ? Object.assign({}, oficial) : Object.assign({}, TEMPLATE);

  // o cliente nunca pode ver versao mais nova que a dele
  base.latest_release_version = rv;
  // remote_version: o campo que o cliente le de verdade (foi ele que gerou o NOVERSIONFOUND)
  base.remote_version = ver; // versao do proprio cliente, no formato dele
  // nao mostra botao de atualizar / nao manda pra Play Store
  base.is_update_btn_show = false;
  base.force_to_restart_app = false;
  base.appstore_url = '';

  // nada de checar/baixar recurso
  base.force_refresh_restype = '';
  base.need_track_hotupdate = false;
  base.abhotupdate_check = '';
  base.use_login_optional_download = false;

  // assinatura nova a cada conteudo novo
  const corpo = Object.assign({}, base);
  delete corpo.vercfg_sign;
  base.vercfg_sign = '1.' + crypto.createHash('md5')
    .update(JSON.stringify(corpo, Object.keys(corpo).sort())).digest('hex').slice(0, 16);

  return base;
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
  if (url.pathname === '/' || /ver\.php$/i.test(url.pathname) || ['/ver','/version','/verinfo','/config','/localconfig','/api/version','/checkversion'].includes(url.pathname)) {
    record(req, url, raw, 'version-check');
    return json(res, 200, await verInfo(url.searchParams), 'text/html; charset=UTF-8');
  }

  if (url.pathname === '/api/lobby') {
    record(req, url, raw, 'lobby');
    return json(res, 200, { name: 'Lobby 1.114', version: VERSION, players: 0, max_players: 50, status: 'online' });
  }

  // Qualquer outra rota devolve o verInfo: o cliente pode montar o caminho
  // a partir do verAddr (ex: /live/, /live/?version=...) e precisa da resposta certa.
  record(req, url, raw, 'catch-all');
  return json(res, 200, await verInfo(url.searchParams), 'text/html; charset=UTF-8');
});

server.listen(PORT, HOST, () => console.log('[lobby] ff114-lobby online em ' + HOST + ':' + PORT + ' v' + VERSION));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
