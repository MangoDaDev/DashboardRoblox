'use strict';
// Project Hub - code editor + git / AutoSync / Rojo / Studio hub for Roblox projects.
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, Notification, nativeImage, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const netMod = require('net');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { makeIconPng, makeIco } = require('./icon');

const HOME = os.homedir();
const AUTOSYNC_DIR = path.join(HOME, 'AutoSync');
const LOG_FILE = path.join(AUTOSYNC_DIR, 'autosync.log');
const SCRIPT = path.join(AUTOSYNC_DIR, 'autosync.ps1');
const CONFIG_FILE = path.join(AUTOSYNC_DIR, 'config.json');
const LOCK_FILE = path.join(AUTOSYNC_DIR, 'autosync.lock');
const STATUS_FILE = path.join(AUTOSYNC_DIR, 'status.json');
const ROKIT = path.join(HOME, '.rokit', 'tool-storage');
const ROKIT_EXE = path.join(HOME, '.rokit', 'bin', 'rokit.exe');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const ROBLOX_DIR = path.join(LOCALAPPDATA, 'Roblox');
const STUDIO_LOGS = path.join(ROBLOX_DIR, 'logs');
const APP_ID = 'com.mangodadev.projecthub';
const RES_DIR = app.isPackaged ? path.join(process.resourcesPath, 'resources') : path.join(__dirname, 'resources');
const ASSETS = path.join(__dirname, 'assets');
const ICON_PNG = path.join(ASSETS, 'icon.png');
const ICON_ICO = path.join(ASSETS, 'icon.ico');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.setAppUserModelId(APP_ID);

// ================================================================ app settings
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const SETTING_DEFAULTS = {
  startWithWindows: true, startHidden: true,
  notifications: true, notifySync: true, notifyRojo: true,
  autoRestart: true, restartMaxDelay: 60, rojoBasePort: 34872,
  scanIntervalMin: 2, showAttention: true,
  editorFontSize: 14, editorWordWrap: false, editorMinimap: true, editorTabSize: 4, editorAutoSave: false,
  closeToTray: true, autoConnectStudio: true, autoUpdate: true, claudeMcp: true, rojoReconnect: true,
};
const settings = { ...SETTING_DEFAULTS, serving: [], shortcutsCreated: false, trayHintShown: false, dismissed: {}, placeLinks: {}, placeUnlinked: {}, placeUnlinkedAt: {}, pcId: '', serveHistory: [], pendingPublish: [] };
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch { /* first run */ }
// v2 link rule: drop links guessed from Studio logs under the old (too loose) rule; they get re-detected safely.
if (settings.linkRule !== 2) {
  for (const [k, l] of Object.entries(settings.placeLinks || {})) if (l.source === 'Studio') delete settings.placeLinks[k];
  settings.linkRule = 2;
}
let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true }); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); }
    catch (e) { console.error('saveSettings', e); }
  }, 150);
}
const publicSettings = () => { const o = {}; for (const k of Object.keys(SETTING_DEFAULTS)) o[k] = settings[k]; o.dismissed = settings.dismissed; return o; };

// ================================================================ AutoSync config (shared with autosync.ps1)
const CONFIG_DEFAULTS = {
  projectsDir: path.join(HOME, 'Roblox Projects'), githubUser: '',
  intervalMinutes: 30, runAtLogon: true, shutdownSync: true,
  pull: true, push: true, cloneNew: true, maxFileMB: 50, commitPrefix: 'auto', exclude: [],
};
function readConfig() {
  try { return { ...CONFIG_DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')) }; }
  catch { return { ...CONFIG_DEFAULTS }; }
}
const FIRST_RUN = !fs.existsSync(CONFIG_FILE); // a brand-new PC: ask where the projects folder should be
let config = readConfig();
let PROJECTS_DIR = config.projectsDir;
function writeConfig() { fs.mkdirSync(AUTOSYNC_DIR, { recursive: true }); fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); }

// ================================================================ helpers
let win = null, tray = null, quitting = false;
function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }
function notify(kind, title, body) {
  if (!settings.notifications || !Notification.isSupported()) return;
  if (kind === 'sync' && !settings.notifySync) return;
  if (kind === 'rojo' && !settings.notifyRojo) return;
  const n = new Notification({ title, body, icon: ICON_PNG });
  n.on('click', showWindow);
  n.show();
}
function run(cmd, args, opts = {}) {
  return new Promise(resolve => {
    execFile(cmd, args, {
      windowsHide: true, maxBuffer: 128 * 1024 * 1024, timeout: opts.timeout || 90000, cwd: opts.cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, encoding: opts.buffer ? 'buffer' : 'utf8',
    }, (err, stdout, stderr) => resolve({ ok: !err, out: stdout || (opts.buffer ? Buffer.alloc(0) : ''), err: String(stderr || (err ? err.message : '')) }));
  });
}
const git = (repo, args, opts) => run('git', ['-C', repo, '--no-optional-locks', ...args], opts);
const psRun = (script, timeout = 30000) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { timeout });
const psq = s => `'${String(s).replace(/'/g, "''")}'`;
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { console.error(e); } }
  }));
}
function inside(p, base) { const b = path.resolve(base).toLowerCase(); const r = p.toLowerCase(); return r === b || r.startsWith(b + path.sep); }
function safePath(p) {
  const r = path.resolve(String(p));
  if (inside(r, PROJECTS_DIR) || inside(r, AUTOSYNC_DIR)) return r;
  throw new Error('That path is outside your projects folder');
}
function githubUrl(remote) {
  const m = remote && remote.match(/github\.com[/:]([^/]+)\/(.+?)(\.git)?\/?$/i);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}
function stamp(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}
function appendLog(msg) { try { fs.appendFileSync(LOG_FILE, `${stamp()}  ${msg}\r\n`, 'utf8'); } catch (e) { console.error(e); } }
function cmpVer(a, b) {
  const pa = a.split(/[.-]/).map(n => parseInt(n, 10) || 0), pb = b.split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
function rokitTool(owner, name, exe, pinned) {
  const dir = path.join(ROKIT, owner, name);
  let vers = [];
  try { vers = fs.readdirSync(dir).filter(v => fs.existsSync(path.join(dir, v, exe))).sort(cmpVer); } catch { /* none */ }
  if (!vers.length) return { exe: null, pinned };
  const version = pinned && vers.includes(pinned) ? pinned : vers[vers.length - 1];
  return { exe: path.join(dir, version, exe), version, pinned, note: pinned && pinned !== version ? `wants ${pinned}, not installed` : null };
}
function pinnedTool(dir, tool) {
  for (const f of ['rokit.toml', 'aftman.toml', 'foreman.toml']) {
    let t; try { t = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }
    const m = t.match(new RegExp(`${tool}@([\\d.]+)`, 'i'));
    if (m) return m[1];
  }
  return null;
}

// ================================================================ live tasks ("what is Project Hub doing right now")
// Every longer job (pushes, pulls, clones, updates, the AutoSync run...) is a task. The window shows running
// tasks live, and finished ones for a few seconds, so you always know what's happening and how it ended.
const tasks = new Map();
let taskSeq = 0, tasksTimer = null, syncLive = null;
function publicTasks() {
  const list = [...tasks.values()].map(t => ({ id: t.id, kind: t.kind, title: t.title, detail: t.detail, project: t.project, verb: t.verb, progress: t.progress, state: t.state, startedAt: t.startedAt, endedAt: t.endedAt }));
  if (syncLive) list.unshift(syncLive);
  return list;
}
function emitTasks() {
  if (tasksTimer) return;
  tasksTimer = setTimeout(() => { tasksTimer = null; send('tasks:update', publicTasks()); updateTray(); }, 80);
}
function startTask({ kind = 'job', title, detail = '', project = null, verb = null }) {
  const t = { id: `t${++taskSeq}`, kind, title, detail, project, verb, progress: null, state: 'running', startedAt: Date.now(), endedAt: null };
  t.update = patch => { if (t.state === 'running') { Object.assign(t, patch); emitTasks(); } return t; };
  t.finish = (state, title, detail = '') => {
    if (t.state !== 'running') return t;
    Object.assign(t, { state, title: title || t.title, detail, progress: null, endedAt: Date.now() });
    emitTasks();
    setTimeout(() => { tasks.delete(t.id); emitTasks(); }, state === 'error' ? 15000 : 6000);
    return t;
  };
  tasks.set(t.id, t);
  emitTasks();
  return t;
}
const runningTasks = () => [...tasks.values()].filter(t => t.state === 'running');
// Runs fn as a task. fn returns { ok, error, done } where done is the "finished" line to show.
async function track(opts, fn) {
  const t = startTask(opts);
  try {
    const r = await fn(t);
    if (r && r.ok === false) t.finish('error', opts.failTitle || `${opts.title} failed`, r.error || '');
    else t.finish(r && r.warn ? 'error' : 'ok', (r && r.done) || opts.doneTitle || opts.title, (r && r.doneDetail) || '');
    return r;
  } catch (e) {
    t.finish('error', opts.failTitle || `${opts.title} failed`, String(e && e.message || e));
    return { ok: false, error: String(e && e.message || e) };
  }
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// Per-project queue: two jobs on the same project (say, a push and a pull) never run at the same time,
// and a job waits while AutoSync is busy with that very project instead of clashing with it.
const projQueues = new Map();
function withProject(name, t, fn) {
  const prev = projQueues.get(name) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const started = Date.now();
    while (syncLive && syncLive.project === name && Date.now() - started < 5 * 60000) {
      if (t) t.update({ detail: 'Waiting for AutoSync to finish with this project…' });
      await new Promise(r => setTimeout(r, 700));
    }
    if (t && t.detail === 'Waiting for AutoSync to finish with this project…') t.update({ detail: '' });
    return fn();
  });
  projQueues.set(name, next);
  next.finally(() => { if (projQueues.get(name) === next) projQueues.delete(name); });
  return next;
}

// ---- git with self-repair, retries and plain-English errors
const NET_ERR = /could not resolve host|timed out|connection (was )?(reset|refused|closed)|unable to access|early eof|rpc failed|remote end hung up|ssl|tls|network is unreachable|operation timed out|couldn't connect/i;
function friendlyGitError(raw) {
  const s = String(raw || '');
  if (/could not resolve host|network is unreachable|couldn't connect/i.test(s)) return "Couldn't reach GitHub. Check your internet connection; it'll be tried again on the next sync.";
  if (/authentication failed|could not read username|permission denied|403/i.test(s)) return 'GitHub refused the login. Log in again under Settings → Setup on this PC.';
  if (/repository not found|404/i.test(s)) return "GitHub can't find this repo, or your account doesn't have access to it.";
  if (/GH001|exceeds github's file size limit|large files detected/i.test(s)) return "A file is over GitHub's 100 MB limit. Add it to .gitignore, then commit again.";
  if (/non-fast-forward|fetch first|\[rejected\]/i.test(s)) return 'GitHub has newer commits than this PC. Pull (or press Sync) first, then push.';
  if (/index\.lock/i.test(s)) return 'Git is busy with this project in another program. Try again in a moment.';
  if (/timed out after/i.test(s)) return 'It took too long and was stopped. It will be tried again on the next sync.';
  if (/would be overwritten|local changes/i.test(s)) return 'You have uncommitted changes that clash with this. Commit first, then try again.';
  return s.trim().split('\n').filter(Boolean).pop() || 'Git failed';
}
// A git lock file left by a crashed program blocks every git command; clear it when nothing is using it.
async function clearStaleIndexLock(dir) {
  const f = path.join(dir, '.git', 'index.lock');
  try { const st = await fsp.stat(f); if (Date.now() - st.mtimeMs > 2 * 60000) { await fsp.unlink(f); return true; } } catch { /* none */ }
  return false;
}
async function gitSafe(dir, args, opts) {
  let r = await git(dir, args, opts);
  if (!r.ok && /index\.lock/.test(r.err) && await clearStaleIndexLock(dir)) r = await git(dir, args, opts);
  return r;
}
// Network git (fetch/pull/push/clone) with live progress ("Uploading… 45% · 1.2 MiB/s") and one retry on network blips.
function gitProgress(dir, args, { timeout = 15 * 60000, onProgress } = {}) {
  return new Promise(resolve => {
    const full = dir ? ['-C', dir, ...args] : args;
    let out = '', err = '', done = false;
    let child;
    try { child = spawn('git', full, { windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }); }
    catch (e) { resolve({ ok: false, out: '', err: String(e.message || e) }); return; }
    const timer = setTimeout(() => { if (!done) { err += `\ntimed out after ${Math.round(timeout / 1000)} seconds`; try { child.kill(); } catch { /* gone */ } } }, timeout);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => {
      const s = String(d); err += s;
      if (err.length > 200000) err = err.slice(-100000);
      if (!onProgress) return;
      const parts = s.split(/[\r\n]+/).filter(Boolean);
      const last = parts[parts.length - 1] || '';
      const m = last.match(/(Receiving objects|Writing objects|Resolving deltas|Compressing objects|Counting objects|Updating files):\s+(\d+)%(?:.*?,\s*([\d.]+ \w+iB)(?:\s*\|\s*([\d.]+ \w+iB\/s))?)?/);
      if (m) onProgress({ phase: m[1], percent: +m[2], size: m[3] || null, speed: m[4] || null });
    });
    const finish = code => { if (done) return; done = true; clearTimeout(timer); resolve({ ok: code === 0, out, err }); };
    child.on('error', e => { err += String(e.message || e); finish(-1); });
    child.on('close', finish);
  });
}
async function gitNet(dir, args, opts = {}, t = null) {
  let r = await gitProgress(dir, args, opts);
  if (!r.ok && /index\.lock/.test(r.err) && dir && await clearStaleIndexLock(dir)) r = await gitProgress(dir, args, opts);
  if (!r.ok && NET_ERR.test(r.err) && !/rejected|conflict|could not apply/i.test(r.err)) {
    const was = t && t.detail;
    if (t) t.update({ detail: 'Connection problem, trying again in 5 seconds…', progress: null });
    await new Promise(res => setTimeout(res, 5000));
    if (t) t.update({ detail: was || '' });
    if (opts.beforeRetry) await opts.beforeRetry();
    r = await gitProgress(dir, args, opts);
  }
  return r;
}
const PHASE = { 'Receiving objects': 'Downloading', 'Writing objects': 'Uploading', 'Resolving deltas': 'Unpacking', 'Compressing objects': 'Packing', 'Counting objects': 'Preparing', 'Updating files': 'Writing files' };
const progressDetail = p => [PHASE[p.phase] || p.phase, `${p.percent}%`, p.size, p.speed].filter(Boolean).join(' · ');
const onGitProgress = t => p => t.update({ detail: progressDetail(p), progress: ['Receiving objects', 'Writing objects', 'Updating files'].includes(p.phase) ? p.percent / 100 : t.progress });

const projectByName = name => projects.get(name);
function repoDir(name) {
  const p = projects.get(name);
  if (!p) throw new Error('Unknown project');
  return p.dir;
}

// ================================================================ git scanning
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

// Local Studio place files (.rbxl / .rbxlx), up to 3 folders deep, skipping hidden/package folders.
const PLACE_SKIP = new Set(['node_modules', 'Packages', 'ServerPackages', 'DevPackages']);
async function findPlaces(root) {
  const found = [];
  async function walk(dir, depth) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (found.length >= 40) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && !e.isSymbolicLink()) { if (depth < 3 && !PLACE_SKIP.has(e.name) && !e.name.startsWith('.')) await walk(full, depth + 1); }
      else if (/\.rbxlx?$/i.test(e.name)) {
        let mtime = 0, size = 0; try { const st = await fsp.stat(full); mtime = st.mtimeMs; size = st.size; } catch { /* gone */ }
        found.push({ name: e.name, path: full, rel: path.relative(root, full).replace(/\\/g, '/'), mtime, size });
      }
    }
  }
  await walk(root, 0);
  return found.sort((a, b) => b.mtime - a.mtime);
}

