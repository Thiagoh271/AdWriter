#!/usr/bin/env node
// Ad Writer — servidor local. Sem dependências externas (só Node nativo).
// Serve o painel e expõe API pra: listar nichos, subir ads (arquivo/Drive),
// transcrever áudio e organizar em input/{nicho}/reference-ads.md.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');                 // AdWriter/
const SQUAD = path.join(ROOT, 'squads', 'ad-writer-light');
const INPUT = path.join(SQUAD, 'input');
const OUTPUT = path.join(SQUAD, 'output');
const BLUEPRINTS = path.join(SQUAD, 'static-ads');
const MODEL = path.join(ROOT, '.tools', 'models', 'ggml-small.bin');
const PANEL = path.join(ROOT, 'painel.html');
const PORT = 4910;

// jobs em memória: id -> {status, log[], done, ok}
const jobs = {};
let jobSeq = 0;

function newJob() {
  const id = 'job' + (++jobSeq);
  jobs[id] = { status: 'running', log: [], done: false, ok: null };
  return id;
}
function jlog(id, msg) {
  if (jobs[id]) { jobs[id].log.push(msg); console.log(`[${id}] ${msg}`); }
}
function jdone(id, ok, status) {
  if (jobs[id]) { jobs[id].done = true; jobs[id].ok = ok; jobs[id].status = status || (ok ? 'concluído' : 'falhou'); }
}

