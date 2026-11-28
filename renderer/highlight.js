'use strict';
// Tiny syntax highlighter for the file preview (Luau, JSON, JS/TS, TOML).
(function () {
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const LUA_KW = new Set('and break continue do else elseif end export false for function if in local nil not or repeat return then true type typeof until while'.split(' '));
  const LUA_BI = new Set('game workspace script self Instance Vector3 Vector2 CFrame Color3 UDim UDim2 Enum task math string table require print warn error pcall xpcall tostring tonumber pairs ipairs next setmetatable getmetatable typeof assert select coroutine os tick wait spawn delay'.split(' '));
  const JS_KW = new Set('await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield async interface type enum implements readonly as'.split(' '));
  const RULES = {
    lua: /(--\[(=*)\[[\s\S]*?\]\2\]|--[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\[(=*)\[[\s\S]*?\]\4\]|`(?:\\.|[^`\\])*`)|(\b0x[\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_]\w*)/g,
    js: /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)()|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)()|(\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_$][\w$]*)/g,
    toml: /(#[^\n]*)()|("(?:\\.|[^"\\\n])*"|'[^'\n]*')()|(\b\d[\d_.:-]*\b)|([A-Za-z_][\w-]*)/g,
  };
  const LANG = { '.lua': 'lua', '.luau': 'lua', '.json': 'js', '.js': 'js', '.mjs': 'js', '.cjs': 'js', '.ts': 'js', '.tsx': 'js', '.jsx': 'js', '.toml': 'toml' };

  window.highlightCode = function (code, ext) {
    const lang = LANG[ext];
    if (!lang || code.length > 400000) return esc(code);
    const re = RULES[lang];
    re.lastIndex = 0;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      const t = m[0];
      if (m[1]) out += `<span class="tk-c">${esc(t)}</span>`;
      else if (m[3]) out += `<span class="tk-s">${esc(t)}</span>`;
      else if (m[5]) out += `<span class="tk-n">${esc(t)}</span>`;
      else if (m[6]) {
        const kw = lang === 'lua' ? LUA_KW : lang === 'js' ? JS_KW : new Set(['true', 'false']);
        if (kw.has(t)) out += `<span class="tk-k">${t}</span>`;
        else if (lang === 'lua' && LUA_BI.has(t)) out += `<span class="tk-b">${t}</span>`;
        else if (code[re.lastIndex] === '(') out += `<span class="tk-f">${t}</span>`;
        else out += t;
      } else out += esc(t);
      last = re.lastIndex;
      if (t.length === 0) re.lastIndex++;
    }
    return out + esc(code.slice(last));
  };
})();