async function scanRepo(p) {
  const info = { name: p.name, dir: p.dir, gitType: p.gitType, scannedAt: Date.now() };
  info.places = await findPlaces(p.dir);
  info.lastWorked = info.places.reduce((m, pl) => Math.max(m, pl.mtime), 0);
  info.excluded = config.exclude.map(x => x.toLowerCase()).includes(p.name.toLowerCase());
  info.hasWally = fs.existsSync(path.join(p.dir, 'wally.toml'));
  if (p.gitType !== 'repo') {
    try { info.lastWorked = Math.max(info.lastWorked, (await fsp.stat(p.dir)).mtimeMs); } catch { /* gone */ }
    return info;
  }
  const [st, lg, rm] = await Promise.all([
    git(p.dir, ['status', '--porcelain=v2', '--branch', '-z']),
    git(p.dir, ['log', '-n', '40', '--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI%x1e']),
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
  let newestChange = 0;
  await Promise.all(changes.slice(0, 300).map(async c => {
    try { const s = await fsp.stat(path.join(p.dir, c.path)); if (s.mtimeMs > newestChange) newestChange = s.mtimeMs; } catch { /* deleted */ }
  }));
  info.lastWorked = Math.max(info.lastCommitTime, newestChange, info.lastWorked);
  info.remote = rm.ok ? rm.out.trim() : '';
  info.github = githubUrl(info.remote);
  // On a side branch? AutoSync only syncs the branch you're on, so changes to main elsewhere never arrive.
  if (info.remote && info.branch && info.branch !== '(detached)') {
    let def = (await git(p.dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).out.trim().replace(/^origin\//, '');
    if (!def) for (const b of ['main', 'master']) if ((await git(p.dir, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${b}`])).ok) { def = b; break; }
    if (def && def !== info.branch) {
      const c = await git(p.dir, ['rev-list', '--left-right', '--count', `HEAD...origin/${def}`]);
      const [onlyHere, onlyMain] = c.ok ? c.out.trim().split(/\s+/).map(Number) : [0, 0];
      info.offMain = { def, onlyHere, onlyMain };
    }
  }
  const gd = path.join(p.dir, '.git');
  info.inProgress = ['MERGE_HEAD', 'rebase-merge', 'rebase-apply'].some(f => fs.existsSync(path.join(gd, f)));
  return info;
}
async function rescanOne(name) {
  const p = projects.get(name);
  if (!p) return;
  const info = await scanRepo({ name, dir: p.dir, gitType: p.gitType });
  projects.set(name, info);
  send('project:update', info);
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
    if (syncSharedLinks()) { await fillPlaceInfo(); publishLinks(); }
    send('icons:custom', customIcons());
  } catch (e) { console.error('scanAll', e); }
  finally {
    scanning = false; send('scan:state', false);
    if (rescanQueued) { rescanQueued = false; scanAll(); }
  }
}
let scanTimer = null;
function scheduleScans() {
  clearInterval(scanTimer);
  scanTimer = setInterval(scanAll, Math.max(1, Number(settings.scanIntervalMin) || 2) * 60 * 1000);
}

// ================================================================ AutoSync log
let logEntries = [];
let lastLogKey = null;
const LINE_RE = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) {2}(.*)$/;
function makeEntry(ts, msg) {
  const e = { ts, time: new Date(ts.replace(' ', 'T')).getTime(), key: ts + msg, project: null, kind: 'info', level: 'info', text: msg, details: [] };
  let m;
  if ((m = msg.match(/^---- sync start \((\w+)\) ----$/))) {
    e.kind = 'start'; e.mode = m[1];
    e.text = { shutdown: 'Shutdown sync', commit: 'Commit all', pull: 'Pull all', project: 'Project sync' }[m[1]] || 'Sync';
    return e;
  }
  if (msg === '---- sync done ----') { e.kind = 'done'; e.text = 'Sync finished'; return e; }
  if (!(m = msg.match(/^\[(.+?)\] (.*)$/))) return e;
  let proj = m[1], t = m[2];
  const tail = s => { if (s && s.trim()) e.details.push(s.trim()); };
  if (proj === 'clone') {
    if ((m = t.match(/^cloned new repo (.+)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'ok'; t = 'Cloned from GitHub'; }
    else if ((m = t.match(/^SKIPPED (.+?): (.*)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'warn'; t = 'Not cloned: ' + m[2]; }
    else if ((m = t.match(/^FAILED (.+?): (.*)$/))) { proj = m[1]; e.kind = 'clone'; e.level = 'error'; t = 'Clone failed'; tail(m[2]); }
    else { proj = null; e.kind = 'clone'; e.level = /failed/i.test(t) ? 'error' : 'warn'; t = /gh repo list failed/.test(t) ? 'Could not list GitHub repos (GitHub CLI not logged in)' : 'Cloning skipped: ' + t.replace(/^skipped: /, ''); }
  } else if ((m = t.match(/^committed: (.*)$/))) { e.kind = 'commit'; e.level = 'ok'; t = `Committed "${m[1]}"`; }
  else if (/^committed/.test(t)) { e.kind = 'commit'; e.level = 'ok'; t = 'Committed changes'; }
  else if (/^pulled, but your unsaved edits clashed/.test(t)) { e.kind = 'pull'; e.level = 'info'; t = 'Pulled. Some unsaved edits clashed and were kept in git stash (nothing lost)'; }
  else if (/^pulled/.test(t)) { e.kind = 'pull'; e.level = 'ok'; t = 'Pulled from GitHub'; }
  else if ((m = t.match(/^pushed (\d+) commit/))) { e.kind = 'push'; e.level = 'ok'; t = `Pushed ${m[1]} commit${m[1] === '1' ? '' : 's'}`; }
  else if ((m = t.match(/^pushed new branch (.+)/))) { e.kind = 'push'; e.level = 'ok'; t = `Pushed new branch ${m[1]}`; }
  else if ((m = t.match(/^restored (.+)$/))) { e.kind = 'restore'; e.level = 'ok'; t = `Restored ${m[1]}`; }
  else if ((m = t.match(/^PULL CONFLICT.*?Fix by hand\.(.*)$/))) {
    const bk = (t.match(/backed up on GitHub branch (\S+)/) || [])[1];
    e.kind = 'conflict'; e.level = 'error';
    t = bk ? `Pull conflict: your commits are safe on GitHub branch ${bk}, but need merging by hand` : 'Pull conflict: not pushed, fix by hand';
    tail(m[1]);
  }
  else if ((m = t.match(/^PULL FAILED \(will retry next sync\): (.*)$/))) { e.kind = 'pull'; e.level = 'warn'; t = 'Pull failed, will retry next sync'; tail(m[1]); }
  else if (/^cleared a leftover git lock file/.test(t)) { e.kind = 'repair'; e.level = 'info'; t = 'Cleared a leftover git lock file'; }
  else if ((m = t.match(/^STOPPED: (.*)$/))) { e.kind = 'stopped'; e.level = 'error'; t = m[1]; }
  else if ((m = t.match(/^ERROR: (.*)$/))) { e.kind = 'error'; e.level = 'error'; t = 'Error: ' + m[1]; }
  else if (/^stopped a stuck sync/.test(t)) { e.kind = 'repair'; e.level = 'warn'; t = 'Stopped a stuck sync and took over'; }
  else if ((m = t.match(/^SKIPPED: (git .*)$/))) { e.kind = 'skip'; e.level = 'warn'; t = 'Skipped: ' + m[1]; }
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
      notify('sync', problems.length === 1 ? `AutoSync: ${problems[0].project || 'problem'}` : `AutoSync: ${problems.length} problems`,
        problems.slice(0, 3).map(p => `${p.project ? p.project + ': ' : ''}${p.text}`).join('\n'));
    }
    if (fresh.some(e => e.kind === 'done' || e.kind === 'start')) refreshAutosync();
    if (fresh.some(e => e.kind === 'done')) scanAll();
  }
  logEntries = entries.slice(-4000);
  lastLogKey = entries.length ? entries[entries.length - 1].key : null;
  send('log:update', logEntries);
}

// ================================================================ AutoSync: is it running, and what is it doing?
const pidAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// The lock file says which PowerShell run owns the sync. If that process is gone (crash, power cut) it's stale.
function lockInfo() {
  let text;
  try { text = fs.readFileSync(LOCK_FILE, 'utf8').trim(); } catch { return { held: false }; }
  const [pidS, label] = text.split(/\s+/);
  const pid = parseInt(pidS, 10);
  if (pid && pidAlive(pid)) return { held: true, pid, label };
  // Give a brand-new lock a moment (the script writes it before anything else), then call it stale.
  try { if (Date.now() - fs.statSync(LOCK_FILE).mtimeMs < 5000) return { held: true, pid, label }; } catch { return { held: false }; }
  return { held: false, stale: true, pid };
}
function clearStaleLock() {
  const l = lockInfo();
  if (l.stale) { try { fs.unlinkSync(LOCK_FILE); } catch { /* gone */ } try { fs.unlinkSync(STATUS_FILE); } catch { /* gone */ } appendLog('[autosync] cleared a lock left by a sync that crashed'); }
  return l;
}
const MODE_TITLE = { full: 'Sync all', commit: 'Commit all', pull: 'Pull all', project: 'Project sync', shutdown: 'Final sync before shutdown' };
function describeSync(st) {
  const p = st.project || '', n = parseInt(st.detail, 10) || 0;
  const step = {
    start: ['Starting', 'Getting ready to sync'],
    check: ['Checking', `Checking ${p} for changes`],
    commit: ['Saving', `Saving ${plural(n, 'changed file')} in ${p}`],
    fetch: ['Checking', `Checking GitHub for changes to ${p}`],
    prefetch: ['Checking', `Checking GitHub for changes to ${plural(n, 'project')} at once`],
    pull: ['Downloading', `Downloading ${plural(n, 'new commit')} into ${p}`],
    push: ['Uploading', `Uploading ${plural(n, 'commit')} from ${p}`],
    pushbranch: ['Uploading', `Uploading ${p} to GitHub (branch ${st.detail})`],
    backup: ['Backing up', `Backing up ${p} to a safe branch on GitHub`],
    retry: ['Retrying', `Couldn't reach GitHub for ${p}, trying again in 20s`],
    listrepos: ['Checking', 'Looking for new repos on your GitHub'],
    clone: ['Downloading', `Downloading ${p} from GitHub`],
  }[st.step] || ['Syncing', p ? `Syncing ${p}` : 'Syncing'];
  const what = st.mode === 'project' && st.only ? `Syncing ${st.only}` : MODE_TITLE[st.mode] || 'Sync';
  const count = st.total > 1 && st.step !== 'listrepos' && st.step !== 'clone' && st.index ? ` · project ${st.index} of ${st.total}` : '';
  return {
    id: 'autosync', kind: 'sync', state: 'running', verb: step[0], title: step[1], detail: `${what}${count}`,
    project: ['listrepos', 'start', 'prefetch'].includes(st.step) ? null : p || null,
    progress: st.total > 1 && st.index ? Math.max(0, (st.index - 1) / st.total) : null,
    startedAt: Date.parse(st.startedAt) || Date.now(), mode: st.mode,
  };
}
let lastSyncKey = '';
function readSyncStatus() {
  let st = null;
  try { st = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8').replace(/^﻿/, '')); } catch { /* none, or mid-write */ }
  let live = null;
  if (st && st.pid && pidAlive(st.pid)) live = describeSync(st);
  else if (st && st.pid) { try { fs.unlinkSync(STATUS_FILE); } catch { /* gone */ } } // left by a crashed run
  else if (!st && fs.existsSync(STATUS_FILE) && syncLive) live = syncLive; // half-written; keep the last good one
  const key = live ? `${live.title}|${live.detail}` : '';
  const wasBusy = !!syncLive;
  syncLive = live;
  if (key !== lastSyncKey) { lastSyncKey = key; emitTasks(); }
  if (wasBusy !== !!live) refreshAutosync();
}

// ================================================================ AutoSync tasks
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
      busy: lockInfo().held || !!syncLive,
      tasks: tasks.map(t => ({ name: t.Name, state: t.State, next: t.Next ? Date.parse(t.Next) : null, last: t.Last ? Date.parse(t.Last) : null, result: t.Result })),
    };
    // Watchdog: AutoSync is switched on but hasn't finished a sync for 3 intervals (at least an hour).
    const lastDone = [...logEntries].reverse().find(e => e.kind === 'done');
    const limit = Math.max(3 * (Number(config.intervalMinutes) || 30), 60) * 60000;
    const on = !['Disabled', 'Missing'].includes(autosyncState.state);
    const since = lastDone ? lastDone.time : null;
    autosyncState.stalled = on && since && Date.now() - since > limit ? { since } : null;
    if (autosyncState.stalled && settings.stallNotified !== since) {
      settings.stallNotified = since; saveSettings();
      notify('sync', 'AutoSync has stopped finishing syncs', `The last completed sync was ${new Date(since).toLocaleString()}. Open Project Hub and press Sync all, or check Activity.`);
    }
    send('autosync:status', autosyncState);
    updateTray();
  } catch (e) { console.error('autosync parse', e, res.out); }
}
function busyMessage() {
  return syncLive ? `AutoSync is busy right now (${syncLive.title.charAt(0).toLowerCase() + syncLive.title.slice(1)}). Try again when it finishes.` : 'A sync is already running. Try again when it finishes.';
}
async function runScript(args) {
  if (clearStaleLock().held) return { ok: false, error: busyMessage() };
  if (!fs.existsSync(SCRIPT)) await ensureAutoSync();
  if (!fs.existsSync(SCRIPT)) return { ok: false, error: 'The AutoSync script is missing. Press "Set up AutoSync" in Settings.' };
  let child;
  try { child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args], { windowsHide: true, detached: false, stdio: 'ignore' }); }
  catch (e) { return { ok: false, error: 'Could not start AutoSync: ' + e.message }; }
  child.on('error', e => appendLog(`[autosync] ERROR: could not start (${e.message})`));
  child.on('exit', () => { readSyncStatus(); refreshAutosync(); scanAll(); });
  setTimeout(readSyncStatus, 600);
  setTimeout(refreshAutosync, 800);
  return { ok: true };
}
async function autosyncAction(kind) {
  if (kind === 'run') {
    if (clearStaleLock().held) return { ok: false, error: busyMessage() };
    // Prefer the scheduled task (it keeps running if Project Hub closes); fall back to running the script directly.
    const r = await psRun("Start-ScheduledTask -TaskName 'AutoSync'");
    if (!r.ok) return runScript([]);
    setTimeout(readSyncStatus, 900);
    setTimeout(refreshAutosync, 900);
    return { ok: true };
  }
  if (kind === 'commit') return runScript(['-Mode', 'commit']);
  if (kind === 'pull') return runScript(['-Mode', 'pull']);
  const shutdownVerb = kind === 'resume' && config.shutdownSync ? 'Enable-ScheduledTask' : 'Disable-ScheduledTask';
  const verb = kind === 'resume' ? 'Enable-ScheduledTask' : 'Disable-ScheduledTask';
  if (!['pause', 'resume'].includes(kind)) return { ok: false, error: 'Unknown action' };
  const r = await psRun(`${verb} -TaskName 'AutoSync' | Out-Null; ${shutdownVerb} -TaskName 'AutoSync Shutdown' | Out-Null`);
  setTimeout(refreshAutosync, 700);
  return { ok: r.ok, error: r.ok ? null : r.err.trim().split('\n')[0] };
}
// Rewrites the AutoSync task triggers from config (interval, at-logon) and the shutdown task on/off.
async function applySchedule() {
  const n = Math.min(1440, Math.max(5, Math.round(Number(config.intervalMinutes) || 30)));
  const user = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  const script = [
    '$tr=@()',
    config.runAtLogon ? `$l=New-ScheduledTaskTrigger -AtLogOn -User ${psq(user)}; $l.Delay='PT1M'; $tr+=$l` : '',
    `$tr+=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(${n}) -RepetitionInterval (New-TimeSpan -Minutes ${n})`,
    "Set-ScheduledTask -TaskName 'AutoSync' -Trigger $tr | Out-Null",
    `$paused=(Get-ScheduledTask -TaskName 'AutoSync').State -eq 'Disabled'`,
    config.shutdownSync ? "if(-not $paused){ Enable-ScheduledTask -TaskName 'AutoSync Shutdown' | Out-Null }" : "Disable-ScheduledTask -TaskName 'AutoSync Shutdown' | Out-Null",
  ].filter(Boolean).join('; ');
  const r = await psRun(script);
  setTimeout(refreshAutosync, 500);
  return r.ok ? { ok: true } : { ok: false, error: 'Could not update the scheduled task: ' + r.err.trim().split('\n')[0] };
}
async function setConfig(patch) {
  const before = { ...config };
  const num = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  for (const [k, v] of Object.entries(patch || {})) {
    if (!(k in CONFIG_DEFAULTS)) continue;
    if (k === 'intervalMinutes') config[k] = num(v, 5, 1440, 30);
    else if (k === 'maxFileMB') config[k] = num(v, 1, 2000, 50);
    else if (k === 'exclude') config[k] = Array.isArray(v) ? [...new Set(v.map(String))] : config[k];
    else if (typeof CONFIG_DEFAULTS[k] === 'boolean') config[k] = !!v;
    else config[k] = String(v).trim() || CONFIG_DEFAULTS[k];
  }
  if (config.projectsDir !== before.projectsDir && !fs.existsSync(config.projectsDir)) { config.projectsDir = before.projectsDir; return { ok: false, error: 'That folder does not exist', config }; }
  writeConfig();
  let res = { ok: true };
  if (['intervalMinutes', 'runAtLogon', 'shutdownSync'].some(k => config[k] !== before[k])) res = await applySchedule();
  if (config.projectsDir !== before.projectsDir) { PROJECTS_DIR = config.projectsDir; projects.clear(); scanAll(); }
  else if (String(config.exclude) !== String(before.exclude)) for (const p of projects.values()) { p.excluded = config.exclude.map(x => x.toLowerCase()).includes(p.name.toLowerCase()); send('project:update', p); }
  send('config:update', config);
  return { ...res, config };
}

// ================================================================ per-project git actions
async function syncProject(name) { return runScript(['-Only', name]); }
function commitProject(name, message, push) {
  message = String(message || '').trim();
  if (!message) return { ok: false, error: 'Write a commit message first' };
  return track({ kind: 'git', project: name, verb: 'Saving', title: `Committing changes in ${name}`, failTitle: `Couldn't commit ${name}` }, t => withProject(name, t, async () => {
    const dir = repoDir(name);
    const add = await gitSafe(dir, ['add', '-A'], { timeout: 15 * 60000 });
    if (!add.ok) return { ok: false, error: friendlyGitError(add.err) };
    const limit = config.maxFileMB * 1024 * 1024;
    const staged = (await git(dir, ['diff', '--cached', '--name-only', '--diff-filter=AM', '-z'])).out.split('\0').filter(Boolean);
    const skipped = [];
    for (const f of staged) {
      try { const st = await fsp.stat(path.join(dir, f)); if (st.size > limit) { await git(dir, ['reset', '-q', '--', f]); skipped.push(f); appendLog(`[${name}] NOT COMMITTED (too big, ${Math.round(st.size / 1048576)} MB): ${f}`); } } catch { /* deleted */ }
    }
    const files = (await git(dir, ['diff', '--cached', '--name-only'])).out.split('\n').filter(Boolean).length;
    if (!files) { rescanOne(name); return { ok: false, error: skipped.length ? `Nothing left to commit: ${plural(skipped.length, 'file was', 'files were')} over the ${config.maxFileMB} MB limit` : 'Nothing to commit' }; }
    t.update({ title: `Committing ${plural(files, 'file')} in ${name}` });
    const c = await gitSafe(dir, ['commit', '-q', '-m', message], { timeout: 15 * 60000 });
    if (!c.ok) return { ok: false, error: friendlyGitError(c.err || c.out) };
    appendLog(`[${name}] committed: ${message.split('\n')[0]}`);
    let pushed = null;
    if (push) { t.update({ verb: 'Uploading', title: `Uploading ${name} to GitHub` }); pushed = await pushInner(name, t); }
    rescanOne(name);
    const skipNote = skipped.length ? `Left out ${plural(skipped.length, 'file')} over ${config.maxFileMB} MB` : '';
    if (pushed && pushed.ok === false) return { ok: true, warn: true, skipped, pushed, done: `Committed ${name}, but the upload failed`, doneDetail: pushed.error };
    return { ok: true, skipped, pushed, done: push ? `Committed and uploaded ${name}` : `Committed ${plural(files, 'file')} in ${name}`, doneDetail: skipNote };
  }));
}
// The push itself, run inside a project's queue.
async function pushInner(name, t) {
  const dir = repoDir(name);
  if (!(await git(dir, ['remote', 'get-url', 'origin'])).ok) return { ok: false, error: 'This project is not connected to GitHub' };
  const up = await git(dir, ['rev-parse', '--abbrev-ref', '@{u}']);
  let r, ahead = 0, branch = '';
  if (up.ok) {
    ahead = parseInt((await git(dir, ['rev-list', '--count', '@{u}..HEAD'])).out, 10) || 0;
    if (!ahead) return { ok: true, nothing: true, done: `${name} is already up to date on GitHub` };
    t.update({ verb: 'Uploading', title: `Uploading ${plural(ahead, 'commit')} from ${name}` });
    r = await gitNet(dir, ['push', '--progress'], { timeout: 15 * 60000, onProgress: onGitProgress(t) }, t);
    appendLog(r.ok ? `[${name}] pushed ${ahead} commit(s)` : `[${name}] PUSH FAILED: ${r.err.trim()}`);
  } else {
    branch = (await git(dir, ['branch', '--show-current'])).out.trim() || 'main';
    t.update({ verb: 'Uploading', title: `Uploading ${name} to GitHub (branch ${branch})` });
    r = await gitNet(dir, ['push', '--progress', '-u', 'origin', branch], { timeout: 15 * 60000, onProgress: onGitProgress(t) }, t);
    appendLog(r.ok ? `[${name}] pushed new branch ${branch}` : `[${name}] PUSH FAILED: ${r.err.trim()}`);
  }
  if (!r.ok) return { ok: false, error: friendlyGitError(r.err) };
  return { ok: true, done: branch ? `Uploaded ${name} to GitHub` : `Uploaded ${plural(ahead, 'commit')} from ${name}` };
}
function pushProject(name) {
  return track({ kind: 'git', project: name, verb: 'Uploading', title: `Uploading ${name} to GitHub`, failTitle: `Couldn't upload ${name}` },
    t => withProject(name, t, async () => { const r = await pushInner(name, t); rescanOne(name); return r; }));
}
function pullProject(name) {
  return track({ kind: 'git', project: name, verb: 'Checking', title: `Checking GitHub for changes to ${name}`, failTitle: `Couldn't download changes for ${name}` }, t => withProject(name, t, async () => {
    const dir = repoDir(name);
    if (!(await git(dir, ['rev-parse', '--abbrev-ref', '@{u}'])).ok) return { ok: false, error: 'This project is not connected to a branch on GitHub' };
    const f = await gitNet(dir, ['fetch', '--progress', 'origin'], { timeout: 15 * 60000, onProgress: onGitProgress(t) }, t);
    if (!f.ok) { rescanOne(name); return { ok: false, error: friendlyGitError(f.err) }; }
    const behind = parseInt((await git(dir, ['rev-list', '--count', 'HEAD..@{u}'])).out, 10) || 0;
    if (!behind) { rescanOne(name); return { ok: true, done: `${name} is already up to date` }; }
    t.update({ verb: 'Downloading', title: `Downloading ${plural(behind, 'new commit')} into ${name}`, detail: '', progress: null });
    const r = await gitSafe(dir, ['pull', '--rebase', '--autostash'], { timeout: 15 * 60000 });
    if (!r.ok) {
      const gd = path.join(dir, '.git');
      const rebasing = fs.existsSync(path.join(gd, 'rebase-merge')) || fs.existsSync(path.join(gd, 'rebase-apply'));
      if (!rebasing && /autostash/i.test(r.err + r.out)) { appendLog(`[${name}] pulled, but your unsaved edits clashed with the new changes; they're kept in git stash (nothing lost)`); rescanOne(name); return { ok: true, done: `Downloaded ${plural(behind, 'commit')} into ${name}`, doneDetail: 'Some of your unsaved edits clashed and were kept safe in git stash' }; }
      await git(dir, ['rebase', '--abort']);
      rescanOne(name);
      return { ok: false, error: rebasing || /conflict|could not apply/i.test(r.err + r.out) ? 'Your commits and GitHub changed the same lines. Nothing was changed here; merge it by hand.' : friendlyGitError(r.err) };
    }
    appendLog(`[${name}] pulled`);
    rescanOne(name);
    await refreshRojoProjects();
    return { ok: true, done: `Downloaded ${plural(behind, 'new commit')} into ${name}` };
  }));
}
async function fileAt(name, rev, rel) {
  const dir = repoDir(name);
  const r = await git(dir, ['show', `${rev}:${rel}`], { buffer: true });
  if (!r.ok) return { ok: false, missing: true };
  const buf = r.out;
  if (buf.subarray(0, 8000).includes(0)) return { ok: true, binary: true };
  return { ok: true, text: buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') };
}
async function commitFiles(name, hash) {
  const dir = repoDir(name);
  const r = await git(dir, ['show', '--name-status', '--format=', '-M', hash]);
  return r.out.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const parts = l.split('\t');
    return { status: parts[0][0], path: parts[parts.length - 1], from: parts.length > 2 ? parts[1] : null };
  });
}
async function fileLog(name, rel) {
  const dir = repoDir(name);
  const r = await git(dir, ['log', '-n', '60', '--follow', '--format=%H%x1f%h%x1f%s%x1f%aI%x1e', '--', rel]);
  return r.out.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => { const [hash, short, subject, date] = s.split('\x1f'); return { hash, short, subject, time: Date.parse(date) }; });
}
async function moreCommits(name, skip) {
  const dir = repoDir(name);
  const r = await git(dir, ['log', '-n', '40', `--skip=${Number(skip) || 0}`, '--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI%x1e']);
  return r.out.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => { const [hash, short, subject, author, date] = s.split('\x1f'); return { hash, short, subject, author, time: Date.parse(date) }; });
}
// Put a file back to how it was in an older commit (time machine).
async function restoreFile(name, rev, rel) {
  const dir = repoDir(name);
  const target = safePath(path.join(dir, rel));
  const r = await git(dir, ['show', `${rev}:${rel}`], { buffer: true });
  if (!r.ok) return { ok: false, error: 'That file did not exist in that version' };
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, r.out);
  const short = (await git(dir, ['rev-parse', '--short', rev])).out.trim();
  appendLog(`[${name}] restored ${rel} from ${short}`);
  rescanOne(name);
  return { ok: true };
}
async function discardFile(name, rel, untracked) {
  const dir = repoDir(name);
  const target = safePath(path.join(dir, rel));
  if (untracked) { await shell.trashItem(target); }
  else { const r = await git(dir, ['checkout', 'HEAD', '--', rel]); if (!r.ok) return { ok: false, error: r.err.trim() }; }
  rescanOne(name);
  return { ok: true };
}

