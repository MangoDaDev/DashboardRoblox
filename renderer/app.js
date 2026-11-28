'use strict';
/* global hub, highlightCode */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ icons
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  server: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><line x1="6" y1="7" x2="6.01" y2="7"/><line x1="6" y1="17" x2="6.01" y2="17"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  folderOpen: '<path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  commit: '<circle cx="12" cy="12" r="4"/><line x1="1.05" y1="12" x2="7" y2="12"/><line x1="17.01" y1="12" x2="22.96" y2="12"/>',
  pull: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  push: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  x: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  text: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  chev: '<polyline points="9 18 15 12 9 6"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/>',
};
const ic = (n, s = 16) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

// ------------------------------------------------------------------ state
const S = {
  view: 'projects', projects: new Map(), rojo: new Map(), log: [], autosync: null, settings: {}, paths: {}, scanning: false,
  selected: null, search: '', pfilter: 'all', psort: 'recent', rfilter: 'all', afilter: 'all', activityLimit: 40,
  logsOpen: new Set(), rojoLogs: new Map(),
  lastRun: new Map(), // project -> entries from the latest sync run it appeared in
  files: { project: null, expanded: new Set(), cache: new Map(), loading: new Set(), selected: null, preview: null, previewLoading: false, editing: false, draft: '', dirty: false },
};

// ------------------------------------------------------------------ helpers
function ago(t) {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24); if (d < 30) return `${d}d ago`;
  return new Date(t).toLocaleDateString();
}
function until(t) {
  const s = Math.max(0, Math.round((t - Date.now()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60); if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function dayTime(t) {
  const d = new Date(t), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  const day = d.toDateString() === now.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${clock(t)}`;
}
function fmtSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}
function tick() {
  for (const el of document.querySelectorAll('[data-ago]')) el.textContent = ago(+el.dataset.ago);
  for (const el of document.querySelectorAll('[data-until]')) el.textContent = until(+el.dataset.until);
  for (const el of document.querySelectorAll('[data-since]')) el.textContent = dur(Date.now() - +el.dataset.since);
}
function setHTML(el, html) { if (el && el._html !== html) { el.innerHTML = html; el._html = html; } }
function patchList(container, items, keyFn, renderFn) {
  if (!container) return;
  const existing = new Map([...container.children].map(el => [el.dataset.key, el]));
  let prev = null;
  const make = (key, html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const n = t.content.firstElementChild; n.dataset.key = key; n._html = html; return n; };
  for (const item of items) {
    const key = keyFn(item), html = renderFn(item);
    let el = existing.get(key);
    if (!el) el = make(key, html);
    else {
      existing.delete(key);
      if (el._html !== html && !el.contains(document.activeElement)) { const n = make(key, html); el.replaceWith(n); el = n; }
    }
    const want = prev ? prev.nextElementSibling : container.firstElementChild;
    if (want !== el) container.insertBefore(el, want);
    prev = el;
  }
  for (const el of existing.values()) el.remove();
}
function toast(msg, level = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.innerHTML = `${ic(level === 'error' ? 'x' : level === 'ok' ? 'check' : 'zap', 16)}<div>${esc(msg)}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), level === 'error' ? 7000 : 3500);
}
async function act(channel, okMsg, ...args) {
  try {
    const r = await hub.invoke(channel, ...args);
    if (r && r.ok === false) toast(r.error || 'Something went wrong', 'error');
    else if (okMsg) toast(okMsg, 'ok');
    return r;
  } catch (err) {
    toast(String(err && err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
    return { ok: false };
  }
}
const hue = name => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = (name, cls = '') => `<div class="avatar ${cls}" style="--h:${hue(name)}">${esc(((name.match(/[A-Za-z0-9]/) || ['?'])[0]).toUpperCase())}</div>`;
const badge = (level, icon, text) => `<span class="badge ${level}">${icon ? ic(icon, 11) : ''}${esc(text)}</span>`;
const projLabel = r => r.file === 'default.project.json' ? r.name : `${r.name} (${r.file.replace(/\.project\.json$/i, '')})`;
const rel = (root, p) => p.slice(root.length + 1).replace(/\\/g, '/');

// ------------------------------------------------------------------ derived data
// Problems come from the latest finished sync only, so old one-off warnings don't stick around.
function indexLog() {
  S.lastRun = new Map();
  const runs = buildRuns(); // newest first
  const latest = runs.find(r => r.start && r.end) || runs[0];
  if (!latest) return;
  for (const e of latest.entries) {
    if (!e.project) continue;
    if (!S.lastRun.has(e.project)) S.lastRun.set(e.project, []);
    S.lastRun.get(e.project).push(e);
  }
}
const projectProblems = name => (S.lastRun.get(name) || []).filter(e => e.level === 'error' || e.level === 'warn');
function problemLabel(e) {
  if (e.kind === 'conflict') return 'Conflict';
  if (e.kind === 'push') return 'Push failed';
  if (e.kind === 'commit') return e.level === 'error' ? 'Commit failed' : 'Big file skipped';
  if (e.kind === 'clone') return e.level === 'error' ? 'Clone failed' : 'Not linked to GitHub';
  if (e.kind === 'skip') return 'Skipped';
  return 'Problem';
}
function problemHelp(e) {
  if (e.kind === 'conflict') return 'Your commits and GitHub both changed the same files. AutoSync won\'t touch this repo until you merge it by hand.';
  if (e.kind === 'clone' && /already exists/.test(e.text)) return 'There is a GitHub repo with the same name as this folder, but the folder isn\'t connected to it, so nothing here gets pushed.';
  if (e.kind === 'commit' && e.level === 'warn') return 'Files over 50 MB are left out of commits so pushes don\'t fail. Add them to .gitignore to silence this.';
  if (e.kind === 'push') return 'The commits are saved on this PC. AutoSync will try pushing again on the next run.';
  return '';
}
function pinfo(p) {
  if (p.pending) return { badges: ['<span class="skel" style="width:70px"></span>'], attention: false, probs: [] };
  if (p.gitType !== 'repo') return { badges: [badge('', '', p.gitType === 'worktree' ? 'Worktree' : 'No git')], attention: false, probs: [] };
  const probs = projectProblems(p.name);
  const errs = probs.filter(e => e.level === 'error'), warns = probs.filter(e => e.level === 'warn');
  const b = [];
  if (p.inProgress) b.push(badge('error', 'alert', 'Merge in progress'));
  if (errs.length) b.push(badge('error', 'alert', problemLabel(errs[0])));
  else if (warns.length) b.push(badge('warn', 'alert', problemLabel(warns[0])));
  if (p.changeCount) b.push(badge('warn', 'edit', `${p.changeCount}`));
  if (p.ahead) b.push(badge('info', 'up', `${p.ahead}`));
  if (p.behind) b.push(badge('info', 'down', `${p.behind}`));
  if (!p.remote) b.push(badge('', '', 'Local only'));
  if (!b.length) b.push(badge('ok', 'check', 'Synced'));
  return { badges: b, attention: !!(errs.length || warns.length || p.inProgress), probs };
}
// Most recently worked on first (last commit, uncommitted file or place save).
const lastWorked = name => { const p = S.projects.get(name); return p ? (p.lastWorked || p.lastCommitTime || 0) : 0; };
const byRecent = (a, b) => (lastWorked(b.name) - lastWorked(a.name)) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
const rojoFor = name => [...S.rojo.values()].filter(r => r.name === name);
const isActive = r => ['running', 'starting', 'restarting'].includes(r.serve && r.serve.status);
const runningCount = () => [...S.rojo.values()].filter(r => r.serve && r.serve.running).length;
function clashGroups() {
  const by = new Map();
  for (const r of S.rojo.values()) { if (!by.has(r.port)) by.set(r.port, []); by.get(r.port).push(r); }
  return [...by.entries()].filter(([, g]) => g.length > 1).sort((a, b) => a[0] - b[0]);
}

// ------------------------------------------------------------------ rendering core
let raf = 0;
function render() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderAll(); }); }
function renderAll() {
  renderNav();
  renderSync();
  const v = VIEWS[S.view];
  $('#view-title').textContent = v.title;
  $('#view-sub').textContent = v.sub();
  setHTML($('#top-actions'), v.actions());
  v.update();
  tick();
}
function setView(name) {
  S.view = name;
  const v = VIEWS[name];
  const el = $('#view');
  el.className = 'view' + (v.fill ? ' fill' : '');
  el.innerHTML = v.shell();
  el._html = null;
  if (v.mount) v.mount();
  renderAll();
}
const NAV = [['projects', 'Projects', 'grid'], ['rojo', 'Rojo', 'server'], ['activity', 'Activity', 'activity'], ['files', 'Files', 'folder'], ['settings', 'Settings', 'sliders']];
function renderNav() {
  const attention = [...S.projects.values()].filter(p => pinfo(p).attention).length;
  const running = runningCount();
  const counts = { projects: attention ? [attention, 'red'] : null, rojo: running ? [running, 'green'] : null };
  setHTML($('#nav'), NAV.map(([k, label, icon]) => {
    const c = counts[k];
    return `<button class="nav ${S.view === k ? 'active' : ''}" data-action="nav" data-v="${k}">${ic(icon, 17)}${label}<span class="count ${c ? c[1] : ''}">${c ? c[0] : ''}</span></button>`;
  }).join(''));
}
function lastRunInfo() {
  let start = null, problems = 0;
  for (let i = S.log.length - 1; i >= 0; i--) {
    const e = S.log[i];
    if (e.kind === 'start') { start = e; break; }
    if (e.level === 'error') problems++;
  }
  return { start, problems };
}
function renderSync() {
  const a = S.autosync;
  let dot = 'info', label = 'Checking AutoSync…';
  if (a) {
    if (a.state === 'Running') { dot = 'info pulse'; label = 'Syncing now…'; }
    else if (a.state === 'Disabled') { dot = 'warn'; label = 'AutoSync paused'; }
    else if (a.state === 'Missing') { dot = 'error'; label = 'AutoSync not set up'; }
    else { dot = 'ok'; label = 'AutoSync on'; }
  }
  const { start, problems } = lastRunInfo();
  const meta = [];
  if (a && a.next && a.state === 'Ready') meta.push(`<span>Next sync in <b data-until="${a.next}"></b></span>`);
  if (start) meta.push(`<span>Last sync <span data-ago="${start.time}"></span>${problems ? ` · <span style="color:var(--red)">${problems} problem${problems > 1 ? 's' : ''}</span>` : ''}</span>`);
  const paused = a && a.state === 'Disabled';
  setHTML($('#sync-card'), `
    <div class="head"><span class="dot ${dot}"></span>${label}</div>
    <div class="meta">${meta.join('') || '<span>Waiting for first sync</span>'}</div>
    <div class="row">
      <button class="btn sm" data-action="sync-now" ${a && a.state === 'Running' ? 'disabled' : ''}>${ic('refresh', 13)}Sync now</button>
      <button class="btn sm" data-action="${paused ? 'sync-resume' : 'sync-pause'}" title="${paused ? 'Turn AutoSync back on' : 'Stop AutoSync until you resume it'}">${ic(paused ? 'play' : 'pause', 13)}${paused ? 'Resume' : 'Pause'}</button>
    </div>`);
}

