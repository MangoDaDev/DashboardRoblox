'use strict';
// Project Hub - git / AutoSync / Rojo dashboard for "Roblox Projects".
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const net = require('net');
const { execFile, spawn } = require('child_process');
const { makeIconPng, makeIco } = require('./icon');

const HOME = os.homedir();
const PROJECTS_DIR = path.join(HOME, 'Roblox Projects');
const AUTOSYNC_DIR = path.join(HOME, 'AutoSync');
const LOG_FILE = path.join(AUTOSYNC_DIR, 'autosync.log');
const ROJO_STORE = path.join(HOME, '.rokit', 'tool-storage', 'rojo-rbx', 'rojo');
const APP_ID = 'MangoDaDev.ProjectHub';
const DEFAULT_ROJO_PORT = 34872;
const ASSETS = path.join(__dirname, 'assets');
const ICON_PNG = path.join(ASSETS, 'icon.png');
const ICON_ICO = path.join(ASSETS, 'icon.ico');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId(APP_ID);

// ---------------------------------------------------------------- settings
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const settings = { autoRestart: true, notifications: true, startWithWindows: true, serving: [], shortcutsCreated: false, trayHintShown: false };
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch { /* first run */ }
function saveSettings() {
  try { fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true }); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); }
  catch (e) { console.error('saveSettings', e); }
}
const publicSettings = () => ({ autoRestart: settings.autoRestart, notifications: settings.notifications, startWithWindows: settings.startWithWindows });

// ---------------------------------------------------------------- helpers
let win = null, tray = null, quitting = false;
function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }
function notify(title, body) {
  if (!settings.notifications || !Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON_PNG });
  n.on('click', showWindow);
  n.show();
}
function run(cmd, args, opts = {}) {
  return new Promise(resolve => {
    execFile(cmd, args, {
      windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: opts.timeout || 90000, cwd: opts.cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, encoding: 'utf8',
    }, (err, stdout, stderr) => resolve({ ok: !err, out: stdout || '', err: stderr || (err ? err.message : '') }));
  });
}
const git = (repo, args) => run('git', ['-C', repo, '--no-optional-locks', ...args]);
const psRun = script => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { timeout: 30000 });
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { console.error(e); } }
  }));
}
function safePath(p) {
  const r = path.resolve(String(p));
  for (const base of [PROJECTS_DIR, AUTOSYNC_DIR]) {
    const b = path.resolve(base).toLowerCase();
    if (r.toLowerCase() === b || r.toLowerCase().startsWith(b + path.sep)) return r;
  }
  throw new Error('That path is outside Roblox Projects');
}
function githubUrl(remote) {
  const m = remote && remote.match(/github\.com[/:]([^/]+)\/(.+?)(\.git)?\/?$/i);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

// ---------------------------------------------------------------- git scanning
const projects = new Map();
let scanning = false, rescanQueued = false;

async function listProjectDirs() {
  const ents = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true });
  const out = [];
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    const dir = path.join(PROJECTS_DIR, e.name);
    let gitType = null;
    try { gitType = (await fsp.stat(path.join(dir, '.git'))).isDirectory() ? 'repo' : 'worktree'; } catch { /* no git */ }
    out.push({ name: e.name, dir, gitType });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

// Local Studio place files (.rbxl / .rbxlx), up to 3 folders deep.
const PLACE_SKIP = new Set(['.git', 'node_modules', 'Packages', 'ServerPackages', 'DevPackages', '.video-tools']);
async function findPlaces(root) {
  const found = [];
  async function walk(dir, depth) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && !e.isSymbolicLink()) { if (depth < 3 && !PLACE_SKIP.has(e.name) && !e.name.startsWith('.')) await walk(full, depth + 1); }
      else if (/\.rbxlx?$/i.test(e.name) && !/\.lock$/i.test(e.name)) {
        let mtime = 0, size = 0; try { const st = await fsp.stat(full); mtime = st.mtimeMs; size = st.size; } catch { /* gone */ }
        found.push({ name: e.name, path: full, rel: path.relative(root, full).replace(/\\/g, '/'), mtime, size });
      }
      if (found.length >= 40) return;
    }
  }
  await walk(root, 0);
  return found.sort((a, b) => b.mtime - a.mtime);
}