// ================================================================ git + GitHub controls
const safeRepoName = s => String(s).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
async function gitInit(name) {
  const p = projects.get(name);
  if (!p) return { ok: false, error: 'Unknown project' };
  if (p.gitType === 'repo') return { ok: true };
  const LONG = { timeout: 15 * 60 * 1000 };
  let r = await git(p.dir, ['init', '-b', 'main']);
  if (!r.ok) return { ok: false, error: r.err.trim() };
  const gi = path.join(p.dir, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '*.rbxl.lock\n*.rbxlx.lock\nsourcemap.json\n/Packages\n/ServerPackages\n/DevPackages\n');
  await git(p.dir, ['add', '-A'], LONG);
  r = await git(p.dir, ['commit', '-q', '-m', 'Start version history (Project Hub)'], LONG);
  if (!r.ok && !/nothing to commit/.test(r.out + r.err)) return { ok: false, error: r.err.trim().split('\n').pop() };
  appendLog(`[${name}] committed: Start version history`);
  await rescanOne(name);
  return { ok: true };
}
async function ghCreateRepo(name, visibility, repoName) {
  const dir = repoDir(name);
  const p = projects.get(name);
  if (p.gitType !== 'repo') { const r = await gitInit(name); if (!r.ok) return r; }
  if ((await git(dir, ['remote', 'get-url', 'origin'])).ok) return { ok: false, error: 'This project is already connected to a repo. Disconnect it first.' };
  if (!(await git(dir, ['rev-parse', '--verify', '-q', 'HEAD'])).ok) {
    await git(dir, ['add', '-A'], { timeout: 900000 });
    await git(dir, ['commit', '-q', '-m', 'First commit (Project Hub)'], { timeout: 900000 });
  }
  const r = await run(findGh(), ['repo', 'create', safeRepoName(repoName || name), visibility === 'public' ? '--public' : '--private', '--source', dir, '--remote', 'origin', '--push'], { timeout: 900000, cwd: dir });
  if (!r.ok) return { ok: false, error: (r.err || r.out).trim().split('\n').pop() };
  appendLog(`[${name}] pushed new branch ${(await git(dir, ['branch', '--show-current'])).out.trim() || 'main'}`);
  await rescanOne(name);
  return { ok: true, url: (r.out.match(/https:\/\/github\.com\/\S+/) || [null])[0] };
}
// Connect a project to an existing GitHub repo. Never force-pushes or merges unrelated histories.
async function connectRemote(name, url) {
  url = String(url || '').trim();
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) url = `https://github.com/${url}.git`;
  if (!/^(https:\/\/|git@)/.test(url)) return { ok: false, error: 'Paste a GitHub link like https://github.com/you/repo' };
  const p = projects.get(name);
  if (p.gitType !== 'repo') { const r = await gitInit(name); if (!r.ok) return r; }
  const dir = repoDir(name);
  const has = (await git(dir, ['remote', 'get-url', 'origin'])).ok;
  let r = await git(dir, has ? ['remote', 'set-url', 'origin', url] : ['remote', 'add', 'origin', url]);
  if (!r.ok) return { ok: false, error: r.err.trim() };
  r = await gitNet(dir, ['fetch', 'origin'], { timeout: 600000 });
  if (!r.ok) return { ok: false, error: 'Connected, but could not reach the repo: ' + friendlyGitError(r.err) };
  const branch = (await git(dir, ['branch', '--show-current'])).out.trim() || 'main';
  const remoteHead = (await git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).out.trim().replace(/^origin\//, '');
  const remoteBranches = (await git(dir, ['branch', '-r', '--format=%(refname:short)'])).out.split('\n').map(s => s.trim()).filter(s => s && s !== 'origin/HEAD' && s !== 'origin');
  let note = null;
  if (!remoteBranches.length) {
    r = await gitNet(dir, ['push', '-u', 'origin', branch], { timeout: 600000 });
    note = r.ok ? 'The repo was empty, so your project was pushed to it.' : 'Connected, but the first push failed: ' + friendlyGitError(r.err);
  } else {
    const target = remoteBranches.includes(`origin/${branch}`) ? branch : (remoteHead || remoteBranches[0].replace(/^origin\//, ''));
    const related = (await git(dir, ['merge-base', 'HEAD', `origin/${target}`])).ok;
    if (related) {
      await git(dir, ['branch', `--set-upstream-to=origin/${target}`]);
      note = `Connected and tracking ${target}. Sync to bring both sides together.`;
    } else {
      note = 'Connected, but this folder and the repo have different histories, so nothing was merged. Pick which one to keep before syncing.';
    }
  }
  await rescanOne(name);
  return { ok: true, note };
}
async function disconnectRemote(name) {
  const r = await git(repoDir(name), ['remote', 'remove', 'origin']);
  await rescanOne(name);
  return r.ok ? { ok: true } : { ok: false, error: r.err.trim() };
}
let ghRepoCache = null;
async function ghRepos(force) {
  if (ghRepoCache && !force && Date.now() - ghRepoCache.at < 60000) return ghRepoCache.list;
  const r = await run(findGh(), ['repo', 'list', '--limit', '300', '--json', 'name,nameWithOwner,url,isPrivate,description,updatedAt,isArchived,isFork'], { timeout: 60000 });
  if (!r.ok) throw new Error(/auth|login/i.test(r.err) ? 'Log in to GitHub first (Settings → Setup)' : r.err.trim().split('\n').pop());
  const local = new Set([...projects.values()].map(p => (p.remote || '').toLowerCase().replace(/\.git$/, '').replace(/\/$/, '')));
  const list = JSON.parse(r.out).map(x => ({ ...x, local: local.has(x.url.toLowerCase()) }));
  ghRepoCache = { at: Date.now(), list };
  return list;
}
async function ghClone(nameWithOwner, folderName, t) {
  const folder = String(folderName || nameWithOwner.split('/').pop()).replace(/[<>:"/\\|?*]+/g, '').trim();
  const dir = path.join(PROJECTS_DIR, folder);
  if (fs.existsSync(dir)) return { ok: false, error: `A folder called "${folder}" already exists` };
  // Don't leave a half-downloaded folder behind: it would block the next try.
  const cleanUp = async () => { try { if (fs.existsSync(dir)) await fsp.rm(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* leave it */ } };
  const r = await gitNet(null, ['clone', '--progress', `https://github.com/${nameWithOwner}.git`, dir], { timeout: 1800000, onProgress: t && onGitProgress(t), beforeRetry: cleanUp }, t);
  if (!r.ok) { await cleanUp(); return { ok: false, error: friendlyGitError(r.err) }; }
  appendLog(`[clone] cloned new repo ${folder}`);
  ghRepoCache = null;
  projects.set(folder, await scanRepo({ name: folder, dir, gitType: 'repo' }));
  send('project:update', projects.get(folder));
  await refreshRojoProjects();
  return { ok: true, name: folder, done: `Downloaded ${folder} from GitHub` };
}
async function setVisibility(name, vis) {
  const p = projects.get(name);
  const m = p && p.github && p.github.match(/github\.com\/([^/]+\/[^/]+)/);
  if (!m) return { ok: false, error: 'Not connected to a GitHub repo' };
  const r = await run(findGh(), ['repo', 'edit', m[1], '--visibility', vis === 'public' ? 'public' : 'private', '--accept-visibility-change-consequences'], { timeout: 60000 });
  return r.ok ? { ok: true } : { ok: false, error: r.err.trim().split('\n').pop() };
}
async function repoInfo(name) {
  const p = projects.get(name);
  const m = p && p.github && p.github.match(/github\.com\/([^/]+\/[^/]+)/);
  if (!m) return null;
  const r = await run(findGh(), ['repo', 'view', m[1], '--json', 'visibility,defaultBranchRef,description,stargazerCount,url'], { timeout: 30000 });
  if (!r.ok) return { error: r.err.trim().split('\n').pop() };
  const j = JSON.parse(r.out);
  return { visibility: j.visibility, defaultBranch: j.defaultBranchRef && j.defaultBranchRef.name, description: j.description, url: j.url, stars: j.stargazerCount };
}
async function branches(name) {
  const dir = repoDir(name);
  const r = await git(dir, ['branch', '-a', '--format=%(refname:short)%09%(HEAD)%09%(committerdate:iso-strict)']);
  const out = [];
  for (const line of r.out.split('\n').filter(Boolean)) {
    const [ref, head, date] = line.split('\t');
    if (ref === 'origin/HEAD' || ref === 'origin') continue;
    out.push({ name: ref, current: head === '*', remote: ref.startsWith('origin/'), time: Date.parse(date) || 0 });
  }
  return out;
}
async function switchBranch(name, branch, create) {
  const dir = repoDir(name);
  branch = String(branch || '').trim();
  if (!branch || /[\s~^:?*[\\]/.test(branch)) return { ok: false, error: 'That branch name is not allowed' };
  let r;
  if (create) r = await git(dir, ['switch', '-c', branch]);
  else if (branch.startsWith('origin/')) r = await git(dir, ['switch', '--track', branch]);
  else r = await git(dir, ['switch', branch]);
  if (!r.ok) return { ok: false, error: /would be overwritten|local changes/.test(r.err) ? 'You have uncommitted changes that clash with that branch. Commit first, then switch.' : r.err.trim().split('\n').pop() };
  await rescanOne(name);
  await refreshRojoProjects();
  return { ok: true };
}
async function deleteProject(name) {
  const p = projects.get(name);
  if (!p) return { ok: false, error: 'Unknown project' };
  for (const s of serves.values()) if (s.key.split('/')[0] === name && (s.proc || s.timer)) stopServe(s.key);
  await new Promise(r => setTimeout(r, 600));
  await shell.trashItem(p.dir);
  projects.delete(name);
  delete settings.placeLinks[name];
  saveSettings();
  send('projects:all', [...projects.values()]);
  await refreshRojoProjects();
  return { ok: true };
}

// ================================================================ custom project icons
const CUSTOM_ICONS_DIR = path.join(app.getPath('userData'), 'custom-icons');
const iconFile = name => path.join(CUSTOM_ICONS_DIR, safeRepoName(name).toLowerCase() + '.png');
function customIcons() {
  const out = {};
  for (const name of projects.keys()) {
    const f = iconFile(name);
    if (fs.existsSync(f)) out[name] = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  }
  return out;
}
async function setCustomIcon(name, fromGame) {
  let img;
  if (fromGame) return { ok: false, error: 'Unknown option' };
  const r = await dialog.showOpenDialog(win, { title: `Choose an icon for ${name}`, filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'ico'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
  img = nativeImage.createFromPath(r.filePaths[0]);
  if (img.isEmpty()) return { ok: false, error: 'That image could not be read' };
  const { width, height } = img.getSize();
  const side = Math.min(width, height);
  img = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side }).resize({ width: 256, height: 256, quality: 'best' });
  fs.mkdirSync(CUSTOM_ICONS_DIR, { recursive: true });
  fs.writeFileSync(iconFile(name), img.toPNG());
  send('icons:custom', customIcons());
  return { ok: true };
}
function clearCustomIcon(name) {
  try { fs.unlinkSync(iconFile(name)); } catch { /* none */ }
  send('icons:custom', customIcons());
  return { ok: true };
}

// ================================================================ search
const WALK_SKIP = new Set(['.git', 'node_modules', 'Packages', 'ServerPackages', 'DevPackages']);
async function walkFiles(root, cap = 20000) {
  const out = [];
  async function walk(dir) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (out.length >= cap) return;
      if (e.isDirectory()) { if (!WALK_SKIP.has(e.name)) await walk(path.join(dir, e.name)); }
      else out.push(path.relative(root, path.join(dir, e.name)).replace(/\\/g, '/'));
    }
  }
  await walk(root);
  return out;
}
async function listAllFiles(name) {
  const p = projects.get(name);
  if (!p) return [];
  if (p.gitType === 'repo') {
    const r = await git(p.dir, ['ls-files', '-co', '--exclude-standard', '-z']);
    if (r.ok) return r.out.split('\0').filter(Boolean).slice(0, 50000);
  }
  return walkFiles(p.dir);
}
async function searchText(name, query, opts = {}) {
  const p = projects.get(name);
  if (!p || !query) return { results: [] };
  const results = [];
  if (p.gitType === 'repo') {
    const args = ['grep', '-n', '-I', '--untracked', '--no-color', '--full-name', '-e', query];
    if (!opts.regex) args.splice(1, 0, '-F');
    if (!opts.caseSensitive) args.splice(1, 0, '-i');
    const r = await git(p.dir, args, { timeout: 30000 });
    for (const line of r.out.split('\n')) {
      const m = line.match(/^(.+?):(\d+):(.*)$/);
      if (m) results.push({ path: m[1], line: +m[2], text: m[3].slice(0, 300) });
      if (results.length >= 800) break;
    }
    return { results, truncated: results.length >= 800 };
  }
  const files = await walkFiles(p.dir, 8000);
  let re;
  try { re = new RegExp(opts.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.caseSensitive ? '' : 'i'); } catch { return { results: [], error: 'Bad pattern' }; }
  for (const f of files) {
    if (results.length >= 800) break;
    try {
      const full = path.join(p.dir, f);
      const st = await fsp.stat(full);
      if (st.size > 1024 * 1024) continue;
      const buf = await fsp.readFile(full);
      if (buf.subarray(0, 4000).includes(0)) continue;
      buf.toString('utf8').split('\n').forEach((t, i) => { if (results.length < 800 && re.test(t)) results.push({ path: f, line: i + 1, text: t.slice(0, 300) }); });
    } catch { /* unreadable */ }
  }
  return { results, truncated: results.length >= 800 };
}

// ================================================================ Rojo
let rojoProjects = new Map();
const serves = new Map();
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const resolveRojo = dir => rokitTool('rojo-rbx', 'rojo', 'rojo.exe', pinnedTool(dir, 'rojo-rbx/rojo'));

async function refreshRojoProjects() {
  let dirs = [];
  try { dirs = await listProjectDirs(); } catch { return; }
  const next = new Map();
  for (const d of dirs) {
    if (d.gitType === 'worktree') continue;
    let files = [];
    try { files = (await fsp.readdir(d.dir)).filter(f => /\.project\.json$/i.test(f)); } catch { continue; }
    files.sort((a, b) => (a === 'default.project.json' ? -1 : b === 'default.project.json' ? 1 : a.localeCompare(b)));
    for (const f of files) { const r = await readRojoProject(d.name, d.dir, f); if (r) next.set(r.key, r); }
  }
  rojoProjects = next;
  send('rojo:projects', rojoList());
}
async function readRojoProject(name, dir, f) {
  const filePath = path.join(dir, f);
  let port = 34872, explicit = false, parseError = null, ids = {};
  try {
    const txt = (await fsp.readFile(filePath, 'utf8')).replace(/^\uFEFF/, '');
    const m = txt.match(/"servePort"\s*:\s*(\d+)/);
    if (m) { port = +m[1]; explicit = true; }
    try { const j = JSON.parse(txt); ids = { servePlaceIds: j.servePlaceIds, placeId: j.placeId, gameId: j.gameId, name: j.name }; } catch { parseError = 'Project file is not valid JSON'; }
  } catch (e) { if (e.code === 'ENOENT') return null; parseError = e.message; }
  const r = resolveRojo(dir);
  return { key: `${name}/${f}`, name, dir, file: f, filePath, port, explicit, parseError, ids, rojo: { version: r.version || null, note: r.note || null, missing: !r.exe } };
}
// Re-read one project file right before serving it, so a fix or port change made a moment ago (in the editor,
// by a pull, by hand) is used now instead of after the next scan.
async function reloadRojoProject(key) {
  const p = rojoProjects.get(key);
  if (!p) return;
  const fresh = await readRojoProject(p.name, p.dir, p.file);
  if (JSON.stringify(fresh) === JSON.stringify(rojoProjects.get(key) || null)) return;
  if (fresh) rojoProjects.set(key, fresh); else rojoProjects.delete(key);
  send('rojo:projects', rojoList());
}
function getServe(key) {
  let s = serves.get(key);
  if (!s) { s = { key, status: 'stopped', proc: null, logs: [], restarts: 0, backoff: 0, timer: null, wantRunning: false, lastError: null, retryAt: null, startedAt: null, port: null, failNotified: false, runningSince: null }; serves.set(key, s); }
  return s;
}
const servePublic = s => ({ status: s.status, port: s.port, temp: !!s.portOverride, startedAt: s.startedAt, restarts: s.restarts, lastError: s.lastError, retryAt: s.retryAt, version: s.version || null, running: !!s.proc });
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
    const srv = netMod.createServer();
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
function endServeRecord(s) {
  if (!s.runningSince) return;
  settings.serveHistory.push({ key: s.key, port: s.port, from: s.runningSince, to: Date.now() });
  if (settings.serveHistory.length > 400) settings.serveHistory.splice(0, settings.serveHistory.length - 400);
  s.runningSince = null;
  saveSettings();
}
// portOverride: serve on a different port than the project file says (used for a new unpublished place's
// first session, so the Rojo plugin finds it on its default port). Auto-restarts keep the override.
async function startServe(key, auto = false, portOverride = undefined) {
  const s = getServe(key);
  if (s.proc) return { ok: true };
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  await reloadRojoProject(key);
  const proj = rojoProjects.get(key);
  if (!proj) return { ok: false, error: 'Project not found' };
  if (s.proc) return { ok: true };
  if (!auto) { s.backoff = 0; s.restarts = 0; s.failNotified = false; }
  s.wantRunning = true;
  s.pausedByToggle = false;
  setServing(key, true);
  // Retryable: the file is often only broken for a moment (mid-edit, mid-pull), and it serves again once it's fixed.
  if (proj.parseError) return failStart(s, `${proj.file}: ${proj.parseError}`, true);
  if (portOverride !== undefined) s.portOverride = portOverride;
  else if (!auto) s.portOverride = null;
  const port = s.portOverride || proj.port;
  const other = [...serves.values()].find(o => o !== s && o.proc && o.port === port);
  if (other) return failStart(s, `Port ${port} is already used by ${projLabel(other.key)}. Change one of the ports (it starts by itself once the port is free).`, true);
  if (!(await portFree(port))) {
    const why = await freePortFromLeftoverRojo(s, port);
    if (why) return failStart(s, why, true);
  }
  let r = resolveRojo(proj.dir);
  // The project pins a Rojo version that isn't installed yet: install it (once) instead of quietly using another one.
  if (r.note && !s.triedPinInstall && fs.existsSync(ROKIT_EXE)) {
    s.triedPinInstall = true;
    pushLog(s, `This project wants Rojo ${r.pinned}; installing it with Rokit…`);
    const ins = await run(ROKIT_EXE, ['install'], { cwd: proj.dir, timeout: 180000 });
    if (!ins.ok) pushLog(s, `Could not install Rojo ${r.pinned}: ${(ins.err || ins.out).replace(ANSI, '').trim().split('\n').pop()}`);
    r = resolveRojo(proj.dir);
    proj.rojo = { version: r.version || null, note: r.note || null, missing: !r.exe };
    send('rojo:projects', rojoList());
    if (s.proc) return { ok: true };
  }
  if (!r.exe) return failStart(s, 'Rojo is not installed in Rokit (run: rokit add rojo-rbx/rojo)', false);
  if (s.proc) return { ok: true };
  if (packagesNeedInstall(proj.dir)) {
    s.status = 'starting'; emitServe(key);
    await ensurePackages(proj.dir, line => pushLog(s, line));
    if (s.proc) return { ok: true };
    if (!s.wantRunning) { s.status = 'stopped'; emitServe(key); return { ok: true }; }
  }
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
      if (/listening/i.test(line) && s.status === 'starting') {
        s.status = 'running'; s.runningSince = Date.now(); s.backoff = 0; s.failNotified = false; emitServe(key);
        // Keep the Rojo plugin's memory of this game's port in step with where it's actually serving.
        const link = settings.placeLinks[proj.name];
        const main = [...rojoProjects.values()].find(x => x.name === proj.name && x.file === 'default.project.json') || proj;
        if (link && main.key === key && settings.autoConnectStudio) writePriorEndpoint(link.placeId, port, (proj.ids && proj.ids.name) || proj.name);
      }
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
// Something already listens on our port. A rojo.exe whose parent is gone was left behind when Project Hub
// crashed or was ended from Task Manager: stop it so this serve can start. Anything else is named in the error.
async function freePortFromLeftoverRojo(s, port) {
  const ps = `$c = Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"; $par = $null
  if ($p) { $par = Get-Process -Id $p.ParentProcessId -ErrorAction SilentlyContinue }
  "$($c.OwningProcess)|$($p.Name)|$(if ($par) { $par.ProcessName } else { '' })|$($p.ParentProcessId)" }`;
  const res = await psRun(ps, 15000);
  const [pidS, name = '', parent = '', parentPid = ''] = (res.out || '').trim().split('|');
  const pid = Number(pidS);
  if (!pid) return `Port ${port} is in use by another program`;
  const ours = Number(parentPid) === process.pid || [...serves.values()].some(o => o.proc && o.proc.pid === pid);
  if (ours) return `Port ${port} is still held by a Rojo this app is stopping`;
  if (/^rojo(\.exe)?$/i.test(name) && !ours && (!parent || /^(project hub|electron)$/i.test(parent))) {
    pushLog(s, `Stopping a leftover Rojo (pid ${pid}) that was still holding port ${port}`);
    try { process.kill(pid); } catch { /* already gone */ }
    for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 150)); if (await portFree(port)) return null; }
    return `Port ${port} is still held by an old Rojo (pid ${pid})`;
  }
  if (/^rojo(\.exe)?$/i.test(name)) return `Port ${port} is in use by another Rojo you started${parent ? ` (from ${parent})` : ''}. Stop it, or change this project's port.`;
  return `Port ${port} is in use by ${name || 'another program'}${name ? ` (pid ${pid})` : ''}`;
}
function onServeExit(key, child, code) {
  if (child._done) return;
  child._done = true;
  const s = getServe(key);
  if (s.proc !== child) return;
  s.proc = null;
  endServeRecord(s);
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
    const max = Math.max(2, Number(settings.restartMaxDelay) || 60);
    s.backoff = Math.min(max, s.backoff ? s.backoff * 2 : 2);
    s.status = 'restarting';
    s.retryAt = Date.now() + s.backoff * 1000;
    s.restarts++;
    s.timer = setTimeout(() => { s.timer = null; if (s.wantRunning && !s.proc) startServe(s.key, true); }, s.backoff * 1000);
    if (wasRunning || (s.restarts === 3 && !s.failNotified)) {
      s.failNotified = true;
      notify('rojo', `Rojo ${wasRunning ? 'crashed' : 'keeps failing'}: ${projLabel(s.key)}`, `${reason}\nRetrying in ${s.backoff}s.`);
    }
  } else {
    s.status = 'error'; s.retryAt = null; s.wantRunning = false;
    setServing(s.key, false);
    if (wasRunning) notify('rojo', `Rojo stopped: ${projLabel(s.key)}`, reason);
  }
  emitServe(s.key);
  return { ok: false, error: reason };
}
function stopServe(key) {
  const s = getServe(key);
  s.wantRunning = false; s.restartNow = false; s.pausedByToggle = false;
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
  JSON.parse(txt);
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
  settings.portsChangedAt = Date.now(); saveSettings();
  if (getServe(key).proc) restartServe(key);
  send('rojo:projects', rojoList());
  return { ok: true };
}
async function fixClashes() {
  const list = [...rojoProjects.values()];
  const byPort = new Map();
  for (const p of list) { if (!byPort.has(p.port)) byPort.set(p.port, []); byPort.get(p.port).push(p); }
  const used = new Set(list.map(p => p.port));
  const changes = [];
  let next = Number(settings.rojoBasePort) || 34872;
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
// Turns a Rojo project into a place file at `out`, installing its Wally packages first if needed.
async function buildPlaceFile(dir, file, out) {
  const r = resolveRojo(dir);
  if (!r.exe) return { ok: false, error: 'Rojo is not installed in Rokit' };
  const pk = await ensurePackages(dir);
  const res = await run(r.exe, ['build', file, '-o', out], { cwd: dir, timeout: 300000 });
  if (res.ok) return { ok: true };
  const why = (res.err || res.out).replace(ANSI, '').trim().split('\n').slice(-2).map(l => l.trim()).join(' ');
  return { ok: false, error: pk.ok ? why : `${pk.error}. ${why}` };
}
async function buildPlace(key) {
  const proj = rojoProjects.get(key);
  if (!proj) return { ok: false, error: 'Project not found' };
  const outDir = path.join(app.getPath('userData'), 'builds');
  await fsp.mkdir(outDir, { recursive: true });
  const out = path.join(outDir, `${proj.name.replace(/[^\w.-]+/g, '_')}-${proj.file.replace(/\.project\.json$/i, '')}.rbxl`);
  const res = await buildPlaceFile(proj.dir, proj.file, out);
  if (!res.ok) return res;
  const err = await shell.openPath(out);
  return { ok: !err, error: err || null, path: out };
}
// Wally packages aren't in git, so a fresh clone, a failed first install or a newly added dependency leaves
// Packages/ missing or stale and Rojo fails on its $paths. Install them before serving or building when:
// wally.toml exists and Packages/ (or ServerPackages/ with server deps) is missing, or wally.toml/wally.lock
// changed since the last install. One install per folder at a time.
const packageInstalls = new Map();
function packagesNeedInstall(dir) {
  let toml;
  try { toml = fs.readFileSync(path.join(dir, 'wally.toml'), 'utf8'); } catch { return null; }
  const mtime = f => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } };
  const want = [];
  if (/^\[dependencies\][^[]*^\s*\w/m.test(toml) || /^\[shared-dependencies\][^[]*^\s*\w/m.test(toml)) want.push('Packages');
  if (/^\[server-dependencies\][^[]*^\s*\w/m.test(toml)) want.push('ServerPackages');
  if (/^\[dev-dependencies\][^[]*^\s*\w/m.test(toml)) want.push('DevPackages');
  if (!want.length) return null;
  const missing = want.filter(d => !mtime(d));
  if (missing.length) return `${missing.join(' and ')} missing`;
  const installed = Math.min(...want.map(mtime));
  if (Math.max(mtime('wally.toml'), mtime('wally.lock')) > installed + 2000) return 'wally.toml changed';
  return null;
}
async function ensurePackages(dir, log = () => {}) {
  const why = packagesNeedInstall(dir);
  if (!why) return { ok: true, skipped: true };
  const k = dir.toLowerCase();
  if (packageInstalls.has(k)) return packageInstalls.get(k);
  const job = (async () => {
    let w = rokitTool('upliftgames', 'wally', 'wally.exe', pinnedTool(dir, 'UpliftGames/wally'));
    if ((!w.exe || w.note) && fs.existsSync(ROKIT_EXE) && /wally/i.test(['rokit.toml', 'aftman.toml'].map(f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } }).join(''))) {
      log('Installing Wally with Rokit…');
      await run(ROKIT_EXE, ['install'], { cwd: dir, timeout: 180000 });
      w = rokitTool('upliftgames', 'wally', 'wally.exe', pinnedTool(dir, 'UpliftGames/wally'));
    }
    if (!w.exe) { log('Wally packages are needed but Wally is not installed (run: rokit add UpliftGames/wally)'); return { ok: false, error: 'Wally is not installed in Rokit' }; }
    log(`Installing Wally packages (${why})…`);
    const r = await run(w.exe, ['install'], { cwd: dir, timeout: 600000 });
    const out = (r.out + '\n' + r.err).replace(ANSI, '').trim();
    if (r.ok) {
      // Touch the folders so a lock file wally didn't change doesn't count as stale next time.
      const now = new Date();
      for (const d of ['Packages', 'ServerPackages', 'DevPackages']) { try { fs.utimesSync(path.join(dir, d), now, now); } catch { /* not used */ } }
      log('Wally packages installed');
      appendLog(`[${path.basename(dir)}] wally install (${why})`);
      return { ok: true, output: out };
    }
    const error = out.split('\n').slice(-3).join(' ') || 'Wally failed';
    log(`Wally install failed: ${error}`);
    return { ok: false, error };
  })();
  packageInstalls.set(k, job);
  try { return await job; } finally { packageInstalls.delete(k); }
}
async function wallyInstall(name) {
  const dir = repoDir(name);
  const w = rokitTool('upliftgames', 'wally', 'wally.exe', pinnedTool(dir, 'UpliftGames/wally'));
  if (!w.exe) return { ok: false, error: 'Wally is not installed in Rokit' };
  const r = await run(w.exe, ['install'], { cwd: dir, timeout: 600000 });
  const out = (r.out + '\n' + r.err).replace(ANSI, '').trim();
  rescanOne(name);
  return r.ok ? { ok: true, output: out } : { ok: false, error: out.split('\n').slice(-3).join(' ') || 'Wally failed' };
}

// ================================================================ Studio places: detect, icons, open
const ICONS_FILE = path.join(app.getPath('userData'), 'icons.json');
let icons = {};
try { icons = JSON.parse(fs.readFileSync(ICONS_FILE, 'utf8')); } catch { /* none yet */ }
const saveIcons = () => fs.writeFile(ICONS_FILE, JSON.stringify(icons), () => {});
const logCache = new Map(); // file -> { mtime, placeId, universeId, hits: Map(port -> lastTime) }

async function fetchJson(url) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'ProjectHub/1.0', Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function parseStudioLog(file) {
  const st = await fsp.stat(file);
  const c = logCache.get(file);
  if (c && c.mtime === st.mtimeMs) return c;
  const text = await fsp.readFile(file, 'utf8');
  let placeId = 0, universeId = 0, m;
  const pr = /placeid: (\d+)/gi; while ((m = pr.exec(text))) if (m[1] !== '0') placeId = m[1];
  const ur = /universeid: (\d+)/gi; while ((m = ur.exec(text))) if (m[1] !== '0') universeId = m[1];
  const first = (text.match(/placeid: (\d+)/i) || [])[1] || null;
  const hits = new Map();
  const hr = /^(\d{4}-\d\d-\d\dT[\d:.]+Z).*?(?:localhost|127\.0\.0\.1):(\d{2,5})\/api\//gm;
  while ((m = hr.exec(text))) { const t = Date.parse(m[1]); const port = +m[2]; if (!hits.has(port) || hits.get(port) < t) hits.set(port, t); }
  const fm = path.basename(file).match(/_(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z_Studio_/);
  const started = fm ? Date.parse(`${fm[1]}-${fm[2]}-${fm[3]}T${fm[4]}:${fm[5]}:${fm[6]}Z`) : st.birthtimeMs;
  const res = { mtime: st.mtimeMs, placeId, universeId, hits, firstPlaceId: first, started };
  logCache.set(file, res);
  return res;
}
function linkProject(name, data) {
  const links = settings.placeLinks;
  const cur = links[name];
  if (cur && cur.manual) return false;
  if (settings.placeUnlinked[name] === String(data.placeId)) return false;
  if (cur && cur.at >= data.at) return false;
  if (cur && String(cur.placeId) === String(data.placeId)) { links[name] = { ...cur, at: data.at, source: data.source, universeId: data.universeId || cur.universeId }; return true; }
  links[name] = { placeId: String(data.placeId), universeId: data.universeId ? String(data.universeId) : null, at: data.at, source: data.source };
  return true;
}
// ---- Links shared between your PCs. Each PC writes the links it made itself to its own file in the project's repo
// (.projecthub/place-<pc>.json), and AutoSync carries it to the others. One file per PC, so two PCs never edit the
// same file and can't cause a pull conflict. A hand-made link beats a detected one; otherwise the newest wins.
const SHARED_DIR = '.projecthub';
function readSharedLinks(dir) {
  const out = [];
  let files; try { files = fs.readdirSync(path.join(dir, SHARED_DIR)); } catch { return out; }
  for (const f of files) {
    const pc = (f.match(/^place-([0-9a-f]+)\.json$/) || [])[1];
    if (!pc) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, SHARED_DIR, f), 'utf8'));
      if (!/^\d{5,}$/.test(String(j.placeId))) continue;
      out.push({ pc, placeId: String(j.placeId), universeId: /^\d+$/.test(String(j.universeId)) ? String(j.universeId) : null, at: Number(j.at) || 0, manual: j.manual === true, unlinked: j.unlinked === true });
    } catch { /* half-written or broken: ignore */ }
  }
  return out;
}
function writeSharedLink(p, rec) {
  if (p.gitType !== 'repo' || !p.remote || p.excluded) return; // nothing would carry it to another PC
  if (!settings.pcId) { settings.pcId = crypto.randomBytes(4).toString('hex'); saveSettings(); }
  try {
    fs.mkdirSync(path.join(p.dir, SHARED_DIR), { recursive: true });
    fs.writeFileSync(path.join(p.dir, SHARED_DIR, `place-${settings.pcId}.json`), JSON.stringify(rec, null, 2) + '\n');
  } catch (e) { console.error('writeSharedLink', p.name, e.message); }
}
// Takes in links made on other PCs and shares the ones made here. Returns true when a link here changed.
function syncSharedLinks(only) {
  let changed = false;
  for (const p of projects.values()) {
    if (only && p.name !== only) continue;
    const name = p.name;
    const all = readSharedLinks(p.dir);
    const others = all.filter(r => r.pc !== settings.pcId);
    // An unlink cancels every older link of the project, on every PC.
    const unlinkOf = l => all.find(r => r.unlinked && r.at > l.at);
    const best = others.filter(r => !r.unlinked && !unlinkOf(r)).sort((a, b) => (b.manual - a.manual) || (b.at - a.at))[0];
    let cur = settings.placeLinks[name];
    const gone = cur && unlinkOf(cur);
    if (gone) {
      delete settings.placeLinks[name];
      settings.placeUnlinked[name] = String(cur.placeId); settings.placeUnlinkedAt[name] = gone.at;
      cur = null; changed = true;
    }
    if (best && (!cur || cur.placeId !== best.placeId)) {
      const blocked = settings.placeUnlinked[name] === best.placeId && !(best.manual && best.at > (settings.placeUnlinkedAt[name] || Infinity));
      const wins = !cur || (best.manual !== !!cur.manual ? best.manual : best.at > cur.at);
      if (!blocked && wins) {
        delete settings.placeUnlinked[name]; delete settings.placeUnlinkedAt[name];
        cur = settings.placeLinks[name] = { placeId: best.placeId, universeId: best.universeId, at: best.at, source: 'your other PC', shared: true, ...(best.manual ? { manual: true } : {}) };
        // What this PC said before is out of date now; left behind, it could come back later.
        if (settings.pcId) try { fs.rmSync(path.join(p.dir, SHARED_DIR, `place-${settings.pcId}.json`), { force: true }); } catch { /* locked */ }
        changed = true;
      }
    }
    if (!cur || cur.shared) continue;
    // Rewritten only when it says something new (not each time the place is opened), so it doesn't make endless commits.
    const mine = all.find(r => r.pc === settings.pcId);
    const disputed = mine && others.some(r => r.at >= mine.at && (r.unlinked || r.placeId !== cur.placeId));
    if (!mine || mine.unlinked || mine.placeId !== cur.placeId || mine.manual !== !!cur.manual || (disputed && mine.at < cur.at)) {
      writeSharedLink(p, { placeId: cur.placeId, universeId: cur.universeId || null, at: cur.at, ...(cur.manual ? { manual: true } : {}) });
    }
  }
  if (changed) saveSettings();
  return changed;
}
// ---- Rojo Studio plugin settings: which place last connected to which Rojo project/port
function studioSettingsFiles() {
  let dirs = [];
  try { dirs = fs.readdirSync(ROBLOX_DIR).filter(d => /^\d+$/.test(d)); } catch { return []; }
  return dirs.map(d => path.join(ROBLOX_DIR, d, 'InstalledPlugins', '0', 'settings.json')).filter(f => fs.existsSync(f));
}
function readPriorEndpoints() {
  const out = [];
  for (const f of studioSettingsFiles()) {
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      for (const [placeId, ep] of Object.entries(j.Rojo_priorEndpoints || {})) {
        if (!/^\d+$/.test(placeId) || placeId === '0') continue;
        out.push({ placeId, port: Number(ep.port) || 34872, host: ep.host || 'localhost', projectName: ep.projectName, time: (Number(ep.timestamp) || 0) * 1000 });
      }
    } catch { /* Studio mid-write */ }
  }
  return out;
}
// Tell the Rojo plugin "this place connects to this port" and turn on its auto-reconnect,
// so opening the place in Studio connects Rojo by itself.
function writePriorEndpoints(entries, autoReconnect = true) {
  let wrote = 0;
  for (const f of studioSettingsFiles()) {
    try {
      const raw = fs.readFileSync(f, 'utf8');
      const j = JSON.parse(raw);
      const bak = f + '.projecthub-backup';
      if (!fs.existsSync(bak)) fs.writeFileSync(bak, raw);
      j.Rojo_priorEndpoints = j.Rojo_priorEndpoints || {};
      let changed = j.Rojo_autoReconnect !== autoReconnect;
      for (const e of entries) {
        const cur = j.Rojo_priorEndpoints[String(e.placeId)];
        if (cur && cur.port === String(e.port) && (cur.host || 'localhost') === 'localhost' && cur.projectName === (e.projectName || '')) continue;
        j.Rojo_priorEndpoints[String(e.placeId)] = { host: 'localhost', port: String(e.port), projectName: e.projectName || '', timestamp: Math.floor(Date.now() / 1000) };
        changed = true;
      }
      j.Rojo_autoReconnect = autoReconnect;
      if (changed) fs.writeFileSync(f, JSON.stringify(j));
      wrote++;
    } catch (e) { console.error('priorEndpoints', f, e.message); }
  }
  return wrote;
}
function publishLinks() { try { syncAllPriorEndpoints(); } catch (e) { console.error(e); } send('places:update', publicLinks()); }
const writePriorEndpoint = (placeId, port, projectName) => writePriorEndpoints([{ placeId, port, projectName }]);
// "Auto-connect Rojo when I open a place": make Rojo's memory say the right port for every linked game,
// so opening it from anywhere (website, Studio start page) connects. Off = turn Rojo's auto-reconnect off.
function syncAllPriorEndpoints() {
  if (!settings.autoConnectStudio) { writePriorEndpoints([], false); return; }
  const entries = [];
  for (const [name, l] of Object.entries(settings.placeLinks)) {
    const r = [...rojoProjects.values()].find(x => x.name === name && x.file === 'default.project.json') || [...rojoProjects.values()].find(x => x.name === name);
    if (!r) continue;
    const live = getServe(r.key);
    entries.push({ placeId: l.placeId, port: live.proc ? live.port : r.port, projectName: (r.ids && r.ids.name) || name });
  }
  writePriorEndpoints(entries, true);
}
// ---- Project Hub's build of the Rojo Studio plugin: the official Rojo 7.7.1 plugin plus one addition
// (resources/rojo-plugin/autoreconnect-7.7.1.patch): when the Rojo server goes away (crash, restart) Studio
// reconnects by itself as soon as the same project is serving again, and a game opened before its Rojo is ready
// connects once it is. Uses Rojo's own "Auto Reconnect" setting. Off = put the official plugin back.
const ROJO_PLUGIN = path.join(ROBLOX_DIR, 'Plugins', 'RojoManagedPlugin.rbxm');
const ROJO_PLUGIN_BACKUP = ROJO_PLUGIN + '.projecthub-original';
const OUR_PLUGIN = path.join(RES_DIR, 'rojo-plugin', 'RojoManagedPlugin.rbxm');
const OUR_PLUGIN_SERIES = '7.7.'; // same protocol as every Rojo 7.7.x server
const fileHash = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch { return null; } };
let ourPluginHash;
function rojoPluginState() {
  if (ourPluginHash === undefined) ourPluginHash = fileHash(OUR_PLUGIN);
  const cur = fileHash(ROJO_PLUGIN);
  const rojo = rokitTool('rojo-rbx', 'rojo', 'rojo.exe', null);
  return { installed: !!cur, ours: !!cur && cur === ourPluginHash, fits: !!(rojo.version && rojo.version.startsWith(OUR_PLUGIN_SERIES)), rojo };
}
async function studioRunning() {
  const r = await run('tasklist', ['/FI', 'IMAGENAME eq RobloxStudioBeta.exe', '/NH'], { timeout: 10000 });
  return /RobloxStudioBeta/i.test(r.out || '');
}
let pluginBusy = false;
async function ensureRojoPlugin() {
  if (pluginBusy) return;
  pluginBusy = true;
  try {
    const st = rojoPluginState();
    if (!ourPluginHash || !st.installed) return;
    if (settings.rojoReconnect && st.fits && !st.ours) {
      fs.copyFileSync(ROJO_PLUGIN, ROJO_PLUGIN_BACKUP);
      fs.copyFileSync(OUR_PLUGIN, ROJO_PLUGIN);
      appendLog('[Project Hub] installed the auto-reconnecting Rojo plugin (the original is kept as RojoManagedPlugin.rbxm.projecthub-original)');
      if (await studioRunning()) notify('rojo', 'Restart Studio once to finish setting up Rojo reconnect', 'After that, Studio reconnects to Rojo by itself whenever Rojo restarts.');
    } else if (st.ours && (!settings.rojoReconnect || !st.fits)) {
      // Turned off, or Rojo moved past 7.7: give back the official plugin for the installed Rojo.
      if (st.fits && fs.existsSync(ROJO_PLUGIN_BACKUP)) fs.copyFileSync(ROJO_PLUGIN_BACKUP, ROJO_PLUGIN);
      else if (st.rojo.exe) await run(st.rojo.exe, ['plugin', 'install'], { timeout: 60000 });
      appendLog('[Project Hub] put back the official Rojo plugin');
    }
  } catch (e) { console.error('ensureRojoPlugin', e); }
  finally { pluginBusy = false; }
}
const servedAt = (key, port, t) => settings.serveHistory.some(h => h.key === key && h.port === port && h.from - 60000 <= t && t <= h.to + 60000)
  || [...serves.values()].some(s => s.key === key && s.proc && s.port === port && s.runningSince && s.runningSince - 60000 <= t);