// ------------------------------------------------------------------ views
const VIEWS = {};

// ---- Projects
VIEWS.projects = {
  title: 'Projects', fill: true,
  sub: () => `${[...S.projects.values()].filter(p => p.gitType === 'repo').length} git repos in ${S.paths.projects || 'Roblox Projects'}`,
  actions: () => `<button class="btn" data-action="rescan" ${S.scanning ? 'disabled' : ''}>${S.scanning ? `<span class="spin" style="display:inline-flex">${ic('refresh', 14)}</span>Scanning…` : `${ic('refresh', 14)}Refresh`}</button>`,
  shell: () => `
    <div class="stats" id="stats"></div>
    <div class="toolbar">
      <div class="search">${ic('search', 15)}<input id="q" placeholder="Search projects…" value="${esc(S.search)}" spellcheck="false"></div>
      <div class="seg" id="pfilter"></div>
      <div class="spacer"></div>
      <div class="seg" id="psort"></div>
    </div>
    <div class="split"><div class="list" id="plist"></div><div class="detail" id="pdetail"></div></div>`,
  mount() { $('#q').addEventListener('input', e => { S.search = e.target.value; render(); }); },
  update() {
    const all = [...S.projects.values()];
    const repos = all.filter(p => p.gitType === 'repo');
    const attention = all.filter(p => pinfo(p).attention).length;
    const dirty = repos.filter(p => p.changeCount).length;
    const running = runningCount();
    const stat = (cls, icon, n, label) => `<div class="stat ${cls}"><div class="ico">${ic(icon, 18)}</div><div><b>${n}</b><span>${label}</span></div></div>`;
    setHTML($('#stats'), [
      stat('accent', 'grid', repos.length, 'Git projects'),
      attention ? stat('error', 'alert', attention, 'Need attention') : stat('ok', 'check', '0', 'Need attention'),
      stat(dirty ? 'warn' : '', 'edit', dirty, 'With uncommitted changes'),
      stat(running ? 'ok' : '', 'server', running, 'Rojo serving'),
    ].join(''));
    const seg = (id, key, opts) => setHTML($(id), opts.map(([v, l]) => `<button class="${S[key] === v ? 'on' : ''}" data-action="seg" data-k="${key}" data-v="${v}">${l}</button>`).join(''));
    seg('#pfilter', 'pfilter', [['all', 'All'], ['attention', `Needs attention${attention ? ` (${attention})` : ''}`], ['changes', 'Uncommitted']]);
    seg('#psort', 'psort', [['recent', 'Recent'], ['name', 'Name']]);

    const q = S.search.trim().toLowerCase();
    let items = all.filter(p => !q || p.name.toLowerCase().includes(q));
    if (S.pfilter === 'attention') items = items.filter(p => pinfo(p).attention);
    if (S.pfilter === 'changes') items = items.filter(p => p.changeCount);
    if (S.psort === 'recent') items.sort(byRecent);
    else items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const list = $('#plist');
    if (!items.length) setHTML(list, `<div class="empty" data-key="__empty">${all.length ? 'No projects match.' : 'Loading projects…'}</div>`);
    else { if (list.firstElementChild && list.firstElementChild.dataset.key === '__empty') { list.innerHTML = ''; list._html = null; } patchList(list, items, p => p.name, projectRow); }
    setHTML($('#pdetail'), projectDetail(S.projects.get(S.selected)));
  },
};
function projectRow(p) {
  const i = pinfo(p);
  const c = p.commits && p.commits[0];
  const serving = rojoFor(p.name).filter(r => r.serve && r.serve.status === 'running').map(r => badge('ok', 'server', `:${r.serve.port}`)).join('');
  let sub;
  if (p.pending) sub = 'Scanning…';
  else if (c) sub = `${esc(c.subject)} · <span data-ago="${c.time}"></span>`;
  else if (p.gitType === 'repo') sub = 'No commits yet';
  else sub = p.gitType === 'worktree' ? 'Git worktree · AutoSync skips it' : 'Not a git repo';
  const branch = p.branch && !['main', 'master'].includes(p.branch) ? `<span class="chip">${esc(p.branch)}</span>` : '';
  return `<div class="prow ${S.selected === p.name ? 'sel' : ''} ${!p.pending && p.gitType !== 'repo' ? 'dim' : ''}" data-action="select" data-name="${esc(p.name)}">
    ${avatar(p.name)}
    <div class="pmain"><div class="pname">${esc(p.name)}${branch}</div><div class="psub">${sub}</div></div>
    <div class="badges">${serving}${i.badges.join('')}</div>
  </div>`;
}
function projectDetail(p) {
  if (!p) return `<div class="empty"><div><div class="big">${ic('grid', 42)}</div>Pick a project to see its commits, changes,<br>Studio places and sync activity.</div></div>`;
  const i = pinfo(p);
  const isRepo = p.gitType === 'repo';
  const places = p.places || [];
  const rojos = rojoFor(p.name);
  const acts = [];
  if (places.length) acts.push(`<button class="btn primary" data-action="studio" data-path="${esc(places[0].path)}" title="${esc(places[0].rel)}">${ic('box', 14)}Open in Studio</button>`);
  for (const r of rojos) {
    acts.push(isActive(r)
      ? `<button class="btn" data-action="rojo-stop" data-key="${esc(r.key)}">${ic('stop', 13)}Stop Rojo :${r.port}</button>`
      : `<button class="btn" data-action="rojo-start" data-key="${esc(r.key)}">${ic('play', 13)}Serve Rojo :${r.port}</button>`);
  }
  acts.push(`<button class="btn" data-action="browse" data-name="${esc(p.name)}">${ic('folderOpen', 14)}Browse files</button>`);
  acts.push(`<button class="btn" data-action="open" data-path="${esc(p.dir)}">${ic('external', 14)}Explorer</button>`);
  if (p.github) acts.push(`<button class="btn" data-action="github" data-url="${esc(p.github)}">${ic('github', 14)}GitHub</button>`);

  const seen = new Set();
  const banners = (i.probs || []).filter(e => !seen.has(e.text) && seen.add(e.text)).map(e => `
    <div class="banner ${e.level}">${ic('alert', 17)}<div class="grow"><b>${esc(e.text)}</b>${problemHelp(e) ? `<div style="margin-top:3px">${esc(problemHelp(e))}</div>` : ''}</div></div>`).join('');

  let body = '';
  if (isRepo) {
    const c0 = p.commits && p.commits[0];
    body += `<div class="dstats">
      <div><b>${p.changeCount || 0}</b><span>uncommitted files</span></div>
      <div><b>${p.ahead || 0}</b><span>commits to push</span></div>
      <div><b>${p.behind || 0}</b><span>commits to pull</span></div>
      <div><b>${c0 ? `<span data-ago="${c0.time}"></span>` : '–'}</b><span>last commit</span></div></div>`;
    if (p.changeCount) {
      body += `<h3>Uncommitted changes <span class="badge warn">${p.changeCount}</span><span class="faint" style="text-transform:none;letter-spacing:0;font-weight:400">AutoSync commits these on its next run</span></h3><ul class="ul">${p.changes.slice(0, 40).map(c => {
        const x = c.xy === '??' ? 'U' : c.xy === 'UU' ? 'C' : (c.xy.replace(/\./g, '')[0] || 'M');
        const isDir = c.path.endsWith('/');
        return `<li class="${isDir ? '' : 'click'}" ${isDir ? '' : `data-action="openfile" data-name="${esc(p.name)}" data-rel="${esc(c.path)}"`}><span class="xy ${x}">${x}</span><span class="grow mono" style="font-size:12.5px">${esc(c.path)}</span></li>`;
      }).join('')}${p.changeCount > 40 ? `<li class="faint">…and ${p.changeCount - 40} more</li>` : ''}</ul>`;
    }
  }
  if (places.length) {
    body += `<h3>Studio places <span class="badge">${places.length}</span></h3><ul class="ul">${places.slice(0, 10).map(pl => `
      <li><span style="color:#ff9a62;display:inline-flex">${ic('box', 14)}</span><span class="grow">${esc(pl.rel)}</span><span class="when">${fmtSize(pl.size)} · <span data-ago="${pl.mtime}"></span></span>
      <button class="btn sm" data-action="studio" data-path="${esc(pl.path)}">Open in Studio</button></li>`).join('')}</ul>`;
  }
  if (isRepo && p.commits && p.commits.length) {
    body += `<h3>Recent commits</h3><ul class="ul">${p.commits.slice(0, 15).map(c => {
      const auto = /^auto: /.test(c.subject);
      return `<li><span class="chip">${esc(c.short)}</span><span class="grow ${auto ? 'faint' : ''}">${auto ? 'AutoSync snapshot' : esc(c.subject)}</span><span class="when" title="${esc(new Date(c.time).toLocaleString())}" data-ago="${c.time}"></span></li>`;
    }).join('')}</ul>`;
  }
  const acts2 = S.log.filter(e => e.project === p.name).slice(-12).reverse();
  if (acts2.length) {
    body += `<h3>AutoSync activity</h3><ul class="ul">${acts2.map(e => `<li><span class="dot ${e.level === 'info' ? '' : e.level}"></span><span class="grow">${esc(e.text)}</span><span class="when">${esc(dayTime(e.time))}</span></li>`).join('')}</ul>`;
  }
  const sub = isRepo ? `${ic('commit', 13)} ${esc(p.branch || '?')}${p.upstream ? ` → ${esc(p.upstream)}` : ' · no GitHub remote'}` : (p.gitType === 'worktree' ? 'Git worktree (AutoSync skips these)' : 'Not a git repo, so AutoSync ignores it');
  return `
    <div class="dhead">${avatar(p.name, 'lg')}<div style="min-width:0"><h2>${esc(p.name)}</h2><div class="muted" style="font-size:12.5px">${sub}</div></div></div>
    <div class="dactions">${acts.join('')}</div>
    ${banners}${body}`;
}

