'use strict';
/* global hub, monaco */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ================================================================ icons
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
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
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
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  folderPlus: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/><line x1="12" y1="10" x2="12" y2="16"/><line x1="9" y1="13" x2="15" y2="13"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  hammer: '<path d="m15 12-8.5 8.5a2.12 2.12 0 1 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25a2.4 2.4 0 0 1-.7-1.7V7.86L16.24 5.1a5.5 5.5 0 0 0-3.9-1.61H9.5l.92.82A6.2 6.2 0 0 1 12.5 9v1.5l2 2h2.17a2.4 2.4 0 0 1 1.7.7l1.25 1.25"/>',
  package: '<path d="M16.5 9.4 7.55 4.24"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  diff: '<path d="M12 3v14"/><path d="M5 10h14"/><path d="M5 21h14"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  quit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
};
const ic = (n, s = 16) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

// ================================================================ state
const S = {
  view: 'projects', projects: new Map(), rojo: new Map(), log: [], autosync: null, tasks: [], settings: {}, config: {}, paths: {}, places: {}, scanning: false,
  selected: null, search: '', pfilter: 'all', psort: 'recent', rfilter: 'all', afilter: 'all', activityLimit: 40,
  logsOpen: new Set(), rojoLogs: new Map(), lastRun: new Map(), repoInfo: new Map(), customIcons: {},
  openCommits: new Map(), // project -> Map(hash -> files[] | 'loading')
  extraCommits: new Map(), // project -> commits loaded with "Load more"
};
const C = { // code view
  project: null, side: 'explorer', tabs: [], active: null, nextId: 1,
  tree: { expanded: new Set(), cache: new Map(), loading: new Set(), selected: null },
  search: { q: '', caseSensitive: false, regex: false, results: null, busy: false, truncated: false },
  commitMsg: '', history: null, fileList: null,
};