// ---- helpers ----
function listNiches() {
  if (!fs.existsSync(INPUT)) return [];
  return fs.readdirSync(INPUT, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => {
      const ref = path.join(INPUT, d.name, 'reference-ads.md');
      let count = 0;
      if (fs.existsSync(ref)) {
        const txt = fs.readFileSync(ref, 'utf8');
        count = (txt.match(/^##\s+Ad\s+\d+/gim) || []).length;
      }
      return { niche: d.name, count };
    });
}

function sanitizeNiche(n) {
  return String(n || '').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'geral';
}

// transcreve um arquivo de áudio/vídeo -> texto (PT). Usa ffmpeg + whisper-cli.
function transcribe(file, lang, cb) {
  const wav = path.join(os.tmpdir(), 'adw-' + Date.now() + '.wav');
  execFile('ffmpeg', ['-y', '-i', file, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], (e1) => {
    if (e1) return cb(new Error('ffmpeg falhou: ' + e1.message));
    const out = wav + '.txt';
    // 'auto-tr' (default): detecta idioma e traduz pra inglês. Senão força o idioma.
    const wargs = (lang === 'auto-tr' || !lang)
      ? ['-m', MODEL, '-f', wav, '-l', 'auto', '-tr', '-otxt', '-of', wav, '-np']
      : ['-m', MODEL, '-f', wav, '-l', lang, '-otxt', '-of', wav, '-np'];
    execFile('whisper-cli', wargs, (e2) => {
      let text = '';
      try { text = fs.readFileSync(out, 'utf8'); } catch (_) {}
      try { fs.unlinkSync(wav); } catch (_) {}
      try { fs.unlinkSync(out); } catch (_) {}
      if (e2 && !text) return cb(new Error('whisper falhou: ' + e2.message));
      cb(null, text.replace(/\s+/g, ' ').trim());
    });
  });
}

// adiciona um ad ao reference-ads.md do nicho (formato bloco contínuo)
function appendAd(niche, text) {
  const dir = path.join(INPUT, niche);
  fs.mkdirSync(dir, { recursive: true });
  const ref = path.join(dir, 'reference-ads.md');
  let existing = '';
  if (fs.existsSync(ref)) existing = fs.readFileSync(ref, 'utf8');
  const n = (existing.match(/^##\s+Ad\s+\d+/gim) || []).length + 1;
  const block = `## Ad ${String(n).padStart(2, '0')}\n${text}\n\n---\n\n`;
  fs.appendFileSync(ref, (existing && !existing.endsWith('\n') ? '\n' : '') + block);
  return n;
}

// processa lista de caminhos de mídia: transcreve cada um e adiciona ao nicho
function processFiles(jobId, niche, files, lang) {
  let i = 0, added = 0;
  const next = () => {
    if (i >= files.length) { jdone(jobId, true, `${added} ad(s) adicionado(s) ao nicho "${niche}"`); return; }
    const f = files[i++];
    const base = path.basename(f);
    const isText = /\.(txt|md)$/i.test(f);
    if (isText) {
      try {
        const t = fs.readFileSync(f, 'utf8').replace(/\s+/g, ' ').trim();
        if (t.split(/\s+/).length >= 30) { appendAd(niche, t); added++; jlog(jobId, `✓ ${base} (texto)`); }
        else jlog(jobId, `⚠ ${base} curto demais, pulado`);
      } catch (e) { jlog(jobId, `✗ ${base}: ${e.message}`); }
      return next();
    }
    jlog(jobId, `⏳ transcrevendo ${base}...`);
    transcribe(f, lang, (err, text) => {
      if (err) { jlog(jobId, `✗ ${base}: ${err.message}`); return next(); }
      if (text && text.split(/\s+/).length >= 10) { appendAd(niche, text); added++; jlog(jobId, `✓ ${base} (${text.split(/\s+/).length} palavras)`); }
      else jlog(jobId, `⚠ ${base}: transcrição vazia/curta`);
      next();
    });
  };
  next();
}

// baixa pasta/arquivo do Drive via gdown
function driveDownload(jobId, url, dest, cb) {
  fs.mkdirSync(dest, { recursive: true });
  const isFolder = /\/folders\//.test(url) || /folder/.test(url);
  const args = isFolder ? ['-m', 'gdown', '--folder', url, '-O', dest, '--remaining-ok']
                        : ['-m', 'gdown', url, '-O', dest + '/', '--fuzzy'];
  jlog(jobId, 'baixando do Drive...');
  const p = spawn('python3', args);
  p.stdout.on('data', d => jlog(jobId, d.toString().trim()));
  p.stderr.on('data', d => jlog(jobId, d.toString().trim()));
  p.on('close', code => cb(code === 0 ? null : new Error('gdown saiu com código ' + code)));
}

function walkMedia(dir) {
  const out = [];
  const rx = /\.(mp4|mov|m4v|mkv|webm|avi|flv|mp3|wav|m4a|aac|aiff|aif|ogg|opus|txt|md)$/i;
  (function rec(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (rx.test(e.name)) out.push(p);
    }
  })(dir);
  return out;
}

// arquivos de TEXTO (advertorials estáticos)
function walkDocs(dir) {
  const out = [];
  const rx = /\.(txt|md|rtf|doc|docx|pdf|html?)$/i;
  (function rec(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) rec(p);
      else if (rx.test(e.name)) out.push(p);
    }
  })(dir);
  return out;
}

// extrai texto de um arquivo (.txt/.md direto; .docx/.rtf/.doc/.html via textutil; .pdf via pdftotext se houver)
function extractText(file, cb) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.txt' || ext === '.md') {
    try { return cb(null, fs.readFileSync(file, 'utf8')); } catch (e) { return cb(e); }
  }
  if (['.docx', '.doc', '.rtf', '.html', '.htm'].includes(ext)) {
    return execFile('textutil', ['-convert', 'txt', '-stdout', file], { maxBuffer: 1024 * 1024 * 20 }, (e, out) =>
      e ? cb(new Error('textutil falhou: ' + e.message)) : cb(null, out));
  }
  if (ext === '.pdf') {
    return execFile('pdftotext', [file, '-'], { maxBuffer: 1024 * 1024 * 20 }, (e, out) =>
      e ? cb(new Error('pdf precisa de pdftotext (brew install poppler)')) : cb(null, out));
  }
  cb(new Error('formato não suportado: ' + ext));
}