// ---- Rojo
VIEWS.rojo = {
  title: 'Rojo', fill: false,
  sub: () => `${runningCount()} serving · ${S.rojo.size} Rojo project${S.rojo.size === 1 ? '' : 's'}`,
  actions: () => `<button class="btn" data-action="rojo-refresh">${ic('refresh', 14)}Refresh</button>`,
  shell: () => `
    <div id="clash"></div>
    <div class="toolbar">
      <div class="seg" id="rfilter"></div>
      <div class="spacer"></div>
      <label class="toggle"><input type="checkbox" data-setting="autoRestart"><span class="sw"></span>Auto re-serve if Rojo crashes</label>
      <button class="btn danger sm" data-action="rojo-stopall">${ic('stop', 13)}Stop all</button>
    </div>
    <div class="table"><div class="thead"><div>Project</div><div>Port</div><div>Status</div><div></div></div><div id="rrows"></div></div>
    <p class="hint">To connect: open the place in Studio, open the Rojo plugin, type the port shown here and press Connect. Ports are saved as <span class="mono">servePort</span> in the project's .project.json, so AutoSync commits the change. Serving projects start again by themselves the next time Project Hub opens.</p>`,
  update() {
    const cb = $('#view [data-setting="autoRestart"]');
    if (cb) cb.checked = !!S.settings.autoRestart;
    const groups = clashGroups();
    const n = groups.reduce((s, [, g]) => s + g.length, 0);
    setHTML($('#clash'), groups.length ? `
      <div class="banner warn">${ic('alert', 17)}<div class="grow"><b>${n} projects share a port.</b> Only one of them can serve at a time.
        <div style="margin-top:5px;line-height:1.7">${groups.map(([port, g]) => `<span class="chip">${port}</span> ${g.map(r => esc(projLabel(r))).join(', ')}`).join('<br>')}</div></div>
        <button class="btn sm primary" data-action="fix-clashes">${ic('zap', 13)}Give each a free port</button></div>` : '');
    const running = runningCount();
    setHTML($('#rfilter'), [['all', 'All'], ['serving', `Serving${running ? ` (${running})` : ''}`]].map(([v, l]) => `<button class="${S.rfilter === v ? 'on' : ''}" data-action="seg" data-k="rfilter" data-v="${v}">${l}</button>`).join(''));
    let items = [...S.rojo.values()];
    if (S.rfilter === 'serving') items = items.filter(isActive);
    items.sort((a, b) => byRecent(a, b) || a.file.localeCompare(b.file));
    const rows = $('#rrows');
    if (!items.length) setHTML(rows, `<div class="empty" style="padding:40px" data-key="__e">${S.rfilter === 'serving' ? 'Nothing is serving right now.' : 'No Rojo projects found.'}</div>`);
    else { if (rows.firstElementChild && rows.firstElementChild.dataset.key === '__e') { rows.innerHTML = ''; rows._html = null; } patchList(rows, items, r => r.key, rojoRow); }
    for (const pre of document.querySelectorAll('pre[data-log]')) if (!pre._scrolled) { pre.scrollTop = pre.scrollHeight; pre._scrolled = true; }
  },
};
function rojoRow(r) {
  const s = r.serve || {};
  const st = s.status || 'stopped';
  const label = { stopped: 'Stopped', starting: 'Starting…', running: 'Serving', restarting: 'Re-serving', error: 'Failed' }[st] || st;
  const clash = [...S.rojo.values()].filter(o => o.key !== r.key && o.port === r.port);
  const active = isActive(r);
  const proj = S.projects.get(r.name);
  const place = proj && proj.places && proj.places[0];
  const sub = [r.file !== 'default.project.json' ? r.file : null, r.rojo && r.rojo.missing ? 'Rojo not installed' : `Rojo ${s.version || (r.rojo && r.rojo.version) || ''}`, r.rojo && r.rojo.note].filter(Boolean).join(' · ');
  let small = '';
  if (st === 'running' && s.startedAt) small = `<small>up <span data-since="${s.startedAt}"></span>${s.restarts ? ` · re-served ${s.restarts}×` : ''}</small>`;
  else if (st === 'restarting' && s.retryAt) small = `<small>trying again in <span data-until="${s.retryAt}"></span></small>`;
  else if (st === 'starting') small = '<small>waiting for Rojo…</small>';
  const err = (st === 'error' || st === 'restarting') && s.lastError ? `<div class="err" title="${esc(s.lastError)}">${esc(s.lastError)}</div>` : (r.parseError ? `<div class="err">${esc(r.parseError)}</div>` : '');
  const logsOpen = S.logsOpen.has(r.key);
  return `<div class="rrow ${st}">
    <div class="rmain">${avatar(r.name, 'sm')}<div style="min-width:0"><div class="pname">${esc(r.name)}</div><div class="psub">${esc(sub)}</div>${err}</div></div>
    <div class="rport"><input class="port-input ${clash.length ? 'clash' : ''}" type="number" min="1024" max="65535" value="${r.port}" data-key="${esc(r.key)}" title="${clash.length ? `Same port as ${esc(clash.map(projLabel).join(', '))}` : 'Type a new port and press Enter'}">
      <button class="btn ghost icon" data-action="copy-port" data-port="${r.port}" title="Copy port">${ic('copy', 13)}</button></div>
    <div class="rstatus"><span class="pill ${st}"><i></i>${label}</span>${small}</div>
    <div class="ractions">
      ${place ? `<button class="btn ghost icon" data-action="studio" data-path="${esc(place.path)}" title="Open ${esc(place.rel)} in Studio">${ic('box', 15)}</button>` : ''}
      <button class="btn ghost icon" data-action="rojo-logs" data-key="${esc(r.key)}" title="${logsOpen ? 'Hide' : 'Show'} Rojo output" style="${logsOpen ? 'color:var(--text)' : ''}">${ic('terminal', 15)}</button>
      ${active
        ? `<button class="btn sm" data-action="rojo-restart" data-key="${esc(r.key)}">${ic('refresh', 13)}Restart</button><button class="btn sm danger" data-action="rojo-stop" data-key="${esc(r.key)}">${ic('stop', 13)}Stop</button>`
        : `<button class="btn sm primary" data-action="rojo-start" data-key="${esc(r.key)}" ${r.rojo && r.rojo.missing ? 'disabled' : ''}>${ic('play', 12)}Serve</button>`}
    </div>
    ${logsOpen ? `<div class="rlogs"><pre data-log="${esc(r.key)}">${esc((S.rojoLogs.get(r.key) || []).join('\n') || 'No output yet. Press Serve to start Rojo.')}</pre></div>` : ''}
  </div>`;
}