// ================================================================ helpers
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
  for (const el of $$('[data-ago]')) el.textContent = ago(+el.dataset.ago);
  for (const el of $$('[data-until]')) el.textContent = until(+el.dataset.until);
  for (const el of $$('[data-since]')) el.textContent = dur(Date.now() - +el.dataset.since);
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
      // Only hold back a row while you're typing in it (e.g. the port box); buttons update instantly.
      const typing = el.contains(document.activeElement) && document.activeElement.matches('input, textarea, select');
      if (el._html !== html && !typing) { const n = make(key, html); el.replaceWith(n); el = n; }
    }
    const want = prev ? prev.nextElementSibling : container.firstElementChild;
    if (want !== el) container.insertBefore(el, want);
    prev = el;
  }
  for (const el of existing.values()) el.remove();
}
function toast(msg, level = 'info', ms) {
  const el = document.createElement('div');
  el.className = `toast ${level}`;
  el.innerHTML = `${ic(level === 'error' ? 'x' : level === 'ok' ? 'check' : 'zap', 16)}<div>${esc(msg)}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), ms || (level === 'error' ? 7000 : 3500));
}
const cleanErr = err => String(err && err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
async function act(channel, okMsg, ...args) {
  try {
    const r = await hub.invoke(channel, ...args);
    if (r && r.ok === false) toast(r.error || 'Something went wrong', 'error');
    else if (okMsg) toast(okMsg, 'ok');
    return r;
  } catch (err) { toast(cleanErr(err), 'error'); return { ok: false }; }
}
const hue = name => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function avatar(name, cls = '') {
  const custom = (S.customIcons || {})[name];
  if (custom) return `<img class="avatar img ${cls}" src="${custom}" alt="">`;
  const link = S.places[name];
  if (link && link.icon) return `<img class="avatar img ${cls}" src="${link.icon}" alt="" title="${esc(link.gameName || name)}">`;
  return `<div class="avatar ${cls}" style="--h:${hue(name)}">${esc(((name.match(/[A-Za-z0-9]/) || ['?'])[0]).toUpperCase())}</div>`;
}
const badge = (level, icon, text) => `<span class="badge ${level}">${icon ? ic(icon, 11) : ''}${esc(text)}</span>`;
const projLabel = r => r.file === 'default.project.json' ? r.name : `${r.name} (${r.file.replace(/\.project\.json$/i, '')})`;
const rel = (root, p) => p.slice(root.length + 1).replace(/\\/g, '/');
const joinPath = (root, relPath) => root + '\\' + relPath.replace(/\//g, '\\');
const projectDir = name => { const p = S.projects.get(name); return p ? p.dir : ''; };
const xyLetter = xy => xy === '??' ? 'U' : xy === 'UU' ? 'C' : (xy.replace(/\./g, '')[0] || 'M');

// ---------------------------------------------------------------- modal / context menu
function modalField(f) {
  if (f.type === 'check') return `<label class="check"><input type="checkbox" data-f="${f.id}" ${f.value ? 'checked' : ''}><span>${esc(f.label)}</span></label>`;
  if (f.type === 'note') return `<div class="note">${f.html}</div>`;
  let input;
  if (f.type === 'select') input = `<select class="select" data-f="${f.id}">${f.options.map(o => `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  else if (f.multiline) input = `<textarea data-f="${f.id}" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
  else input = `<input data-f="${f.id}" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false">`;
  return `<label class="field"><span>${esc(f.label || '')}</span>${input}${f.hint ? `<small class="faint">${f.hint}</small>` : ''}</label>`;
}
function modal({ title, text, fields = [], ok = 'OK', danger = false, extra = null, wide = false }) {
  return new Promise(resolve => {
    const ov = $('#overlay');
    ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog"><h2>${esc(title)}</h2>${text ? `<p class="muted">${text}</p>` : ''}
      ${fields.map(modalField).join('')}
      <div class="modal-actions"><button class="btn" data-m="cancel">Cancel</button>${extra ? `<button class="btn" data-m="extra">${esc(extra)}</button>` : ''}<button class="btn ${danger ? 'danger-solid' : 'primary'}" data-m="ok">${esc(ok)}</button></div></div>`;
    ov.classList.add('show');
    const first = ov.querySelector('[data-f]'); if (first) { first.focus(); if (first.select) first.select(); } else ov.querySelector('[data-m="ok"]').focus();
    const done = v => { ov.classList.remove('show'); ov.innerHTML = ''; document.removeEventListener('keydown', onKey, true); resolve(v); };
    const values = which => { const o = { _button: which }; for (const el of ov.querySelectorAll('[data-f]')) o[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; return o; };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); done(null); }
      if (e.key === 'Enter' && (e.ctrlKey || e.target.tagName !== 'TEXTAREA')) { e.preventDefault(); done(values('ok')); }
    };
    document.addEventListener('keydown', onKey, true);
    ov.onclick = e => {
      const b = e.target.closest('[data-m]');
      if (b) done(b.dataset.m === 'cancel' ? null : values(b.dataset.m));
      else if (e.target === ov) done(null);
    };
  });
}
function contextMenu(x, y, items) {
  const m = $('#ctx');
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="sep"></div>' : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}">${it.icon ? ic(it.icon, 14) : '<span style="width:14px"></span>'}${esc(it.label)}</button>`).join('');
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i].run(); };
}
document.addEventListener('mousedown', e => { if (!e.target.closest('#ctx')) $('#ctx').hidden = true; });

// ================================================================ derived data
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
// Problems come from the latest finished full/shutdown sync only, so old one-off warnings don't stick around.
function indexLog() {
  S.lastRun = new Map();
  const runs = buildRuns();
  const latest = runs.find(r => r.start && r.end && ['full', 'shutdown'].includes(r.start.mode)) || runs.find(r => r.start && r.end) || runs[0];
  if (!latest) return;
  for (const e of latest.entries) {
    if (!e.project) continue;
    if (!S.lastRun.has(e.project)) S.lastRun.set(e.project, []);
    S.lastRun.get(e.project).push(e);
  }
}
const projectProblems = name => (S.lastRun.get(name) || []).filter(e => e.level === 'error' || e.level === 'warn');
const problemSig = probs => probs.map(e => `${e.kind}:${e.text}`).sort().join('|');
function problemLabel(e) {
  if (e.kind === 'conflict') return 'Conflict';
  if (e.kind === 'push') return 'Push failed';
  if (e.kind === 'pull') return 'Pull failed';
  if (e.kind === 'stopped') return 'Sync stopped';
  if (e.kind === 'error') return 'Error';
  if (e.kind === 'commit') return e.level === 'error' ? 'Commit failed' : 'Big file skipped';
  if (e.kind === 'clone') return e.level === 'error' ? 'Clone failed' : 'Not linked to GitHub';
  if (e.kind === 'skip') return 'Skipped';
  return 'Problem';
}
function problemHelp(e) {
  if (e.kind === 'conflict') return 'Your commits and GitHub both changed the same files. AutoSync won\'t touch this repo until you merge it by hand.';
  if (e.kind === 'clone' && /already exists/.test(e.text)) return 'There is a GitHub repo with the same name as this folder, but the folder isn\'t connected to it, so nothing here gets pushed.';
  if (e.kind === 'commit' && e.level === 'warn') return 'Files over the size limit are left out of commits so pushes don\'t fail. Add them to .gitignore, or raise the limit in Settings.';
  if (e.kind === 'push') return 'The commits are saved on this PC. AutoSync will try pushing again on the next run.';
  return '';
}
function pinfo(p) {
  if (p.pending) return { badges: ['<span class="skel" style="width:70px"></span>'], attention: false, probs: [], dismissed: false };
  if (p.gitType !== 'repo') return { badges: [badge('', '', p.gitType === 'worktree' ? 'Worktree' : 'No git')], attention: false, probs: [], dismissed: false };
  const probs = projectProblems(p.name);
  const dismissed = probs.length > 0 && (S.settings.dismissed || {})[p.name] === problemSig(probs);
  const show = probs.length && !dismissed && S.settings.showAttention !== false;
  const errs = probs.filter(e => e.level === 'error'), warns = probs.filter(e => e.level === 'warn');
  const b = [];
  if (p.excluded) b.push(badge('', 'pause', 'Not synced'));
  if (p.inProgress) b.push(badge('error', 'alert', 'Merge in progress'));
  const behindMain = !!(p.offMain && p.offMain.onlyMain);
  if (behindMain) b.push(badge('warn', 'commit', `Not on ${p.offMain.def}`));
  if (show && errs.length) b.push(badge('error', 'alert', problemLabel(errs[0])));
  else if (show && warns.length) b.push(badge('warn', 'alert', problemLabel(warns[0])));
  if (p.changeCount) b.push(badge('warn', 'edit', `${p.changeCount}`));
  if (p.ahead) b.push(badge('info', 'up', `${p.ahead}`));
  if (p.behind) b.push(badge('info', 'down', `${p.behind}`));
  if (!p.remote) b.push(badge('', '', 'Local only'));
  if (!b.length) b.push(badge('ok', 'check', 'Synced'));
  return { badges: b, attention: !!(show || p.inProgress || behindMain), probs, dismissed };
}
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
// What "Open in Studio" does for a project: the real published place when one is linked, else the newest local place file.
function studioTarget(name) {
  const link = S.places[name];
  if (link) return { kind: 'place', label: link.gameName ? `Open ${link.gameName}` : 'Open in Studio', title: `Opens the published place ${link.placeId} in Studio (linked via ${link.source})` };
  const p = S.projects.get(name);
  const pl = p && p.places && p.places[0];
  if (pl) return { kind: 'file', path: pl.path, label: 'Open in Studio', title: `Opens the local file ${pl.rel}` };
  return null;
}
const studioBtn = (name, cls = 'btn primary', label) => {
  const t = studioTarget(name);
  if (!t) return '';
  if (rojoFor(name).length) {
    const tip = t.kind === 'place' ? `Starts Rojo, opens ${(S.places[name] || {}).gameName || 'the published place'} in Studio and connects Rojo by itself` : 'Starts Rojo and opens the local place file in Studio';
    return `<button class="${cls}" data-action="open-connect" data-name="${esc(name)}" title="${esc(tip)}">${ic('box', 14)}${label != null ? label : esc(t.label)}</button>`;
  }
  return t.kind === 'place'
    ? `<button class="${cls}" data-action="place-open" data-name="${esc(name)}" title="${esc(t.title)}">${ic('box', 14)}${label != null ? label : esc(t.label)}</button>`
    : `<button class="${cls}" data-action="studio-file" data-path="${esc(t.path)}" title="${esc(t.title)}">${ic('box', 14)}${label != null ? label : esc(t.label)}</button>`;
};

// ================================================================ live tasks
const liveTasks = () => S.tasks.filter(t => t.state === 'running');
const syncTask = () => S.tasks.find(t => t.id === 'autosync');
const taskFor = name => S.tasks.find(t => t.state === 'running' && t.project === name);
function taskRow(t) {
  const icon = t.state === 'running' ? `<span class="spin">${ic('refresh', 13)}</span>` : ic(t.state === 'error' ? 'x' : 'check', 13);
  const pct = t.progress != null ? Math.max(2, Math.min(100, Math.round(t.progress * 100))) : null;
  const slow = t.state === 'running' && t.startedAt && Date.now() - t.startedAt > 4000;
  const detail = `${esc(t.detail || '')}${slow ? `${t.detail ? ' · ' : ''}<span data-since="${t.startedAt}"></span>` : ''}`;
  return `<div class="task ${t.state}" title="${esc(t.title + (t.detail ? '\n' + t.detail : ''))}"><span class="tic">${icon}</span>
    <div class="tbody"><div class="tt">${esc(t.title)}</div>${detail ? `<div class="td">${detail}</div>` : ''}
    ${pct != null && t.state === 'running' ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}</div></div>`;
}

// ================================================================ render core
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
  const isCode = name === 'code';
  el.hidden = isCode;
  $('#code-root').hidden = !isCode;
  if (!isCode) {
    el.className = 'view' + (v.fill ? ' fill' : '');
    el.innerHTML = v.shell();
    el._html = null;
    if (v.mount) v.mount();
  } else codeMount();
  renderAll();
}
const NAV = [['projects', 'Projects', 'grid', '1'], ['code', 'Code', 'code', '2'], ['rojo', 'Rojo', 'server', '3'], ['activity', 'Activity', 'activity', '4'], ['settings', 'Settings', 'sliders', '5']];
function renderNav() {
  const attention = [...S.projects.values()].filter(p => pinfo(p).attention).length;
  const running = runningCount();
  const dirtyTabs = C.tabs.filter(t => t.dirty).length;
  const counts = { projects: attention ? [attention, 'red'] : null, rojo: running ? [running, 'green'] : null, code: dirtyTabs ? [dirtyTabs, 'amber'] : null };
  setHTML($('#nav'), NAV.map(([k, label, icon, n]) => {
    const c = counts[k];
    return `<button class="nav ${S.view === k ? 'active' : ''}" data-action="nav" data-v="${k}" title="Ctrl+${n}">${ic(icon, 17)}${label}<span class="count ${c ? c[1] : ''}">${c ? c[0] : ''}</span></button>`;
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
  const live = syncTask();
  let dot = 'info', label = 'Checking AutoSync…';
  if (live) { dot = 'info pulse'; label = `${live.mode === 'commit' ? 'Committing' : live.mode === 'pull' ? 'Pulling' : 'Syncing'} now <span class="faint" data-since="${live.startedAt}"></span>`; }
  else if (a) {
    if (a.busy) { dot = 'info pulse'; label = 'Syncing now…'; }
    else if (a.state === 'Disabled') { dot = 'warn'; label = 'AutoSync paused'; }
    else if (a.state === 'Missing') { dot = 'error'; label = 'AutoSync not set up'; }
    else if (a.stalled) { dot = 'error'; label = 'AutoSync is stuck'; }
    else { dot = 'ok'; label = `AutoSync every ${S.config.intervalMinutes || 30}m`; }
  }
  const { start, problems } = lastRunInfo();
  const meta = [];
  if (a && a.stalled) meta.push(`<span style="color:var(--red)">No sync has finished since <span data-ago="${a.stalled.since}"></span>. Press Sync all.</span>`);
  if (a && a.next && a.state === 'Ready' && !a.busy) meta.push(`<span>Next sync in <b data-until="${a.next}"></b></span>`);
  if (start) meta.push(`<span>Last sync <span data-ago="${start.time}"></span>${problems ? ` · <span style="color:var(--red)">${problems} problem${problems > 1 ? 's' : ''}</span>` : ''}</span>`);
  const paused = a && a.state === 'Disabled';
  const busy = (a && a.busy) || !!live;
  const u = S.update || {};
  const upd = u.state === 'ready' ? `<button class="btn sm primary upd" data-action="update-install" title="Restart Project Hub to finish updating">${ic('refresh', 13)}Update to ${esc(u.version)}: restart</button>` : '';
  // "Now": everything running (sync first), plus jobs that just finished, so you can see how they ended.
  const shown = S.tasks.slice(0, 3);
  const more = S.tasks.length - shown.length;
  const now = shown.length ? `<div class="now">${shown.map(taskRow).join('')}${more > 0 ? `<button class="linkbtn more" data-action="nav" data-v="activity">+${more} more</button>` : ''}</div>` : '';
  const card = $('#sync-card');
  if (!card._built) {
    card.innerHTML = '<div id="sc-upd"></div><div class="head" id="sc-head"></div><div id="sc-now"></div><div class="meta" id="sc-meta"></div><div class="grid2" id="sc-btns"></div>';
    card._built = true;
  }
  setHTML($('#sc-upd'), upd);
  setHTML($('#sc-head'), `<span class="dot ${dot}"></span><span class="lbl">${label}</span>`);
  setHTML($('#sc-now'), now);
  setHTML($('#sc-meta'), live ? '' : (meta.join('') || '<span>Waiting for first sync</span>'));
  setHTML($('#sc-btns'), `
      <button class="btn sm" data-action="sync" data-k="run" ${busy ? 'disabled' : ''} title="Commit, pull and push every project">${ic('refresh', 13)}Sync all</button>
      <button class="btn sm" data-action="sync" data-k="commit" ${busy ? 'disabled' : ''} title="Commit every project now, no pull or push">${ic('commit', 13)}Commit all</button>
      <button class="btn sm" data-action="sync" data-k="pull" ${busy ? 'disabled' : ''} title="Pull every project from GitHub now">${ic('pull', 13)}Pull all</button>
      <button class="btn sm" data-action="sync" data-k="${paused ? 'resume' : 'pause'}" title="${paused ? 'Turn AutoSync back on' : 'Stop automatic syncing until you resume'}">${ic(paused ? 'play' : 'pause', 13)}${paused ? 'Resume' : 'Pause'}</button>
      <button class="btn sm danger span2" data-action="close-everything" title="Close your projects' Studio windows, stop every Rojo serve, then sync every project">${ic('quit', 13)}Close everything</button>`);
}

// ================================================================ views
const VIEWS = {};

// ---------------------------------------------------------------- Projects
VIEWS.projects = {
  title: 'Projects', fill: true,
  sub: () => `${[...S.projects.values()].filter(p => p.gitType === 'repo').length} git repos in ${S.paths.projects || 'your projects folder'}`,
  actions: () => {
    const att = [...S.projects.values()].filter(p => pinfo(p).attention && pinfo(p).probs.length).length;
    return `<button class="btn primary" data-action="new-project">${ic('plus', 14)}New project</button><button class="btn" data-action="clone" title="Download one of your GitHub repos to this PC">${ic('pull', 14)}Clone from GitHub</button>${att ? `<button class="btn" data-action="dismiss-all" title="Hide current problems until something new goes wrong">${ic('check', 14)}Dismiss all (${att})</button>` : ''}
      <button class="btn" data-action="rescan" ${S.scanning ? 'disabled' : ''}>${S.scanning ? `<span class="spin">${ic('refresh', 14)}</span>Scanning…` : `${ic('refresh', 14)}Refresh`}</button>`;
  },
  shell: () => `
    <div id="setup-banner"></div>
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
    const su = S.setup;
    const missing = su ? [!su.git && 'Git', !su.ghUser && 'GitHub login', !su.rojo && 'Rojo', !su.autosync && 'AutoSync'].filter(Boolean) : [];
    setHTML($('#setup-banner'), missing.length ? `<div class="banner warn">${ic('alert', 17)}<div class="grow"><b>Finish setting up this PC:</b> ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing.</div><button class="btn sm primary" data-action="nav" data-v="settings">Open setup</button></div>` : '');
    const stat = (cls, icon, n, label, action) => `<div class="stat ${cls} ${action ? 'click' : ''}" ${action ? `data-action="seg" data-k="pfilter" data-v="${action}"` : ''}><div class="ico">${ic(icon, 18)}</div><div><b>${n}</b><span>${label}</span></div></div>`;
    setHTML($('#stats'), [
      stat('accent', 'grid', repos.length, 'Git projects', 'all'),
      attention ? stat('error', 'alert', attention, 'Need attention', 'attention') : stat('ok', 'check', '0', 'Need attention'),
      stat(dirty ? 'warn' : '', 'edit', dirty, 'With uncommitted changes', 'changes'),
      stat(running ? 'ok' : '', 'server', running, 'Rojo serving'),
    ].join(''));
    const seg = (id, key, opts) => setHTML($(id), opts.map(([v, l]) => `<button class="${S[key] === v ? 'on' : ''}" data-action="seg" data-k="${key}" data-v="${v}">${l}</button>`).join(''));
    seg('#pfilter', 'pfilter', [['all', 'All'], ['attention', `Needs attention${attention ? ` (${attention})` : ''}`], ['changes', 'Uncommitted']]);
    seg('#psort', 'psort', [['recent', 'Recent'], ['name', 'Name']]);
    const q = S.search.trim().toLowerCase();
    let items = all.filter(p => !q || p.name.toLowerCase().includes(q) || ((S.places[p.name] || {}).gameName || '').toLowerCase().includes(q));
    if (S.pfilter === 'attention') items = items.filter(p => pinfo(p).attention);
    if (S.pfilter === 'changes') items = items.filter(p => p.changeCount);
    if (S.psort === 'recent') items.sort(byRecent);
    else items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const list = $('#plist');
    if (!items.length) setHTML(list, `<div class="empty" data-key="__empty">${all.length ? 'No projects match.' : 'Loading projects…'}</div>`);
    else { if (list.firstElementChild && list.firstElementChild.dataset.key === '__empty') { list.innerHTML = ''; list._html = null; } patchList(list, items, p => p.name, projectRow); }
    const det = $('#pdetail');
    const html = projectDetail(S.projects.get(S.selected));
    if (det._html !== html) { const st = det.scrollTop; setHTML(det, html); det.scrollTop = st; }
  },
};
const workingBadge = name => { const t = taskFor(name); return t ? `<span class="badge info working" title="${esc(t.title)}"><span class="spin">${ic('refresh', 11)}</span>${esc(t.verb || 'Working')}</span>` : ''; };
function projectRow(p) {
  const i = pinfo(p);
  const c = p.commits && p.commits[0];
  const serving = rojoFor(p.name).filter(r => r.serve && r.serve.status === 'running').map(r => badge('ok', 'server', `:${r.serve.port}`)).join('');
  const game = (S.places[p.name] || {}).gameName;
  let sub;
  if (p.pending) sub = 'Scanning…';
  else if (p.lastWorked) sub = `${c && p.lastWorked <= p.lastCommitTime + 1000 ? esc(/^auto: /.test(c.subject) ? 'AutoSync snapshot' : c.subject) : 'Edited'} · <span data-ago="${p.lastWorked}"></span>`;
  else if (p.gitType === 'repo') sub = 'No commits yet';
  else sub = p.gitType === 'worktree' ? 'Git worktree · AutoSync skips it' : 'Not a git repo';
  const branch = p.branch && !['main', 'master'].includes(p.branch) ? `<span class="chip">${esc(p.branch)}</span>` : '';
  return `<div class="prow ${S.selected === p.name ? 'sel' : ''} ${!p.pending && p.gitType !== 'repo' ? 'dim' : ''}" data-action="select" data-name="${esc(p.name)}">
    ${avatar(p.name)}
    <div class="pmain"><div class="pname">${esc(p.name)}${branch}${game && game !== p.name ? `<span class="faint" style="font-weight:400;font-size:12px">${esc(game)}</span>` : ''}</div><div class="psub">${sub}</div></div>
    <div class="badges">${workingBadge(p.name)}${serving}${i.badges.join('')}</div>
  </div>`;
}
function projectDetail(p) {
  if (!p) return `<div class="empty"><div><div class="big">${ic('grid', 42)}</div>Pick a project to see its commits, changes,<br>Studio place and sync activity.</div></div>`;
  const i = pinfo(p);
  const n = esc(p.name);
  const isRepo = p.gitType === 'repo';
  const places = p.places || [];
  const rojos = rojoFor(p.name);
  const link = S.places[p.name];
  const acts = [studioBtn(p.name)];
  acts.push(`<button class="btn" data-action="code-open" data-name="${n}">${ic('code', 14)}Code</button>`);
  for (const r of rojos) {
    acts.push(isActive(r)
      ? `<button class="btn" data-action="rojo-stop" data-key="${esc(r.key)}">${ic('stop', 13)}Stop Rojo :${(r.serve && r.serve.port) || r.port}</button>`
      : `<button class="btn" data-action="rojo-start" data-key="${esc(r.key)}">${ic('play', 13)}Serve :${r.port}</button>`);
  }
  if (isRepo) {
    acts.push(`<button class="btn" data-action="p-commit" data-name="${n}" ${p.changeCount ? '' : 'disabled'}>${ic('commit', 14)}Commit…</button>`);
    acts.push(`<button class="btn" data-action="p-sync" data-name="${n}" title="Commit, pull and push just this project">${ic('refresh', 14)}Sync</button>`);
  }
  acts.push(`<button class="btn icon" data-action="p-more" data-name="${n}" title="More actions">•••</button>`);

  const seen = new Set();
  const uniq = (i.probs || []).filter(e => !seen.has(e.text) && seen.add(e.text));
  const banners = uniq.length ? (i.dismissed
    ? `<div class="banner muted-b">${ic('check', 16)}<div class="grow">${uniq.length} known problem${uniq.length > 1 ? 's' : ''} dismissed. It will show again if something new goes wrong.</div><button class="btn sm ghost" data-action="undismiss" data-name="${n}">Show</button></div>`
    : uniq.map((e, idx) => `<div class="banner ${e.level}">${ic('alert', 17)}<div class="grow"><b>${esc(e.text)}</b>${problemHelp(e) ? `<div style="margin-top:3px">${esc(problemHelp(e))}</div>` : ''}</div>${idx === 0 ? `<button class="btn sm" data-action="dismiss" data-name="${n}" title="Hide until something new goes wrong">Dismiss</button>` : ''}</div>`).join('')) : '';

  let body = '';
  // Studio place card
  body += `<div class="place-card">${link
    ? `${link.icon ? `<img src="${link.icon}" alt="">` : `<div class="ph">${ic('box', 22)}</div>`}
       <div class="grow"><b>${esc(link.gameName || 'Published place')}</b><div class="muted" style="font-size:12px">Place ${esc(link.placeId)} · linked via ${esc(link.source)}${link.at ? ` · <span data-ago="${link.at}"></span>` : ''}</div></div>
              <button class="btn sm ghost" data-action="place-unlink" data-name="${n}" title="Unlink this place">${ic('close', 13)}</button>`
    : places.length
      ? `<div class="ph">${ic('box', 22)}</div><div class="grow"><b>Not published yet</b><div class="muted" style="font-size:12px">Open in Studio opens your new place. Publish it from Studio and Project Hub links the published game by itself.</div></div>
         ${studioBtn(p.name, 'btn sm primary', 'Open in Studio')}<button class="btn sm ghost" data-action="place-link" data-name="${n}" title="Already published? Link it">${ic('link', 13)}</button>`
      : `<div class="ph">${ic('box', 22)}</div><div class="grow"><b>No published game linked</b><div class="muted" style="font-size:12px">Found by itself once you open the game in Studio and Rojo connects, or link it yourself.</div></div>
         <button class="btn sm" data-action="place-link" data-name="${n}">${ic('link', 13)}Link game…</button>`}</div>`;
  body += gitCard(p);
  if (isRepo) {
    const c0 = p.commits && p.commits[0];
    body += `<div class="dstats">
      <div class="${p.changeCount ? 'click' : ''}" ${p.changeCount ? `data-action="code-changes" data-name="${n}"` : ''}><b>${p.changeCount || 0}</b><span>uncommitted files</span></div>
      <div class="${p.ahead ? 'click' : ''}" ${p.ahead ? `data-action="p-push" data-name="${n}" title="Push now"` : ''}><b>${p.ahead || 0}</b><span>commits to push</span></div>
      <div class="${p.behind ? 'click' : ''}" ${p.behind ? `data-action="p-pull" data-name="${n}" title="Pull now"` : ''}><b>${p.behind || 0}</b><span>commits to pull</span></div>
      <div><b>${p.lastWorked ? `<span data-ago="${p.lastWorked}"></span>` : '–'}</b><span>last worked on</span></div></div>`;
    if (p.changeCount) {
      body += `<h3>Uncommitted changes <span class="badge warn">${p.changeCount}</span><span class="h3note">click a file to see what changed</span></h3><ul class="ul">${p.changes.slice(0, 30).map(c => {
        const x = xyLetter(c.xy), isDir = c.path.endsWith('/');
        return `<li class="${isDir ? '' : 'click'}" ${isDir ? '' : `data-action="diff-working" data-name="${n}" data-rel="${esc(c.path)}" data-x="${x}"`}><span class="xy ${x}">${x}</span><span class="grow mono" style="font-size:12.5px">${esc(c.path)}</span></li>`;
      }).join('')}${p.changeCount > 30 ? `<li class="faint click" data-action="code-changes" data-name="${n}">…and ${p.changeCount - 30} more. Open in Code</li>` : ''}</ul>`;
    }
  }
  if (isRepo && p.commits && p.commits.length) {
    const commits = [...p.commits, ...(S.extraCommits.get(p.name) || [])];
    const open = S.openCommits.get(p.name) || new Map();
    body += `<h3>${ic('history', 13)} Time machine <span class="h3note">every commit and AutoSync snapshot · click one to see and restore files</span></h3><ul class="ul">${commits.map(c => {
      const auto = /^auto: /.test(c.subject);
      const files = open.get(c.hash);
      let inner = '';
      if (files === 'loading') inner = `<li class="sub"><span class="skel"></span></li>`;
      else if (Array.isArray(files)) inner = files.slice(0, 60).map(f => `<li class="sub click" data-action="diff-commit" data-name="${n}" data-hash="${c.hash}" data-rel="${esc(f.path)}" data-st="${f.status}"><span class="xy ${f.status}">${f.status}</span><span class="grow mono" style="font-size:12px">${esc(f.path)}</span>${f.status !== 'D' ? `<button class="btn sm ghost" data-action="restore" data-name="${n}" data-hash="${c.hash}" data-rel="${esc(f.path)}" title="Put this file back to how it was in this version">${ic('undo', 12)}Restore</button>` : ''}</li>`).join('') + (files.length > 60 ? `<li class="sub faint">…${files.length - 60} more files</li>` : '') + (!files.length ? '<li class="sub faint">No file changes</li>' : '');
      return `<li class="click ${files ? 'opened' : ''}" data-action="toggle-commit" data-name="${n}" data-hash="${c.hash}"><span class="chev ${files ? 'open' : ''}">${ic('chev', 12)}</span><span class="chip">${esc(c.short)}</span><span class="grow ${auto ? 'faint' : ''}">${auto ? 'AutoSync snapshot' : esc(c.subject)}</span><span class="when" title="${esc(new Date(c.time).toLocaleString())}">${esc(dayTime(c.time))}</span></li>${inner}`;
    }).join('')}<li class="click faint" data-action="more-commits" data-name="${n}" style="justify-content:center">Load older versions</li></ul>`;
  }
  const acts2 = S.log.filter(e => e.project === p.name).slice(-12).reverse();
  if (acts2.length) body += `<h3>AutoSync activity</h3><ul class="ul">${acts2.map(e => `<li><span class="dot ${e.level === 'info' ? '' : e.level}"></span><span class="grow">${esc(e.text)}</span><span class="when">${esc(dayTime(e.time))}</span></li>`).join('')}</ul>`;
  const sub = isRepo ? `${ic('commit', 13)} ${esc(p.branch || '?')}${p.upstream ? ` → ${esc(p.upstream)}` : ' · no GitHub remote'}${p.excluded ? ' · <span style="color:var(--amber)">AutoSync off for this project</span>' : ''}` : (p.gitType === 'worktree' ? 'Git worktree (AutoSync skips these)' : 'Not a git repo, so AutoSync ignores it');
  return `
    <div class="dhead">${avatar(p.name, 'lg')}<div style="min-width:0"><h2>${esc(p.name)}</h2><div class="muted" style="font-size:12.5px">${sub}</div></div></div>
    <div class="dactions">${acts.join('')}</div>
    ${S.tasks.filter(t => t.project === p.name).map(t => `<div class="live-line">${taskRow(t)}</div>`).join('')}
    ${offMainBanner(p)}${banners}${body}`;
}
// A project on a side branch only syncs that branch, so newer work on main never shows up on this PC.
function offMainBanner(p) {
  const o = p.offMain;
  if (!o) return '';
  const n = esc(p.name), def = esc(o.def), br = esc(p.branch);
  const keep = o.onlyHere ? ` This branch also has ${o.onlyHere} commit${o.onlyHere > 1 ? 's' : ''} ${def} doesn't have; they stay safe on ${br}.` : '';
  if (!o.onlyMain) return `<div class="banner info">${ic('commit', 17)}<div class="grow"><b>On branch ${br}, not ${def}.</b> AutoSync syncs ${br} only.${keep}</div><button class="btn sm" data-action="switch-main" data-name="${n}" data-def="${def}">Switch to ${def}</button></div>`;
  return `<div class="banner warn">${ic('alert', 17)}<div class="grow"><b>This PC is on branch ${br}, so it's missing ${o.onlyMain} newer commit${o.onlyMain > 1 ? 's' : ''} on ${def}.</b>
    <div style="margin-top:3px">AutoSync only syncs the branch you're on, so changes made to ${def} on your other PCs or on GitHub don't arrive here.${keep}</div></div>
    <button class="btn sm primary" data-action="switch-main" data-name="${n}" data-def="${def}">Switch to ${def}</button></div>`;
}
// ---- Git & GitHub card
function gitCard(p) {
  const n = esc(p.name);
  if (p.gitType === 'worktree') return '';
  if (p.gitType !== 'repo') {
    return `<div class="git-card off">${ic('history', 20)}<div class="grow"><b>Version history is off</b><div class="muted">Turn it on to get snapshots, the time machine, AutoSync and GitHub backup.</div></div>
      <button class="btn sm primary" data-action="git-init" data-name="${n}">${ic('play', 12)}Turn on</button></div>`;
  }
  if (!p.remote) {
    return `<div class="git-card warn">${ic('github', 20)}<div class="grow"><b>Not on GitHub</b><div class="muted">Saved on this PC only. Put it on GitHub to back it up and use it on your other devices.</div></div>
      <button class="btn sm primary" data-action="git-create" data-name="${n}">${ic('plus', 12)}New repo</button>
      <button class="btn sm" data-action="git-connect" data-name="${n}">${ic('link', 12)}Connect existing…</button></div>`;
  }
  const info = S.repoInfo.get(p.name);
  if (!info && p.github) { S.repoInfo.set(p.name, 'loading'); hub.invoke('gh:info', p.name).then(i => { S.repoInfo.set(p.name, i || {}); render(); }).catch(() => S.repoInfo.set(p.name, {})); }
  const vis = info && info !== 'loading' && info.visibility;
  const short = p.github ? p.github.replace('https://github.com/', '') : p.remote;
  return `<div class="git-card">${ic('github', 20)}<div class="grow"><b class="link" data-action="github" data-url="${esc(p.github || '')}">${esc(short)}</b>
      <div class="muted">${vis ? `<span class="badge ${vis === 'PUBLIC' ? 'warn' : ''}">${vis === 'PUBLIC' ? 'Public' : 'Private'}</span> · ` : ''}branch <button class="linkbtn" data-action="branch-menu" data-name="${n}">${ic('commit', 11)} ${esc(p.branch || '?')} ▾</button>${p.ahead ? ` · ${p.ahead} to push` : ''}${p.behind ? ` · ${p.behind} to pull` : ''}</div></div>
      <button class="btn sm icon" data-action="p-pull" data-name="${n}" title="Pull">${ic('pull', 13)}</button>
      <button class="btn sm icon" data-action="p-push" data-name="${n}" title="Push">${ic('push', 13)}</button>
      <button class="btn sm icon" data-action="git-menu" data-name="${n}" title="Repo options">•••</button></div>`;
}
async function gitMenu(name, x, y) {
  const p = S.projects.get(name);
  const info = S.repoInfo.get(name) || {};
  const items = [
    { label: 'Open on GitHub', icon: 'github', run: () => hub.invoke('shell:external', p.github) },
    { label: 'Switch or create branch…', icon: 'commit', run: () => branchMenu(name, x, y) },
  ];
  if (info.visibility) items.push({ label: info.visibility === 'PUBLIC' ? 'Make private' : 'Make public…', icon: 'eye', run: () => toggleVisibility(name, info.visibility) });
  items.push('-', { label: 'Connect to a different repo…', icon: 'link', run: () => repoDialogConnect(name) },
    { label: 'Disconnect from GitHub', icon: 'close', danger: true, run: async () => { if (confirm(`Disconnect ${name} from ${p.github || p.remote}?\n\nNothing is deleted. The repo stays on GitHub and your files stay here. AutoSync just stops pushing.`)) { const r = await act('git:disconnect', 'Disconnected', name); if (r && r.ok) S.repoInfo.delete(name); } } });
  contextMenu(x, y, items);
}
async function toggleVisibility(name, current) {
  const toPublic = current !== 'PUBLIC';
  if (!confirm(toPublic ? `Make ${name} public? Anyone on the internet will be able to see all of its code and history.` : `Make ${name} private?`)) return;
  const r = await act('gh:visibility', toPublic ? 'Now public' : 'Now private', name, toPublic ? 'public' : 'private');
  if (r && r.ok) { S.repoInfo.delete(name); render(); }
}
async function branchMenu(name, x, y) {
  let list = [];
  try { list = await hub.invoke('git:branches', name); } catch (e) { toast(cleanErr(e), 'error'); return; }
  const local = list.filter(b => !b.remote).sort((a, b) => b.time - a.time);
  const localNames = new Set(local.map(b => b.name));
  const remote = list.filter(b => b.remote && !localNames.has(b.name.replace(/^origin\//, '')));
  const items = local.map(b => ({ label: b.name + (b.current ? '  (current)' : ''), icon: b.current ? 'check' : 'commit', run: () => { if (!b.current) act('git:switch', `Switched to ${b.name}`, name, b.name, false); } }));
  if (remote.length) items.push('-', ...remote.map(b => ({ label: `${b.name.replace(/^origin\//, '')}  (from GitHub)`, icon: 'pull', run: () => act('git:switch', `Switched to ${b.name.replace(/^origin\//, '')}`, name, b.name, false) })));
  items.push('-', { label: 'New branch…', icon: 'plus', run: async () => {
    const v = await modal({ title: 'New branch', text: 'Your current changes come with you to the new branch.', fields: [{ id: 'b', label: 'Branch name', placeholder: 'new-shop-ui' }], ok: 'Create & switch' });
    if (v && v.b.trim()) act('git:switch', `Now on ${v.b.trim()}`, name, v.b.trim().replace(/\s+/g, '-'), true);
  } });
  contextMenu(x, y, items);
}
async function repoDialogCreate(name) {
  const su = S.setup || await hub.invoke('setup:status');
  if (!su.ghUser) { toast('Log in to GitHub first (Settings → Setup on this PC)', 'error'); setView('settings'); return; }
  const v = await modal({ title: `Put ${name} on GitHub`, text: `Makes a new repo on ${esc(su.ghUser)} and uploads this project. AutoSync keeps it backed up after that.`,
    fields: [{ id: 'repo', label: 'Repo name', value: name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') },
      { id: 'vis', type: 'select', label: 'Who can see it', value: 'private', options: [{ value: 'private', label: 'Private (only you)' }, { value: 'public', label: 'Public (anyone)' }] }], ok: 'Create repo' });
  if (!v) return;
  const r = await act('git:createRemote', null, name, v.vis, v.repo);
  if (r && r.ok) toast('It\'s on GitHub now', 'ok');
}
async function repoDialogConnect(name) {
  let repos = [];
  try { repos = await hub.invoke('gh:repos'); } catch { /* not logged in: paste only */ }
  const fields = [];
  if (repos.length) fields.push({ id: 'pick', type: 'select', label: 'One of your repos', value: '', options: [{ value: '', label: 'Choose…' }, ...repos.filter(x => !x.local && !x.isArchived).map(x => ({ value: x.url, label: `${x.nameWithOwner}${x.isPrivate ? ' · private' : ''}` }))] });
  fields.push({ id: 'url', label: repos.length ? '…or paste any GitHub link' : 'GitHub link', placeholder: 'https://github.com/you/repo' });
  const v = await modal({ title: `Connect ${name} to a repo`, text: 'Nothing gets overwritten. If the folder and the repo have different histories, Project Hub tells you instead of merging them.', fields, ok: 'Connect' });
  if (!v) return;
  const url = (v.url || '').trim() || v.pick;
  if (!url) { toast('Pick a repo or paste a link', 'error'); return; }
  const r = await act('git:connect', null, name, url);
  if (r && r.ok) { S.repoInfo.delete(name); toast(r.note || 'Connected', 'ok', 9000); }
}
async function cloneDialog() {
  let repos;
  try { repos = await hub.invoke('gh:repos', true); } catch (e) { toast(cleanErr(e), 'error'); return; }
  const list = repos.filter(r => !r.local && !r.isArchived).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  if (!list.length) { toast('Every repo on your GitHub is already on this PC', 'ok'); return; }
  openPalette(list.map(r => ({ label: r.nameWithOwner, hint: `${r.isPrivate ? 'private · ' : ''}updated ${ago(Date.parse(r.updatedAt))}`, icon: 'pull', search: `${r.nameWithOwner} ${r.description || ''}`, run: async () => {
    const res = await act('gh:clone', null, r.nameWithOwner);
    if (res && res.ok) { toast(`${res.name} is ready`, 'ok'); S.selected = res.name; S.search = ''; S.pfilter = 'all'; setView('projects'); }
  } })), 'Pick a GitHub repo to download to this PC…');
}
async function gitInitAction(name) {
  const r = await act('git:init', null, name);
  if (r && r.ok) toast('Version history is on. Want it on GitHub too? Use "New repo".', 'ok', 6000);
}
async function deleteProjectDialog(name) {
  const p = S.projects.get(name);
  const v = await modal({ title: `Delete ${name}?`, danger: true, ok: 'Move to Recycle Bin',
    text: `The folder goes to the Recycle Bin, so you can still restore it. ${p && p.github ? 'The GitHub repo is <b>not</b> deleted.' : ''} Rojo serves for it are stopped.`,
    fields: [{ id: 'confirm', label: `Type "${name}" to confirm` }] });
  if (!v) return;
  if (v.confirm.trim() !== name) { toast('The name didn\'t match, so nothing was deleted', 'error'); return; }
  const r = await act('project:delete', `${name} moved to the Recycle Bin`, name);
  if (r && r.ok && S.selected === name) S.selected = null;
}
function projectMoreMenu(name, x, y) {
  const p = S.projects.get(name);
  if (!p) return;
  const isRepo = p.gitType === 'repo';
  const items = [
    { label: 'Open in VS Code', icon: 'code', run: () => act('project:vscode', null, p.dir) },
    { label: 'Open terminal here', icon: 'terminal', run: () => act('project:terminal', null, p.dir) },
    { label: 'Show in Explorer', icon: 'folder', run: () => act('shell:open', null, p.dir) },
  ];
  if (p.github) items.push({ label: 'Open on GitHub', icon: 'github', run: () => hub.invoke('shell:external', p.github) });
  const link = S.places[name];
  if (link && link.universeId) items.push({ label: 'Open on Creator Hub', icon: 'external', run: () => hub.invoke('shell:external', `https://create.roblox.com/dashboard/creations/experiences/${link.universeId}/overview`) });
  items.push('-');
  if (isRepo) {
    items.push({ label: 'Pull now', icon: 'pull', run: () => act('project:pull', 'Pulled', name) });
    items.push({ label: 'Push now', icon: 'push', run: () => act('project:push', 'Pushed', name) });
    items.push({ label: p.excluded ? 'Turn AutoSync on for this project' : 'Turn AutoSync off for this project', icon: p.excluded ? 'play' : 'pause', run: () => toggleExclude(name) });
  }
  if (p.hasWally) items.push({ label: 'Wally install', icon: 'package', run: () => wally(name) });
  items.push('-', { label: 'Change icon…', icon: 'image', run: async () => { const r = await act('icon:set', null, name); if (r && r.ok) toast('Icon updated', 'ok'); } });
  if (S.customIcons[name]) items.push({ label: S.places[name] && S.places[name].icon ? 'Use the game icon again' : 'Remove custom icon', icon: 'undo', run: () => act('icon:clear', null, name) });
  if (p.gitType !== 'repo' && p.gitType !== 'worktree') items.push({ label: 'Turn on version history', icon: 'history', run: () => gitInitAction(name) });
  if (p.gitType === 'repo' && !p.remote) items.push({ label: 'Put it on GitHub…', icon: 'github', run: () => repoDialogCreate(name) }, { label: 'Connect to an existing repo…', icon: 'link', run: () => repoDialogConnect(name) });
  items.push('-', { label: 'Delete project…', icon: 'trash', danger: true, run: () => deleteProjectDialog(name) });
  items.push({ label: link ? 'Change linked place…' : 'Link a published place…', icon: 'link', run: () => linkPlaceDialog(name) });
  contextMenu(x, y, items);
}
async function toggleExclude(name) {
  const ex = new Set(S.config.exclude || []);
  const lower = name.toLowerCase();
  const has = [...ex].some(x => x.toLowerCase() === lower);
  const next = has ? [...ex].filter(x => x.toLowerCase() !== lower) : [...ex, name];
  const r = await act('config:set', has ? `AutoSync is back on for ${name}` : `AutoSync will skip ${name}`, { exclude: next });
  if (r && r.config) S.config = r.config;
}
async function commitDialog(name) {
  const p = S.projects.get(name);
  const v = await modal({
    title: `Commit ${name}`, text: `${p && p.changeCount ? p.changeCount : 'All'} changed file${p && p.changeCount === 1 ? '' : 's'} will be committed.`,
    fields: [{ id: 'msg', label: 'What did you change?', multiline: true, rows: 3, placeholder: 'e.g. Added the egg shop UI' }],
    ok: 'Commit & push', extra: 'Commit only',
  });
  if (!v) return;
  const r = await act('project:commit', null, name, v.msg, v._button === 'ok');
  if (r && r.ok) toast(r.pushed && r.pushed.ok === false ? `Committed, but the push failed: ${r.pushed.error}` : v._button === 'ok' ? 'Committed and pushed' : 'Committed', r.pushed && r.pushed.ok === false ? 'error' : 'ok');
}
async function linkPlaceDialog(name) {
  const cur = S.places[name];
  const v = await modal({ title: `Link a place to ${name}`, text: 'Paste the place ID or the game\'s roblox.com link. "Open in Studio" will then open that published place instead of a local copy.', fields: [{ id: 'id', label: 'Place ID or link', value: cur ? cur.placeId : '', placeholder: 'https://www.roblox.com/games/123456789/…' }], ok: 'Link' });
  if (v) act('place:link', 'Place linked', name, v.id);
}
async function wally(name) {
  const r = await act('project:wally', null, name);
  if (r && r.ok) toast('Wally packages installed', 'ok');
}
async function buildPlace(key) {
  const r = await act('rojo:build', null, key);
  if (r && r.ok) toast('Built. Opening the test copy in Studio', 'ok');
}

// ---------------------------------------------------------------- Rojo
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
    <p class="hint">To connect: open the place in Studio, open the Rojo plugin, type the port shown here and press Connect. Ports are saved as <span class="mono">servePort</span> in the project's .project.json. Serving projects start again by themselves the next time Project Hub opens.</p>`,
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
    for (const pre of $$('pre[data-log]')) if (!pre._scrolled) { pre.scrollTop = pre.scrollHeight; pre._scrolled = true; }
  },
};
function rojoRow(r) {
  const s = r.serve || {};
  const st = s.status || 'stopped';
  const label = { stopped: 'Stopped', starting: 'Starting…', running: 'Serving', restarting: 'Re-serving', error: 'Failed' }[st] || st;
  const clash = [...S.rojo.values()].filter(o => o.key !== r.key && o.port === r.port);
  const active = isActive(r);
  const sub = [r.file !== 'default.project.json' ? r.file : null, r.rojo && r.rojo.missing ? 'Rojo not installed' : `Rojo ${s.version || (r.rojo && r.rojo.version) || ''}`, r.rojo && r.rojo.note, (S.places[r.name] || {}).gameName].filter(Boolean).join(' · ');
  let small = '';
  if (st === 'running' && s.startedAt) small = `<small>${s.port !== r.port ? `<b style="color:var(--amber)">on :${s.port}${s.temp ? ' (temporary, until you publish)' : ''}</b> · ` : ''}up <span data-since="${s.startedAt}"></span>${s.restarts ? ` · re-served ${s.restarts}×` : ''}</small>`;
  else if (st === 'restarting' && s.retryAt) small = `<small>trying again in <span data-until="${s.retryAt}"></span></small>`;
  else if (st === 'starting') small = '<small>waiting for Rojo…</small>';
  const err = (st === 'error' || st === 'restarting') && s.lastError ? `<div class="err" title="${esc(s.lastError)}">${esc(s.lastError)}</div>` : (r.parseError ? `<div class="err">${esc(r.parseError)}</div>` : '');
  const logsOpen = S.logsOpen.has(r.key);
  return `<div class="rrow ${st}">
    <div class="rmain">${avatar(r.name, 'sm')}<div style="min-width:0"><div class="pname">${esc(r.name)}</div><div class="psub">${esc(sub)}</div>${err}</div></div>
    <div class="rport"><input class="port-input ${clash.length ? 'clash' : ''}" type="number" min="1024" max="65535" value="${r.port}" data-key="${esc(r.key)}" title="${clash.length ? `Same port as ${esc(clash.map(projLabel).join(', '))}` : 'Type a new port and press Enter'}">
      <button class="btn ghost icon" data-action="copy" data-text="${r.port}" title="Copy port">${ic('copy', 13)}</button></div>
    <div class="rstatus"><span class="pill ${st}"><i></i>${label}</span>${small}</div>
    <div class="ractions">
      ${studioBtn(r.name, 'btn ghost icon', '')}
      <button class="btn ghost icon" data-action="rojo-logs" data-key="${esc(r.key)}" title="${logsOpen ? 'Hide' : 'Show'} Rojo output" style="${logsOpen ? 'color:var(--text)' : ''}">${ic('terminal', 15)}</button>
      ${active
        ? `<button class="btn sm" data-action="rojo-restart" data-key="${esc(r.key)}">${ic('refresh', 13)}Restart</button><button class="btn sm danger" data-action="rojo-stop" data-key="${esc(r.key)}">${ic('stop', 13)}Stop</button>`
        : `<button class="btn sm primary" data-action="rojo-start" data-key="${esc(r.key)}" ${r.rojo && r.rojo.missing ? 'disabled' : ''}>${ic('play', 12)}Serve</button>`}
    </div>
    ${logsOpen ? `<div class="rlogs"><pre data-log="${esc(r.key)}">${esc((S.rojoLogs.get(r.key) || []).join('\n') || 'No output yet. Press Serve to start Rojo.')}</pre></div>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- Activity
VIEWS.activity = {
  title: 'Activity', fill: false,
  sub: () => 'What Project Hub is doing now, and everything AutoSync has done',
  actions: () => `<button class="btn" data-action="open-path" data-path="${esc(S.paths.log || '')}">${ic('text', 14)}Open log file</button>`,
  shell: () => `<div class="toolbar"><div class="seg" id="afilter"></div></div><div class="runs" id="runs"></div>`,
  update() {
    const problems = S.log.filter(e => e.level === 'error' || e.level === 'warn').length;
    setHTML($('#afilter'), [['all', 'All'], ['problems', `Problems${problems ? ` (${problems})` : ''}`], ['commit', 'Commits'], ['pull', 'Pulls'], ['push', 'Pushes'], ['clone', 'Clones'], ['restore', 'Restores']]
      .map(([v, l]) => `<button class="${S.afilter === v ? 'on' : ''}" data-action="seg" data-k="afilter" data-v="${v}">${l}</button>`).join(''));
    const now = S.tasks.length ? `<div class="run now-card"><div class="run-head"><span class="dot ${liveTasks().length ? 'info pulse' : 'ok'}"></span><b>Happening now</b></div><div class="now">${S.tasks.map(taskRow).join('')}</div></div>` : '';
    setHTML($('#runs'), now + activityHtml());
  },
};
const ENTRY_ICON = { commit: 'commit', pull: 'pull', push: 'push', clone: 'copy', conflict: 'alert', skip: 'alert', restore: 'undo', repair: 'zap', stopped: 'stop', error: 'x' };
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
    const meta = run.start ? `${run.start.text}${run.end ? ` · took ${dur(run.end.time - run.start.time)}` : ' · in progress…'}` : 'From Project Hub';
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

// ---------------------------------------------------------------- Settings
VIEWS.settings = {
  title: 'Settings', fill: false,
  sub: () => `Everything is saved as soon as you change it.${S.version ? ` · Project Hub ${S.version}` : ''}`,
  mount() { refreshSetup(); hub.invoke('templates:list').then(t => { S.templates = t; render(); }); },
  actions: () => `<button class="btn danger" data-action="quit">${ic('quit', 14)}Quit Project Hub</button>`,
  shell: () => `<div class="cards" id="settings"></div>`,
  update() {
    const el = $('#settings');
    if (el.contains(document.activeElement) && document.activeElement.matches('input[type=text],input[type=number]')) return;
    const s = S.settings, c = S.config, a = S.autosync;
    const tg = (scope, key, title, desc, val) => `<div class="setting"><div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div><label class="toggle"><input type="checkbox" data-${scope}="${key}" ${val ? 'checked' : ''}><span class="sw"></span></label></div>`;
    const num = (scope, key, title, desc, val, min, max, unit) => `<div class="setting"><div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div><div class="num"><input type="number" data-${scope}="${key}" value="${val}" min="${min}" max="${max}">${unit ? `<span>${unit}</span>` : ''}</div></div>`;
    const txt = (scope, key, title, desc, val, wide) => `<div class="setting"><div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div><input type="text" class="txt ${wide ? 'wide' : ''}" data-${scope}="${key}" value="${esc(val)}" spellcheck="false"></div>`;
    const folder = (label, p) => `<div class="setting"><div class="grow"><div class="t">${label}</div><div class="d mono">${esc(p)}</div></div><button class="btn sm" data-action="open-path" data-path="${esc(p)}">${ic('external', 13)}Open</button></div>`;
    const task = x => `<div class="setting"><div class="grow"><div class="t">Task: ${esc(x.name)}</div><div class="d">${x.last ? `Last ran <span data-ago="${x.last}"></span>` : 'Never ran'}${x.next && x.state === 'Ready' ? ` · next in <span data-until="${x.next}"></span>` : ''}</div></div>
      <span class="badge ${x.state === 'Ready' ? 'ok' : x.state === 'Running' ? 'info' : x.state === 'Disabled' ? 'warn' : 'error'}">${esc(x.state === 'Ready' ? 'On' : x.state === 'Disabled' ? 'Off' : x.state)}</span></div>`;
    const paused = a && a.state === 'Disabled';
    const excluded = c.exclude || [];
    const su = S.setup;
    const sbtn = (k, label, primary) => `<button class="btn sm ${primary ? 'primary' : ''}" data-action="setup" data-k="${k}">${label}</button>`;
    const srow = (ok, title, desc, btn) => `<div class="setting"><span class="st ${ok ? 'ok' : 'warn'}">${ic(ok ? 'check' : 'alert', 14)}</span><div class="grow"><div class="t">${title}</div><div class="d">${desc}</div></div>${ok ? '' : (btn || '')}</div>`;
    const setupCard = `<div class="card"><h2>Setup on this PC ${ic('zap', 15)}<span class="spacer"></span><button class="btn sm" data-action="setup-refresh">${ic('refresh', 13)}Check again</button></h2>
      ${!su ? '<div class="setting muted">Checking this PC…</div>' : [
        srow(!!su.git, 'Git', su.git ? `Installed (${esc(su.git)})` : 'Needed for commits, history and syncing.', sbtn('install-git', 'Install Git', true)),
        srow(!!su.gh, 'GitHub CLI', su.gh ? `Installed (${esc(su.gh)})` : 'Needed to back up to GitHub and make new repos.', sbtn('install-gh', 'Install', true)),
        srow(!!su.ghUser, 'GitHub account', su.ghUser ? `Logged in as ${esc(su.ghUser)}` : 'Log in once so AutoSync can push and new projects get a repo.', su.gh ? sbtn('gh-login', 'Log in to GitHub', true) : ''),
        srow(su.rokit, 'Rokit', su.rokit ? 'Installed' : 'The tool manager that installs Rojo and Wally.', sbtn('install-rokit', 'How to install')),
        srow(!!su.rojo, 'Rojo', su.rojo ? `Installed (${esc(su.rojo)})` : 'Syncs your code into Studio.', su.rokit ? sbtn('install-rojo', 'Install Rojo', true) : ''),
        srow(su.rojoPlugin, 'Rojo plugin in Studio', su.rojoPlugin ? (su.rojoPluginReconnect ? 'Installed, with auto-reconnect' : 'Installed') : 'Lets Studio connect to Rojo.', su.rojo ? sbtn('install-rojo-plugin', 'Install plugin', true) : ''),
        srow(su.studio, 'Roblox Studio', su.studio ? 'Installed' : 'Install Roblox Studio from roblox.com/create.'),
        `<div class="setting"><span class="st ok">${ic('folder', 14)}</span><div class="grow"><div class="t">Projects folder</div><div class="d mono">${esc(c.projectsDir || '')}</div></div><button class="btn sm" data-action="pick-folder">${ic('folderOpen', 13)}Change…</button></div>`,
        srow(su.autosync, 'AutoSync', su.autosync ? 'Installed and scheduled' : 'The background sync is missing or incomplete on this PC.', sbtn('autosync', 'Set up AutoSync', true)),
      ].join('')}</div>`;
    const tpl = S.templates || [];
    const tmplCard = `<div class="card"><h2>Templates ${ic('box', 15)}<span class="spacer"></span><button class="btn sm primary" data-action="tmpl-add">${ic('plus', 13)}Add a place…</button></h2>
      <div class="setting"><div class="grow"><div class="d">Places you can start new projects from. New projects get a copy, and the original is never changed. Templates are saved on this PC, so add them again on your other devices.</div></div></div>
      ${tpl.length ? tpl.map(t => `<div class="setting"><span style="color:#ff9a62;display:inline-flex">${ic('box', 16)}</span><div class="grow"><div class="t">${esc(t.name)}</div><div class="d">${fmtSize(t.size)}</div></div><button class="btn sm ghost danger" data-action="tmpl-remove" data-file="${esc(t.file)}" data-name="${esc(t.name)}">${ic('trash', 13)}</button></div>`).join('') : '<div class="setting muted">No templates yet.</div>'}</div>`;
    setHTML(el, `
      ${setupCard}
      ${tmplCard}
      <div class="card"><h2>AutoSync ${ic('refresh', 15)}<span class="spacer"></span>
          <button class="btn sm" data-action="sync" data-k="run">Sync all now</button>
          <button class="btn sm" data-action="sync" data-k="commit">Commit all now</button>
          <button class="btn sm" data-action="sync" data-k="pull">Pull all now</button>
          <button class="btn sm" data-action="sync" data-k="${paused ? 'resume' : 'pause'}">${paused ? 'Resume' : 'Pause'}</button></h2>
        ${num('config', 'intervalMinutes', 'Sync every', 'How often AutoSync commits, pulls and pushes everything. 5 to 1440 minutes.', c.intervalMinutes, 5, 1440, 'min')}
        ${tg('config', 'runAtLogon', 'Sync when I sign in', 'Runs one minute after you log in to Windows, to push anything left from last time.', c.runAtLogon)}
        ${tg('config', 'shutdownSync', 'Commit before shutdown', 'When you shut down, restart or sign out, Project Hub holds Windows on its "preventing shutdown" screen until everything is committed and pushed (at most 8 minutes), then carries on by itself.', c.shutdownSync)}
        ${tg('config', 'pull', 'Pull from GitHub', 'Bring in changes made on other PCs or on GitHub before pushing.', c.pull)}
        ${tg('config', 'push', 'Push to GitHub', 'Back up commits to GitHub. Off = commits stay on this PC only.', c.push)}
        ${tg('config', 'cloneNew', 'Download new GitHub repos', `New repos on your GitHub account (${esc(c.githubUser)}) appear in your projects folder automatically.`, c.cloneNew)}
        ${num('config', 'maxFileMB', 'Biggest file to commit', 'Files larger than this are left out so GitHub doesn\'t reject the push (GitHub\'s hard limit is 100 MB).', c.maxFileMB, 1, 2000, 'MB')}
        ${txt('config', 'commitPrefix', 'Snapshot name', `AutoSync commits are named "${esc(c.commitPrefix || 'auto')}: date time".`, c.commitPrefix)}
        ${txt('config', 'githubUser', 'GitHub account', 'Whose repos to download automatically.', c.githubUser)}
        <div class="setting"><div class="grow"><div class="t">Projects AutoSync skips</div><div class="d">${excluded.length ? excluded.map(x => `<span class="chip-x">${esc(x)}<button data-action="unexclude" data-name="${esc(x)}" title="Sync this project again">${ic('close', 11)}</button></span>`).join(' ') : 'None. Turn it off per project from a project\'s ••• menu.'}</div></div></div>
        ${a ? a.tasks.map(task).join('') : ''}
      </div>
      <div class="card"><h2>Rojo ${ic('server', 15)}</h2>
        ${tg('setting', 'autoConnectStudio', 'Auto-connect Rojo when I open a game in Studio', 'While Project Hub is open, opening one of your linked games in Studio (from anywhere) starts its Rojo and connects. Off = you press Connect yourself.', s.autoConnectStudio !== false)}
        ${tg('setting', 'rojoReconnect', 'Reconnect Studio when Rojo restarts', 'Uses Project Hub\'s build of the Rojo 7.7 plugin (the official one plus auto-reconnect). When Rojo crashes or restarts, Studio connects again by itself as soon as it\'s back, and a game opened before its Rojo is ready connects once it is. Needs "Auto-connect Rojo" on and one Studio restart. Off = the official plugin goes back.', s.rojoReconnect !== false)}
        ${tg('setting', 'claudeMcp', 'Add Roblox Studio to Claude Code', 'If Claude Code is on this PC, adds Studio\'s MCP server (Roblox_Studio) to it so Claude can work in Studio. Does nothing if you don\'t have Claude Code.', s.claudeMcp !== false)}
        ${tg('setting', 'autoRestart', 'Auto re-serve', 'If a Rojo serve crashes or fails to start, keep trying again.', s.autoRestart)}
        ${num('setting', 'restartMaxDelay', 'Longest wait between retries', 'Retries wait 2s, then 4s, 8s… up to this.', s.restartMaxDelay, 2, 600, 'sec')}
        ${num('setting', 'rojoBasePort', 'First port for "Give each a free port"', 'New ports are handed out from here upward.', s.rojoBasePort, 1024, 65000, '')}
        <div class="setting"><div class="grow"><div class="t">Find linked Studio places now</div><div class="d">Checks Studio's logs and your project files for the published place each project was last served to, and downloads game icons.</div></div><button class="btn sm" data-action="detect-places">${ic('search', 13)}Scan now</button></div>
      </div>
      <div class="card"><h2>Code editor ${ic('code', 15)}</h2>
        ${num('setting', 'editorFontSize', 'Font size', '', s.editorFontSize, 9, 28, 'px')}
        ${num('setting', 'editorTabSize', 'Tab size', '', s.editorTabSize, 1, 8, 'spaces')}
        ${tg('setting', 'editorWordWrap', 'Word wrap', 'Wrap long lines instead of scrolling sideways.', s.editorWordWrap)}
        ${tg('setting', 'editorMinimap', 'Minimap', 'The code overview on the right side of the editor.', s.editorMinimap)}
        ${tg('setting', 'editorAutoSave', 'Auto save', 'Save a second after you stop typing, no Ctrl+S needed.', s.editorAutoSave)}
      </div>
      <div class="card"><h2>App ${ic('sliders', 15)}</h2>
        ${(() => {
          const u = S.update || {};
          const st = { dev: 'Running from source, so updates are off', idle: 'Not checked yet', checking: 'Checking…', latest: `You're on the newest version${u.checkedAt ? ` (checked <span data-ago="${u.checkedAt}"></span>)` : ''}`, downloading: `Downloading ${esc(u.version || '')} · ${u.percent || 0}%`, ready: `Version ${esc(u.version || '')} is downloaded`, error: `Couldn't check: ${esc(u.error || '')}` }[u.state] || '';
          return `<div class="setting"><div class="grow"><div class="t">Project Hub ${esc(S.version || '')}</div><div class="d">${st}</div></div>${u.state === 'ready' ? `<button class="btn sm primary" data-action="update-install">${ic('refresh', 13)}Restart to update</button>` : `<button class="btn sm" data-action="update-check" ${u.state === 'dev' ? 'disabled' : ''}>${ic('refresh', 13)}Check for updates</button>`}</div>`;
        })()}
        ${tg('setting', 'autoUpdate', 'Update automatically', 'Downloads new versions in the background and installs them when you restart or quit. Your other PCs get updates the same way.', s.autoUpdate !== false)}
        ${tg('setting', 'startWithWindows', 'Start with Windows', 'Open Project Hub when you sign in, so Rojo projects start serving again by themselves.', s.startWithWindows)}
        ${tg('setting', 'startHidden', 'Start in the tray', 'When it starts with Windows, stay in the tray instead of opening the window.', s.startHidden)}
        ${tg('setting', 'closeToTray', 'Closing the window keeps it running', 'Off = closing the window quits the app and stops all Rojo serves.', s.closeToTray)}
        ${num('setting', 'scanIntervalMin', 'Refresh project status every', 'How often git status is re-read for every project.', s.scanIntervalMin, 1, 60, 'min')}
        ${tg('setting', 'showAttention', 'Show "Needs attention"', 'Off = never flag projects, even when a sync has a problem.', s.showAttention)}
        ${tg('setting', 'notifications', 'Notifications', 'Windows notifications from Project Hub.', s.notifications)}
        ${tg('setting', 'notifySync', '· Sync problems', 'Conflicts, failed pushes and failed commits.', s.notifySync)}
        ${tg('setting', 'notifyRojo', '· Rojo crashes', 'When a serve crashes or keeps failing.', s.notifyRojo)}
      </div>
      <div class="card"><h2>Folders ${ic('folder', 15)}</h2>
        <div class="setting"><div class="grow"><div class="t">Projects folder</div><div class="d">Where your projects live. AutoSync, new projects and clones all use this folder.</div><div class="d mono" style="margin-top:3px;color:var(--text)">${esc(c.projectsDir || '')}</div></div>
          <button class="btn sm primary" data-action="pick-folder">${ic('folderOpen', 13)}Choose…</button><button class="btn sm" data-action="open-path" data-path="${esc(c.projectsDir || '')}">${ic('external', 13)}Open</button></div>
        ${folder('AutoSync settings file', S.paths.config || '')}
        ${folder('AutoSync log', S.paths.log || '')}
        ${folder('AutoSync script', S.paths.script || '')}
      </div>`);
  },
};

// ================================================================ Code view (Monaco)
let monacoP = null, ed = null, ded = null;
function loadMonaco() {
  if (!monacoP) monacoP = new Promise((resolve, reject) => {
    window.require.config({ paths: { vs: '../node_modules/monaco-editor/min/vs' } });
    window.require(['vs/editor/editor.main'], () => {
      monaco.editor.defineTheme('hub', {
        base: 'vs-dark', inherit: true, rules: [{ token: 'comment', foreground: '6b7590', fontStyle: 'italic' }, { token: 'keyword', foreground: 'c8a2ff' }, { token: 'string', foreground: '9fe0a3' }, { token: 'number', foreground: 'ffb86b' }],
        colors: { 'editor.background': '#0e1118', 'editor.lineHighlightBackground': '#161b26', 'editorLineNumber.foreground': '#464d61', 'editorLineNumber.activeForeground': '#9aa3b8', 'editor.selectionBackground': '#8b6cff44', 'editorIndentGuide.background1': '#1e2432', 'editorWidget.background': '#151922', 'minimap.background': '#0e1118', 'diffEditor.insertedTextBackground': '#2fd07f22', 'diffEditor.removedTextBackground': '#ff5d6c22' },
      });
      resolve(monaco);
    }, reject);
  });
  return monacoP;
}
function editorOptions() {
  const s = S.settings;
  return { theme: 'hub', fontSize: s.editorFontSize || 14, tabSize: s.editorTabSize || 4, wordWrap: s.editorWordWrap ? 'on' : 'off', minimap: { enabled: s.editorMinimap !== false }, fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace', fontLigatures: true, automaticLayout: true, smoothScrolling: true, bracketPairColorization: { enabled: true }, renderWhitespace: 'selection', scrollBeyondLastLine: false, padding: { top: 8 } };
}
const LANG = { '.lua': 'lua', '.luau': 'lua', '.json': 'json', '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript', '.ts': 'typescript', '.tsx': 'typescript', '.md': 'markdown', '.toml': 'ini', '.ini': 'ini', '.yml': 'yaml', '.yaml': 'yaml', '.ps1': 'powershell', '.py': 'python', '.css': 'css', '.html': 'html', '.xml': 'xml', '.rbxmx': 'xml', '.rbxlx': 'xml', '.sh': 'shell', '.bat': 'bat', '.txt': 'plaintext' };
const langFor = p => LANG[(p.match(/\.[^.\\/]+$/) || [''])[0].toLowerCase()] || 'plaintext';
async function ensureEditors() {
  await loadMonaco();
  if (!ed) {
    ed = monaco.editor.create($('#ed-host'), { ...editorOptions(), model: null });
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveTab(activeTab()));
    ed.onDidChangeCursorPosition(() => renderStatus());
    ded = monaco.editor.createDiffEditor($('#diff-host'), { ...editorOptions(), readOnly: false, originalEditable: false, renderSideBySide: true, enableSplitViewResizing: true });
  }
}
function applyEditorSettings() {
  if (!ed) return;
  ed.updateOptions(editorOptions());
  ded.updateOptions(editorOptions());
  for (const t of C.tabs) if (t.model) t.model.updateOptions({ tabSize: S.settings.editorTabSize || 4 });
}
const activeTab = () => C.tabs.find(t => t.id === C.active) || null;
function codeMount() {
  const sel = $('#code-proj');
  if (!sel._wired) { sel._wired = true; sel.addEventListener('change', () => codeSetProject(sel.value)); }
  if (!C.project) { const first = [...S.projects.values()].filter(p => !p.pending).sort(byRecent)[0]; if (first) codeSetProject(first.name); }
  ensureEditors().then(() => { showActive(); renderCode(); }).catch(e => toast('Editor failed to load: ' + cleanErr(e), 'error'));
}
function codeSetProject(name) {
  if (C.project === name) return;
  C.project = name;
  C.tree = { expanded: new Set(), cache: new Map(), loading: new Set(), selected: null };
  C.search.results = null; C.history = null; C.fileList = null;
  if (name) loadDir(projectDir(name));
  renderCode();
}
VIEWS.code = {
  title: 'Code', fill: true,
  sub: () => C.project ? `${C.project}${(S.places[C.project] || {}).gameName ? ` · ${S.places[C.project].gameName}` : ''}` : 'Pick a project',
  actions: () => C.project ? `${studioBtn(C.project, 'btn primary')}
    <button class="btn" data-action="p-commit" data-name="${esc(C.project)}" title="Commit this project">${ic('commit', 14)}Commit…</button>
    <button class="btn" data-action="p-sync" data-name="${esc(C.project)}" title="Commit, pull and push this project">${ic('refresh', 14)}Sync</button>
    <button class="btn icon" data-action="p-more" data-name="${esc(C.project)}" title="More actions">•••</button>` : '',
  shell: () => '',
  update() { renderCode(); },
};
function renderCode() {
  if (S.view !== 'code') return;
  const names = [...S.projects.values()].sort(byRecent).map(p => p.name);
  const sel = $('#code-proj');
  if (document.activeElement !== sel) setHTML(sel, `<option value="">Choose a project…</option>` + names.map(n => `<option value="${esc(n)}" ${n === C.project ? 'selected' : ''}>${esc(n)}</option>`).join(''));
  const p = S.projects.get(C.project);
  const changes = p && p.changeCount ? p.changeCount : 0;
  setHTML($('#side-tabs'), [['explorer', 'folder', 'Files'], ['search', 'search', 'Search'], ['changes', 'commit', `Changes${changes ? ` <span class="badge warn">${changes}</span>` : ''}`], ['history', 'history', 'History']]
    .map(([k, i, l]) => `<button class="${C.side === k ? 'on' : ''}" data-action="side" data-v="${k}" title="${l.replace(/<[^>]+>/g, '')}">${ic(i, 15)}<span>${l}</span></button>`).join(''));
  renderSide();
  renderTabs();
  renderStatus();
}
function renderSide() {
  const body = $('#side-body');
  if (!C.project) return setHTML(body, `<div class="empty">Choose a project above.</div>`);
  if (C.side === 'explorer') {
    setHTML(body, `<div class="side-tools"><span class="faint">${esc(C.project)}</span><span class="spacer"></span>
      <button class="btn ghost icon" data-action="new-file" title="New file">${ic('plus', 14)}</button>
      <button class="btn ghost icon" data-action="new-folder" title="New folder">${ic('folderPlus', 14)}</button>
      <button class="btn ghost icon" data-action="tree-refresh" title="Refresh">${ic('refresh', 14)}</button>
      <button class="btn ghost icon" data-action="tree-collapse" title="Collapse all">${ic('chev', 14)}</button></div><div class="tree">${treeHtml()}</div>`);
  } else if (C.side === 'search') {
    const sr = C.search;
    let res = '';
    if (sr.busy) res = `<div style="padding:12px"><span class="skel"></span></div>`;
    else if (sr.results) {
      const groups = new Map();
      for (const r of sr.results) { if (!groups.has(r.path)) groups.set(r.path, []); groups.get(r.path).push(r); }
      res = `<div class="faint" style="padding:6px 12px;font-size:12px">${sr.results.length}${sr.truncated ? '+' : ''} result${sr.results.length === 1 ? '' : 's'} in ${groups.size} file${groups.size === 1 ? '' : 's'}</div>` +
        [...groups].map(([f, rs]) => `<div class="sr-file" data-action="open-file" data-rel="${esc(f)}">${ic('file', 13)}<span>${esc(f)}</span><span class="badge">${rs.length}</span></div>` +
          rs.slice(0, 50).map(r => `<div class="sr-line" data-action="open-file" data-rel="${esc(f)}" data-line="${r.line}"><span class="ln">${r.line}</span>${highlightMatch(r.text, sr.q, sr)}</div>`).join('')).join('');
    }
    if (!body.querySelector('#sq')) {
      body.innerHTML = `<div class="search-box"><div class="search">${ic('search', 14)}<input id="sq" placeholder="Search in ${esc(C.project)}…" spellcheck="false"></div>
        <div class="search-opts"><button data-action="sopt" data-k="caseSensitive" title="Match case">Aa</button><button data-action="sopt" data-k="regex" title="Regular expression">.*</button></div></div><div id="sres" class="sres"></div>`;
      body._html = null;
      const inp = $('#sq');
      inp.value = sr.q;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(inp.value); });
    }
    for (const b of $$('[data-action="sopt"]', body)) b.classList.toggle('on', !!sr[b.dataset.k]);
    setHTML($('#sres'), res || `<div class="empty" style="padding:30px">Type and press Enter to search every file in this project.</div>`);
  } else if (C.side === 'changes') {
    if (!p_isRepo()) return setHTML(body, `<div class="empty"><div>Version history is off for this project.<div style="margin-top:12px"><button class="btn primary" data-action="git-init" data-name="${esc(C.project)}">${ic('history', 14)}Turn on version history</button></div></div></div>`);
    const p = S.projects.get(C.project);
    if (!body.querySelector('#cmsg')) {
      body.innerHTML = `<div id="syncbar" class="syncbar"></div><div class="commit-box"><textarea id="cmsg" rows="3" placeholder="What did you change? (Ctrl+Enter to commit & push)"></textarea>
        <div class="row"><button class="btn sm primary" data-action="side-commit" data-push="1">${ic('commit', 13)}Commit & push</button><button class="btn sm" data-action="side-commit">Commit</button></div></div><div id="clist"></div>`;
      body._html = null;
      const ta = $('#cmsg');
      ta.value = C.commitMsg;
      ta.addEventListener('input', () => { C.commitMsg = ta.value; });
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); sideCommit(true); } });
    }
    const list = (p.changes || []).map(c => {
      const x = xyLetter(c.xy), isDir = c.path.endsWith('/');
      return `<div class="chg ${isDir ? '' : 'click'}" ${isDir ? '' : `data-action="diff-working" data-name="${esc(C.project)}" data-rel="${esc(c.path)}" data-x="${x}"`}><span class="xy ${x}">${x}</span><span class="grow" title="${esc(c.path)}">${esc(c.path.split('/').pop() || c.path)} <span class="faint">${esc(c.path.split('/').slice(0, -1).join('/'))}</span></span>
        ${isDir ? '' : `<button class="btn ghost icon" data-action="open-file" data-rel="${esc(c.path)}" title="Open file">${ic('file', 12)}</button>`}
        <button class="btn ghost icon" data-action="discard" data-rel="${esc(c.path)}" data-x="${x}" title="Throw away this change">${ic('undo', 12)}</button></div>`;
    }).join('');
    const pn = esc(C.project);
    setHTML($('#syncbar'), `<button class="linkbtn" data-action="branch-menu" data-name="${pn}" title="Switch or create a branch">${ic('commit', 12)} ${esc(p.branch || '?')} ▾</button><span class="spacer"></span>
      ${p.remote ? `<button class="btn sm ghost" data-action="p-pull" data-name="${pn}" title="Pull from GitHub">${ic('pull', 12)}${p.behind || 0}</button><button class="btn sm ghost" data-action="p-push" data-name="${pn}" title="Push to GitHub">${ic('push', 12)}${p.ahead || 0}</button>`
        : `<button class="btn sm" data-action="git-create" data-name="${pn}">${ic('github', 12)}Put on GitHub</button>`}`);
    setHTML($('#clist'), list ||`<div class="empty" style="padding:30px">${ic('check', 18)}&nbsp;No uncommitted changes.</div>`);
  } else if (C.side === 'history') {
    const t = activeTab();
    if (!t || t.kind !== 'file') return setHTML(body, `<div class="empty" style="padding:30px">Open a file to see every saved version of it.</div>`);
    const relPath = rel(projectDir(t.project), t.path);
    if (!C.history || C.history.path !== t.path) { C.history = { path: t.path, items: null }; hub.invoke('git:fileLog', t.project, relPath).then(items => { if (C.history && C.history.path === t.path) { C.history.items = items; renderSide(); } }); }
    const items = C.history.items;
    setHTML(body, `<div class="side-tools"><span class="faint" title="${esc(relPath)}">${esc(relPath.split('/').pop())}</span></div>` + (!items ? `<div style="padding:12px"><span class="skel"></span></div>` : !items.length ? `<div class="empty" style="padding:30px">No saved versions yet. AutoSync will snapshot it on the next run.</div>` :
      items.map(c => `<div class="hist click" data-action="diff-version" data-hash="${c.hash}" data-rel="${esc(relPath)}"><span class="chip">${esc(c.short)}</span><span class="grow ${/^auto: /.test(c.subject) ? 'faint' : ''}">${/^auto: /.test(c.subject) ? 'AutoSync snapshot' : esc(c.subject)}<div class="faint" style="font-size:11.5px">${esc(dayTime(c.time))}</div></span></div>`).join('')));
  }
}
const p_isRepo = () => { const p = S.projects.get(C.project); return p && p.gitType === 'repo'; };
function highlightMatch(text, q, opts) {
  try {
    const re = new RegExp(opts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.caseSensitive ? 'g' : 'gi');
    let out = '', last = 0, m, n = 0;
    while ((m = re.exec(text)) && n++ < 20) { if (!m[0]) { re.lastIndex++; continue; } out += esc(text.slice(last, m.index)) + `<mark>${esc(m[0])}</mark>`; last = m.index + m[0].length; }
    return out + esc(text.slice(last));
  } catch { return esc(text); }
}
async function runSearch(q) {
  C.search.q = q;
  if (!q.trim()) { C.search.results = null; renderSide(); return; }
  C.search.busy = true; renderSide();
  try { const r = await hub.invoke('search:text', C.project, q, { caseSensitive: C.search.caseSensitive, regex: C.search.regex }); C.search.results = r.results; C.search.truncated = r.truncated; }
  catch (e) { toast(cleanErr(e), 'error'); }
  C.search.busy = false; renderSide();
}
async function sideCommit(push) {
  const msg = ($('#cmsg') || {}).value || C.commitMsg;
  const r = await act('project:commit', null, C.project, msg, push);
  if (r && r.ok) { C.commitMsg = ''; const ta = $('#cmsg'); if (ta) ta.value = ''; toast(r.pushed && r.pushed.ok === false ? `Committed, but the push failed: ${r.pushed.error}` : push ? 'Committed and pushed' : 'Committed', r.pushed && r.pushed.ok === false ? 'error' : 'ok'); }
}
// ---- file tree
function changeMap(name) {
  const p = S.projects.get(name);
  const m = new Map();
  if (p && p.changes) for (const c of p.changes) m.set(c.path, xyLetter(c.xy));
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
  const T = C.tree;
  const root = projectDir(C.project);
  const cm = changeMap(C.project);
  const keys = [...cm.keys()];
  const untrackedDirs = keys.filter(k => k.endsWith('/'));
  const active = activeTab();
  const out = [];
  const walk = (dir, depth) => {
    const ents = T.cache.get(dir);
    if (!ents) { out.push(`<div class="tnode" style="--d:${depth}"><span class="skel"></span></div>`); return; }
    if (!ents.length) out.push(`<div class="tnode faint" style="--d:${depth}">(empty)</div>`);
    for (const e of ents) {
      const r = rel(root, e.path);
      const open = e.isDir && T.expanded.has(e.path);
      let mark = '';
      if (e.isDir) { if (keys.some(k => k.startsWith(r + '/'))) mark = '•'; }
      else mark = cm.get(r) || (untrackedDirs.some(d => r.startsWith(d)) ? 'U' : '');
      const cls = [e.isDir ? 'dir' : '', (active && active.path === e.path) || T.selected === e.path ? 'sel' : '', mark === 'U' ? 'new' : mark ? 'chg' : '', /\.rbxlx?$/i.test(e.name) ? 'place' : ''].join(' ');
      out.push(`<div class="tnode ${cls}" style="--d:${depth}" data-action="${e.isDir ? 'tdir' : 'tfile'}" data-path="${esc(e.path)}" data-dir="${e.isDir ? 1 : 0}" title="${esc(e.name)}">
        <span class="chev ${open ? 'open' : ''}">${e.isDir ? ic('chev', 12) : ''}</span><span class="fic">${ic(e.isDir ? (open ? 'folderOpen' : 'folder') : fileIcon(e.name), 14)}</span><span class="nm">${esc(e.name)}</span>${mark ? `<span class="gx xy ${mark === '•' ? 'M' : mark}">${mark}</span>` : ''}</div>`);
      if (open) walk(e.path, depth + 1);
    }
  };
  walk(root, 0);
  return out.join('');
}
async function loadDir(dir, force) {
  const T = C.tree;
  if ((!force && T.cache.has(dir)) || T.loading.has(dir)) return;
  T.loading.add(dir);
  try { const r = await hub.invoke('fs:list', dir); T.cache.set(dir, r.entries); }
  catch (e) { T.cache.set(dir, []); toast('Could not open folder: ' + cleanErr(e), 'error'); }
  T.loading.delete(dir);
  if (S.view === 'code') renderSide();
}
async function revealInTree(p) {
  const root = projectDir(C.project);
  if (!p.toLowerCase().startsWith(root.toLowerCase())) return;
  let cur = root;
  for (const part of rel(root, p).split('/').slice(0, -1)) { cur += '\\' + part; C.tree.expanded.add(cur); await loadDir(cur); }
  renderSide();
}
function treeTargetDir() {
  const sel = C.tree.selected;
  if (!sel) return projectDir(C.project);
  const ents = [...C.tree.cache.values()].flat();
  const e = ents.find(x => x.path === sel);
  return e && e.isDir ? e.path : sel.slice(0, sel.lastIndexOf('\\'));
}
async function newEntry(isDir, dir) {
  dir = dir || treeTargetDir();
  const v = await modal({ title: isDir ? 'New folder' : 'New file', text: `In ${esc(rel(projectDir(C.project), dir) || C.project)}`, fields: [{ id: 'name', label: 'Name', placeholder: isDir ? 'NewFolder' : 'NewScript.server.luau' }], ok: 'Create' });
  if (!v || !v.name.trim()) return;
  const r = await act('fs:create', null, dir, v.name.trim(), isDir);
  if (r && r.ok) { C.tree.expanded.add(dir); await loadDir(dir, true); if (!isDir) openFile(r.path); hub.invoke('git:rescan'); }
}
async function renameEntry(p) {
  const old = p.split('\\').pop();
  const v = await modal({ title: 'Rename', fields: [{ id: 'name', label: 'New name', value: old }], ok: 'Rename' });
  if (!v || !v.name.trim() || v.name === old) return;
  const r = await act('fs:rename', null, p, v.name.trim());
  if (r && r.ok) {
    for (const t of C.tabs) if (t.path === p) { t.path = r.path; t.title = r.path.split('\\').pop(); }
    await loadDir(p.slice(0, p.lastIndexOf('\\')), true);
    renderTabs();
  }
}
async function trashEntry(p) {
  if (!confirm(`Move "${p.split('\\').pop()}" to the Recycle Bin?`)) return;
  const r = await act('fs:trash', 'Moved to the Recycle Bin', p);
  if (r && r.ok) { for (const t of [...C.tabs]) if (t.path === p || t.path.startsWith(p + '\\')) closeTab(t.id, true); await loadDir(p.slice(0, p.lastIndexOf('\\')), true); }
}
function treeMenu(p, isDir, x, y) {
  C.tree.selected = p;
  const dir = isDir ? p : p.slice(0, p.lastIndexOf('\\'));
  const items = [];
  if (!isDir) items.push({ label: 'Open', icon: 'file', run: () => openFile(p) });
  if (!isDir && p_isRepo()) items.push({ label: 'File history', icon: 'history', run: () => { openFile(p).then(() => { C.side = 'history'; renderCode(); }); } });
  items.push({ label: 'New file here', icon: 'plus', run: () => newEntry(false, dir) }, { label: 'New folder here', icon: 'folderPlus', run: () => newEntry(true, dir) }, '-',
    { label: 'Rename…', icon: 'edit', run: () => renameEntry(p) },
    { label: 'Copy path', icon: 'copy', run: () => navigator.clipboard.writeText(p) },
    { label: 'Copy relative path', icon: 'copy', run: () => navigator.clipboard.writeText(rel(projectDir(C.project), p)) },
    { label: 'Show in Explorer', icon: 'folder', run: () => act('shell:reveal', null, p) },
    { label: 'Open with default app', icon: 'external', run: () => act('shell:open', null, p) }, '-',
    { label: 'Delete', icon: 'trash', danger: true, run: () => trashEntry(p) });
  contextMenu(x, y, items);
  renderSide();
}
// ---- tabs
async function openFile(p, opts = {}) {
  await ensureEditors();
  let t = C.tabs.find(x => x.kind !== 'diff' && x.path.toLowerCase() === p.toLowerCase());
  if (!t) {
    let data;
    try { data = await hub.invoke('fs:read', p); } catch (e) { toast('Could not open: ' + cleanErr(e), 'error'); return; }
    const projName = [...S.projects.values()].find(x => p.toLowerCase().startsWith(x.dir.toLowerCase() + '\\'));
    t = { id: C.nextId++, path: p, title: p.split('\\').pop(), project: projName ? projName.name : C.project, dirty: false };
    if (data.kind === 'text') {
      t.kind = 'file';
      t.model = monaco.editor.createModel(data.text, langFor(p));
      t.model.updateOptions({ tabSize: S.settings.editorTabSize || 4 });
      t.saved = t.model.getAlternativeVersionId();
      t.mtime = data.mtime; t.eol = data.eol; t.bom = data.bom;
      t.model.onDidChangeContent(() => {
        const d = t.model.getAlternativeVersionId() !== t.saved;
        if (d !== t.dirty) { t.dirty = d; renderTabs(); renderNav(); }
        if (S.settings.editorAutoSave && d) { clearTimeout(t.autoTimer); t.autoTimer = setTimeout(() => saveTab(t, true), 1000); }
      });
    } else { t.kind = 'preview'; t.data = data; }
    C.tabs.push(t);
  }
  activate(t.id);
  if (opts.line && t.kind === 'file') { ed.revealLineInCenter(opts.line); ed.setPosition({ lineNumber: opts.line, column: 1 }); ed.focus(); }
  revealInTree(p);
}
async function openDiff({ name, relPath, leftRev, rightRev, title, restoreRev }) {
  await ensureEditors();
  const dir = projectDir(name);
  const full = joinPath(dir, relPath);
  const get = async rev => {
    if (rev === 'WORKING') { try { const d = await hub.invoke('fs:read', full); return d.kind === 'text' ? d.text : null; } catch { return ''; } }
    const r = await hub.invoke('git:fileAt', name, rev, relPath);
    return r.ok ? (r.binary ? null : r.text) : '';
  };
  const [a, b] = await Promise.all([get(leftRev), get(rightRev)]);
  if (a === null || b === null) { toast('This is a binary file, so there is no text diff. Use Restore to bring an old version back.', 'info', 5000); return; }
  const key = `${name}|${relPath}|${leftRev}|${rightRev}`;
  let t = C.tabs.find(x => x.kind === 'diff' && x.key === key);
  if (!t) {
    const lang = langFor(relPath);
    t = { id: C.nextId++, kind: 'diff', key, path: full, project: name, rel: relPath, title: title || relPath.split('/').pop(), restoreRev, rightRev, dirty: false,
      orig: monaco.editor.createModel(a, lang), mod: monaco.editor.createModel(b, lang) };
    C.tabs.push(t);
  }
  activate(t.id);
}
function activate(id) {
  const prev = activeTab();
  if (prev && prev.kind === 'file' && ed) prev.view = ed.saveViewState();
  C.active = id;
  showActive();
  renderTabs(); renderStatus();
  if (C.side === 'history') renderSide();
  if (S.view === 'code') { $('#view-sub').textContent = VIEWS.code.sub(); }
}
function showActive() {
  const t = activeTab();
  const show = id => { for (const h of ['ed-host', 'diff-host', 'pv-host', 'welcome']) $('#' + h).style.display = h === id ? 'block' : 'none'; };
  if (!t) { show('welcome'); renderWelcome(); return; }
  if (t.kind === 'file') { show('ed-host'); ed.setModel(t.model); if (t.view) ed.restoreViewState(t.view); ed.focus(); }
  else if (t.kind === 'diff') { show('diff-host'); ded.setModel({ original: t.orig, modified: t.mod }); ded.updateOptions({ readOnly: t.rightRev !== 'WORKING' }); }
  else { show('pv-host'); renderPreview(t); }
}
function renderWelcome() {
  const p = S.projects.get(C.project);
  setHTML($('#welcome'), `<div class="empty"><div><div class="big">${ic('code', 44)}</div><h2 style="margin:6px 0 4px">${esc(C.project || 'Project Hub')}</h2>
    <div class="muted" style="line-height:1.9">Open a file from the left, or press <kbd>Ctrl P</kbd> to jump to any file.<br><kbd>Ctrl S</kbd> save · <kbd>Ctrl Shift F</kbd> search everything · <kbd>Ctrl K</kbd> commands · <kbd>Ctrl W</kbd> close tab</div>
    ${p ? `<div style="margin-top:16px;display:flex;gap:8px;justify-content:center">${studioBtn(p.name)}<button class="btn" data-action="quick-open">${ic('search', 14)}Go to file</button></div>` : ''}</div></div>`);
}
function renderPreview(t) {
  const d = t.data;
  const isPlace = /\.rbxlx?$/i.test(t.path);
  let body;
  if (d.kind === 'image') body = `<div class="img-wrap"><img src="${d.dataUrl}" alt=""></div>`;
  else if (d.kind === 'binary') body = `<div class="empty"><div><div class="big">${ic(isPlace ? 'box' : 'file', 42)}</div>${isPlace ? 'Roblox place file.' : 'This is a binary file, so it can\'t be edited here.'}<div style="margin-top:12px;display:flex;gap:8px;justify-content:center"><button class="btn" data-action="open-path" data-path="${esc(t.path)}">${ic('external', 14)}Open with default app</button></div></div></div>`;
  else body = `<div class="empty">Too big to open here (${fmtSize(d.size)}).<div style="margin-top:12px"><button class="btn" data-action="open-path" data-path="${esc(t.path)}">${ic('external', 14)}Open with default app</button></div></div>`;
  setHTML($('#pv-host'), body);
}
function renderTabs() {
  if (S.view !== 'code') return;
  const tabs = $('#tabs');
  setHTML(tabs, C.tabs.map(t => `<div class="tab ${t.id === C.active ? 'on' : ''} ${t.kind}" data-action="tab" data-id="${t.id}" title="${esc(t.kind === 'diff' ? `${t.rel} (${t.title})` : t.path)}">
    <span class="fic">${ic(t.kind === 'diff' ? 'diff' : fileIcon(t.title), 13)}</span><span class="nm">${esc(t.kind === 'diff' ? `${t.rel.split('/').pop()} · ${t.title}` : t.title)}</span>
    <button class="x ${t.dirty ? 'dirty' : ''}" data-action="tab-close" data-id="${t.id}" title="Close (Ctrl W)">${t.dirty ? '<i></i>' : ic('close', 12)}</button></div>`).join(''));
  const t = activeTab();
  let bar = '';
  if (t) {
    const root = projectDir(t.project);
    const r = t.path.toLowerCase().startsWith(root.toLowerCase()) ? rel(root, t.path) : t.path;
    const crumbs = r.split('/').map((x, i, a) => i === a.length - 1 ? `<b>${esc(x)}</b>` : esc(x)).join('<span class="faint"> / </span>');
    let btns = '';
    if (t.kind === 'file') btns = `<button class="btn sm ${t.dirty ? 'primary' : ''}" data-action="save" ${t.dirty ? '' : 'disabled'}>${ic('save', 13)}Save</button>${p_isRepo() ? `<button class="btn sm" data-action="file-history">${ic('history', 13)}History</button><button class="btn sm" data-action="diff-file-head">${ic('diff', 13)}Changes</button>` : ''}`;
    if (t.kind === 'diff') btns = `<span class="faint" style="font-size:12px">${t.rightRev === 'WORKING' ? 'Left: last commit · Right: your file (editable)' : 'Left: before · Right: this version'}</span>${t.restoreRev ? `<button class="btn sm primary" data-action="restore" data-name="${esc(t.project)}" data-hash="${t.restoreRev}" data-rel="${esc(t.rel)}">${ic('undo', 13)}Restore this version</button>` : ''}<button class="btn sm" data-action="open-file-abs" data-path="${esc(t.path)}">${ic('file', 13)}Open file</button>`;
    btns += `<button class="btn sm ghost icon" data-action="tab-more" title="More">•••</button>`;
    bar = `<div class="crumbs">${crumbs}</div>${btns}`;
  }
  setHTML($('#tab-bar'), bar);
  const on = tabs.querySelector('.tab.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function renderStatus() {
  if (S.view !== 'code') return;
  const t = activeTab();
  let left = '', right = '';
  if (t && t.kind === 'file' && ed) {
    const pos = ed.getPosition();
    left = `${t.dirty ? '<span style="color:var(--amber)">● Unsaved</span>' : '<span class="faint">Saved</span>'}${S.settings.editorAutoSave ? ' <span class="faint">· auto save</span>' : ''}`;
    right = `Ln ${pos ? pos.lineNumber : 1}, Col ${pos ? pos.column : 1} · ${t.model.getLanguageId()} · ${t.eol === '\r\n' ? 'CRLF' : 'LF'} · Tab ${S.settings.editorTabSize || 4}`;
  }
  const p = S.projects.get(C.project);
  const g = p && p.branch ? `<button class="linkbtn" data-action="branch-menu" data-name="${esc(p.name)}" title="Switch or create a branch">${ic('commit', 12)} ${esc(p.branch)}</button>${p.changeCount ? ` · <span class="linkbtn" data-action="side" data-v="changes">${p.changeCount} changed</span>` : ''}${p.ahead ? ` · ↑${p.ahead}` : ''}${p.behind ? ` · ↓${p.behind}` : ''}` : '';
  const serving = C.project ? rojoFor(C.project).filter(r => r.serve && r.serve.running).map(r => `${ic('server', 12)} Rojo :${r.serve.port}`).join(' ') : '';
  setHTML($('#status'), `<div>${g}</div><div>${serving}</div><div class="spacer"></div><div>${left}</div><div>${right}</div>`);
}
async function saveTab(t, auto) {
  if (!t || t.kind !== 'file' || !t.dirty) return;
  const text = t.model.getValue();
  const version = t.model.getAlternativeVersionId();
  let r;
  try { r = await hub.invoke('fs:write', t.path, text, t.mtime, t.eol, t.bom); }
  catch (e) { toast('Could not save: ' + cleanErr(e), 'error'); return; }
  if (r.conflict) {
    if (auto) { toast(`${t.title} changed on disk, so auto save paused. Press Ctrl+S to choose.`, 'error'); return; }
    if (!confirm(`${t.title} was changed on disk (maybe by Studio, Rojo or a pull) since you opened it.\n\nOK = overwrite it with your version\nCancel = keep the disk version (your edits stay in the editor)`)) return;
    r = await hub.invoke('fs:write', t.path, text, null, t.eol, t.bom);
  }
  if (!r.ok) { toast(r.error || 'Could not save', 'error'); return; }
  t.mtime = r.mtime; t.saved = version; t.dirty = t.model.getAlternativeVersionId() !== version;
  renderTabs(); renderNav(); renderStatus();
  if (!auto) toast('Saved', 'ok', 1200);
}
function closeTab(id, force) {
  const t = C.tabs.find(x => x.id === id);
  if (!t) return;
  if (t.dirty && !force && !confirm(`${t.title} has unsaved changes. Close it anyway?`)) return;
  const idx = C.tabs.indexOf(t);
  C.tabs.splice(idx, 1);
  if (t.model) t.model.dispose();
  if (t.orig) { if (ded) ded.setModel(null); t.orig.dispose(); t.mod.dispose(); }
  if (C.active === id) { const next = C.tabs[idx] || C.tabs[idx - 1]; C.active = next ? next.id : null; if (ed && !next) ed.setModel(null); showActive(); }
  renderTabs(); renderNav(); renderStatus();
}
// Reload clean tabs whose file changed on disk (e.g. after a pull or a restore).
async function refreshOpenFiles() {
  for (const t of C.tabs) {
    if (t.kind !== 'file' || t.dirty) continue;
    try {
      const d = await hub.invoke('fs:read', t.path);
      if (d.kind === 'text' && Math.abs(d.mtime - t.mtime) > 1 && d.text !== t.model.getValue()) {
        const pos = t === activeTab() ? ed.saveViewState() : null;
        t.model.setValue(d.text); t.saved = t.model.getAlternativeVersionId(); t.mtime = d.mtime; t.dirty = false;
        if (pos) ed.restoreViewState(pos);
      } else t.mtime = d.mtime;
    } catch { /* deleted */ }
  }
  renderTabs();
}
window.addEventListener('focus', () => { if (C.tabs.length) refreshOpenFiles(); });

// ================================================================ one-click Studio + new project wizard
// "Close everything": linked Studio windows (normal close, so Studio still asks to save), all Rojo serves, then Sync all.
async function closeEverythingDialog() {
  const p = await act('everything:preview');
  if (!p || p.ok === false) return;
  const li = arr => arr.length ? `<ul class="plain">${arr.map(x => `<li>${x}</li>`).join('')}</ul>` : '';
  const studio = p.linked.length
    ? `Close ${p.linked.length === 1 ? 'this Studio window' : `these ${p.linked.length} Studio windows`}${li(p.linked.map(w => `${esc(w.title || w.project)}${w.title && w.title !== w.project ? ` <span class="faint">(${esc(w.project)})</span>` : ''}`))}<small class="faint">Studio still asks before closing anything unsaved.${p.others ? ` ${p.others === 1 ? "1 other Studio window isn't" : `${p.others} other Studio windows aren't`} linked to a project and stay${p.others === 1 ? 's' : ''} open.` : ''}</small>`
    : `No Studio windows of your projects are open${p.others ? ` (${p.others} other${p.others === 1 ? '' : 's'} stay${p.others === 1 ? 's' : ''} open)` : ''}.`;
  const rojo = p.serves.length ? `Stop ${p.serves.length === 1 ? 'Rojo for' : `all ${p.serves.length} Rojo serves:`} ${esc(p.serves.join(', '))}.` : 'No Rojo serves are running.';
  const html = `<ol class="steps-list"><li>${studio}</li><li>${rojo}</li><li>Sync every project: commit, pull and push.</li></ol>`;
  const r = await modal({ title: 'Close everything?', fields: [{ type: 'note', html }], ok: 'Close everything', danger: true });
  if (r) act('everything:close');
}
async function openConnect(name) {
  const r = await act('studio:openConnect', null, name);
  if (r && r.pullWarning) toast(r.pullWarning, 'error', 9000);
  else if (r && r.pulled) toast(`Pulled ${r.pulled} newer commit${r.pulled > 1 ? 's' : ''} from GitHub first`, 'ok', 5000);
  if (!r || r.ok === false) return;
  if (r.mode === 'auto') toast(`Opening in Studio. Rojo will connect by itself (port ${r.port}).`, 'ok', 6000);
  else if (r.mode === 'default') toast('Opening the local place. Rojo is on its default port, so in Studio just press Connect when Rojo offers it (Plugins tab → Rojo). Once you publish, opening the game connects by itself.', 'ok', 12000);
  else if (r.mode === 'maybe') toast(`Opening the local place. If Rojo doesn't connect by itself, click Connect in the Rojo plugin (port ${r.port}). When you publish it, Project Hub links the published game for you and Rojo keeps syncing.`, 'ok', 10000);
  else if (r.port) toast(`Opening in Studio. Connect Rojo on port ${r.port}.`, 'ok', 6000);
}
const CREATE_STEPS = [['code', 'Set up the code'], ['place', 'Copy the Studio place'], ['git', 'Start version history'], ['github', 'Create the GitHub repo'], ['wally', 'Install packages'], ['studio', 'Serve with Rojo and open in Studio']];
async function newProjectWizard(preset = {}) {
  const [templates, setup] = await Promise.all([hub.invoke('templates:list'), S.setup ? Promise.resolve(S.setup) : hub.invoke('setup:status')]);
  const projs = [...S.projects.values()].filter(p => !p.pending && p.gitType !== 'worktree').sort(byRecent);
  const tmplProj = projs.find(p => /template/i.test(p.name));
  const ghOk = setup.gh && setup.ghUser;
  const v = await modal({
    title: 'New project', wide: true,
    text: 'Project Hub makes the folder, copies the code and place, starts git, creates the GitHub repo, serves it with Rojo and opens it in Studio. It never publishes to Roblox. You do that.',
    fields: [
      { id: 'name', label: 'Name', placeholder: 'My Cool Game', value: preset.name || '' },
      { id: 'source', type: 'select', label: 'Start the code from', value: preset.source != null ? preset.source : (tmplProj ? tmplProj.name : ''), options: [{ value: '', label: 'A blank Rojo project' }, ...projs.map(p => ({ value: p.name, label: `A copy of ${p.name}` }))] },
      { id: 'place', type: 'select', label: 'Studio place', value: preset.place || (templates[0] ? 'template:' + templates[0].file : 'source'), options: [...templates.map(t => ({ value: 'template:' + t.file, label: `Template: ${t.name}` })), { value: 'source', label: 'Copy the place file from the project above' }, { value: 'none', label: 'No place file' }],
        hint: templates.length ? '' : 'Tip: add your own template places in Settings → Templates.' },
      { id: 'github', type: 'select', label: 'GitHub', value: ghOk ? 'private' : 'none', options: ghOk ? [{ value: 'private', label: `New private repo on ${setup.ghUser}` }, { value: 'public', label: `New public repo on ${setup.ghUser}` }, { value: 'none', label: "Don't make a repo (local only)" }] : [{ value: 'none', label: 'GitHub isn\'t set up yet. See Settings → Setup' }] },
      { id: 'light', type: 'check', label: 'Light copy: only the code Rojo syncs and setup files (skips asset packs, designs, references). Faster, but leaves those folders out.', value: false },
      { id: 'wally', type: 'check', label: 'Install Wally packages (when the project uses Wally)', value: true },
      { id: 'open', type: 'check', label: 'Start Rojo and open it in Studio when it\'s ready', value: true },
    ],
    ok: 'Create project',
  });
  if (!v) return;
  if (!v.name.trim()) { toast('Give the project a name', 'error'); return newProjectWizard({ ...v, name: '' }); }
  const ov = $('#overlay');
  const state = {};
  const draw = (done) => {
    ov.innerHTML = `<div class="modal wide"><h2>${done ? (done.ok ? `${ic('check', 18)} ${esc(done.name)} is ready` : 'Something went wrong') : `Creating ${esc(v.name.trim())}…`}</h2>
      <div class="steps">${CREATE_STEPS.filter(([k]) => k !== 'wally' || state.wally).filter(([k]) => k !== 'studio' || v.open).map(([k, label]) => {
        const s = state[k] || {};
        const icon = s.state === 'ok' ? `<span class="st ok">${ic('check', 14)}</span>` : s.state === 'error' ? `<span class="st error">${ic('x', 14)}</span>` : s.state === 'skip' ? '<span class="st skip">–</span>' : s.state === 'run' ? `<span class="st run spin">${ic('refresh', 14)}</span>` : '<span class="st"></span>';
        return `<div class="step ${s.state || ''}">${icon}<div><b>${label}</b>${s.detail ? `<div class="faint">${esc(s.detail)}</div>` : ''}</div></div>`;
      }).join('')}${state.error ? `<div class="banner error" style="margin-top:10px">${ic('alert', 16)}<div>${esc(state.error.detail)}</div></div>` : ''}</div>
      ${done ? `<div class="modal-actions">${done.repoUrl ? `<button class="btn" data-m="repo">${ic('github', 14)}Open repo</button>` : ''}<button class="btn" data-m="code">${ic('code', 14)}Open code</button><button class="btn primary" data-m="close">Done</button></div>` : ''}</div>`;
    ov.classList.add('show');
  };
  const off = hub.on('create:progress', p => { state[p.step] = p; draw(); });
  ov.onclick = null; // stray clicks must not hide the progress screen while it works
  draw();
  const res = await hub.invoke('project:create', { name: v.name.trim(), source: v.source, place: v.place, github: v.github, wally: v.wally, open: v.open, light: v.light });
  off();
  if (!res.ok && !state.error) state.error = { detail: res.error };
  draw(res);
  ov.onclick = e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    ov.classList.remove('show'); ov.innerHTML = '';
    if (b.dataset.m === 'repo') hub.invoke('shell:external', res.repoUrl);
    if (b.dataset.m === 'code' && res.ok) { setView('code'); codeSetProject(res.name); }
    else if (res.ok) { S.selected = res.name; S.search = ''; S.pfilter = 'all'; setView('projects'); }
  };
}