async function scanRepo(p) {
  const info = { name: p.name, dir: p.dir, gitType: p.gitType, scannedAt: Date.now() };
  info.places = await findPlaces(p.dir);
  info.lastWorked = info.places.reduce((m, pl) => Math.max(m, pl.mtime), 0);
  if (p.gitType !== 'repo') {
    try { info.lastWorked = Math.max(info.lastWorked, (await fsp.stat(p.dir)).mtimeMs); } catch { /* gone */ }
    return info;
  }
  const [st, lg, rm] = await Promise.all([
    git(p.dir, ['status', '--porcelain=v2', '--branch', '-z']),
    git(p.dir, ['log', '-n', '25', '--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI%x1e']),
    git(p.dir, ['remote', 'get-url', 'origin']),
  ]);
  const changes = [];
  const recs = st.out.split('\0');
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (!r) continue;
    if (r.startsWith('# branch.head ')) info.branch = r.slice(14);
    else if (r.startsWith('# branch.upstream ')) info.upstream = r.slice(18);
    else if (r.startsWith('# branch.ab ')) { const m = r.match(/\+(\d+) -(\d+)/); if (m) { info.ahead = +m[1]; info.behind = +m[2]; } }
    else if (r[0] === '1') { const f = r.split(' '); changes.push({ xy: f[1], path: f.slice(8).join(' ') }); }
    else if (r[0] === '2') { const f = r.split(' '); changes.push({ xy: f[1], path: f.slice(9).join(' ') }); i++; }
    else if (r[0] === 'u') { const f = r.split(' '); changes.push({ xy: 'UU', path: f.slice(10).join(' ') }); }
    else if (r[0] === '?') changes.push({ xy: '??', path: r.slice(2) });
  }
  info.statusOk = st.ok;
  info.changeCount = changes.length;
  info.changes = changes.slice(0, 1000);
  info.commits = lg.out.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => {
    const [hash, short, subject, author, date] = s.split('\x1f');
    return { hash, short, subject, author, time: Date.parse(date) };
  });
  info.lastCommitTime = info.commits[0] ? info.commits[0].time : 0;
  // "Last worked on" = newest of: last commit, newest uncommitted file, newest place file.
  let newestChange = 0;
  await Promise.all(changes.slice(0, 300).map(async c => {
    try { const st = await fsp.stat(path.join(p.dir, c.path)); if (st.mtimeMs > newestChange) newestChange = st.mtimeMs; } catch { /* deleted */ }
  }));
  info.lastWorked = Math.max(info.lastCommitTime, newestChange, info.lastWorked || 0);
  info.remote = rm.ok ? rm.out.trim() : '';
  info.github = githubUrl(info.remote);
  const gd = path.join(p.dir, '.git');
  info.inProgress = ['MERGE_HEAD', 'rebase-merge', 'rebase-apply'].some(f => fs.existsSync(path.join(gd, f)));
  return info;
}

async function scanAll() {
  if (scanning) { rescanQueued = true; return; }
  scanning = true; send('scan:state', true);
  try {
    const dirs = await listProjectDirs();
    const names = new Set(dirs.map(d => d.name));
    for (const n of [...projects.keys()]) if (!names.has(n)) projects.delete(n);
    for (const d of dirs) if (!projects.has(d.name)) projects.set(d.name, { name: d.name, dir: d.dir, gitType: d.gitType, pending: true });
    send('projects:all', [...projects.values()]);
    await pool(dirs, 5, async d => { const info = await scanRepo(d); projects.set(d.name, info); send('project:update', info); });
    await refreshRojoProjects();
  } catch (e) { console.error('scanAll', e); }
  finally {
    scanning = false; send('scan:state', false);
    if (rescanQueued) { rescanQueued = false; scanAll(); }
  }
}

// ---------------------------------------------------------------- AutoSync log
let logEntries = [];
let lastLogKey = null;
const LINE_RE = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) {2}(.*)$/;