// ---- Activity
VIEWS.activity = {
  title: 'Activity', fill: false,
  sub: () => 'Everything AutoSync has done, newest first',
  actions: () => `<button class="btn" data-action="open" data-path="${esc(S.paths.log || '')}">${ic('text', 14)}Open log file</button>`,
  shell: () => `<div class="toolbar"><div class="seg" id="afilter"></div></div><div class="runs" id="runs"></div>`,
  update() {
    const problems = S.log.filter(e => e.level === 'error' || e.level === 'warn').length;
    setHTML($('#afilter'), [['all', 'All'], ['problems', `Problems${problems ? ` (${problems})` : ''}`], ['commit', 'Commits'], ['pull', 'Pulls'], ['push', 'Pushes'], ['clone', 'Clones']]
      .map(([v, l]) => `<button class="${S.afilter === v ? 'on' : ''}" data-action="seg" data-k="afilter" data-v="${v}">${l}</button>`).join(''));
    setHTML($('#runs'), activityHtml());
  },
};
function buildRuns() {
  const runs = [];
  let cur = null;
  for (const e of S.log) {
    if (e.kind === 'start') { cur = { start: e, entries: [], end: null }; runs.push(cur); continue; }
    if (e.kind === 'done') { if (cur) cur.end = e; cur = null; continue; }
    if (!cur) { cur = { start: null, entries: [], end: null }; runs.push(cur); }
    cur.entries.push(e);
  }
  return runs.reverse();
}
const ENTRY_ICON = { commit: 'commit', pull: 'pull', push: 'push', clone: 'copy', conflict: 'alert', skip: 'alert' };
function activityHtml() {
  const f = S.afilter;
  const match = e => f === 'all' || (f === 'problems' ? (e.level === 'error' || e.level === 'warn') : e.kind === f);
  const out = [];
  let quiet = [], shown = 0;
  const flushQuiet = () => {
    if (!quiet.length) return;
    const a = quiet[quiet.length - 1], b = quiet[0];
    out.push(`<div class="quiet">${ic('check', 14)}${quiet.length} quiet sync${quiet.length > 1 ? 's' : ''}, nothing to do · ${esc(quiet.length > 1 ? `${dayTime(a)} – ${clock(b)}` : dayTime(a))}</div>`);
    quiet = [];
  };
  for (const run of buildRuns()) {
    if (shown >= S.activityLimit) break;
    const entries = run.entries.filter(match);
    if (!entries.length) { if (f === 'all' && run.start) quiet.push(run.start.time); continue; }
    flushQuiet();
    shown++;
    const worst = run.entries.some(e => e.level === 'error') ? 'error' : run.entries.some(e => e.level === 'warn') ? 'warn' : 'ok';
    const count = k => run.entries.filter(e => e.kind === k && e.level === 'ok').length;
    const probs = run.entries.filter(e => e.level === 'error' || e.level === 'warn').length;
    const sum = [['commit', 'commit'], ['pull', 'pull'], ['push', 'push'], ['clone', 'copy']].map(([k, icn]) => count(k) ? badge('', icn, `${count(k)}`) : '').join('') + (probs ? badge(worst, 'alert', `${probs}`) : '');
    const t = run.start ? run.start.time : run.entries[0].time;
    const meta = run.start ? `${run.start.mode === 'shutdown' ? 'Shutdown sync' : 'Sync'}${run.end ? ` · took ${dur(run.end.time - run.start.time)}` : ' · in progress…'}` : 'Older entries';
    out.push(`<div class="run"><div class="run-head"><span class="dot ${worst}"></span><b>${esc(dayTime(t))}</b><span class="muted">${esc(meta)}</span><div class="sum">${sum}</div></div>
      ${entries.map(e => `<div class="entry ${e.level}"><div class="eic">${ic(e.level === 'error' ? 'x' : (ENTRY_ICON[e.kind] || 'activity'), 14)}</div>
        <div class="body"><span class="who ${e.project && S.projects.has(e.project) ? 'link' : ''}" ${e.project ? `data-action="goto-project" data-name="${esc(e.project)}"` : ''}>${esc(e.project || 'AutoSync')}</span> <span class="what">${esc(e.text)}</span>
        ${e.details.length ? `<details><summary>Details</summary><pre>${esc(e.details.join('\n'))}</pre></details>` : ''}</div>
        <div class="when">${esc(clock(e.time))}</div></div>`).join('')}</div>`);
  }
  flushQuiet();
  if (!out.length) return `<div class="empty" style="padding:60px">${f === 'problems' ? `${ic('check', 20)}&nbsp;No problems. Everything synced cleanly.` : 'Nothing here yet.'}</div>`;
  if (shown >= S.activityLimit) out.push(`<button class="btn" data-action="more-activity" style="align-self:center">Show older syncs</button>`);
  return out.join('');
}