// processa arquivos de texto -> salva cada um como blueprint em static-ads/
function processBlueprints(jobId, files) {
  fs.mkdirSync(BLUEPRINTS, { recursive: true });
  let i = 0, added = 0;
  const next = () => {
    if (i >= files.length) { jdone(jobId, added > 0, `${added} molde(s) adicionado(s)`); return; }
    const f = files[i++];
    const base = path.basename(f);
    extractText(f, (err, text) => {
      if (err) { jlog(jobId, `✗ ${base}: ${err.message}`); return next(); }
      text = (text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      const words = text.split(/\s+/).filter(Boolean).length;
      if (words < 100) { jlog(jobId, `⚠ ${base} curto demais (${words} palavras), pulado`); return next(); }
      let slug = sanitizeNiche(base.replace(/\.[^.]+$/, ''));
      let file = slug + '.md', k = 2;
      while (fs.existsSync(path.join(BLUEPRINTS, file))) { file = slug + '-' + k + '.md'; k++; }
      fs.writeFileSync(path.join(BLUEPRINTS, file), text);
      added++; jlog(jobId, `✓ ${base} → ${file} (${words} palavras)`);
      next();
    });
  };
  next();
}

// ---- HTTP ----
function sendJSON(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req, cb) {
  let b = '';
  req.on('data', c => b += c);
  req.on('end', () => { try { cb(null, b ? JSON.parse(b) : {}); } catch (e) { cb(e); } });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/') {
    return fs.readFile(PANEL, (e, d) => e ? (res.writeHead(404), res.end('painel.html não encontrado'))
      : (res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }), res.end(d)));
  }

  if (req.method === 'GET' && url.pathname === '/api/niches') {
    return sendJSON(res, 200, { niches: listNiches(), modelReady: fs.existsSync(MODEL) });
  }

  if (req.method === 'GET' && url.pathname === '/api/job') {
    const id = url.searchParams.get('id');
    return sendJSON(res, 200, jobs[id] || { status: 'desconhecido', log: [], done: true, ok: false });
  }

  // subir via caminho local (arquivo ou pasta no PC do usuário)
  if (req.method === 'POST' && url.pathname === '/api/upload-path') {
    return readBody(req, (e, body) => {
      if (e) return sendJSON(res, 400, { error: 'json inválido' });
      const niche = sanitizeNiche(body.niche);
      const lang = body.lang || 'pt';
      let src = (body.path || '').trim().replace(/^~/, os.homedir());
      if (!src || !fs.existsSync(src)) return sendJSON(res, 400, { error: 'caminho não encontrado: ' + src });
      const files = fs.statSync(src).isDirectory() ? walkMedia(src) : [src];
      if (!files.length) return sendJSON(res, 400, { error: 'nenhum arquivo de mídia/texto encontrado' });
      const id = newJob();
      jlog(id, `${files.length} arquivo(s) encontrado(s)`);
      processFiles(id, niche, files, lang);
      return sendJSON(res, 200, { jobId: id });
    });
  }

  // subir via link do Drive
  if (req.method === 'POST' && url.pathname === '/api/upload-drive') {
    return readBody(req, (e, body) => {
      if (e) return sendJSON(res, 400, { error: 'json inválido' });
      const niche = sanitizeNiche(body.niche);
      const lang = body.lang || 'pt';
      const link = (body.link || '').trim();
      if (!/drive\.google\.com|docs\.google\.com/.test(link)) return sendJSON(res, 400, { error: 'link do Drive inválido' });
      const id = newJob();
      const dest = path.join(os.tmpdir(), 'adw-drive-' + Date.now());
      driveDownload(id, link, dest, (err) => {
        if (err) { jlog(id, '✗ ' + err.message + ' — a pasta está como "Qualquer pessoa com o link"?'); return jdone(id, false); }
        const files = walkMedia(dest);
        jlog(id, `${files.length} arquivo(s) baixado(s)`);
        if (!files.length) return jdone(id, false, 'nenhuma mídia encontrada no Drive');
        processFiles(id, niche, files, lang);
      });
      return sendJSON(res, 200, { jobId: id });
    });
  }

  // lista os anúncios gerados (runs em output/{niche}/)
  if (req.method === 'GET' && url.pathname === '/api/outputs') {
    const runs = [];
    if (fs.existsSync(OUTPUT)) {
      for (const niche of fs.readdirSync(OUTPUT, { withFileTypes: true })) {
        if (!niche.isDirectory()) continue;
        const ndir = path.join(OUTPUT, niche.name);
        for (const run of fs.readdirSync(ndir, { withFileTypes: true })) {
          if (!run.isDirectory()) continue;
          const rdir = path.join(ndir, run.name);
          // arquivos de ad dentro da run (ad-copy.md ou ad-NN-*.md), ignora SUMMARY/working
          const ads = fs.readdirSync(rdir).filter(f => /\.md$/i.test(f) && !/working/i.test(f));
          for (const ad of ads) {
            const full = path.join(rdir, ad);
            let st; try { st = fs.statSync(full); } catch (_) { continue; }
            runs.push({
              niche: niche.name,
              run: run.name,
              file: ad,
              rel: path.relative(OUTPUT, full),
              mtime: st.mtimeMs,
              isSummary: /summary/i.test(ad),
            });
          }
        }
      }
    }
    runs.sort((a, b) => b.mtime - a.mtime);
    return sendJSON(res, 200, { runs });
  }

  // conteúdo de um arquivo de output (markdown)
  if (req.method === 'GET' && url.pathname === '/api/output') {
    const rel = url.searchParams.get('rel') || '';
    const full = path.resolve(OUTPUT, rel);
    if (!full.startsWith(OUTPUT)) return sendJSON(res, 400, { error: 'caminho inválido' });
    if (!fs.existsSync(full)) return sendJSON(res, 404, { error: 'arquivo não encontrado' });
    return sendJSON(res, 200, { content: fs.readFileSync(full, 'utf8') });
  }

  // lista os advertorials estáticos (blueprints)
  if (req.method === 'GET' && url.pathname === '/api/blueprints') {
    const items = [];
    if (fs.existsSync(BLUEPRINTS)) {
      for (const f of fs.readdirSync(BLUEPRINTS)) {
        if (!/\.md$/i.test(f)) continue;
        const full = path.join(BLUEPRINTS, f);
        const txt = fs.readFileSync(full, 'utf8');
        const st = fs.statSync(full);
        items.push({ file: f, name: f.replace(/\.md$/, ''), words: txt.split(/\s+/).filter(Boolean).length, mtime: st.mtimeMs });
      }
    }
    items.sort((a, b) => b.mtime - a.mtime);
    return sendJSON(res, 200, { blueprints: items });
  }

  // conteúdo de um blueprint
  if (req.method === 'GET' && url.pathname === '/api/blueprint') {
    const file = (url.searchParams.get('file') || '').replace(/[^a-zA-Z0-9._-]/g, '');
    const full = path.join(BLUEPRINTS, file);
    if (!full.startsWith(BLUEPRINTS) || !fs.existsSync(full)) return sendJSON(res, 404, { error: 'não encontrado' });
    return sendJSON(res, 200, { content: fs.readFileSync(full, 'utf8') });
  }

  // sobe advertorials estáticos do Drive (pasta de arquivos de texto)
  if (req.method === 'POST' && url.pathname === '/api/blueprints-drive') {
    return readBody(req, (e, body) => {
      if (e) return sendJSON(res, 400, { error: 'json inválido' });
      const link = (body.link || '').trim();
      if (!/drive\.google\.com|docs\.google\.com/.test(link)) return sendJSON(res, 400, { error: 'link do Drive inválido' });
      const id = newJob();
      const dest = path.join(os.tmpdir(), 'adw-bp-' + Date.now());
      driveDownload(id, link, dest, (err) => {
        if (err) { jlog(id, '✗ ' + err.message + ' — a pasta está como "Qualquer pessoa com o link"?'); return jdone(id, false); }
        const files = walkDocs(dest);
        jlog(id, `${files.length} arquivo(s) de texto encontrado(s)`);
        if (!files.length) return jdone(id, false, 'nenhum arquivo de texto no Drive');
        processBlueprints(id, files);
      });
      return sendJSON(res, 200, { jobId: id });
    });
  }

  // sobe advertorials estáticos de uma pasta local
  if (req.method === 'POST' && url.pathname === '/api/blueprints-path') {
    return readBody(req, (e, body) => {
      if (e) return sendJSON(res, 400, { error: 'json inválido' });
      let src = (body.path || '').trim().replace(/^~/, os.homedir());
      if (!src || !fs.existsSync(src)) return sendJSON(res, 400, { error: 'caminho não encontrado: ' + src });
      const files = fs.statSync(src).isDirectory() ? walkDocs(src) : [src];
      if (!files.length) return sendJSON(res, 400, { error: 'nenhum arquivo de texto encontrado' });
      const id = newJob();
      jlog(id, `${files.length} arquivo(s) encontrado(s)`);
      processBlueprints(id, files);
      return sendJSON(res, 200, { jobId: id });
    });
  }

  // salva um advertorial estático colado
  if (req.method === 'POST' && url.pathname === '/api/blueprint') {
    return readBody(req, (e, body) => {
      if (e) return sendJSON(res, 400, { error: 'json inválido' });
      const text = (body.text || '').trim();
      if (text.split(/\s+/).filter(Boolean).length < 100) return sendJSON(res, 400, { error: 'texto muito curto (mín. 100 palavras) — esses são advertorials longos' });
      let slug = sanitizeNiche(body.name || '');
      if (!slug || slug === 'geral') slug = 'advertorial-' + (Object.keys(jobs).length + Date.now() % 10000);
      fs.mkdirSync(BLUEPRINTS, { recursive: true });
      let file = slug + '.md', i = 2;
      while (fs.existsSync(path.join(BLUEPRINTS, file))) { file = slug + '-' + i + '.md'; i++; }
      fs.writeFileSync(path.join(BLUEPRINTS, file), text);
      return sendJSON(res, 200, { ok: true, file, words: text.split(/\s+/).filter(Boolean).length });
    });
  }

  res.writeHead(404); res.end('not found');
});

server.listen(PORT, () => {
  console.log(`Ad Writer rodando em http://localhost:${PORT}`);
});