function makeEntry(ts, msg) {
  const e = { ts, time: new Date(ts.replace(' ', 'T')).getTime(), key: ts + msg, project: null, kind: 'info', level: 'info', text: msg, details: [] };
  let m;
  if ((m = msg.match(/^---- sync start \((\w+)\) ----$/))) { e.kind = 'start'; e.mode = m[1]; e.text = m[1] === 'shutdown' ? 'Shutdown sync' : 'Sync'; return e; }
  if (msg === '---- sync done ----') { e.kind = 'done'; e.text = 'Sync finished'; return e; }
  if (!(m = msg.match(/^\[(.+?)\] (.*)$/))) return e;
  let proj = m[1], t = m[2];
  const tail = (s) => { if (s && s.trim()) e.details.push(s.trim()); };
  if (proj === 'clone') {
    if ((m = t.match(/^cloned new repo (.+)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'ok'; t = 'Cloned from GitHub'; }
    else if ((m = t.match(/^SKIPPED (.+?): (.*)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'warn'; t = 'Not cloned: ' + m[2]; }
    else if ((m = t.match(/^FAILED (.+?): (.*)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'error'; t = 'Clone failed'; tail(m[2]); }
    else { proj = null; e.kind = 'clone'; e.level = /failed/i.test(t) ? 'error' : 'warn'; t = /gh repo list failed/.test(t) ? 'Could not list GitHub repos (GitHub CLI not logged in)' : 'Cloning skipped: ' + t.replace(/^skipped: /, ''); }
  } else if (/^committed/.test(t)) { e.kind = 'commit'; e.level = 'ok'; t = 'Committed changes'; }
  else if (/^pulled/.test(t)) { e.kind = 'pull'; e.level = 'ok'; t = 'Pulled from GitHub'; }
  else if ((m = t.match(/^pushed (\d+) commit/))) { e.kind = 'push'; e.level = 'ok'; t = `Pushed ${m[1]} commit${m[1] === '1' ? '' : 's'}`; }
  else if ((m = t.match(/^pushed new branch (.+)/))) { e.kind = 'push'; e.level = 'ok'; t = `Pushed new branch ${m[1]}`; }
  else if ((m = t.match(/^PULL CONFLICT.*?Fix by hand\.(.*)$/))) { e.kind = 'conflict'; e.level = 'error'; t = 'Pull conflict: not pushed, fix by hand'; tail(m[1]); }
  else if ((m = t.match(/^PUSH FAILED: (.*)$/))) { e.kind = 'push'; e.level = 'error'; t = 'Push failed'; tail(m[1]); }
  else if ((m = t.match(/^COMMIT FAILED: (.*)$/))) { e.kind = 'commit'; e.level = 'error'; t = 'Commit failed'; tail(m[1]); }
  else if ((m = t.match(/^NOT COMMITTED \(too big, (\d+) MB\): (.*)$/))) { e.kind = 'commit'; e.level = 'warn'; t = `Skipped big file (${m[1]} MB): ${m[2]}`; }
  else if ((m = t.match(/^SKIPPED: (.*)$/))) { e.kind = 'skip'; e.level = 'warn'; t = 'Skipped: ' + m[1]; }
  e.project = proj; e.text = t;
  return e;
}
function parseLog(text) {
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(LINE_RE);
    if (m) entries.push(makeEntry(m[1], m[2]));
    else if (entries.length && line.trim()) { const e = entries[entries.length - 1]; if (e.details.length < 80) e.details.push(line); }
  }
  return entries;
}
function loadLog(initial) {
  let text = '';
  try { text = fs.readFileSync(LOG_FILE, 'utf8').replace(/^\uFEFF/, ''); } catch { /* no log yet */ }
  const entries = parseLog(text);
  if (!initial && lastLogKey) {
    let idx = -1;
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i].key === lastLogKey) { idx = i; break; }
    const fresh = idx >= 0 ? entries.slice(idx + 1) : [];
    const problems = fresh.filter(e => e.level === 'error');
    if (problems.length) {
      const first = problems[0];
      notify(problems.length === 1 ? `AutoSync: ${first.project || 'problem'}` : `AutoSync: ${problems.length} problems`,
        problems.slice(0, 3).map(p => `${p.project ? p.project + ': ' : ''}${p.text}`).join('\n'));
    }
    if (fresh.some(e => e.kind === 'done' || e.kind === 'start')) refreshAutosync();
    if (fresh.some(e => e.kind === 'done')) scanAll();
  }
  logEntries = entries.slice(-4000);
  lastLogKey = entries.length ? entries[entries.length - 1].key : null;
  send('log:update', logEntries);
}

// ---------------------------------------------------------------- AutoSync tasks
let autosyncState = null;
async function refreshAutosync() {
  const ps = `$r=@(); foreach($n in 'AutoSync','AutoSync Shutdown'){ $t=Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; if($t){ $i=$t|Get-ScheduledTaskInfo; $r+=[pscustomobject]@{Name=$n;State="$($t.State)";Next=$(if($i.NextRunTime){$i.NextRunTime.ToString('o')}else{$null});Last=$(if($i.LastRunTime -and $i.LastRunTime.Year -gt 2000){$i.LastRunTime.ToString('o')}else{$null});Result=$i.LastTaskResult} } else { $r+=[pscustomobject]@{Name=$n;State='Missing'} } }; ConvertTo-Json -InputObject $r -Compress`;
  const res = await psRun(ps);
  if (!res.ok) return;
  try {
    const tasks = JSON.parse(res.out);
    const main = tasks.find(t => t.Name === 'AutoSync') || {};
    autosyncState = {
      state: main.State || 'Missing',
      next: main.Next ? Date.parse(main.Next) : null,
      last: main.Last ? Date.parse(main.Last) : null,
      result: main.Result,
      tasks: tasks.map(t => ({ name: t.Name, state: t.State, next: t.Next ? Date.parse(t.Next) : null, last: t.Last ? Date.parse(t.Last) : null, result: t.Result })),
    };
    send('autosync:status', autosyncState);
    updateTray();
  } catch (e) { console.error('autosync parse', e, res.out); }
}
async function autosyncAction(kind) {
  const both = verb => `${verb} -TaskName 'AutoSync' | Out-Null; ${verb} -TaskName 'AutoSync Shutdown' | Out-Null`;
  const scripts = { run: "Start-ScheduledTask -TaskName 'AutoSync'", pause: both('Disable-ScheduledTask'), resume: both('Enable-ScheduledTask') };
  if (!scripts[kind]) return { ok: false, error: 'Unknown action' };
  const r = await psRun(scripts[kind]);
  setTimeout(refreshAutosync, 700);
  return { ok: r.ok, error: r.ok ? null : (r.err || r.out).trim().split('\n')[0] };
}

// ---------------------------------------------------------------- Rojo
let rojoProjects = new Map();
const serves = new Map();
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

function cmpVer(a, b) {
  const pa = a.split(/[.-]/).map(n => parseInt(n, 10) || 0), pb = b.split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
function installedRojo() {
  try { return fs.readdirSync(ROJO_STORE).filter(v => fs.existsSync(path.join(ROJO_STORE, v, 'rojo.exe'))).sort(cmpVer); }
  catch { return []; }
}
function pinnedRojo(dir) {
  for (const f of ['rokit.toml', 'aftman.toml', 'foreman.toml']) {
    let t; try { t = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
    const m = t.match(/rojo-rbx\/rojo@([\d.]+)/i) || t.match(/rojo\s*=\s*\{[^}]*version\s*=\s*"[=^~]?([\d.]+)"/i);
    if (m) return m[1];
  }
  return null;
}
function resolveRojo(dir) {
  const vers = installedRojo();
  const pinned = pinnedRojo(dir);
  if (!vers.length) return { exe: null, pinned };
  const version = pinned && vers.includes(pinned) ? pinned : vers[vers.length - 1];
  return {
    exe: path.join(ROJO_STORE, version, 'rojo.exe'), version, pinned,
    note: pinned && pinned !== version ? `wants ${pinned}, not installed` : null,
  };
}
async function refreshRojoProjects() {
  let dirs = [];
  try { dirs = await listProjectDirs(); } catch { return; }
  const next = new Map();
  for (const d of dirs) {
    if (d.gitType === 'worktree') continue;
    let files = [];
    try { files = (await fsp.readdir(d.dir)).filter(f => /\.project\.json$/i.test(f)); } catch { continue; }
    files.sort((a, b) => (a === 'default.project.json' ? -1 : b === 'default.project.json' ? 1 : a.localeCompare(b)));
    for (const f of files) {
      const filePath = path.join(d.dir, f);
      let port = DEFAULT_ROJO_PORT, explicit = false, parseError = null;
      try {
        const txt = (await fsp.readFile(filePath, 'utf8')).replace(/^\uFEFF/, '');
        const m = txt.match(/"servePort"\s*:\s*(\d+)/);
        if (m) { port = +m[1]; explicit = true; }
        try { JSON.parse(txt); } catch { parseError = 'Project file is not valid JSON'; }
      } catch (e) { parseError = e.message; }
      const r = resolveRojo(d.dir);
      next.set(`${d.name}/${f}`, { key: `${d.name}/${f}`, name: d.name, dir: d.dir, file: f, filePath, port, explicit, parseError, rojo: { version: r.version || null, note: r.note || null, missing: !r.exe } });
    }
  }
  rojoProjects = next;
  send('rojo:projects', rojoList());
}
function getServe(key) {
  let s = serves.get(key);
  if (!s) { s = { key, status: 'stopped', proc: null, logs: [], restarts: 0, backoff: 0, timer: null, wantRunning: false, lastError: null, retryAt: null, startedAt: null, port: null, failNotified: false }; serves.set(key, s); }
  return s;
}
const servePublic = s => ({ status: s.status, port: s.port, startedAt: s.startedAt, restarts: s.restarts, lastError: s.lastError, retryAt: s.retryAt, version: s.version || null, running: !!s.proc });
function rojoList() { return [...rojoProjects.values()].map(p => ({ ...p, serve: servePublic(getServe(p.key)) })); }
function emitServe(key) { send('rojo:serve', { key, serve: servePublic(getServe(key)) }); updateTray(); }
function pushLog(s, line) {
  const stamped = `[${new Date().toLocaleTimeString([], { hour12: false })}] ${line}`;
  s.logs.push(stamped);
  if (s.logs.length > 500) s.logs.splice(0, s.logs.length - 500);
  send('rojo:log', { key: s.key, line: stamped });
}
const projLabel = key => key.endsWith('/default.project.json') ? key.split('/')[0] : key;

function portFreeOn(port, host) {
  return new Promise(resolve => {
    const srv = net.createServer();
    srv.once('error', err => resolve(!(err.code === 'EADDRINUSE' || err.code === 'EACCES')));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host);
  });
}
async function portFree(port) { return (await portFreeOn(port, '127.0.0.1')) && (await portFreeOn(port, '::1')); }
function setServing(key, on) {
  const has = settings.serving.includes(key);
  if (on && !has) settings.serving.push(key);
  if (!on && has) settings.serving = settings.serving.filter(k => k !== key);
  if (on !== has) saveSettings();
}

async function startServe(key, auto = false) {
  const proj = rojoProjects.get(key);
  const s = getServe(key);
  if (!proj) return { ok: false, error: 'Project not found' };
  if (s.proc) return { ok: true };
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  if (!auto) { s.backoff = 0; s.restarts = 0; s.failNotified = false; }
  s.wantRunning = true;
  setServing(key, true);
  if (proj.parseError) return failStart(s, proj.parseError, false);
  const port = proj.port;
  const other = [...serves.values()].find(o => o !== s && o.proc && o.port === port);
  if (other) return failStart(s, `Port ${port} is already used by ${projLabel(other.key)}. Change one of the ports.`, false);
  if (!(await portFree(port))) return failStart(s, `Port ${port} is in use by another program`, true);
  const r = resolveRojo(proj.dir);
  if (!r.exe) return failStart(s, 'Rojo is not installed in Rokit (run: rokit add rojo-rbx/rojo)', false);
  if (s.proc) return { ok: true }; // started while we were checking the port
  s.port = port; s.version = r.version; s.lastError = null; s.retryAt = null; s.status = 'starting'; s.startedAt = Date.now();
  pushLog(s, `Starting Rojo ${r.version} on port ${port}${r.note ? ` (${r.note})` : ''}`);
  let child;
  try { child = spawn(r.exe, ['serve', proj.file, '--port', String(port)], { cwd: proj.dir, windowsHide: true }); }
  catch (e) { return failStart(s, e.message, true); }
  s.proc = child;
  const onData = buf => {
    for (const raw of buf.toString().split(/\r?\n/)) {
      const line = raw.replace(ANSI, '').trimEnd();
      if (!line.trim()) continue;
      pushLog(s, line);
      if (/listening/i.test(line) && s.status === 'starting') { s.status = 'running'; s.backoff = 0; s.failNotified = false; emitServe(key); }
      if (/error|failed|panick|could not|couldn't/i.test(line)) s.lastErrLine = line.trim();
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', err => { s.lastErrLine = err.message; onServeExit(key, child, -1); });
  child.on('exit', code => onServeExit(key, child, code));
  emitServe(key);
  return { ok: true };
}
function onServeExit(key, child, code) {
  if (child._done) return;
  child._done = true;
  const s = getServe(key);
  if (s.proc !== child) return;
  s.proc = null;
  if (quitting) return;
  const wasRunning = s.status === 'running';
  const ranFor = Date.now() - (s.startedAt || Date.now());
  pushLog(s, `Rojo exited (code ${code})`);
  if (s.restartNow) { s.restartNow = false; startServe(key, true); return; }
  if (!s.wantRunning) { s.status = 'stopped'; s.startedAt = null; emitServe(key); return; }
  const reason = s.lastErrLine || `Rojo stopped unexpectedly (exit code ${code})`;
  s.lastErrLine = null;
  if (ranFor > 60000) s.backoff = 0;
  failStart(s, reason, true, wasRunning);
}
function failStart(s, reason, retryable, wasRunning = false) {
  s.lastError = reason;
  s.startedAt = null;
  pushLog(s, `!! ${reason}`);
  if (retryable && settings.autoRestart && s.wantRunning) {
    s.backoff = Math.min(60, s.backoff ? s.backoff * 2 : 2);
    s.status = 'restarting';
    s.retryAt = Date.now() + s.backoff * 1000;
    s.restarts++;
    s.timer = setTimeout(() => { s.timer = null; if (s.wantRunning && !s.proc) startServe(s.key, true); }, s.backoff * 1000);
    if (wasRunning || (s.restarts === 3 && !s.failNotified)) {
      s.failNotified = true;
      notify(`Rojo ${wasRunning ? 'crashed' : 'keeps failing'}: ${projLabel(s.key)}`, `${reason}\nRetrying in ${s.backoff}s.`);
    }
  } else {
    s.status = 'error';
    s.retryAt = null;
    s.wantRunning = false;
    setServing(s.key, false);
    if (wasRunning) notify(`Rojo stopped: ${projLabel(s.key)}`, reason);
  }
  emitServe(s.key);
  return { ok: false, error: reason };
}
function stopServe(key) {
  const s = getServe(key);
  s.wantRunning = false;
  s.restartNow = false;
  setServing(key, false);
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  s.retryAt = null;
  if (s.proc) { pushLog(s, 'Stopping…'); s.proc.kill(); }
  else { s.status = 'stopped'; s.startedAt = null; emitServe(key); }
  return { ok: true };
}
function restartServe(key) {
  const s = getServe(key);
  if (s.proc) { s.restartNow = true; s.wantRunning = true; pushLog(s, 'Restarting…'); s.proc.kill(); return { ok: true }; }
  return startServe(key);
}
function stopAll() { for (const s of serves.values()) if (s.proc || s.timer) stopServe(s.key); return { ok: true }; }

function writePort(file, port) {
  let txt = fs.readFileSync(file, 'utf8');
  const bom = txt.startsWith('\uFEFF');
  if (bom) txt = txt.slice(1);
  if (/"servePort"\s*:\s*\d+/.test(txt)) txt = txt.replace(/("servePort"\s*:\s*)\d+/, `$1${port}`);
  else if (/^\s*\{(\r?\n)([ \t]*)/.test(txt)) txt = txt.replace(/^(\s*)\{(\r?\n)([ \t]*)/, (_m, lead, nl, ind) => `${lead}{${nl}${ind}"servePort": ${port},${nl}${ind}`);
  else txt = txt.replace(/^(\s*)\{/, `$1{ "servePort": ${port},`);
  JSON.parse(txt); // never write a broken file
  fs.writeFileSync(file, (bom ? '\uFEFF' : '') + txt);
}
async function setPort(key, port) {
  port = Number(port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return { ok: false, error: 'Port must be a whole number from 1024 to 65535' };
  const proj = rojoProjects.get(key);
  if (!proj) return { ok: false, error: 'Project not found' };
  if (proj.port === port && proj.explicit) return { ok: true };
  try { writePort(proj.filePath, port); } catch (e) { return { ok: false, error: `Could not update ${proj.file}: ${e.message}` }; }
  proj.port = port; proj.explicit = true;
  const s = getServe(key);
  if (s.proc) restartServe(key);
  send('rojo:projects', rojoList());
  return { ok: true };
}
async function fixClashes() {
  const list = [...rojoProjects.values()];
  const byPort = new Map();
  for (const p of list) { if (!byPort.has(p.port)) byPort.set(p.port, []); byPort.get(p.port).push(p); }
  const used = new Set(list.map(p => p.port));
  const changes = [];
  let next = DEFAULT_ROJO_PORT;
  for (const [port, group] of byPort) {
    if (group.length < 2) continue;
    group.sort((a, b) => (getServe(b.key).proc ? 1 : 0) - (getServe(a.key).proc ? 1 : 0));
    for (const p of group.slice(1)) {
      while (used.has(next) || !(await portFree(next))) next++;
      used.add(next);
      const r = await setPort(p.key, next);
      if (r.ok) changes.push({ key: p.key, from: port, to: next });
    }
  }
  return { ok: true, changes };
}

// ---------------------------------------------------------------- files
const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
async function listDir(dir) {
  const d = safePath(dir);
  const ents = await fsp.readdir(d, { withFileTypes: true });
  const out = [];
  for (const e of ents.slice(0, 5000)) {
    if (e.name === '.git') continue;
    const full = path.join(d, e.name);
    let isDir = e.isDirectory(), size = 0, mtime = 0;
    try { const st = await fsp.stat(full); isDir = st.isDirectory(); size = st.size; mtime = st.mtimeMs; } catch { /* broken link */ }
    out.push({ name: e.name, path: full, isDir, size, mtime, link: e.isSymbolicLink() });
  }
  out.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return { dir: d, entries: out, truncated: ents.length > 5000 };
}
async function readPreview(file) {
  const f = safePath(file);
  const st = await fsp.stat(f);
  const ext = path.extname(f).toLowerCase();
  const base = { path: f, size: st.size, mtime: st.mtimeMs, ext };
  if (IMG[ext]) {
    if (st.size > 15 * 1024 * 1024) return { ...base, kind: 'toobig' };
    return { ...base, kind: 'image', dataUrl: `data:${IMG[ext]};base64,${(await fsp.readFile(f)).toString('base64')}` };
  }
  if (st.size > 3 * 1024 * 1024) return { ...base, kind: 'toobig' };
  const buf = await fsp.readFile(f);
  if (buf.subarray(0, 8000).includes(0)) return { ...base, kind: 'binary' };
  const raw = buf.toString('utf8');
  const bom = raw.startsWith('\uFEFF');
  const body = bom ? raw.slice(1) : raw;
  return { ...base, kind: 'text', text: body.replace(/\r\n/g, '\n'), eol: body.includes('\r\n') ? '\r\n' : '\n', bom };
}
// Save an edited text file. Refuses if the file changed on disk since it was opened (unless forced).
async function writeText(file, text, expectedMtime, eol, bom) {
  const f = safePath(file);
  let st = null;
  try { st = await fsp.stat(f); } catch { /* new file */ }
  if (st && st.isDirectory()) return { ok: false, error: 'That is a folder' };
  if (st && expectedMtime && Math.abs(st.mtimeMs - expectedMtime) > 1) return { ok: false, conflict: true, error: 'The file changed on disk since you opened it' };
  const out = (bom ? '\uFEFF' : '') + String(text).replace(/\r\n/g, '\n').replace(/\n/g, eol === '\r\n' ? '\r\n' : '\n');
  await fsp.writeFile(f, out, 'utf8');
  const st2 = await fsp.stat(f);
  return { ok: true, mtime: st2.mtimeMs, size: st2.size };
}

// ---------------------------------------------------------------- window / tray
function showWindow() {
  if (!win || win.isDestroyed()) createWindow(true);
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}
function createWindow(show) {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 620, show: false,
    backgroundColor: '#0c0e13', title: 'Project Hub', icon: ICON_PNG, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (show) win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!settings.trayHintShown) {
      settings.trayHintShown = true; saveSettings();
      notify('Project Hub is still running', 'Rojo serves keep going in the background. Right-click the tray icon to quit.');
    }
  });
}
function trayImage() {
  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 1, dataURL: 'data:image/png;base64,' + makeIconPng(16).toString('base64') });
  img.addRepresentation({ scaleFactor: 2, dataURL: 'data:image/png;base64,' + makeIconPng(32).toString('base64') });
  return img;
}
function updateTray() {
  if (!tray) return;
  const running = [...serves.values()].filter(s => s.proc).length;
  const paused = autosyncState && autosyncState.state === 'Disabled';
  tray.setToolTip(`Project Hub${running ? ` · ${running} Rojo serve${running > 1 ? 's' : ''}` : ''}${paused ? ' · AutoSync paused' : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Project Hub', click: showWindow },
    { label: 'Sync now', click: () => autosyncAction('run') },
    { type: 'separator' },
    { label: running ? `${running} Rojo serve${running > 1 ? 's' : ''} running` : 'No Rojo serves running', enabled: false },
    { label: 'Stop all serves', enabled: running > 0, click: stopAll },
    { type: 'separator' },
    { label: 'Quit Project Hub', click: quitApp },
  ]));
}
function quitApp() {
  quitting = true;
  for (const s of serves.values()) { if (s.timer) clearTimeout(s.timer); if (s.proc) s.proc.kill(); }
  app.quit();
}
function ensureIcons() {
  fs.mkdirSync(ASSETS, { recursive: true });
  if (!fs.existsSync(ICON_PNG)) fs.writeFileSync(ICON_PNG, makeIconPng(256));
  if (!fs.existsSync(ICON_ICO)) fs.writeFileSync(ICON_ICO, makeIco([16, 24, 32, 48, 64, 256]));
}
function ensureShortcuts() {
  if (settings.shortcutsCreated) return;
  const opts = { target: process.execPath, args: `"${__dirname}"`, cwd: __dirname, icon: ICON_ICO, iconIndex: 0, appUserModelId: APP_ID, description: 'Git, AutoSync and Rojo dashboard for Roblox Projects' };
  try {
    shell.writeShortcutLink(path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Project Hub.lnk'), 'create', opts);
    shell.writeShortcutLink(path.join(app.getPath('desktop'), 'Project Hub.lnk'), 'create', opts);
    settings.shortcutsCreated = true; saveSettings();
  } catch (e) { console.error('shortcuts', e); }
}
function applyLoginItem() {
  app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows, path: process.execPath, args: [__dirname, '--hidden'] });
}

// ---------------------------------------------------------------- IPC
const handlers = {
  'app:init': () => ({
    projects: [...projects.values()], rojo: rojoList(), log: logEntries, autosync: autosyncState, scanning,
    settings: publicSettings(),
    paths: { projects: PROJECTS_DIR, autosync: AUTOSYNC_DIR, log: LOG_FILE, script: path.join(AUTOSYNC_DIR, 'autosync.ps1') },
  }),
  'git:rescan': () => { scanAll(); return true; },
  'autosync:run': () => autosyncAction('run'),
  'autosync:pause': () => autosyncAction('pause'),
  'autosync:resume': () => autosyncAction('resume'),
  'rojo:start': key => startServe(key),
  'rojo:stop': key => stopServe(key),
  'rojo:restart': key => restartServe(key),
  'rojo:stopAll': () => stopAll(),
  'rojo:setPort': (key, port) => setPort(key, port),
  'rojo:fixClashes': () => fixClashes(),
  'rojo:logs': key => getServe(key).logs,
  'rojo:refresh': () => refreshRojoProjects(),
  'fs:list': dir => listDir(dir),
  'fs:read': file => readPreview(file),
  'fs:write': (file, text, expectedMtime, eol, bom) => writeText(file, text, expectedMtime, eol, bom),
  'shell:open': async p => { const err = await shell.openPath(safePath(p)); return { ok: !err, error: err || null }; },
  'studio:open': async p => {
    const f = safePath(p);
    if (!/\.rbxlx?$/i.test(f)) return { ok: false, error: 'Not a Roblox place file' };
    const err = await shell.openPath(f); // same as double-clicking it: opens in Roblox Studio
    return { ok: !err, error: err || null };
  },
  'shell:reveal': p => { shell.showItemInFolder(safePath(p)); return { ok: true }; },
  'shell:external': url => { if (/^https:\/\/github\.com\//.test(String(url))) shell.openExternal(url); return { ok: true }; },
  'settings:set': patch => {
    for (const k of ['autoRestart', 'notifications', 'startWithWindows']) if (k in patch) settings[k] = !!patch[k];
    saveSettings();
    if ('startWithWindows' in patch) applyLoginItem();
    if (patch.autoRestart === false) {
      for (const s of serves.values()) if (s.timer) { clearTimeout(s.timer); s.timer = null; s.wantRunning = false; s.status = 'error'; s.retryAt = null; setServing(s.key, false); emitServe(s.key); }
    }
    return publicSettings();
  },
};
for (const [ch, fn] of Object.entries(handlers)) ipcMain.handle(ch, (_e, ...args) => fn(...args));

// ---------------------------------------------------------------- lifecycle
app.on('second-instance', showWindow);
app.on('window-all-closed', () => { /* keep running in the tray */ });
app.on('before-quit', () => { if (!quitting) quitApp(); });

app.whenReady().then(async () => {
  ensureIcons();
  tray = new Tray(trayImage());
  tray.on('click', showWindow);
  updateTray();
  ensureShortcuts();
  applyLoginItem();
  createWindow(!process.argv.includes('--hidden'));

  loadLog(true);
  fs.watchFile(LOG_FILE, { interval: 1500 }, () => loadLog(false));
  refreshAutosync();
  setInterval(refreshAutosync, 15000);

  // Re-serve whatever was serving when the app last closed.
  await refreshRojoProjects();
  for (const key of [...settings.serving]) {
    if (rojoProjects.has(key)) startServe(key, true);
    else setServing(key, false);
  }
  scanAll();
  setInterval(scanAll, 2 * 60 * 1000);
});