// ---- Files
VIEWS.files = {
  title: 'Files', fill: true,
  sub: () => S.files.project ? S.files.project : 'Browse your project files',
  actions: () => S.files.project ? `<button class="btn" data-action="files-refresh">${ic('refresh', 14)}Refresh</button><button class="btn" data-action="open" data-path="${esc(projectDir(S.files.project))}">${ic('external', 14)}Explorer</button>` : '',
  shell: () => `<div class="files-layout">
      <div class="tree-pane"><div class="tree-head"><select class="select" id="fproj"></select></div><div class="tree" id="tree"></div></div>
      <div class="preview-pane" id="preview"></div></div>`,
  update() {
    const names = [...S.projects.values()].sort(byRecent).map(p => p.name);
    const sel = $('#fproj');
    if (sel && document.activeElement !== sel) setHTML(sel, `<option value="">Choose a project…</option>` + names.map(n => `<option value="${esc(n)}" ${n === S.files.project ? 'selected' : ''}>${esc(n)}</option>`).join(''));
    setHTML($('#tree'), treeHtml());
    setHTML($('#preview'), previewHtml());
    const ta = $('#ed-ta');
    if (ta && !ta._init) {
      ta._init = true;
      ta.value = S.files.draft;
      ta.addEventListener('input', () => { S.files.draft = ta.value; setDirty(true); syncEditor(); });
      ta.addEventListener('keydown', e => {
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { e.preventDefault(); document.execCommand('insertText', false, '\t'); }
        if (e.key.toLowerCase() === 's' && e.ctrlKey) { e.preventDefault(); saveEdit(); }
      });
      syncEditor();
      ta.focus();
      ta.setSelectionRange(0, 0);
    }
  },
};
function syncEditor() {
  const F = S.files, hl = $('#ed-hl'), gut = $('#ed-gut');
  if (!hl) return;
  hl.innerHTML = highlightCode(F.draft, F.preview ? F.preview.ext : '') + ' \n';
  const n = F.draft.split('\n').length;
  if (gut._n !== n) { gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); gut._n = n; }
}
function setDirty(v) {
  S.files.dirty = v;
  const b = $('#ed-dirty');
  if (b) b.style.display = v ? '' : 'none';
}
// Returns false if the user wants to keep unsaved edits.
function leaveEditor() {
  const F = S.files;
  if (F.editing && F.dirty && !confirm('You have unsaved changes in this file. Discard them?')) return false;
  F.editing = false; F.dirty = false; F.draft = '';
  return true;
}
async function saveEdit(force = false) {
  const F = S.files, pv = F.preview;
  if (!F.editing || !pv) return;
  let r;
  try { r = await hub.invoke('fs:write', F.selected, F.draft, force ? null : pv.mtime, pv.eol, pv.bom); }
  catch (e) { toast('Could not save: ' + (e.message || e), 'error'); return; }
  if (r.conflict) {
    if (confirm('This file was changed on disk (maybe by Studio, Rojo or AutoSync pulling) since you opened it.\n\nOverwrite it with your version?')) return saveEdit(true);
    return;
  }
  if (!r.ok) { toast(r.error || 'Could not save', 'error'); return; }
  F.preview = { ...pv, text: F.draft, mtime: r.mtime, size: r.size };
  setDirty(false);
  toast('Saved', 'ok');
}
const projectDir = name => { const p = S.projects.get(name); return p ? p.dir : ''; };
function changeMap(name) {
  const p = S.projects.get(name);
  const m = new Map();
  if (p && p.changes) for (const c of p.changes) m.set(c.path, c.xy === '??' ? 'U' : c.xy === 'UU' ? 'C' : (c.xy.replace(/\./g, '')[0] || 'M'));
  return m;
}
function fileIcon(name) {
  const ext = (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  if (['.lua', '.luau', '.js', '.ts', '.mjs', '.py', '.ps1'].includes(ext)) return 'code';
  if (['.json', '.toml', '.yml', '.yaml'].includes(ext)) return 'braces';
  if (['.rbxl', '.rbxlx', '.rbxm', '.rbxmx'].includes(ext)) return 'box';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.ico'].includes(ext)) return 'image';
  if (['.md', '.txt', '.log'].includes(ext)) return 'text';
  return 'file';
}
function treeHtml() {
  const F = S.files;
  if (!F.project) return `<div class="empty">Choose a project above.</div>`;
  const root = projectDir(F.project);
  const cm = changeMap(F.project);
  const untrackedDirs = [...cm.keys()].filter(k => k.endsWith('/'));
  const out = [];
  const walk = (dir, depth) => {
    const ents = F.cache.get(dir);
    if (!ents) { out.push(`<div class="tnode" style="--d:${depth}"><span class="skel"></span></div>`); return; }
    if (!ents.length) out.push(`<div class="tnode faint" style="--d:${depth}">(empty)</div>`);
    for (const e of ents) {
      const r = rel(root, e.path);
      const open = e.isDir && F.expanded.has(e.path);
      let mark = '';
      if (e.isDir) { if (cm.has(r + '/') || [...cm.keys()].some(k => k.startsWith(r + '/'))) mark = '•'; }
      else mark = cm.get(r) || (untrackedDirs.some(d => r.startsWith(d)) ? 'U' : '');
      const cls = [e.isDir ? 'dir' : '', F.selected === e.path ? 'sel' : '', mark === 'U' ? 'new' : mark ? 'chg' : '', /\.rbxlx?$/i.test(e.name) ? 'place' : ''].join(' ');
      out.push(`<div class="tnode ${cls}" style="--d:${depth}" data-action="${e.isDir ? 'tdir' : 'tfile'}" data-path="${esc(e.path)}" title="${esc(e.name)}${e.link ? ' (link)' : ''}">
        <span class="chev ${open ? 'open' : ''}">${e.isDir ? ic('chev', 12) : ''}</span><span class="fic">${ic(e.isDir ? (open ? 'folderOpen' : 'folder') : fileIcon(e.name), 14)}</span><span class="nm">${esc(e.name)}</span>${mark ? `<span class="gx xy ${mark === '•' ? 'M' : mark}">${mark}</span>` : ''}</div>`);
      if (open) walk(e.path, depth + 1);
    }
  };
  walk(root, 0);
  return out.join('');
}
let previewMemo = { key: null, html: '' };
function previewHtml() {
  const F = S.files;
  if (!F.project) return `<div class="empty"><div><div class="big">${ic('folderOpen', 42)}</div>Pick a project to browse its files.</div></div>`;
  if (!F.selected) {
    const p = S.projects.get(F.project);
    const place = p && p.places && p.places[0];
    return `<div class="empty"><div><div class="big">${ic('file', 42)}</div>Select a file on the left to preview it.<div style="margin-top:14px;display:flex;gap:8px;justify-content:center">${place ? `<button class="btn primary" data-action="studio" data-path="${esc(place.path)}">${ic('box', 14)}Open ${esc(place.name)} in Studio</button>` : ''}<button class="btn" data-action="open" data-path="${esc(p ? p.dir : '')}">${ic('external', 14)}Open in Explorer</button></div></div></div>`;
  }
  const pv = F.preview;
  const key = F.editing ? `${F.selected}|edit` : `${F.selected}|${F.previewLoading}|${pv ? pv.mtime + ':' + pv.size : ''}`;
  if (previewMemo.key === key) return previewMemo.html;
  const root = projectDir(F.project);
  const r = rel(root, F.selected);
  const parts = r.split('/');
  const crumbs = parts.map((x, i) => i === parts.length - 1 ? `<b>${esc(x)}</b>` : esc(x)).join(' / ');
  const isPlace = /\.rbxlx?$/i.test(F.selected);
  const head = `<div class="pv-head"><div class="crumbs">${crumbs}</div>${pv ? `<span class="faint" style="font-size:12px;white-space:nowrap">${fmtSize(pv.size)} · <span data-ago="${pv.mtime}"></span></span>` : ''}
    ${isPlace ? `<button class="btn sm primary" data-action="studio" data-path="${esc(F.selected)}">${ic('box', 13)}Open in Studio</button>` : ''}
    ${F.editing
      ? `<span id="ed-dirty" class="badge warn" style="${F.dirty ? '' : 'display:none'}">Unsaved</span><button class="btn sm primary" data-action="edit-save" title="Ctrl+S">${ic('check', 13)}Save</button><button class="btn sm" data-action="edit-close">Close editor</button>`
      : (pv && pv.kind === 'text' && pv.size < 2 * 1024 * 1024 ? `<button class="btn sm primary" data-action="edit-start">${ic('edit', 13)}Edit</button>` : '')}
    <button class="btn sm" data-action="open" data-path="${esc(F.selected)}" title="Open with its default app">${ic('external', 13)}Open</button>
    <button class="btn sm" data-action="reveal" data-path="${esc(F.selected)}" title="Show in File Explorer">${ic('eye', 13)}Show</button></div>`;
  let body;
  if (F.editing) body = `<div class="code editor"><div class="gut" id="ed-gut"></div><div class="ed-wrap"><pre class="ed-hl" id="ed-hl"></pre><textarea id="ed-ta" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></div></div>`;
  else if (F.previewLoading || !pv) body = `<div style="padding:16px"><span class="skel" style="width:60%"></span></div>`;
  else if (pv.kind === 'text') {
    const n = pv.text.split('\n').length;
    body = `<div class="code"><div class="gut">${Array.from({ length: n }, (_, i) => i + 1).join('\n')}</div><pre>${highlightCode(pv.text, pv.ext)}</pre></div>`;
  } else if (pv.kind === 'image') body = `<div class="img-wrap"><img src="${pv.dataUrl}" alt=""></div>`;
  else if (pv.kind === 'binary') body = `<div class="empty"><div><div class="big">${ic(isPlace ? 'box' : 'file', 42)}</div>${isPlace ? 'Roblox place file. Open it in Studio to edit.' : 'This is a binary file, so it can\'t be previewed here.'}</div></div>`;
  else body = `<div class="empty">Too big to preview (${fmtSize(pv.size)}). Use Open instead.</div>`;
  previewMemo = { key, html: `${head}<div class="pv-body">${body}</div>` };
  return previewMemo.html;
}
async function loadDir(dir) {
  const F = S.files;
  if (F.cache.has(dir) || F.loading.has(dir)) return;
  F.loading.add(dir);
  try { const r = await hub.invoke('fs:list', dir); F.cache.set(dir, r.entries); }
  catch (e) { F.cache.set(dir, []); toast('Could not open folder: ' + (e.message || e), 'error'); }
  F.loading.delete(dir);
  render();
}
async function openProjectFiles(name, selectRel) {
  const F = S.files;
  if (F.project !== name && !leaveEditor()) { const sel = $('#fproj'); if (sel) sel.value = F.project || ''; return; }
  if (F.project !== name) { F.project = name; F.expanded = new Set(); F.cache = new Map(); F.selected = null; F.preview = null; }
  render();
  if (!name) return;
  const root = projectDir(name);
  await loadDir(root);
  if (selectRel) {
    const parts = selectRel.split('/');
    let cur = root;
    for (const part of parts.slice(0, -1)) { cur = cur + '\\' + part; F.expanded.add(cur); await loadDir(cur); }
    selectFile(root + '\\' + parts.join('\\'));
  }
}
async function selectFile(p) {
  const F = S.files;
  if (!leaveEditor()) return;
  F.selected = p; F.preview = null; F.previewLoading = true;
  render();
  try { const r = await hub.invoke('fs:read', p); if (F.selected === p) F.preview = r; }
  catch (e) { toast('Could not read file: ' + (e.message || e), 'error'); }
  if (F.selected === p) F.previewLoading = false;
  render();
}

// ---- Settings
VIEWS.settings = {
  title: 'Settings', fill: false,
  sub: () => 'Project Hub lives in the system tray. Closing the window keeps Rojo serving.',
  actions: () => '',
  shell: () => `<div class="cards" id="settings"></div>`,
  update() {
    const t = (key, title, desc) => `<div class="setting"><div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div><label class="toggle"><input type="checkbox" data-setting="${key}" ${S.settings[key] ? 'checked' : ''}><span class="sw"></span></label></div>`;
    const a = S.autosync;
    const task = x => `<div class="setting"><div class="grow"><div class="t">${esc(x.name)}</div><div class="d">${x.name === 'AutoSync' ? 'At sign-in and every 30 minutes' : 'When Windows shuts down or restarts'}${x.last ? ` · last ran <span data-ago="${x.last}"></span>` : ''}${x.next && x.state === 'Ready' ? ` · next in <span data-until="${x.next}"></span>` : ''}</div></div>
      <span class="badge ${x.state === 'Ready' ? 'ok' : x.state === 'Running' ? 'info' : x.state === 'Disabled' ? 'warn' : 'error'}">${esc(x.state === 'Ready' ? 'On' : x.state === 'Disabled' ? 'Paused' : x.state)}</span></div>`;
    const paused = a && a.state === 'Disabled';
    const folder = (label, p) => `<div class="setting"><div class="grow"><div class="t">${label}</div><div class="d mono">${esc(p)}</div></div><button class="btn sm" data-action="open" data-path="${esc(p)}">${ic('external', 13)}Open</button></div>`;
    setHTML($('#settings'), `
      <div class="card"><h2>General</h2>
        ${t('startWithWindows', 'Start with Windows', 'Opens quietly in the tray when you sign in, so Rojo projects start serving again by themselves.')}
        ${t('autoRestart', 'Auto re-serve Rojo', 'If a Rojo serve crashes or fails, start it again (waits 2s, then 4s, 8s… up to 60s).')}
        ${t('notifications', 'Notifications', 'Windows notifications when a sync has a problem or a Rojo serve crashes.')}
      </div>
      <div class="card"><h2 style="display:flex;align-items:center;gap:10px">AutoSync <span class="spacer"></span>
          <button class="btn sm" data-action="sync-now">${ic('refresh', 13)}Sync now</button>
          <button class="btn sm" data-action="${paused ? 'sync-resume' : 'sync-pause'}">${ic(paused ? 'play' : 'pause', 13)}${paused ? 'Resume' : 'Pause'}</button></h2>
        ${a ? a.tasks.map(task).join('') : '<div class="setting muted">Checking scheduled tasks…</div>'}
        ${folder('Log file', S.paths.log || '')}
        ${folder('Script', S.paths.script || '')}
      </div>
      <div class="card"><h2>Folders</h2>${folder('Projects', S.paths.projects || '')}${folder('AutoSync', S.paths.autosync || '')}</div>`);
  },
};

// ------------------------------------------------------------------ events
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const d = el.dataset;
  switch (d.action) {
    case 'nav': setView(d.v); break;
    case 'seg': S[d.k] = d.v; if (d.k === 'afilter') S.activityLimit = 40; render(); break;
    case 'select': S.selected = d.name; render(); break;
    case 'goto-project': if (S.projects.has(d.name)) { S.selected = d.name; S.pfilter = 'all'; setView('projects'); } break;
    case 'rescan': S.scanning = true; render(); hub.invoke('git:rescan'); break;
    case 'more-activity': S.activityLimit += 40; render(); break;
    case 'sync-now': act('autosync:run', 'Sync started. Results show up under Activity.'); break;
    case 'sync-pause': act('autosync:pause', 'AutoSync paused'); break;
    case 'sync-resume': act('autosync:resume', 'AutoSync is back on'); break;
    case 'browse': setView('files'); openProjectFiles(d.name); break;
    case 'openfile': setView('files'); openProjectFiles(d.name, d.rel); break;
    case 'open': act('shell:open', null, d.path); break;
    case 'reveal': act('shell:reveal', null, d.path); break;
    case 'github': hub.invoke('shell:external', d.url); break;
    case 'studio': act('studio:open', 'Opening in Roblox Studio…', d.path); break;
    case 'rojo-start': act('rojo:start', null, d.key); break;
    case 'rojo-stop': act('rojo:stop', null, d.key); break;
    case 'rojo-restart': act('rojo:restart', null, d.key); break;
    case 'rojo-stopall': act('rojo:stopAll', 'Stopped all Rojo serves'); break;
    case 'rojo-refresh': act('rojo:refresh'); break;
    case 'rojo-logs':
      if (S.logsOpen.has(d.key)) S.logsOpen.delete(d.key);
      else { S.logsOpen.add(d.key); if (!S.rojoLogs.has(d.key)) S.rojoLogs.set(d.key, await hub.invoke('rojo:logs', d.key)); }
      render(); break;
    case 'copy-port': navigator.clipboard.writeText(d.port).then(() => toast(`Copied port ${d.port}`, 'ok')); break;
    case 'fix-clashes': {
      const r = await act('rojo:fixClashes');
      if (r && r.ok) toast(r.changes.length ? `Gave ${r.changes.length} project${r.changes.length > 1 ? 's' : ''} their own port` : 'No clashes to fix', 'ok');
      break;
    }
    case 'files-refresh': { const F = S.files; F.cache = new Map(); if (F.project) { loadDir(projectDir(F.project)); for (const x of F.expanded) loadDir(x); } if (F.selected) selectFile(F.selected); break; }
    case 'tdir': {
      const F = S.files;
      if (F.expanded.has(d.path)) F.expanded.delete(d.path); else { F.expanded.add(d.path); loadDir(d.path); }
      render(); break;
    }
    case 'tfile': selectFile(d.path); break;
    case 'edit-start': { const F = S.files; if (F.preview && F.preview.kind === 'text') { F.editing = true; F.draft = F.preview.text; F.dirty = false; render(); } break; }
    case 'edit-save': saveEdit(); break;
    case 'edit-close': if (leaveEditor()) render(); break;
    default: break;
  }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.matches('.port-input')) {
    const key = t.dataset.key;
    const r = await act('rojo:setPort', null, key, t.value);
    if (r && r.ok) toast(`${key.split('/')[0]} now serves on port ${t.value}`, 'ok');
    else { const cur = S.rojo.get(key); if (cur) t.value = cur.port; }
  } else if (t.matches('[data-setting]')) {
    S.settings = await hub.invoke('settings:set', { [t.dataset.setting]: t.checked });
    render();
  } else if (t.id === 'fproj') openProjectFiles(t.value);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.port-input')) e.target.blur(); });