function fileMtime(f) { try { return fs.statSync(f).mtimeMs; } catch { return Infinity; } }

async function detectPlaces() {
  let changed = false;
  // 0. The Rojo plugin's own record: place X last connected to project "name" on port P. Trusted when exactly one
  //    project has that name+port and it was either serving then (we saw it) or its project file hasn't changed since.
  for (const ep of readPriorEndpoints()) {
    const cands = [...rojoProjects.values()].filter(r => (r.ids && r.ids.name) === ep.projectName && r.port === ep.port);
    if (cands.length !== 1) continue;
    const c = cands[0];
    if (servedAt(c.key, ep.port, ep.time) || fileMtime(c.filePath) < ep.time) changed = linkProject(c.name, { placeId: ep.placeId, at: ep.time, source: 'Rojo plugin' }) || changed;
  }
  // 1. IDs written in the Rojo project file are certain.
  for (const p of rojoProjects.values()) {
    const ids = p.ids || {};
    const pid = Array.isArray(ids.servePlaceIds) && ids.servePlaceIds.length === 1 ? ids.servePlaceIds[0] : ids.placeId;
    if (pid) { let at = 0; try { at = fs.statSync(p.filePath).mtimeMs; } catch { /* gone */ } changed = linkProject(p.name, { placeId: pid, universeId: ids.gameId, at, source: 'project file' }) || changed; }
  }
  // 2. Studio logs: a published place that talked to a Rojo port. Only trusted when we know which project owned
  //    that port at that moment: we were serving it then, or no project file has changed since (ports unchanged).
  const lastPortChange = Math.max(settings.portsChangedAt || 0, ...[...rojoProjects.values()].map(r => { try { return fs.statSync(r.filePath).mtimeMs; } catch { return 0; } }));
  let files = [];
  try { files = (await fsp.readdir(STUDIO_LOGS)).filter(f => /_Studio_.*\.log$/i.test(f)).map(f => path.join(STUDIO_LOGS, f)); } catch { /* no Studio */ }
  for (const f of files) {
    let info; try { info = await parseStudioLog(f); } catch { continue; }
    if (!info.placeId || !info.hits.size) continue;
    for (const [port, t] of info.hits) {
      const served = new Set(settings.serveHistory.filter(h => h.port === port && h.from - 60000 <= t && t <= h.to + 60000).map(h => h.key.split('/')[0]));
      for (const s of serves.values()) if (s.proc && s.port === port && s.runningSince && s.runningSince - 60000 <= t) served.add(s.key.split('/')[0]);
      let names = [...served];
      if (!names.length && t > lastPortChange) names = [...new Set([...rojoProjects.values()].filter(r => r.port === port).map(r => r.name))];
      if (names.length === 1) changed = linkProject(names[0], { placeId: info.placeId, universeId: info.universeId, at: t, source: 'Studio' }) || changed;
    }
  }
  // 3. Links made on your other PCs, which AutoSync brought in with the project.
  changed = syncSharedLinks() || changed;
  if (changed) saveSettings();
  await fillPlaceInfo();
  publishLinks();
}
async function fillPlaceInfo() {
  const links = Object.entries(settings.placeLinks);
  let dirty = false;
  for (const [, l] of links) {
    if (!l.universeId) {
      try { const j = await fetchJson(`https://apis.roblox.com/universes/v1/places/${l.placeId}/universe`); if (j.universeId) { l.universeId = String(j.universeId); dirty = true; } } catch { /* offline */ }
    }
  }
  const need = [...new Set(links.map(([, l]) => l.universeId).filter(u => u && (!icons[u] || Date.now() - icons[u].at > 24 * 3600 * 1000)))];
  for (let i = 0; i < need.length; i += 50) {
    const batch = need.slice(i, i + 50);
    try {
      const [thumbs, games] = await Promise.all([
        fetchJson(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${batch.join(',')}&returnPolicy=PlaceHolder&size=150x150&format=Png&isCircular=false`),
        fetchJson(`https://games.roblox.com/v1/games?universeIds=${batch.join(',')}`).catch(() => ({ data: [] })),
      ]);
      const names = new Map((games.data || []).map(g => [String(g.id), g.name]));
      for (const t of thumbs.data || []) {
        const u = String(t.targetId);
        if (t.state !== 'Completed' || !t.imageUrl) { if (names.has(u)) icons[u] = { ...(icons[u] || {}), name: names.get(u), at: icons[u] ? icons[u].at : 0 }; continue; }
        const img = await net.fetch(t.imageUrl);
        if (!img.ok) continue;
        const buf = Buffer.from(await img.arrayBuffer());
        icons[u] = { dataUrl: `data:${img.headers.get('content-type') || 'image/png'};base64,${buf.toString('base64')}`, name: names.get(u) || (icons[u] && icons[u].name) || null, at: Date.now() };
        dirty = true;
      }
    } catch (e) { console.error('icons', e.message); }
  }
  if (dirty) { saveIcons(); saveSettings(); }
}
function publicLinks() {
  const out = {};
  for (const [name, l] of Object.entries(settings.placeLinks)) {
    const ic = l.universeId ? icons[l.universeId] : null;
    out[name] = { ...l, icon: ic && ic.dataUrl || null, gameName: ic && ic.name || null };
  }
  return out;
}
async function linkPlace(name, input) {
  const m = String(input || '').match(/(\d{5,})/);
  if (!m) return { ok: false, error: 'Paste a place ID or a roblox.com/games/… link' };
  delete settings.placeUnlinked[name]; delete settings.placeUnlinkedAt[name];
  settings.placeLinks[name] = { placeId: m[1], universeId: null, at: Date.now(), source: 'manual', manual: true };
  saveSettings();
  await fillPlaceInfo();
  syncSharedLinks(name);
  publishLinks();
  return { ok: true };
}
function unlinkPlace(name) {
  const l = settings.placeLinks[name];
  if (l) {
    const at = Date.now();
    settings.placeUnlinked[name] = String(l.placeId); settings.placeUnlinkedAt[name] = at;
    // Tell the other PCs too. Marked hand-made so it outranks the link it removes.
    const p = projects.get(name);
    if (p) writeSharedLink(p, { placeId: String(l.placeId), unlinked: true, manual: true, at });
  }
  delete settings.placeLinks[name];
  saveSettings();
  publishLinks();
  return { ok: true };
}
async function openPlace(name) {
  const l = settings.placeLinks[name];
  if (!l) return { ok: false, error: 'No place is linked to this project' };
  if (!l.universeId) await fillPlaceInfo();
  if (!l.universeId) return { ok: false, error: 'Could not look up this place on Roblox (are you online?)' };
  // The same launch link the Creator Dashboard's "Edit in Studio" button uses.
  await shell.openExternal(`roblox-studio:1+task:EditPlace+placeId:${l.placeId}+universeId:${l.universeId}`);
  return { ok: true };
}

// ================================================================ one click: serve Rojo + open the place + connect
async function waitForServe(key, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const s = getServe(key); if (s.status === 'running') return true; if (s.status === 'error') return false; await new Promise(r => setTimeout(r, 250)); }
  return getServe(key).status === 'running';
}
// Before opening a project in Studio, bring in anything newer from GitHub (e.g. work done on another PC),
// so Rojo always syncs the latest code into Studio. Never blocks opening: problems are just reported.
async function pullLatest(name) {
  const p = projects.get(name);
  if (!p || p.gitType !== 'repo' || !p.remote) return { pulled: 0 };
  const dir = p.dir;
  if (!(await git(dir, ['rev-parse', '--abbrev-ref', '@{u}'])).ok) return { pulled: 0 };
  const f = await git(dir, ['fetch', '--quiet', 'origin'], { timeout: 120000 });
  if (!f.ok) return { pulled: 0, warning: 'Could not reach GitHub to check for newer code' };
  const behind = parseInt((await git(dir, ['rev-list', '--count', 'HEAD..@{u}'])).out, 10) || 0;
  if (!behind) return { pulled: 0 };
  const r = await git(dir, ['pull', '--rebase', '--autostash'], { timeout: 300000 });
  if (!r.ok) {
    const gd = path.join(dir, '.git');
    if (['rebase-merge', 'rebase-apply'].some(x => fs.existsSync(path.join(gd, x)))) await git(dir, ['rebase', '--abort']);
    rescanOne(name);
    return { pulled: 0, warning: `GitHub has ${behind} newer commit${behind > 1 ? 's' : ''} that clash with changes on this PC, so they weren't pulled. Opening this PC's version.` };
  }
  appendLog(`[${name}] pulled`);
  rescanOne(name);
  await refreshRojoProjects(); // the pull may have changed the project file (port, tree)
  return { pulled: behind };
}
async function openAndConnect(name) {
  const fresh = await pullLatest(name);
  if (syncSharedLinks(name)) { await fillPlaceInfo(); publishLinks(); } // the pull may have brought a link from another PC
  const res = await openAndConnectInner(name);
  return { ...res, pulled: fresh.pulled, pullWarning: fresh.warning || null };
}
async function openAndConnectInner(name) {
  const rojos = [...rojoProjects.values()].filter(r => r.name === name);
  const r = rojos.find(x => x.file === 'default.project.json') || rojos[0];
  const link = settings.placeLinks[name];
  const p = projects.get(name);
  const localPlace = p && p.places && p.places[0];
  if (!r) {
    if (link) return openPlace(name);
    if (localPlace) { const err = await shell.openPath(localPlace.path); return { ok: !err, error: err || null, mode: 'file' }; }
    return { ok: false, error: 'This project has no Rojo project file and no place to open' };
  }
  // A published place reconnects by itself on the project's own port. An unpublished place (PlaceId 0) can't,
  // so serve it on Rojo's default port 34872, which the Rojo plugin checks by itself and offers to connect to.
  const s = getServe(r.key);
  let want;
  if (!link && localPlace) {
    const busy = [...serves.values()].some(o => o !== s && o.proc && o.port === 34872);
    if (!busy && (s.port === 34872 && s.proc || await portFree(34872))) want = 34872;
  }
  if (!link && want === undefined) want = null; // fall back to the project's own port
  if (link) want = null;
  const wantPort = want || r.port;
  if (s.proc && s.port !== wantPort) {
    stopServe(r.key);
    for (let i = 0; i < 40 && s.proc; i++) await new Promise(res => setTimeout(res, 125));
  }
  const st = s.proc ? { ok: true } : await startServe(r.key, false, want);
  if (st && st.ok === false) return st;
  if (!(await waitForServe(r.key))) return { ok: false, error: getServe(r.key).lastError || 'Rojo did not start' };
  const port = getServe(r.key).port;
  const projectName = (r.ids && r.ids.name) || name;
  if (link) {
    const n = writePriorEndpoint(link.placeId, port, projectName);
    const res = await openPlace(name);
    return { ...res, mode: n ? 'auto' : 'manual', port };
  }
  if (!localPlace) return { ok: false, error: 'No place to open yet. Link a published place or add a .rbxl file to the project.', port };
  writePriorEndpoint('0', port, projectName); // unpublished places have PlaceId 0
  // Remember we opened this unpublished place, so when you publish it we can link the new place automatically.
  settings.pendingPublish = (settings.pendingPublish || []).filter(x => x.name !== name).concat({ name, port: r.port, projectName, at: Date.now() });
  saveSettings();
  const err = await shell.openPath(localPlace.path);
  return { ok: !err, error: err || null, mode: port === 34872 ? 'default' : 'maybe', port };
}