// ================================================================ command palette
let pal = null;
function fuzzy(q, s) {
  q = q.toLowerCase(); const t = s.toLowerCase();
  if (!q) return 1;
  const i = t.indexOf(q);
  if (i >= 0) return 1000 - i - (t.length / 100);
  let qi = 0, score = 0, last = -1;
  for (let k = 0; k < t.length && qi < q.length; k++) if (t[k] === q[qi]) { score += last === k - 1 ? 5 : 1; last = k; qi++; }
  return qi === q.length ? score : 0;
}
function commandItems() {
  const items = [];
  const cmd = (label, hint, run, icon = 'zap') => items.push({ label, hint, run, icon });
  for (const [k, l, i, n] of NAV) cmd(`Go to ${l}`, `Ctrl+${n}`, () => setView(k), i);
  cmd('New project…', 'template, code, GitHub repo, Studio', () => newProjectWizard(), 'plus');
  cmd('Clone a repo from GitHub…', 'download one of your repos', () => cloneDialog(), 'pull');
  cmd('Sync all projects now', 'commit, pull, push', () => act('autosync:action', 'Sync started', 'run'), 'refresh');
  cmd('Commit all projects now', 'no pull or push', () => act('autosync:action', 'Committing everything…', 'commit'), 'commit');
  cmd('Pull all projects now', '', () => act('autosync:action', 'Pulling everything…', 'pull'), 'pull');
  const paused = S.autosync && S.autosync.state === 'Disabled';
  cmd(paused ? 'Resume AutoSync' : 'Pause AutoSync', '', () => act('autosync:action', paused ? 'AutoSync is back on' : 'AutoSync paused', paused ? 'resume' : 'pause'), paused ? 'play' : 'pause');
  cmd('Stop all Rojo serves', '', () => act('rojo:stopAll', 'Stopped all Rojo serves'), 'stop');
  cmd('Close everything…', 'close linked Studio windows, stop Rojo, sync all', () => closeEverythingDialog(), 'quit');
  cmd('Give each Rojo project a free port', '', () => act('rojo:fixClashes', 'Ports fixed'), 'zap');
  cmd('Find linked Studio places', '', () => act('place:detect', 'Scanning Studio logs…'), 'search');
  cmd('Dismiss all problems', '', dismissAll, 'check');
  cmd('Refresh all projects', '', () => hub.invoke('git:rescan'), 'refresh');
  if (C.project) {
    cmd(`Go to file in ${C.project}…`, 'Ctrl+P', () => quickOpen(), 'search');
    cmd(`Search in ${C.project}`, 'Ctrl+Shift+F', () => { setView('code'); C.side = 'search'; renderCode(); setTimeout(() => $('#sq') && $('#sq').focus(), 30); }, 'search');
    cmd(`Commit ${C.project}…`, '', () => commitDialog(C.project), 'commit');
  }
  for (const p of [...S.projects.values()].sort(byRecent)) {
    items.push({ label: p.name, hint: 'open in Code', icon: 'code', run: () => { setView('code'); codeSetProject(p.name); }, img: (S.places[p.name] || {}).icon });
    if (studioTarget(p.name)) items.push({ label: `Open ${p.name} in Studio`, hint: S.places[p.name] ? 'published place' : 'local file', icon: 'box', run: () => openStudio(p.name) });
    for (const r of rojoFor(p.name)) items.push({ label: `${isActive(r) ? 'Stop' : 'Serve'} ${projLabel(r)} with Rojo`, hint: `:${r.port}`, icon: isActive(r) ? 'stop' : 'play', run: () => act(isActive(r) ? 'rojo:stop' : 'rojo:start', null, r.key) });
    if (p.gitType === 'repo') items.push({ label: `Sync ${p.name}`, hint: 'commit, pull, push', icon: 'refresh', run: () => act('project:sync', `Syncing ${p.name}…`, p.name) });
  }
  return items;
}
function openStudio(name) {
  const t = studioTarget(name);
  if (!t) return;
  if (rojoFor(name).length) return openConnect(name);
  if (t.kind === 'place') act('place:open', 'Opening in Roblox Studio…', name);
  else act('studio:openFile', 'Opening in Roblox Studio…', t.path);
}
async function quickOpen() {
  if (!C.project) { toast('Pick a project in Code first', 'info'); return; }
  if (!C.fileList || C.fileList.project !== C.project) C.fileList = { project: C.project, files: await hub.invoke('search:files', C.project) };
  const root = projectDir(C.project);
  openPalette(C.fileList.files.map(f => ({ label: f.split('/').pop(), hint: f, icon: fileIcon(f), run: () => { setView('code'); openFile(joinPath(root, f)); }, search: f })), `Go to a file in ${C.project}…`);
}
function openPalette(items, placeholder) {
  const ov = $('#overlay');
  ov.innerHTML = `<div class="palette"><div class="pal-in">${ic('search', 16)}<input id="pal-q" placeholder="${esc(placeholder || 'Type a command, project or action…')}" spellcheck="false"></div><div class="pal-list" id="pal-list"></div></div>`;
  ov.classList.add('show');
  pal = { items, sel: 0, shown: [] };
  const inp = $('#pal-q');
  const draw = () => {
    const q = inp.value.trim();
    pal.shown = items.map(it => ({ it, s: fuzzy(q, it.search || it.label) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60).map(x => x.it);
    pal.sel = Math.min(pal.sel, Math.max(0, pal.shown.length - 1));
    $('#pal-list').innerHTML = pal.shown.map((it, i) => `<div class="pal-item ${i === pal.sel ? 'on' : ''}" data-i="${i}">${it.img ? `<img src="${it.img}" alt="">` : ic(it.icon || 'zap', 15)}<span class="grow">${esc(it.label)}</span><span class="faint">${esc(it.hint || '')}</span></div>`).join('') || '<div class="empty" style="padding:24px">Nothing matches</div>';
    const on = $('#pal-list .on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const close = () => { ov.classList.remove('show'); ov.innerHTML = ''; pal = null; };
  const runSel = i => { const it = pal.shown[i]; close(); if (it) it.run(); };
  inp.addEventListener('input', () => { pal.sel = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); pal.sel = Math.min(pal.shown.length - 1, pal.sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pal.sel = Math.max(0, pal.sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); runSel(pal.sel); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  ov.onclick = e => { const it = e.target.closest('.pal-item'); if (it) runSel(+it.dataset.i); else if (e.target === ov) close(); };
  draw();
  inp.focus();
}

// ================================================================ dismiss problems
async function setDismissed(map) { S.settings = await hub.invoke('settings:set', { dismissed: map }); render(); }
function dismissProject(name) { const p = S.projects.get(name); if (!p) return; setDismissed({ ...(S.settings.dismissed || {}), [name]: problemSig(projectProblems(name)) }); }
function dismissAll() {
  const map = { ...(S.settings.dismissed || {}) };
  for (const p of S.projects.values()) { const probs = projectProblems(p.name); if (probs.length) map[p.name] = problemSig(probs); }
  setDismissed(map);
  toast('Dismissed. Projects will be flagged again only if something new goes wrong.', 'ok');
}

// ================================================================ events
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const d = el.dataset;
  switch (d.action) {
    case 'nav': setView(d.v); break;
    case 'palette': openPalette(commandItems()); break;
    case 'quick-open': quickOpen(); break;
    case 'seg': S[d.k] = d.v; if (d.k === 'afilter') S.activityLimit = 40; render(); break;
    case 'select': S.selected = d.name; render(); break;
    case 'goto-project': if (S.projects.has(d.name)) { S.selected = d.name; S.pfilter = 'all'; setView('projects'); } break;
    case 'rescan': S.scanning = true; render(); hub.invoke('git:rescan'); break;
    case 'more-activity': S.activityLimit += 40; render(); break;
    case 'sync': {
      const msgs = { pause: 'AutoSync paused', resume: 'AutoSync is back on' };
      act('autosync:action', msgs[d.k], d.k); break;
    }
    case 'dismiss': dismissProject(d.name); break;
    case 'undismiss': { const m = { ...(S.settings.dismissed || {}) }; delete m[d.name]; setDismissed(m); break; }
    case 'dismiss-all': dismissAll(); break;
    case 'p-commit': commitDialog(d.name); break;
    case 'p-sync': act('project:sync', null, d.name); break;
    case 'switch-main': { const r = await act('git:switch', null, d.name, d.def, false); if (r && r.ok) act('project:pull', null, d.name); break; }
    case 'p-push': act('project:push', null, d.name); break;
    case 'p-pull': act('project:pull', null, d.name); break;
    case 'p-more': { const r = el.getBoundingClientRect(); projectMoreMenu(d.name, r.left, r.bottom + 4); break; }
    case 'unexclude': { const r = await act('config:set', `AutoSync is back on for ${d.name}`, { exclude: (S.config.exclude || []).filter(x => x !== d.name) }); if (r && r.config) S.config = r.config; render(); break; }
    case 'code-open': setView('code'); codeSetProject(d.name); break;
    case 'code-changes': setView('code'); codeSetProject(d.name); C.side = 'changes'; renderCode(); break;
    case 'open-path': act('shell:open', null, d.path); break;
    case 'studio-file': act('studio:openFile', 'Opening in Roblox Studio…', d.path); break;
    case 'place-open': act('place:open', 'Opening in Roblox Studio…', d.name); break;
    case 'open-connect': openConnect(d.name); break;
    case 'clone': cloneDialog(); break;
    case 'pick-folder': { const r = await act('config:pickFolder'); if (r && r.config) { S.config = r.config; S.paths.projects = r.config.projectsDir; S.selected = null; toast(`Projects folder: ${r.config.projectsDir}`, 'ok'); render(); } break; }
    case 'update-check': act('update:check'); break;
    case 'update-install':
      if (C.tabs.some(t => t.dirty) && !confirm('Some files have unsaved changes. Restart and update anyway?')) break;
      act('update:install'); break;
    case 'git-init': gitInitAction(d.name); break;
    case 'git-create': repoDialogCreate(d.name); break;
    case 'git-connect': repoDialogConnect(d.name); break;
    case 'git-menu': { const r = el.getBoundingClientRect(); gitMenu(d.name, r.left - 150, r.bottom + 4); break; }
    case 'branch-menu': { const r = el.getBoundingClientRect(); branchMenu(d.name, r.left, r.bottom + 4); break; }
    case 'new-project': newProjectWizard(); break;
    case 'setup': { const r = await act('setup:action', null, d.k); if (r && r.ok) { toast(['gh-login', 'install-gh', 'install-git', 'install-rojo'].includes(d.k) ? 'Follow the steps in the window that opened, then press "Check again".' : 'Done', 'ok', 6000); refreshSetup(); } break; }
    case 'setup-refresh': S.setup = null; render(); refreshSetup(); break;
    case 'tmpl-add': { const r = await act('templates:add'); if (r && r.ok) { S.templates = r.templates; toast('Template added', 'ok'); render(); } break; }
    case 'tmpl-remove': if (confirm(`Remove the template "${d.name}"? (Your projects aren't affected.)`)) { const r = await act('templates:remove', null, d.file); if (r && r.ok) { S.templates = r.templates; render(); } } break;
    case 'place-link': linkPlaceDialog(d.name); break;
    case 'place-unlink': if (confirm('Unlink this place? It won\'t be linked again automatically.')) act('place:unlink', null, d.name); break;
    case 'detect-places': act('place:detect', 'Checked Studio logs and project files'); break;
    case 'rojo-start': act('rojo:start', null, d.key); break;
    case 'rojo-stop': act('rojo:stop', null, d.key); break;
    case 'rojo-restart': act('rojo:restart', null, d.key); break;
    case 'rojo-stopall': act('rojo:stopAll', 'Stopped all Rojo serves'); break;
    case 'close-everything': closeEverythingDialog(); break;
    case 'rojo-refresh': act('rojo:refresh'); break;
    case 'rojo-build': buildPlace(d.key); break;
    case 'rojo-logs':
      if (S.logsOpen.has(d.key)) S.logsOpen.delete(d.key);
      else { S.logsOpen.add(d.key); if (!S.rojoLogs.has(d.key)) S.rojoLogs.set(d.key, await hub.invoke('rojo:logs', d.key)); }
      render(); break;
    case 'copy': navigator.clipboard.writeText(d.text).then(() => toast(`Copied ${d.text}`, 'ok', 1500)); break;
    case 'fix-clashes': {
      const r = await act('rojo:fixClashes');
      if (r && r.ok) toast(r.changes.length ? `Gave ${r.changes.length} project${r.changes.length > 1 ? 's' : ''} their own port` : 'No clashes to fix', 'ok');
      break;
    }
    case 'toggle-commit': {
      if (e.target.closest('button')) break;
      const m = S.openCommits.get(d.name) || new Map();
      S.openCommits.set(d.name, m);
      if (m.has(d.hash)) m.delete(d.hash);
      else { m.set(d.hash, 'loading'); render(); m.set(d.hash, await hub.invoke('git:commitFiles', d.name, d.hash)); }
      render(); break;
    }
    case 'more-commits': {
      const p = S.projects.get(d.name);
      const have = (p.commits || []).length + (S.extraCommits.get(d.name) || []).length;
      const more = await hub.invoke('git:moreCommits', d.name, have);
      if (!more.length) toast('No older versions', 'info');
      S.extraCommits.set(d.name, [...(S.extraCommits.get(d.name) || []), ...more]);
      render(); break;
    }
    case 'diff-commit': if (e.target.closest('button')) break; setView('code'); codeSetProject(d.name);
      openDiff({ name: d.name, relPath: d.rel, leftRev: d.st === 'A' ? 'EMPTY' : `${d.hash}^`, rightRev: d.hash, title: `${d.hash.slice(0, 7)}`, restoreRev: d.st === 'D' ? null : d.hash }); break;
    case 'diff-working': if (e.target.closest('button')) break;
      if (S.view !== 'code') { setView('code'); codeSetProject(d.name); }
      if (d.x === 'D') { toast('This file was deleted. Use Discard in Changes to bring it back.', 'info'); break; }
      openDiff({ name: d.name, relPath: d.rel, leftRev: d.x === 'U' ? 'EMPTY' : 'HEAD', rightRev: 'WORKING', title: 'changes' }); break;
    case 'diff-version': openDiff({ name: C.project, relPath: d.rel, leftRev: d.hash, rightRev: 'WORKING', title: `${d.hash.slice(0, 7)} vs now`, restoreRev: d.hash }); break;
    case 'diff-file-head': { const t = activeTab(); if (t) openDiff({ name: t.project, relPath: rel(projectDir(t.project), t.path), leftRev: 'HEAD', rightRev: 'WORKING', title: 'changes' }); break; }
    case 'file-history': C.side = 'history'; renderCode(); break;
    case 'restore': {
      if (!confirm(`Put ${d.rel} back to how it was in ${d.hash.slice(0, 7)}?\n\nYour current version is still in AutoSync's history, so you can undo this.`)) break;
      const r = await act('git:restore', `Restored ${d.rel.split('/').pop()}`, d.name, d.hash, d.rel);
      if (r && r.ok) refreshOpenFiles();
      break;
    }
    case 'discard': {
      const untracked = d.x === 'U';
      if (!confirm(untracked ? `Delete the new file ${d.rel}? It goes to the Recycle Bin.` : `Throw away your changes to ${d.rel} and go back to the last commit?`)) break;
      const r = await act('git:discard', 'Change thrown away', C.project, d.rel, untracked);
      if (r && r.ok) refreshOpenFiles();
      break;
    }
    case 'side': C.side = d.v; renderCode(); if (d.v === 'search') setTimeout(() => $('#sq') && $('#sq').focus(), 20); break;
    case 'sopt': C.search[d.k] = !C.search[d.k]; renderSide(); if (C.search.q) runSearch(C.search.q); break;
    case 'side-commit': sideCommit(!!d.push); break;
    case 'open-file': openFile(joinPath(projectDir(C.project), d.rel), { line: d.line ? +d.line : null }); break;
    case 'open-file-abs': openFile(d.path); break;
    case 'tdir': { const T = C.tree; T.selected = d.path; if (T.expanded.has(d.path)) T.expanded.delete(d.path); else { T.expanded.add(d.path); loadDir(d.path); } renderSide(); break; }
    case 'tfile': C.tree.selected = d.path; openFile(d.path); break;
    case 'new-file': newEntry(false); break;
    case 'new-folder': newEntry(true); break;
    case 'tree-refresh': { const T = C.tree; const dirs = [projectDir(C.project), ...T.expanded]; T.cache = new Map(); dirs.forEach(x => loadDir(x, true)); break; }
    case 'tree-collapse': C.tree.expanded = new Set(); renderSide(); break;
    case 'tab': activate(+d.id); break;
    case 'tab-close': e.stopPropagation(); closeTab(+d.id); break;
    case 'save': saveTab(activeTab()); break;
    case 'tab-more': {
      const t = activeTab(); if (!t) break;
      const r = el.getBoundingClientRect();
      contextMenu(r.left, r.bottom + 4, [
        { label: 'Close other tabs', icon: 'close', run: () => { for (const x of [...C.tabs]) if (x.id !== t.id) closeTab(x.id); } },
        { label: 'Close all tabs', icon: 'close', run: () => { for (const x of [...C.tabs]) closeTab(x.id); } }, '-',
        { label: 'Show in Explorer', icon: 'folder', run: () => act('shell:reveal', null, t.path) },
        { label: 'Open in VS Code', icon: 'code', run: () => act('project:vscode', null, t.path) },
        { label: 'Copy path', icon: 'copy', run: () => navigator.clipboard.writeText(t.path) },
      ]);
      break;
    }
    case 'quit': if (!C.tabs.some(t => t.dirty) || confirm('Some files have unsaved changes. Quit anyway?')) hub.invoke('app:quit'); break;
    default: break;
  }
});
document.addEventListener('contextmenu', e => {
  const n = e.target.closest('.tnode[data-path]');
  if (n) { e.preventDefault(); treeMenu(n.dataset.path, n.dataset.dir === '1', e.clientX, e.clientY); return; }
  const pr = e.target.closest('.prow[data-name]');
  if (pr) { e.preventDefault(); projectMoreMenu(pr.dataset.name, e.clientX, e.clientY); return; }
  const tab = e.target.closest('.tab[data-id]');
  if (tab) { e.preventDefault(); activate(+tab.dataset.id); const t = activeTab(); contextMenu(e.clientX, e.clientY, [{ label: 'Close', icon: 'close', run: () => closeTab(t.id) }, { label: 'Close others', icon: 'close', run: () => { for (const x of [...C.tabs]) if (x.id !== t.id) closeTab(x.id); } }, { label: 'Show in Explorer', icon: 'folder', run: () => act('shell:reveal', null, t.path) }]); }
});
document.addEventListener('auxclick', e => { const tab = e.target.closest('.tab[data-id]'); if (tab && e.button === 1) closeTab(+tab.dataset.id); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.matches('.port-input')) {
    const key = t.dataset.key;
    const r = await act('rojo:setPort', null, key, t.value);
    if (r && r.ok) toast(`${key.split('/')[0]} now serves on port ${t.value}`, 'ok');
    else { const cur = S.rojo.get(key); if (cur) t.value = cur.port; }
  } else if (t.matches('[data-setting]')) {
    const k = t.dataset.setting;
    S.settings = await hub.invoke('settings:set', { [k]: t.type === 'checkbox' ? t.checked : t.value });
    if (k.startsWith('editor')) applyEditorSettings();
    render();
  } else if (t.matches('[data-config]')) {
    const k = t.dataset.config;
    const r = await act('config:set', 'Saved', { [k]: t.type === 'checkbox' ? t.checked : t.value });
    if (r && r.config) S.config = r.config;
    t.blur(); render();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('.port-input, .setting input[type=number], .setting input[type=text]')) { e.target.blur(); return; }
  if ($('#overlay').classList.contains('show')) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey && !e.shiftKey && k === 'k') { e.preventDefault(); openPalette(commandItems()); }
  else if (e.ctrlKey && !e.shiftKey && k === 'p') { e.preventDefault(); quickOpen(); }
  else if (e.ctrlKey && e.shiftKey && k === 'f') { e.preventDefault(); setView('code'); C.side = 'search'; renderCode(); setTimeout(() => $('#sq') && $('#sq').focus(), 20); }
  else if (e.ctrlKey && k === 'w' && S.view === 'code' && C.active) { e.preventDefault(); closeTab(C.active); }
  else if (e.ctrlKey && k === 's' && S.view === 'code') { e.preventDefault(); saveTab(activeTab()); }
  else if (e.ctrlKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); setView(NAV[+e.key - 1][0]); }
});

hub.on('projects:all', list => { S.projects = new Map(list.map(p => [p.name, p])); render(); });
hub.on('project:update', p => { S.projects.set(p.name, p); render(); if (S.view === 'code' && p.name === C.project) { renderSide(); renderStatus(); } });
hub.on('scan:state', v => { S.scanning = v; render(); });
hub.on('log:update', entries => { S.log = entries; indexLog(); render(); });
hub.on('autosync:status', a => { S.autosync = a; render(); });
hub.on('config:update', c => { S.config = c; render(); });
hub.on('places:update', p => { S.places = p; for (const el of $$('#plist .prow, #rrows .rrow')) el._html = null; render(); });
hub.on('ui:closeEverything', () => closeEverythingDialog());
hub.on('update:status', u => { S.update = u; render(); });
hub.on('tasks:update', list => {
  const touched = new Set([...S.tasks, ...list].map(t => t.project).filter(Boolean));
  S.tasks = list;
  for (const el of $$('#plist .prow')) if (touched.has(el.dataset.key)) el._html = null;
  render();
});
hub.on('icons:custom', m => { S.customIcons = m || {}; for (const el of $$('#plist .prow, #rrows .rrow')) el._html = null; render(); });
hub.on('rojo:projects', list => { S.rojo = new Map(list.map(r => [r.key, r])); render(); });
hub.on('rojo:serve', ({ key, serve }) => { const r = S.rojo.get(key); if (r) { r.serve = serve; render(); } });
hub.on('rojo:log', ({ key, line }) => {
  const arr = S.rojoLogs.get(key) || [];
  arr.push(line);
  if (arr.length > 500) arr.splice(0, arr.length - 500);
  S.rojoLogs.set(key, arr);
  const pre = $$('pre[data-log]').find(p => p.dataset.log === key);
  if (pre) {
    const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 30;
    pre.textContent = arr.join('\n');
    if (atBottom) pre.scrollTop = pre.scrollHeight;
  }
});

async function refreshSetup() { try { S.setup = await hub.invoke('setup:status'); render(); } catch { /* ignore */ } }
(async function init() {
  const d = await hub.invoke('app:init');
  S.paths = d.paths; S.settings = d.settings; S.config = d.config; S.autosync = d.autosync; S.tasks = d.tasks || []; S.scanning = d.scanning; S.places = d.places || {}; S.customIcons = d.customIcons || {};
  if (d.projects.length) S.projects = new Map(d.projects.map(p => [p.name, p]));
  S.rojo = new Map(d.rojo.map(r => [r.key, r]));
  S.log = d.log; indexLog();
  setView('projects');
  setInterval(tick, 1000);
  refreshSetup();
  hub.invoke('app:version').then(v => { S.version = v; });
  hub.invoke('update:status').then(u => { S.update = u; render(); });
  if (d.firstRun) welcome();
})();
// First start on a new PC: pick the projects folder.
async function welcome() {
  const v = await modal({ title: 'Welcome to Project Hub', ok: 'Use this folder', extra: 'Choose a different folder…',
    text: `Where do you keep your Roblox projects? AutoSync, new projects and GitHub clones all go in this folder.<br><br><span class="mono">${esc(S.config.projectsDir || '')}</span><br><br>You can change it any time in Settings.` });
  if (v && v._button === 'extra') {
    const r = await act('config:pickFolder');
    if (r && r.config) { S.config = r.config; S.paths.projects = r.config.projectsDir; toast(`Projects folder: ${r.config.projectsDir}`, 'ok'); }
  }
  hub.invoke('app:welcomed');
  setView('settings'); // show the setup checklist next
}
(function warmUpEditor() {
  loadMonaco().catch(() => {}); // warm up the editor in the background
})();