hub.on('projects:all', list => { S.projects = new Map(list.map(p => [p.name, p])); render(); });
hub.on('project:update', p => { S.projects.set(p.name, p); render(); });
hub.on('scan:state', v => { S.scanning = v; render(); });
hub.on('log:update', entries => { S.log = entries; indexLog(); render(); });
hub.on('autosync:status', a => { S.autosync = a; render(); });
hub.on('rojo:projects', list => { S.rojo = new Map(list.map(r => [r.key, r])); render(); });
hub.on('rojo:serve', ({ key, serve }) => { const r = S.rojo.get(key); if (r) { r.serve = serve; render(); } });
hub.on('rojo:log', ({ key, line }) => {
  const arr = S.rojoLogs.get(key) || [];
  arr.push(line);
  if (arr.length > 500) arr.splice(0, arr.length - 500);
  S.rojoLogs.set(key, arr);
  const pre = [...document.querySelectorAll('pre[data-log]')].find(p => p.dataset.log === key);
  if (pre) {
    const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 30;
    pre.textContent = arr.join('\n');
    if (atBottom) pre.scrollTop = pre.scrollHeight;
  }
});

(async function init() {
  const d = await hub.invoke('app:init');
  S.paths = d.paths; S.settings = d.settings; S.autosync = d.autosync; S.scanning = d.scanning;
  if (d.projects.length) S.projects = new Map(d.projects.map(p => [p.name, p]));
  S.rojo = new Map(d.rojo.map(r => [r.key, r]));
  S.log = d.log; indexLog();
  setView('projects');
  setInterval(tick, 1000);
})();