// Watches Studio's logs: (a) a local place we opened just got published -> link it and remember its Rojo port,
// (b) Studio opened a linked published place -> make sure that project's Rojo is serving.
const seenStudioLogs = new Set();
let watchBusy = false;
async function studioWatch() {
  if (watchBusy) return;
  watchBusy = true;
  try {
    let files = [];
    try { files = (await fsp.readdir(STUDIO_LOGS)).filter(f => /_Studio_.*\.log$/i.test(f)); } catch { return; }
    const now = Date.now();
    settings.pendingPublish = (settings.pendingPublish || []).filter(p => now - p.at < 3 * 24 * 3600 * 1000);
    let linked = false;
    for (const f of files) {
      const full = path.join(STUDIO_LOGS, f);
      let st; try { st = await fsp.stat(full); } catch { continue; }
      if (now - st.mtimeMs > 15 * 60000) continue; // only sessions active recently
      let info; try { info = await parseStudioLog(full); } catch { continue; }
      if (!info.placeId) continue;
      // (a) opened as an unpublished file (place 0) and now has a real place id = you published it
      if ((info.firstPlaceId === '0' || info.firstPlaceId === null)) {
        for (const pp of [...settings.pendingPublish]) {
          if (info.started < pp.at - 20000 || info.started > pp.at + 180000) continue;
          delete settings.placeUnlinked[pp.name];
          settings.placeLinks[pp.name] = { placeId: String(info.placeId), universeId: info.universeId ? String(info.universeId) : null, at: now, source: 'your publish' };
          const live = [...serves.values()].find(x => x.proc && x.key.split('/')[0] === pp.name);
          writePriorEndpoint(info.placeId, live ? live.port : pp.port, pp.projectName);
          settings.pendingPublish = settings.pendingPublish.filter(x => x !== pp);
          linked = true;
          notify('rojo', `${pp.name} is now linked to its published game`, 'Opening it from now on (here, the website or Studio) connects Rojo by itself.');
        }
      }
      // (b) a linked place was just opened: start its Rojo if it isn't running
      if (!seenStudioLogs.has(f)) {
        seenStudioLogs.add(f);
        if (now - info.started < 5 * 60000) {
          const name = Object.keys(settings.placeLinks).find(n => String(settings.placeLinks[n].placeId) === String(info.placeId));
          const r = name && ([...rojoProjects.values()].find(x => x.name === name && x.file === 'default.project.json') || [...rojoProjects.values()].find(x => x.name === name));
          if (r && !getServe(r.key).proc && settings.autoConnectStudio) startServe(r.key, true);
        }
      }
    }
    // Linked projects don't need a "waiting for publish" entry any more.
    settings.pendingPublish = settings.pendingPublish.filter(pp => !settings.placeLinks[pp.name]);
    // Temporary default-port serves: once the project is published and its Studio window is closed,
    // move the serve back to the project's own port (the published game reconnects there).
    for (const s of serves.values()) {
      if (!s.proc || !s.portOverride || s.status !== 'running') continue;
      const name = s.key.split('/')[0];
      const link = settings.placeLinks[name];
      if (!link) continue;
      let active = false;
      for (const f of files) {
        try {
          const full = path.join(STUDIO_LOGS, f);
          if (now - fs.statSync(full).mtimeMs > 90000) continue;
          const info = await parseStudioLog(full);
          if (String(info.placeId) === String(link.placeId) || Math.abs(info.started - (s.startedAt || 0)) < 180000) { active = true; break; }
        } catch { /* gone */ }
      }
      if (!active) {
        const key = s.key;
        stopServe(key);
        for (let i = 0; i < 40 && s.proc; i++) await new Promise(res => setTimeout(res, 125));
        startServe(key, false, null);
        notify('rojo', `${name} moved to its own Rojo port`, 'The temporary default port 34872 is free again. Opening the published game connects on the project\'s port.');
      }
    }
    if (linked) { saveSettings(); await fillPlaceInfo(); syncSharedLinks(); publishLinks(); }
  } finally { watchBusy = false; }
}

// ================================================================ Close everything: linked Studio windows, all Rojo serves, then one full sync
// Which running Studio windows belong to one of your projects. A window counts when (1) it was launched for a
// linked place id, (2) it opened a place file inside a project folder, or (3) its Studio log (matched by start
// time) shows a linked place id, e.g. a file that was published after opening, or a place opened from the start page.
async function studioWindows() {
  const script = [
    '$t=@{}; Get-Process RobloxStudioBeta -ErrorAction SilentlyContinue | ForEach-Object { $t[[int]$_.Id]=$_.MainWindowTitle }',
    `@(Get-CimInstance Win32_Process -Filter ${psq("Name='RobloxStudioBeta.exe'")} | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; cmd=[string]$_.CommandLine; started=$_.CreationDate.ToUniversalTime().ToString('o'); title=[string]$t[[int]$_.ProcessId] } }) | ConvertTo-Json -Compress`,
  ].join('; ');
  const r = await psRun(script, 20000);
  let list = [];
  try { const out = String(r.out || '').trim(); if (out) list = [].concat(JSON.parse(out)); } catch { return []; }
  const byPlace = id => id && Object.keys(settings.placeLinks).find(n => String(settings.placeLinks[n].placeId) === String(id));
  let logs = [];
  try {
    logs = (await fsp.readdir(STUDIO_LOGS)).filter(f => /_Studio_.*\.log$/i.test(f)).map(f => {
      const m = f.match(/_(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z_Studio_/);
      return m ? { file: path.join(STUDIO_LOGS, f), started: Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) } : null;
    }).filter(Boolean);
  } catch { /* no Studio logs */ }
  const dirs = [...projects.values()].filter(p => p.dir).map(p => ({ name: p.name, dir: path.resolve(p.dir).toLowerCase() + path.sep }));
  for (const w of list) {
    w.title = String(w.title || '').replace(/\s*-\s*Roblox Studio\s*$/i, '').trim();
    const cmd = String(w.cmd || '');
    let name = byPlace((cmd.match(/placeId:(\d+)/i) || [])[1]);
    if (!name) {
      const file = (cmd.match(/([A-Za-z]:\\[^"]+?\.rbxlx?)/i) || [])[1];
      const hit = file && dirs.find(d => path.resolve(file).toLowerCase().startsWith(d.dir));
      if (hit) name = hit.name;
    }
    if (!name) {
      // Studio names its log after the second it started, so the process start time finds its log.
      const started = Date.parse(w.started);
      const names = new Set();
      for (const l of logs) {
        if (Math.abs(l.started - started) > 3000) continue;
        try { names.add(byPlace((await parseStudioLog(l.file)).placeId) || null); } catch { names.add(null); }
      }
      if (names.size === 1) name = [...names][0];
    }
    w.project = name || null;
  }
  return list.map(({ pid, title, project }) => ({ pid, title, project }));
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function closeEverythingPreview() {
  const wins = await studioWindows();
  return {
    ok: true,
    linked: wins.filter(w => w.project),
    others: wins.filter(w => !w.project).length,
    serves: [...serves.values()].filter(s => s.proc || s.timer).map(s => projLabel(s.key)),
  };
}
let closingEverything = false;
function closeEverything() {
  if (closingEverything) return { ok: false, error: 'Already closing everything' };
  closingEverything = true;
  return track({ kind: 'job', verb: 'Closing', title: 'Closing everything', failTitle: "Couldn't close everything" }, async t => {
    try {
      const done = [], warn = [];
      // 1. Studio: a normal close (like pressing X), so Studio still asks to save anything unsaved.
      t.update({ detail: 'Finding your Studio windows…' });
      const wins = (await studioWindows()).filter(w => w.project);
      if (wins.length) {
        t.update({ detail: `Closing ${plural(wins.length, 'Studio window')}…` });
        await run('taskkill', wins.flatMap(w => ['/PID', String(w.pid)]), { timeout: 15000 });
        const until = Date.now() + 30000;
        let open = wins;
        while ((open = open.filter(w => alive(w.pid))).length && Date.now() < until) {
          t.update({ detail: `Waiting for Studio to close (${open.map(w => w.title || w.project).join(', ')}). Answer any "save changes?" question in Studio.` });
          await new Promise(res => setTimeout(res, 1000));
        }
        const closed = wins.length - open.length;
        if (closed) done.push(`closed ${plural(closed, 'Studio window')}`);
        if (open.length) warn.push(`${open.map(w => w.title || w.project).join(', ')} ${open.length === 1 ? 'is' : 'are'} still open in Studio (probably asking whether to save)`);
      }
      // 2. Rojo: stop every serve and wait for them to exit.
      const live = [...serves.values()].filter(s => s.proc || s.timer);
      if (live.length) {
        t.update({ detail: `Stopping ${plural(live.length, 'Rojo serve')}…` });
        stopAll();
        for (let i = 0; i < 40 && live.some(s => s.proc); i++) await new Promise(res => setTimeout(res, 125));
        done.push(`stopped ${plural(live.length, 'Rojo serve')}`);
      }
      // 3. Sync: commit, pull and push every project (progress shows in the AutoSync card).
      t.update({ detail: 'Starting a sync of every project…' });
      const s = await autosyncAction('run');
      if (s && s.ok === false) warn.push(`sync didn't start: ${s.error}`);
      else done.push('syncing every project');
      const line = done.join(', ') || 'Nothing was open';
      return { ok: true, warn: warn.length > 0, done: line.charAt(0).toUpperCase() + line.slice(1), doneDetail: warn.join('. ') };
    } finally { closingEverything = false; }
  });
}

// ================================================================ setup (works on any PC)
const scriptVersion = f => { try { const m = fs.readFileSync(f, 'utf8').match(/AutoSync-Version:\s*(\d+)/); return m ? +m[1] : 0; } catch { return -1; } };
function findGh() {
  const cands = [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'GitHub CLI', 'gh.exe'), path.join(LOCALAPPDATA, 'Programs', 'GitHub CLI', 'gh.exe')];
  return cands.find(c => fs.existsSync(c)) || 'gh';
}
function taskXml(args, triggers) {
  const user = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>AutoSync for your Roblox projects (managed by Project Hub)</Description></RegistrationInfo>
  <Triggers>${triggers.replace(/__USER__/g, x(user))}</Triggers>
  <Principals><Principal id="Author"><UserId>${x(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT2H</ExecutionTimeLimit><Priority>7</Priority></Settings>
  <Actions Context="Author"><Exec><Command>C:\\Windows\\System32\\conhost.exe</Command><Arguments>--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${x(SCRIPT)}" ${args}</Arguments></Exec></Actions>
</Task>`;
}
async function registerTasks() {
  const n = Math.min(1440, Math.max(5, Number(config.intervalMinutes) || 30));
  const start = new Date(Date.now() + n * 60000).toISOString().slice(0, 19);
  const main = `${config.runAtLogon ? '<LogonTrigger><Enabled>true</Enabled><UserId>__USER__</UserId><Delay>PT1M</Delay></LogonTrigger>' : ''}<TimeTrigger><Enabled>true</Enabled><StartBoundary>${start}</StartBoundary><Repetition><Interval>PT${n}M</Interval></Repetition></TimeTrigger>`;
  const shut = `<EventTrigger><Enabled>${config.shutdownSync ? 'true' : 'false'}</Enabled><Subscription>&lt;QueryList&gt;&lt;Query Id="0" Path="System"&gt;&lt;Select Path="System"&gt;*[System[Provider[@Name='User32'] and EventID=1074]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription></EventTrigger>`;
  const dir = path.join(app.getPath('userData'), 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  const f1 = path.join(dir, 'autosync.xml'), f2 = path.join(dir, 'autosync-shutdown.xml');
  fs.writeFileSync(f1, '\ufeff' + taskXml('', main), 'utf16le');
  fs.writeFileSync(f2, '\ufeff' + taskXml('-Shutdown', shut), 'utf16le');
  const r = await psRun(`Register-ScheduledTask -TaskName 'AutoSync' -Xml (Get-Content -Raw -Encoding Unicode ${psq(f1)}) -Force | Out-Null; Register-ScheduledTask -TaskName 'AutoSync Shutdown' -Xml (Get-Content -Raw -Encoding Unicode ${psq(f2)}) -Force | Out-Null`);
  if (!r.ok) console.error('registerTasks', r.err);
  return r.ok;
}
// Install/upgrade the AutoSync script and its scheduled tasks if this PC doesn't have them yet.
async function ensureAutoSync() {
  try {
    fs.mkdirSync(AUTOSYNC_DIR, { recursive: true });
    const bundled = path.join(RES_DIR, 'autosync.ps1');
    if (fs.existsSync(bundled) && scriptVersion(bundled) > scriptVersion(SCRIPT)) fs.copyFileSync(bundled, SCRIPT);
    if (!fs.existsSync(CONFIG_FILE)) writeConfig();
    if (!fs.existsSync(config.projectsDir)) fs.mkdirSync(config.projectsDir, { recursive: true });
    const r = await psRun("if(Get-ScheduledTask -TaskName 'AutoSync' -ErrorAction SilentlyContinue){'yes'}else{'no'}");
    if (r.out.trim() === 'no') await registerTasks();
    // Older installs used a 20-minute limit, which cut long syncs off mid-way. Make sure it's 2 hours.
    else await psRun("foreach($n in 'AutoSync','AutoSync Shutdown'){ $t=Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; if($t -and $t.Settings.ExecutionTimeLimit -ne 'PT2H'){ $t.Settings.ExecutionTimeLimit='PT2H'; Set-ScheduledTask -InputObject $t | Out-Null } }");
  } catch (e) { console.error('ensureAutoSync', e); }
}
async function ghUser() {
  const r = await run(findGh(), ['api', 'user', '--jq', '.login'], { timeout: 15000 });
  return r.ok ? r.out.trim() : null;
}
async function setupStatus() {
  const [gitV, ghV, user, tasks] = await Promise.all([
    run('git', ['--version'], { timeout: 10000 }),
    run(findGh(), ['--version'], { timeout: 10000 }),
    ghUser(),
    psRun("@('AutoSync','AutoSync Shutdown') | % { if(Get-ScheduledTask -TaskName $_ -ErrorAction SilentlyContinue){1}else{0} }"),
  ]);
  const rojo = rokitTool('rojo-rbx', 'rojo', 'rojo.exe', null);
  const studio = fs.existsSync(path.join(ROBLOX_DIR, 'Versions')) || fs.existsSync(path.join(ROBLOX_DIR, 'RobloxStudio'));
  await ensureRojoPlugin();
  refreshRojoProjects().catch(() => {}); // e.g. Rojo was just installed: let the Serve buttons know
  const ps = rojoPluginState();
  const rojoPlugin = ps.installed;
  return {
    rojoPluginReconnect: ps.ours,
    git: gitV.ok ? gitV.out.trim().replace('git version ', '') : null,
    gh: ghV.ok ? (ghV.out.match(/gh version ([\d.]+)/) || [])[1] || 'yes' : null,
    ghUser: user,
    rokit: fs.existsSync(path.join(HOME, '.rokit')),
    rojo: rojo.version || null,
    rojoPlugin, studio,
    autosync: fs.existsSync(SCRIPT) && tasks.out.trim().split(/\s+/).every(x => x === '1'),
    projectsDir: fs.existsSync(config.projectsDir) ? config.projectsDir : null,
  };
}
function launchVisible(file, args) {
  // Opens a normal console window the user can see and type into (for logins and installs).
  return psRun(`Start-Process -FilePath ${psq(file)} -ArgumentList ${args.map(psq).join(',')}`);
}
async function setupAction(kind) {
  if (kind === 'gh-login') return launchVisible(findGh(), ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']).then(r => ({ ok: r.ok }));
  if (kind === 'install-gh') return launchVisible('winget', ['install', '--id', 'GitHub.cli', '-e', '--source', 'winget']).then(r => ({ ok: r.ok }));
  if (kind === 'install-git') return launchVisible('winget', ['install', '--id', 'Git.Git', '-e', '--source', 'winget']).then(r => ({ ok: r.ok }));
  if (kind === 'install-rojo-plugin') {
    const r = rokitTool('rojo-rbx', 'rojo', 'rojo.exe', null);
    if (!r.exe) return { ok: false, error: 'Install Rojo first' };
    const res = await run(r.exe, ['plugin', 'install'], { timeout: 60000 });
    if (res.ok) await ensureRojoPlugin();
    return res.ok ? { ok: true } : { ok: false, error: res.err.trim() };
  }
  if (kind === 'install-rokit') { shell.openExternal('https://github.com/rojo-rbx/rokit#installation'); return { ok: true }; }
  if (kind === 'install-rojo') {
    const rk = path.join(HOME, '.rokit', 'bin', 'rokit.exe');
    if (!fs.existsSync(rk)) return { ok: false, error: 'Install Rokit first' };
    return launchVisible(rk, ['add', '--global', 'rojo-rbx/rojo']).then(r => ({ ok: r.ok }));
  }
  if (kind === 'autosync') { await ensureAutoSync(); await registerTasks(); refreshAutosync(); return { ok: true }; }
  return { ok: false, error: 'Unknown setup step' };
}

// ================================================================ Claude Code: add Roblox Studio's MCP server
// Same as: claude mcp add --scope user --transport stdio Roblox_Studio -- cmd.exe /c "cd /d %LOCALAPPDATA%\Roblox && .\mcp.bat"
// Quietly does nothing on PCs without Claude Code (or without Studio's mcp.bat).
const CLAUDE_JSON = path.join(HOME, '.claude.json');
const MCP_NAME = 'Roblox_Studio';
const MCP_SERVER = { type: 'stdio', command: 'cmd.exe', args: ['/c', 'cd /d %LOCALAPPDATA%\\Roblox && .\\mcp.bat'], env: {} };
let claudeMcpBusy = false;
async function findClaudeExe() {
  const local = path.join(HOME, '.local', 'bin', 'claude.exe');
  if (fs.existsSync(local)) return local;
  const r = await run('where.exe', ['claude'], { timeout: 10000 });
  return r.ok ? r.out.split(/\r?\n/).map(l => l.trim()).find(l => /\.exe$/i.test(l)) || null : null;
}
async function ensureClaudeMcp() {
  if (!settings.claudeMcp || claudeMcpBusy) return;
  claudeMcpBusy = true;
  try {
    if (!fs.existsSync(path.join(ROBLOX_DIR, 'mcp.bat'))) return; // Studio's MCP isn't on this PC
    const readJson = () => JSON.parse(fs.readFileSync(CLAUDE_JSON, 'utf8'));
    let j = null;
    try { j = readJson(); } catch { /* no Claude config yet */ }
    if (j && j.mcpServers && j.mcpServers[MCP_NAME]) return; // already added
    const exe = await findClaudeExe();
    if (exe) {
      const r = await run(exe, ['mcp', 'add', '--scope', 'user', '--transport', 'stdio', MCP_NAME, '--', MCP_SERVER.command, ...MCP_SERVER.args], { timeout: 30000 });
      if (r.ok || /already exists/i.test(r.err)) return;
      console.error('claude mcp add', r.err);
    }
    if (!j) return; // no Claude Code on this PC
    // Claude Code without the CLI on PATH (e.g. the desktop app): add it to ~/.claude.json directly.
    j = readJson(); // re-read right before writing, Claude rewrites this file often
    if (j.mcpServers && j.mcpServers[MCP_NAME]) return;
    j.mcpServers = { ...(j.mcpServers || {}), [MCP_NAME]: MCP_SERVER };
    const tmp = CLAUDE_JSON + '.projecthub.tmp';
    fs.writeFileSync(tmp, JSON.stringify(j, null, 2));
    fs.renameSync(tmp, CLAUDE_JSON);
  } catch (e) { console.error('ensureClaudeMcp', e); }
  finally { claudeMcpBusy = false; }
}

// ================================================================ template places
const TEMPLATES_DIR = path.join(app.getPath('userData'), 'templates');
function listTemplates() {
  try { return fs.readdirSync(TEMPLATES_DIR).filter(f => /\.rbxlx?$/i.test(f)).map(f => { const p = path.join(TEMPLATES_DIR, f); const st = fs.statSync(p); return { name: f.replace(/\.rbxlx?$/i, ''), file: f, path: p, size: st.size }; }); }
  catch { return []; }
}
async function addTemplate(from) {
  let src = from;
  if (!src) {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a Roblox place to use as a template', filters: [{ name: 'Roblox places', extensions: ['rbxl', 'rbxlx'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
    src = r.filePaths[0];
  }
  fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
  fs.copyFileSync(src, path.join(TEMPLATES_DIR, path.basename(src)));
  return { ok: true, templates: listTemplates() };
}
function removeTemplate(file) {
  const p = path.join(TEMPLATES_DIR, path.basename(String(file)));
  if (fs.existsSync(p)) fs.unlinkSync(p);
  return { ok: true, templates: listTemplates() };
}

// ================================================================ new project wizard
function blankProjectFiles(name, port) {
  const rojo = rokitTool('rojo-rbx', 'rojo', 'rojo.exe', null);
  return {
    'default.project.json': JSON.stringify({ name, servePort: port, tree: {
      $className: 'DataModel',
      ReplicatedStorage: { Shared: { $path: 'src/shared' } },
      ServerScriptService: { Server: { $path: 'src/server' } },
      StarterPlayer: { StarterPlayerScripts: { Client: { $path: 'src/client' } } },
    } }, null, 2) + '\n',
    'src/server/init.server.luau': 'print("Hello from the server!")\n',
    'src/client/init.client.luau': 'print("Hello from the client!")\n',
    'src/shared/Hello.luau': 'local Hello = {}\n\nfunction Hello.greet(name: string): string\n\treturn `Hello, {name}!`\nend\n\nreturn Hello\n',
    'rokit.toml': `[tools]\nrojo = "rojo-rbx/rojo@${rojo.version || '7.7.1'}"\n`,
    '.gitignore': '*.rbxl.lock\n*.rbxlx.lock\nsourcemap.json\n/Packages\n/ServerPackages\n/DevPackages\n',
    'README.md': `# ${name}\n\nMade with Project Hub. Serve with \`rojo serve\` (port ${port}).\n`,
  };
}
// Which files a new project copies from an existing one. Only committed files (never leftover junk),
// and in "light" mode only what Rojo syncs ($path folders) plus root setup files (project/rokit/wally/selene/...).
async function templateFiles(src, light) {
  let files;
  if (src.gitType === 'repo') files = (await git(src.dir, ['ls-files', '-z'])).out.split('\0').filter(Boolean);
  else files = await walkFiles(src.dir);
  files = files.filter(f => !/\.rbxlx?(\.lock)?$/i.test(f) && !/^\.git\//.test(f) && !f.startsWith(SHARED_DIR + '/')); // a copy is a different game
  if (!light) return files;
  const keep = new Set();
  for (const pj of files.filter(f => /^[^/]+\.project\.json$/i.test(f))) {
    try {
      const txt = fs.readFileSync(path.join(src.dir, pj), 'utf8');
      for (const m of txt.matchAll(/"\$path"\s*:\s*"([^"]+)"/g)) keep.add(m[1].replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, ''));
    } catch { /* unreadable project file */ }
  }
  const rootSetup = f => !f.includes('/') && (/\.(toml|json|lock|md|yml|yaml|luaurc)$/i.test(f) || f.startsWith('.'));
  return files.filter(f => rootSetup(f) || [...keep].some(k => f === k || f.startsWith(k + '/')));
}
async function freePortForNew() {
  const used = new Set([...rojoProjects.values()].map(r => r.port));
  let p = Number(settings.rojoBasePort) || 34872;
  while (used.has(p) || !(await portFree(p))) p++;
  return p;
}
const CREATE_STEPS = { code: 'Copying files', place: 'Copying the place file', git: 'Saving the first version', github: 'Creating the GitHub repo and uploading', wally: 'Installing Wally packages', studio: 'Opening in Studio' };
async function createProject(opts, t) {
  const progress = (step, state, detail) => { send('create:progress', { step, state, detail }); if (t && state === 'run' && CREATE_STEPS[step]) t.update({ detail: CREATE_STEPS[step] }); };
  const name = String(opts.name || '').trim();
  const folder = name.replace(/[<>:"/\\|?*]+/g, '').replace(/\s+/g, ' ').trim();
  const repoName = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!folder || !repoName) return { ok: false, error: 'Give the project a name' };
  const dir = path.join(PROJECTS_DIR, folder);
  if (fs.existsSync(dir)) return { ok: false, error: `A folder called "${folder}" already exists` };
  const port = await freePortForNew();
  let current = 'code';
  try {
    // 1. Code
    progress('code', 'run');
    fs.mkdirSync(dir, { recursive: true });
    const src = opts.source && projects.get(opts.source);
    if (src) {
      const files = await templateFiles(src, opts.light !== false);
      for (const f of files) {
        const from = path.join(src.dir, f), to = path.join(dir, f);
        try { if (fs.statSync(from).isFile()) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); } } catch { /* vanished */ }
      }
      const pj = path.join(dir, 'default.project.json');
      if (fs.existsSync(pj)) {
        const j = JSON.parse(fs.readFileSync(pj, 'utf8').replace(/^\uFEFF/, ''));
        const out = { name, servePort: port, ...j };
        out.name = name; out.servePort = port;
        delete out.servePlaceIds; delete out.placeId; delete out.gameId;
        fs.writeFileSync(pj, JSON.stringify(out, null, 2) + '\n');
      } else for (const [f, c] of Object.entries(blankProjectFiles(name, port))) if (f === 'default.project.json') fs.writeFileSync(pj, c);
      const gi = path.join(dir, '.gitignore');
      const cur = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
      if (!/rbxl\.lock/.test(cur)) fs.writeFileSync(gi, cur + (cur.endsWith('\n') || !cur ? '' : '\n') + '*.rbxl.lock\n*.rbxlx.lock\n');
      progress('code', 'ok', `Copied ${files.length} files from ${src.name}`);
    } else {
      for (const [f, c] of Object.entries(blankProjectFiles(name, port))) { const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, c); }
      progress('code', 'ok', 'Blank Rojo project');
    }
    // 2. Place file
    current = 'place';
    progress('place', 'run');
    let placePath = null;
    let placeFrom = null;
    if (opts.place && opts.place.startsWith('template:')) placeFrom = path.join(TEMPLATES_DIR, path.basename(opts.place.slice(9)));
    else if (opts.place === 'source' && src && src.places && src.places[0]) placeFrom = src.places[0].path;
    if (placeFrom && fs.existsSync(placeFrom)) {
      placePath = path.join(dir, `${folder}${path.extname(placeFrom)}`);
      fs.copyFileSync(placeFrom, placePath);
      progress('place', 'ok', path.basename(placePath));
    } else if (opts.place && opts.place !== 'none') {
      // Templates like Templatev6 keep no place file in the repo (it's built from the code), so there is nothing
      // to copy. Build one, or Studio would have nothing to open.
      progress('place', 'run', 'No place file to copy, so building one from the code…');
      const out = path.join(dir, `${folder}.rbxl`);
      const b = await buildPlaceFile(dir, 'default.project.json', out);
      if (b.ok) placePath = out;
      progress('place', b.ok ? 'ok' : 'error', b.ok ? `${path.basename(out)} (built from the code)` : `Could not build a place: ${b.error}`);
    } else progress('place', 'skip', 'No place file');
    // 3. Git (big templates can take a few minutes to add)
    current = 'git';
    progress('git', 'run', 'Adding files to version history…');
    const LONG = { timeout: 15 * 60 * 1000 };
    let g = await git(dir, ['init', '-b', 'main']);
    if (!g.ok) throw new Error('git init failed: ' + g.err);
    g = await git(dir, ['add', '-A'], LONG);
    if (!g.ok) throw new Error('Adding files failed: ' + g.err.trim().split('\n').pop());
    g = await git(dir, ['commit', '-q', '-m', `Start ${name} (made with Project Hub)`], LONG);
    if (!g.ok) throw new Error('First commit failed: ' + g.err.trim().split('\n').pop());
    progress('git', 'ok', 'First commit made');
    // 4. GitHub
    let repoUrl = null;
    current = 'github';
    if (opts.github && opts.github !== 'none') {
      progress('github', 'run');
      const r = await run(findGh(), ['repo', 'create', repoName, opts.github === 'public' ? '--public' : '--private', '--source', dir, '--remote', 'origin', '--push'], { timeout: 180000, cwd: dir });
      if (!r.ok) progress('github', 'error', (r.err || r.out).trim().split('\n').pop());
      else { repoUrl = (r.out.match(/https:\/\/github\.com\/\S+/) || [null])[0]; progress('github', 'ok', repoUrl || 'Repo created'); appendLog(`[${folder}] pushed new branch main`); }
    } else progress('github', 'skip', 'No GitHub repo');
    // 5. Packages
    if (packagesNeedInstall(dir)) {
      progress('wally', 'run');
      const r = await ensurePackages(dir);
      progress('wally', r.ok ? 'ok' : 'error', r.ok ? 'Packages installed' : `${r.error}. Serving it tries again.`);
    } else progress('wally', 'skip', fs.existsSync(path.join(dir, 'wally.toml')) ? 'Already installed' : 'No packages to install');
    // 6. Show it everywhere, serve and open
    projects.set(folder, await scanRepo({ name: folder, dir, gitType: 'repo' }));
    send('project:update', projects.get(folder));
    await refreshRojoProjects();
    let opened = null;
    current = 'studio';
    if (opts.open) {
      progress('studio', 'run');
      const res = await openAndConnect(folder);
      opened = res;
      progress('studio', res.ok ? 'ok' : 'error', res.ok ? `Rojo serving on port ${res.port}` : res.error);
    }
    return { ok: true, name: folder, dir, port, repoUrl, opened };
  } catch (e) {
    progress(current, 'error', e.message);
    progress('error', 'error', `${e.message}. The folder "${folder}" was left as it is, so you can delete it and try again.`);
    return { ok: false, error: e.message, dir };
  }
}

// ================================================================ files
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
async function readFileForEdit(file) {
  const f = safePath(file);
  const st = await fsp.stat(f);
  const ext = path.extname(f).toLowerCase();
  const base = { path: f, size: st.size, mtime: st.mtimeMs, ext };
  if (IMG[ext]) {
    if (st.size > 15 * 1024 * 1024) return { ...base, kind: 'toobig' };
    return { ...base, kind: 'image', dataUrl: `data:${IMG[ext]};base64,${(await fsp.readFile(f)).toString('base64')}` };
  }
  if (st.size > 8 * 1024 * 1024) return { ...base, kind: 'toobig' };
  const buf = await fsp.readFile(f);
  if (buf.subarray(0, 8000).includes(0)) return { ...base, kind: 'binary' };
  const raw = buf.toString('utf8');
  const bom = raw.startsWith('\uFEFF');
  const body = bom ? raw.slice(1) : raw;
  return { ...base, kind: 'text', text: body.replace(/\r\n/g, '\n'), eol: body.includes('\r\n') ? '\r\n' : '\n', bom };
}
async function writeText(file, text, expectedMtime, eol, bom) {
  const f = safePath(file);
  let st = null;
  try { st = await fsp.stat(f); } catch { /* new file */ }
  if (st && st.isDirectory()) return { ok: false, error: 'That is a folder' };
  if (st && expectedMtime && Math.abs(st.mtimeMs - expectedMtime) > 1) return { ok: false, conflict: true, error: 'The file changed on disk since you opened it' };
  const out = (bom ? '\uFEFF' : '') + String(text).replace(/\r\n/g, '\n').replace(/\n/g, eol === '\r\n' ? '\r\n' : '\n');
  await fsp.mkdir(path.dirname(f), { recursive: true });
  await fsp.writeFile(f, out, 'utf8');
  const st2 = await fsp.stat(f);
  if (/\.project\.json$/i.test(f)) refreshRojoProjects().catch(() => {});
  return { ok: true, mtime: st2.mtimeMs, size: st2.size };
}
async function createEntry(dir, name, isDir) {
  if (!name || /[<>:"|?*]/.test(name) || name.includes('..')) return { ok: false, error: 'That name is not allowed' };
  const target = safePath(path.join(safePath(dir), name));
  if (fs.existsSync(target)) return { ok: false, error: 'Something with that name already exists' };
  if (isDir) await fsp.mkdir(target, { recursive: true });
  else { await fsp.mkdir(path.dirname(target), { recursive: true }); await fsp.writeFile(target, ''); }
  return { ok: true, path: target };
}
async function renameEntry(from, newName) {
  const src = safePath(from);
  if (!newName || /[\\/<>:"|?*]/.test(newName)) return { ok: false, error: 'That name is not allowed' };
  const dest = safePath(path.join(path.dirname(src), newName));
  if (fs.existsSync(dest)) return { ok: false, error: 'Something with that name already exists' };
  await fsp.rename(src, dest);
  return { ok: true, path: dest };
}
async function trashEntry(p) { await shell.trashItem(safePath(p)); return { ok: true }; }

// ================================================================ open in other apps
function openVSCode(p) {
  const target = safePath(p);
  const exe = [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe'), 'C:\\Program Files\\Microsoft VS Code\\Code.exe'].find(x => fs.existsSync(x));
  if (exe) spawn(exe, [target], { detached: true, stdio: 'ignore' }).unref();
  else spawn('cmd.exe', ['/c', 'code', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return { ok: true };
}
function openTerminal(p) {
  const dir = safePath(p);
  const wt = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'wt.exe');
  if (fs.existsSync(wt)) spawn(wt, ['-d', dir], { detached: true, stdio: 'ignore' }).unref();
  else spawn('cmd.exe', ['/c', 'start', 'powershell', '-NoExit'], { cwd: dir, detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
}

// ================================================================ auto-update (from GitHub releases of the DashboardRoblox repo)
let updater = null;
let updateState = { state: app.isPackaged ? 'idle' : 'dev' };
let updTask = null, updManual = false, updCheckP = null, updRetry = null, updHasLogin = false;
function setUpdate(patch) { updateState = { ...updateState, ...patch }; send('update:status', updateState); }
const mb = b => `${(b / 1048576).toFixed(b < 10 * 1048576 ? 1 : 0)} MB`;
// If you're logged in to the GitHub CLI, check for updates with that login. This keeps updates working
// even if the DashboardRoblox repo is made private. Without a login it uses the public download.
async function useGitHubLogin() {
  if (!updater) return;
  const r = await run(findGh(), ['auth', 'token'], { timeout: 10000 });
  const token = r.ok ? r.out.trim() : '';
  updHasLogin = !!token;
  if (token) updater.setFeedURL({ provider: 'github', owner: 'MangoDaDev', repo: 'DashboardRoblox', private: true, token });
  else updater.setFeedURL({ provider: 'github', owner: 'MangoDaDev', repo: 'DashboardRoblox' });
}
function friendlyUpdateError(e) {
  const s = String((e && e.message) || e || '');
  if (/\b404\b|cannot find latest|not found/i.test(s)) return updHasLogin
    ? "GitHub didn't show any Project Hub releases (404). Your GitHub account may not have access to the DashboardRoblox repo."
    : "Couldn't find updates. If the DashboardRoblox repo is private, log in to GitHub under Settings → Setup on this PC.";
  if (/\b401\b|\b403\b|bad credentials/i.test(s)) return 'GitHub refused the login while checking for updates. Log in again under Settings → Setup on this PC.';
  if (/ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|net::|socket hang up|network/i.test(s)) return "Couldn't reach GitHub to check for updates. Check your internet connection.";
  if (/sha512|checksum|signature/i.test(s)) return 'The update download was damaged. It will be downloaded again on the next check.';
  if (/ENOSPC|disk/i.test(s)) return 'Not enough disk space to download the update.';
  return s.split('\n')[0] || 'Update failed';
}
function updateTaskFor(title, detail = '') {
  if (!updTask || updTask.state !== 'running') updTask = startTask({ kind: 'update', verb: 'Updating', title, detail });
  else updTask.update({ title, detail });
  return updTask;
}
function initUpdater() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { console.error('updater', e); setUpdate({ state: 'error', error: 'The updater is missing from this install. Reinstall Project Hub to get updates again.' }); return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => { setUpdate({ state: 'checking', error: null }); if (updManual) updateTaskFor('Checking for Project Hub updates'); });
  updater.on('update-available', i => {
    setUpdate({ state: 'downloading', version: i.version, percent: 0, error: null });
    updateTaskFor(`Downloading Project Hub ${i.version}`, 'Starting download…').update({ progress: 0 });
  });
  updater.on('update-not-available', () => {
    setUpdate({ state: 'latest', checkedAt: Date.now(), error: null });
    if (updTask && updTask.state === 'running') updTask.finish('ok', `Project Hub ${app.getVersion()} is the newest version`);
  });
  updater.on('download-progress', p => {
    const pct = Math.round(p.percent || 0);
    setUpdate({ state: 'downloading', percent: pct, transferred: p.transferred, total: p.total, speed: p.bytesPerSecond });
    updateTaskFor(`Downloading Project Hub ${updateState.version || ''}`.trim(), `${pct}% · ${mb(p.transferred || 0)} of ${mb(p.total || 0)}${p.bytesPerSecond ? ` · ${mb(p.bytesPerSecond)}/s` : ''}`).update({ progress: (p.percent || 0) / 100 });
  });
  updater.on('update-downloaded', i => {
    setUpdate({ state: 'ready', version: i.version, error: null });
    if (updTask) updTask.finish('ok', `Project Hub ${i.version} is ready`, 'Restart to finish updating. It also installs by itself when you quit.');
    notify('app', `Project Hub ${i.version} is ready`, 'Restart Project Hub to update. It also updates by itself the next time you quit.');
  });
  updater.on('error', e => {
    const msg = friendlyUpdateError(e);
    setUpdate({ state: 'error', error: msg, checkedAt: Date.now() });
    // Automatic checks fail quietly (the reason shows in Settings) and try again in 15 minutes.
    if (updTask && updTask.state === 'running') updTask.finish('error', updateState.version && /download/i.test(updTask.title) ? `Couldn't download Project Hub ${updateState.version}` : "Couldn't check for updates", msg);
    clearTimeout(updRetry);
    if (settings.autoUpdate) updRetry = setTimeout(() => runUpdateCheck(false), 15 * 60000);
  });
  setTimeout(() => runUpdateCheck(false), 20000);
  setInterval(() => runUpdateCheck(false), 3 * 3600 * 1000);
}
// One check at a time; a check that hangs is given up on after 2 minutes so it can't block the next one.
function runUpdateCheck(manual) {
  if (!updater) return Promise.resolve({ ok: false, error: 'Updates only work in the installed app' });
  if (!manual && !settings.autoUpdate) return Promise.resolve({ ok: true });
  if (updateState.state === 'ready') return Promise.resolve({ ok: true, ready: true });
  if (updateState.state === 'downloading') return Promise.resolve({ ok: true, downloading: true });
  if (manual) updManual = true;
  if (updCheckP) { if (manual && !(updTask && updTask.state === 'running')) updateTaskFor('Checking for Project Hub updates'); return updCheckP; }
  clearTimeout(updRetry);
  updManual = manual;
  if (manual) updateTaskFor('Checking for Project Hub updates');
  updCheckP = (async () => {
    try {
      await useGitHubLogin();
      let timer;
      await Promise.race([
        updater.checkForUpdates(),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timed out: network')), 120000); }),
      ]).finally(() => clearTimeout(timer));
      return { ok: true };
    } catch (e) {
      const msg = friendlyUpdateError(e);
      if (updateState.state !== 'error') setUpdate({ state: 'error', error: msg, checkedAt: Date.now() });
      if (updTask && updTask.state === 'running') updTask.finish('error', "Couldn't check for updates", msg);
      return { ok: false, error: msg };
    } finally { updCheckP = null; }
  })();
  return updCheckP;
}
const checkUpdates = () => runUpdateCheck(true);
async function installUpdate() {
  if (!updater || updateState.state !== 'ready') return { ok: false, error: 'No update is ready yet' };
  // Let pushes, clones and other jobs finish first, so restarting never cuts one off half-way.
  const t = startTask({ kind: 'update', verb: 'Updating', title: `Installing Project Hub ${updateState.version}` });
  const until = Date.now() + 3 * 60000;
  let busy;
  while ((busy = runningTasks().filter(x => x !== t)).length && Date.now() < until) {
    t.update({ detail: `Waiting for "${busy[0].title}" to finish first…` });
    await new Promise(r => setTimeout(r, 1000));
  }
  t.update({ detail: 'Project Hub will close and reopen by itself' });
  quitting = true;
  for (const s of serves.values()) { if (s.timer) clearTimeout(s.timer); if (s.proc) { endServeRecord(s); s.proc.kill(); } }
  clearTimeout(saveTimer);
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  setTimeout(() => {
    try { updater.quitAndInstall(true, true); } // silent install, reopen afterwards
    catch (e) { quitting = false; t.finish('error', "Couldn't install the update", friendlyUpdateError(e)); }
  }, 400);
  return { ok: true };
}

// ================================================================ hold shutdown until everything is committed and pushed
// When Windows starts shutting down / restarting / signing out, Project Hub asks it to wait (Windows shows
// "Project Hub is preventing shutdown"), runs the final commit-and-push, then carries on with what you chose.
// If Project Hub isn't running, the "AutoSync Shutdown" task still does a best-effort sync.
const shutdownSync = { running: false, done: false };
function onSessionEnding(e) {
  if (!config.shutdownSync || shutdownSync.done) return;
  const reasons = (e && e.reasons) || [];
  if (reasons.includes('critical')) return; // emergency shutdowns can't wait
  e.preventDefault();
  if (shutdownSync.running) return;
  shutdownSync.running = true;
  finalSyncThenContinue(reasons.includes('logoff') && !reasons.includes('shutdown'));
}
async function finalSyncThenContinue(logoff) {
  // Shut down or restart? Windows records the choice as event 1074 when you press the button.
  const kindP = psRun("$e=Get-WinEvent -FilterHashtable @{LogName='System';Id=1074} -MaxEvents 1 -ErrorAction SilentlyContinue; if($e -and ((Get-Date)-$e.TimeCreated).TotalMinutes -lt 10 -and $e.Message -match 'restart'){'restart'}else{'shutdown'}", 15000);
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Shutdown'], { windowsHide: true, stdio: 'ignore' });
  await new Promise(res => {
    const t = setTimeout(() => { try { child.kill(); } catch { /* gone */ } res(); }, 8 * 60 * 1000); // never hold Windows for more than 8 minutes
    child.on('exit', () => { clearTimeout(t); res(); });
    child.on('error', () => { clearTimeout(t); res(); });
  });
  const kind = ((await kindP).out || '').trim();
  shutdownSync.done = true;
  quitting = true;
  for (const s of serves.values()) { if (s.timer) clearTimeout(s.timer); if (s.proc) { endServeRecord(s); s.proc.kill(); } }
  clearTimeout(saveTimer);
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  const args = logoff ? ['/l'] : kind === 'restart' ? ['/r', '/t', '0'] : ['/s', '/t', '0'];
  spawn('shutdown.exe', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

// ================================================================ window / tray
function showWindow() {
  if (!win || win.isDestroyed()) createWindow(true);
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}
function createWindow(show) {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1040, minHeight: 640, show: false,
    backgroundColor: '#0c0e13', title: 'Project Hub', icon: ICON_PNG, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (show) win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('query-session-end', onSessionEnding);
  win.on('close', e => {
    if (quitting) return;
    if (!settings.closeToTray) { quitApp(); return; }
    e.preventDefault();
    win.hide();
    if (!settings.trayHintShown) {
      settings.trayHintShown = true; saveSettings();
      notify('app', 'Project Hub is still running', 'Rojo serves keep going in the background. Right-click the tray icon to quit.');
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
  const now = publicTasks().find(t => t.state === 'running');
  const tip = now ? `Project Hub · ${now.title}` : `Project Hub${running ? ` · ${running} Rojo serve${running > 1 ? 's' : ''}` : ''}${paused ? ' · AutoSync paused' : ''}`;
  tray.setToolTip(tip.length > 120 ? tip.slice(0, 119) + '…' : tip);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Project Hub', click: showWindow },
    { type: 'separator' },
    { label: 'Sync all now', click: () => autosyncAction('run') },
    { label: 'Commit all now', click: () => autosyncAction('commit') },
    { label: 'Pull all now', click: () => autosyncAction('pull') },
    { label: paused ? 'Resume AutoSync' : 'Pause AutoSync', click: () => autosyncAction(paused ? 'resume' : 'pause') },
    { type: 'separator' },
    { label: running ? `${running} Rojo serve${running > 1 ? 's' : ''} running` : 'No Rojo serves running', enabled: false },
    { label: 'Stop all serves', enabled: running > 0, click: stopAll },
    { type: 'separator' },
    { label: 'Close everything…', click: () => { showWindow(); send('ui:closeEverything'); } },
    { label: 'Quit Project Hub', click: quitApp },
  ]));
}
function quitApp() {
  quitting = true;
  for (const s of serves.values()) { if (s.timer) clearTimeout(s.timer); if (s.proc) { endServeRecord(s); s.proc.kill(); } }
  clearTimeout(saveTimer);
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  app.quit();
}
function ensureIcons() {
  if (app.isPackaged) return; // icons ship inside the app
  fs.mkdirSync(ASSETS, { recursive: true });
  if (!fs.existsSync(ICON_PNG)) fs.writeFileSync(ICON_PNG, makeIconPng(256));
  if (!fs.existsSync(ICON_ICO)) fs.writeFileSync(ICON_ICO, makeIco([16, 24, 32, 48, 64, 256]));
}
function ensureShortcuts() {
  if (app.isPackaged) return; // the installer makes the shortcuts
  const opts = { target: process.execPath, args: `"${__dirname}"`, cwd: __dirname, icon: ICON_ICO, iconIndex: 0, appUserModelId: APP_ID, description: 'Code editor, git, AutoSync and Rojo hub for Roblox projects' };
  const startMenu = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Project Hub.lnk');
  const desktop = path.join(app.getPath('desktop'), 'Project Hub.lnk');
  try {
    // Always keep the Start menu shortcut pointing at this copy of the app; only create the desktop one once.
    shell.writeShortcutLink(startMenu, fs.existsSync(startMenu) ? 'replace' : 'create', opts);
    if (!settings.shortcutsCreated) shell.writeShortcutLink(desktop, 'create', opts);
    else if (fs.existsSync(desktop)) shell.writeShortcutLink(desktop, 'replace', opts);
    settings.shortcutsCreated = true; saveSettings();
  } catch (e) { console.error('shortcuts', e); }
}
function applyLoginItem() {
  const hidden = settings.startHidden ? ['--hidden'] : [];
  app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows, path: process.execPath, args: app.isPackaged ? hidden : [__dirname, ...hidden] });
  // Remove the start-up entry left by the old unpackaged build.
  if (app.isPackaged) run('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'MangoDaDev.ProjectHub', '/f']);
}
function setSettings(patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (k === 'dismissed') { if (v && typeof v === 'object') settings.dismissed = v; continue; }
    if (!(k in SETTING_DEFAULTS)) continue;
    const d = SETTING_DEFAULTS[k];
    if (typeof d === 'boolean') settings[k] = !!v;
    else if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) settings[k] = n; }
  }
  settings.restartMaxDelay = Math.min(600, Math.max(2, settings.restartMaxDelay));
  settings.scanIntervalMin = Math.min(60, Math.max(1, settings.scanIntervalMin));
  settings.rojoBasePort = Math.min(65000, Math.max(1024, Math.round(settings.rojoBasePort)));
  settings.editorFontSize = Math.min(28, Math.max(9, settings.editorFontSize));
  settings.editorTabSize = Math.min(8, Math.max(1, Math.round(settings.editorTabSize)));
  saveSettings();
  if ('startWithWindows' in patch || 'startHidden' in patch) applyLoginItem();
  if ('scanIntervalMin' in patch) scheduleScans();
  if ('autoConnectStudio' in patch) syncAllPriorEndpoints();
  if (patch.claudeMcp) ensureClaudeMcp();
  if ('rojoReconnect' in patch) ensureRojoPlugin();
  if (patch.autoRestart === false) {
    // Remember what was waiting to retry, so turning it back on picks those serves up again.
    for (const s of serves.values()) if (s.timer) { clearTimeout(s.timer); s.timer = null; s.wantRunning = false; s.pausedByToggle = true; s.status = 'error'; s.retryAt = null; emitServe(s.key); }
  }
  if (patch.autoRestart === true) {
    for (const s of serves.values()) if (s.pausedByToggle && !s.proc) { s.pausedByToggle = false; startServe(s.key); }
  }
  return publicSettings();
}

// ================================================================ IPC
const handlers = {
  'app:init': () => ({
    projects: [...projects.values()], rojo: rojoList(), log: logEntries, autosync: autosyncState, scanning, tasks: publicTasks(),
    settings: publicSettings(), config, places: publicLinks(), customIcons: customIcons(), firstRun: FIRST_RUN && !settings.welcomed,
    paths: { projects: PROJECTS_DIR, autosync: AUTOSYNC_DIR, log: LOG_FILE, script: SCRIPT, config: CONFIG_FILE },
  }),
  'git:rescan': () => { scanAll(); return true; },
  'autosync:action': kind => autosyncAction(kind),
  'config:set': patch => setConfig(patch),
  'config:pickFolder': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose your projects folder', defaultPath: fs.existsSync(config.projectsDir) ? config.projectsDir : HOME, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
    return setConfig({ projectsDir: r.filePaths[0] });
  },
  'settings:set': patch => setSettings(patch),
  'project:sync': name => syncProject(name),
  'project:commit': (name, msg, push) => commitProject(name, msg, push),
  'project:push': name => pushProject(name),
  'project:pull': name => pullProject(name),
  'project:vscode': p => openVSCode(p),
  'project:terminal': p => openTerminal(p),
  'project:wally': name => track({ kind: 'tool', project: name, verb: 'Installing', title: `Installing Wally packages for ${name}`, doneTitle: `Wally packages installed for ${name}`, failTitle: `Wally install failed for ${name}` }, () => wallyInstall(name)),
  'git:fileAt': (name, rev, rel) => fileAt(name, rev, rel),
  'git:commitFiles': (name, hash) => commitFiles(name, hash),
  'git:fileLog': (name, rel) => fileLog(name, rel),
  'git:moreCommits': (name, skip) => moreCommits(name, skip),
  'git:restore': (name, rev, rel) => restoreFile(name, rev, rel),
  'git:discard': (name, rel, untracked) => discardFile(name, rel, untracked),
  'search:files': name => listAllFiles(name),
  'search:text': (name, q, opts) => searchText(name, q, opts),
  'rojo:start': key => startServe(key),
  'rojo:stop': key => stopServe(key),
  'rojo:restart': key => restartServe(key),
  'rojo:stopAll': () => stopAll(),
  'everything:preview': () => closeEverythingPreview(),
  'everything:close': () => closeEverything(),
  'rojo:setPort': (key, port) => setPort(key, port),
  'rojo:fixClashes': () => fixClashes(),
  'rojo:logs': key => getServe(key).logs,
  'rojo:refresh': () => refreshRojoProjects(),
  'rojo:build': key => { const n = String(key).split('/')[0]; return track({ kind: 'tool', project: n, verb: 'Building', title: `Building ${n} with Rojo`, doneTitle: `Built ${n}, opening it in Studio`, failTitle: `Rojo build failed for ${n}` }, () => buildPlace(key)); },
  'place:detect': () => detectPlaces(),
  'place:link': (name, input) => linkPlace(name, input),
  'place:unlink': name => unlinkPlace(name),
  'place:open': name => openPlace(name),
  'studio:openConnect': name => track({ kind: 'studio', project: name, verb: 'Opening', title: `Getting the latest code and opening ${name} in Studio`, doneTitle: `Opened ${name} in Studio`, failTitle: `Couldn't open ${name} in Studio` }, () => openAndConnect(name)),
  'git:init': name => track({ kind: 'git', project: name, verb: 'Setting up', title: `Turning on version history for ${name}`, doneTitle: `Version history is on for ${name}`, failTitle: `Couldn't turn on version history for ${name}` }, t => withProject(name, t, () => gitInit(name))),
  'git:createRemote': (name, vis, repoName) => track({ kind: 'git', project: name, verb: 'Uploading', title: `Creating a GitHub repo for ${name} and uploading it`, doneTitle: `${name} is on GitHub now`, failTitle: `Couldn't put ${name} on GitHub` }, t => withProject(name, t, () => ghCreateRepo(name, vis, repoName))),
  'git:connect': (name, url) => track({ kind: 'git', project: name, verb: 'Connecting', title: `Connecting ${name} to GitHub`, doneTitle: `${name} is connected to GitHub`, failTitle: `Couldn't connect ${name} to GitHub` }, t => withProject(name, t, () => connectRemote(name, url))),
  'git:disconnect': name => disconnectRemote(name),
  'git:branches': name => branches(name),
  'git:switch': (name, branch, create) => track({ kind: 'git', project: name, verb: 'Switching', title: `Switching ${name} to ${branch}`, doneTitle: `${name} is on ${branch} now`, failTitle: `Couldn't switch ${name} to ${branch}` }, t => withProject(name, t, () => switchBranch(name, branch, create))),
  'gh:repos': force => ghRepos(force),
  'gh:clone': (nwo, folder) => { const n = String(nwo).split('/').pop(); return track({ kind: 'git', project: folder || n, verb: 'Downloading', title: `Downloading ${n} from GitHub`, failTitle: `Couldn't download ${n}` }, t => ghClone(nwo, folder, t)); },
  'gh:visibility': (name, vis) => setVisibility(name, vis),
  'gh:info': name => repoInfo(name),
  'project:delete': name => deleteProject(name),
  'icon:set': name => setCustomIcon(name),
  'icon:clear': name => clearCustomIcon(name),
  'setup:status': () => setupStatus(),
  'setup:action': kind => setupAction(kind),
  'templates:list': () => listTemplates(),
  'templates:add': () => addTemplate(),
  'templates:remove': file => removeTemplate(file),
  'project:create': opts => { const n = String((opts && opts.name) || 'project').trim(); return track({ kind: 'job', verb: 'Creating', title: `Creating ${n}`, doneTitle: `Created ${n}`, failTitle: `Couldn't create ${n}` }, t => createProject(opts, t)); },
  'app:version': () => app.getVersion(),
  'app:welcomed': () => { settings.welcomed = true; saveSettings(); return true; },
  'update:status': () => updateState,
  'tasks:list': () => publicTasks(),
  'update:check': () => checkUpdates(),
  'update:install': () => installUpdate(),
  'studio:openFile': async p => { const f = safePath(p); if (!/\.rbxlx?$/i.test(f)) return { ok: false, error: 'Not a Roblox place file' }; const err = await shell.openPath(f); return { ok: !err, error: err || null }; },
  'fs:list': dir => listDir(dir),
  'fs:read': file => readFileForEdit(file),
  'fs:write': (file, text, mtime, eol, bom) => writeText(file, text, mtime, eol, bom),
  'fs:create': (dir, name, isDir) => createEntry(dir, name, isDir),
  'fs:rename': (from, name) => renameEntry(from, name),
  'fs:trash': p => trashEntry(p),
  'shell:open': async p => { const err = await shell.openPath(safePath(p)); return { ok: !err, error: err || null }; },
  'shell:reveal': p => { shell.showItemInFolder(safePath(p)); return { ok: true }; },
  'shell:external': url => { if (/^https:\/\/(github\.com|create\.roblox\.com|www\.roblox\.com)\//.test(String(url))) shell.openExternal(url); return { ok: true }; },
  'app:quit': () => quitApp(),
};
for (const [ch, fn] of Object.entries(handlers)) ipcMain.handle(ch, (_e, ...args) => fn(...args));

// ================================================================ lifecycle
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

  initUpdater();
  await ensureAutoSync();
  if (!config.githubUser) ghUser().then(u => { if (u) { config.githubUser = u; writeConfig(); send('config:update', config); } });
  loadLog(true);
  fs.watchFile(LOG_FILE, { interval: 1500 }, () => loadLog(false));
  // Live AutoSync progress: status.json changes at every step of a sync.
  clearStaleLock();
  readSyncStatus();
  fs.watchFile(STATUS_FILE, { interval: 600 }, () => readSyncStatus());
  setInterval(readSyncStatus, 5000); // also notices a sync that died without cleaning up
  refreshAutosync();
  setInterval(refreshAutosync, 15000);

  await refreshRojoProjects();
  ensureRojoPlugin();
  for (const key of [...settings.serving]) {
    if (rojoProjects.has(key)) startServe(key, true);
    else setServing(key, false);
  }
  scanAll();
  scheduleScans();
  detectPlaces().catch(e => console.error('detectPlaces', e));
  setInterval(() => detectPlaces().catch(() => {}), 5 * 60 * 1000);
  // Mark logs from before this launch as seen, then watch Studio every few seconds.
  try { for (const f of fs.readdirSync(STUDIO_LOGS)) if (Date.now() - fs.statSync(path.join(STUDIO_LOGS, f)).mtimeMs > 5 * 60000) seenStudioLogs.add(f); } catch { /* no Studio */ }
  setInterval(() => studioWatch().catch(e => console.error('studioWatch', e)), 8000);
  // A new Studio log = Studio just started: look a few times over the next seconds (while it opens the game)
  // instead of waiting for the 8s timer, so its Rojo is serving by the time the plugin checks.
  try {
    let last = 0;
    fs.watch(STUDIO_LOGS, (ev, f) => {
      if (ev !== 'rename' || !/_Studio_.*\.log$/i.test(f || '') || Date.now() - last < 3000) return;
      last = Date.now();
      for (const ms of [1500, 3000, 5000, 8000, 12000]) setTimeout(() => studioWatch().catch(() => {}), ms);
    });
  } catch { /* no Studio logs folder yet */ }
  ensureClaudeMcp();
});
