// Cleans model output for test files so it follows GhostCoder's rules even when a small model doesn't:
//  - drops '@playwright/test' import lines (GhostCoder adds the import at the top after you accept)
//  - turns guessed CSS/XPath locators into TODO locators, which "Resolve dummy locators" then replaces with real ones

function describeSelector(sel) {
  let s = sel.trim();
  if (/^TODO:/.test(s)) return null;
  if (/^(\/\/|xpath=)/.test(s)) {
    const t = s.match(/(?:text\(\)|@(?:id|name|placeholder|aria-label|data-\w+))\s*=\s*['"]([^'"]+)['"]/);
    const tag = (s.match(/\/\/(\w+)/) || [])[1] || 'element';
    return [t && t[1], kindOf(tag, s)].filter(Boolean).join(' ');
  }
  const tag = (s.match(/^([a-z][a-z0-9]*)/i) || [])[1] || '';
  const attr = s.match(/\[(?:name|id|placeholder|aria-label|data-testid|data-test|data-qa|data-cy|title|value)\s*[*^$~|]?=\s*["']?([^"'\]]+)["']?\]/i);
  const id = s.match(/#([\w-]+)/);
  const cls = s.match(/\.([a-zA-Z][\w-]*)/);
  const text = s.match(/:(?:has-text|text|text-is)\(\s*["']([^"']+)["']\s*\)/) || s.match(/^text\s*=\s*["']?([^"']+)/);
  const type = s.match(/\[type\s*=\s*["']?(\w+)/i);
  let name = (text && text[1]) || (attr && attr[1]) || (id && id[1]) || (cls && cls[1]) || (type && type[1]) || '';
  name = name.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    .replace(/\b(btn)\b/g, 'button').replace(/\b(input|field|button|link|msg)\s*$/, '').trim();
  const kind = kindOf(tag, s);
  if (!name && !kind && tag) name = tag.toLowerCase(); // bare tag like 'form'
  const out = [name, kind].filter(Boolean).join(' ').replace(/\b(\w+) \1\b/g, '$1');
  return out || null;
}

function kindOf(tag, s) {
  tag = (tag || '').toLowerCase();
  if (tag === 'button' || /type\s*=\s*["']?(submit|button)/i.test(s) || /btn|button/i.test(s)) return 'button';
  if (tag === 'a' || /link/i.test(s)) return 'link';
  if (tag === 'select') return 'dropdown';
  if (/checkbox/i.test(s)) return 'checkbox';
  if (tag === 'input' || tag === 'textarea' || /input|field/i.test(s)) return 'input';
  if (/error|alert|toast|invalid|danger|warning/i.test(s)) return 'message';
  if (/^h[1-6]$/.test(tag)) return 'heading';
  return '';
}

const LOCATOR_CALL = /(\.(?:locator|\$|\$\$|waitForSelector|click|fill|type|check|uncheck|hover|press|isVisible|textContent|innerText|selectOption)\(\s*)(['"`])((?:\\.|(?!\2).)+)\2/g;

// Small-model habits seen in practice: echoing the TC comment on every line, describe() with a page fixture,
// test.step() without await, empty steps, piles of blank lines, unclosed brackets.
function fixShape(text, task) {
  // 1) remove echoed "// TC-104: …" comments (end of line or whole line)
  const tcComment = /[ \t]*\/\/\s*(?:TC|[A-Z][A-Z0-9]+)[-_ ]?\d*\s*[:\-–][^\n]*$/gm;
  const src = text.split('\n');
  const introducesTest = (i) => {
    for (let j = i + 1; j < src.length; j++) {
      const t = src[j].trim();
      if (!t) continue;
      return /^(test|it|describe|test\.describe)(\.\w+)?\s*\(|^\/\*\*/.test(t);
    }
    return false;
  };
  text = src.map((l, i) => {
    const stripped = l.replace(tcComment, '');
    if (stripped.trim() === '' && l.trim() !== '') return introducesTest(i) ? l.replace(/[ \t]+$/, '') : null;
    return stripped.replace(/[ \t]+$/, '');
  }).filter((l) => l !== null).join('\n');
  // 2) describe('x', async ({ page }) => …  ->  test('x', async ({ page }) => …
  text = text.replace(/^([ \t]*)(?:test\.)?describe(\.(?:only|skip))?\(\s*((['"`]).*?\4)\s*,\s*async\s*\(\s*\{([^}]*)\}\s*\)\s*=>/gm,
    (m, ind, mod, title, q, fx) => `${ind}test${mod || ''}(${title}, async ({${fx}}) =>`);
  // 3) await every test.step
  text = text.replace(/^([ \t]*)(?!await\b)(test\.step\()/gm, '$1await $2');
  // 4) drop empty steps
  let prev;
  do {
    prev = text;
    text = text.replace(/^[ \t]*(?:await\s+)?test\.step\([^\n]*\{[ \t]*\n(?:[ \t]*\n)*[ \t]*\}\);?[ \t]*\n?/gm, '');
  } while (text !== prev);
  // 5) close unbalanced brackets
  const count = (re) => (text.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '').match(re) || []).length;
  let braces = count(/\{/g) - count(/\}/g);
  let parens = count(/\(/g) - count(/\)/g);
  while (braces > 0 && parens > 0) { text = text.replace(/\s*$/, '') + '\n});'; braces--; parens--; }
  while (braces > 0) { text = text.replace(/\s*$/, '') + '\n}'; braces--; }
  // 6) tidy blank lines
  return text.replace(/\n[ \t]*\n([ \t]*\n)+/g, '\n\n').replace(/\{\n\s*\n/g, '{\n').replace(/\s+$/, '');
}

function guardTestCode(text, { todoLocators = true, dropImports = true, tidy = true, task = '', known = '' } = {}) {
  if (tidy) text = fixShape(text, task);
  if (tidy) text = tidyTest(text);
  if (tidy) text = dropEmptySteps(text);
  if (dropImports) {
    // The model invents import paths (e.g. '../../utils'). GhostCoder adds the real Playwright import itself.
    text = text.replace(/^[ \t]*(import\s[^\n;]*?from\s*['"][^'"]+['"];?|import\s*['"][^'"]+['"];?|(?:const|let|var)\s*(?:\{[^}]*\}|\w+)\s*=\s*require\(\s*['"][^'"]+['"]\s*\);?)[ \t]*\r?\n?/gm, '');
  }
  if (todoLocators) {
    text = text.replace(LOCATOR_CALL, (m, call, q, sel) => {
      // page.click('#x') / page.fill('#x', v) -> page.locator('TODO: x').click() is a bigger rewrite; keep it simple:
      // only rewrite .locator()/.$()/.waitForSelector(), and page.<action>(selector, ...) selectors in place.
      if (/^(https?:|\/[\w-]*$)/.test(sel)) return m; // URLs/paths
      if (!/^(\.locator|\.\$|\.\$\$|\.waitForSelector|\.click|\.fill|\.type|\.check|\.uncheck|\.hover|\.press|\.isVisible|\.textContent|\.innerText|\.selectOption)\(/.test(call)) return m;
      if (/^\.(fill|type|press|selectOption)\(/.test(call) && !looksLikeSelector(sel)) return m; // these take values too
      if (!/^\.(locator|\$|\$\$|waitForSelector)\(/.test(call) && !looksLikeSelector(sel)) return m;
      if (known && known.includes(sel)) return m; // selector already used in this file / page objects → real
      const d = describeSelector(sel);
      return d ? `${call}${q}TODO: ${d}${q}` : m;
    });
    // page.click('TODO: x') etc. -> page.locator('TODO: x').click() so Resolve can find it
    text = text.replace(/\b(page|this\.page)\.(click|fill|type|check|uncheck|hover|press|selectOption|isVisible|textContent|innerText)\(\s*(['"`])(TODO:[^'"`]+)\3\s*(,\s*)?/g,
      (m, recv, act, q, todo, comma) => `${recv}.locator(${q}${todo}${q}).${act}(`);
  }
  return text;
}

// Turn "// Step 3: Click login" comment blocks into test.step(...) blocks, drop page/browser.close(),
// and change placeholder example.com URLs into paths (so playwright.config baseURL is used).
function tidyTest(text) {
  text = text.replace(/^[ \t]*await\s+(?:page|browser|context)\.close\(\s*\);?[ \t]*\r?\n?/gm, '');
  text = text.replace(/(\.goto\(\s*)(['"`])(?:\/?(?:path|your-?path|url|your-?url|page-?url)|<[^>'"`]*>)\2/gi, '$1$2/$2'); // copied placeholders
  text = text.replace(/(\.goto\(\s*)(['"`])https?:\/\/(?:www\.)?(?:example\.(?:com|org|net)|your-?(?:app|site|domain)\.com|localhost(?::\d+)?)(\/[^'"`]*)?\2/g,
    (m, a, q, p) => `${a}${q}${p || '/'}${q}`);
  const lines = text.split('\n');
  const out = [];
  let STEP = /^([ \t]*)\/\/\s*(?:Step\s*\d+\s*[:.)-]\s*|\d+[.)]\s+)(.+?)\s*$/i;
  // Plain comments ("// Click the login button") also become steps when the model wrote no steps at all.
  const plain = /^([ \t]+)\/\/\s*((?!TODO\b|eslint|@ts-|prettier|NOTE\b)[A-Za-z].{2,}?)\s*$/;
  if (!/test\.step\(/.test(text) && !lines.some((l) => STEP.test(l)) && lines.filter((l) => plain.test(l)).length >= 2) STEP = plain;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(STEP);
    if (!m) { out.push(lines[i]); continue; }
    const indent = m[1];
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (STEP.test(l)) break;
      if (l.trim() && (l.length - l.trimStart().length) < indent.length) break; // closing brace of the test
      body.push(l);
    }
    while (body.length && !body[body.length - 1].trim()) body.pop();
    const stmts = body.filter((l) => l.trim());
    if (!stmts.length) { i = j - 1; continue; } // empty step (e.g. "Close the browser" after removal)
    const name = m[2].replace(/\.$/, '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    out.push(`${indent}await test.step('${name}', async () => {`);
    body.forEach((l) => out.push(l.trim() ? '  ' + l : l));
    out.push(`${indent}});`);
    // keep one blank line between steps
    if (j < lines.length && STEP.test(lines[j])) out.push('');
    i = j - 1;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n[ \t]*\n([ \t]*\}\);?[ \t]*(\n|$))/g, '\n$1');
}

function dropEmptySteps(text) {
  let prev;
  do {
    prev = text;
    text = text.replace(/^[ \t]*(?:await\s+)?test\.step\([^\n]*\{[ \t]*\n(?:[ \t]*(?:\/\/[^\n]*)?\n)*[ \t]*\}\);?[ \t]*\n?/gm, '');
  } while (text !== prev);
  return text.replace(/\n[ \t]*\n([ \t]*\}\);?[ \t]*(\n|$))/g, '\n$1');
}

function looksLikeSelector(s) {
  return /^(#|\.|\[|\/\/|xpath=|css=|text=)/.test(s) || /^[a-z][a-z0-9]*(\[|\.|#|:|\s*>)/i.test(s) || /^(input|button|select|textarea|form|a|div|span|label|h[1-6])$/i.test(s);
}

module.exports = { guardTestCode, describeSelector, tidyTest, fixShape, dropEmptySteps };

// ---------- Python ----------
// Python is indentation-sensitive, so a block pasted at the cursor has to be re-based
// onto the current line's indentation or the file simply will not run. Relative depth
// inside the block is kept exactly as the model wrote it.
function fixPythonIndent(text, baseIndent = 0, tabSize = 4) {
  if (!text) return '';
  // models often wrap code in a markdown fence
  text = text.replace(/^\s*```[a-zA-Z]*\s*\n?/, '').replace(/\n?\s*```\s*$/, '');
  const tab = ' '.repeat(Math.max(1, tabSize));
  const lines = text.split('\n').map((l) => l.replace(/\t/g, tab).replace(/\s+$/, ''));
  while (lines.length && !lines[0].trim()) lines.shift();
  if (!lines.length) return '';
  const indentOf = (l) => l.length - l.trimStart().length;
  const first = indentOf(lines[0]);
  const base = ' '.repeat(Math.max(0, baseIndent));
  const out = [lines[0].trimStart()];
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) { out.push(''); continue; }
    out.push(base + ' '.repeat(Math.max(0, indentOf(l) - first)) + l.trimStart());
  }
  return out.join('\n').replace(/\s+$/, '');
}

module.exports.fixPythonIndent = fixPythonIndent;

// ---------- whole-file Python re-indentation ("Fix indentation" button) ----------
// Python records nesting only in the author's own indentation, so this cannot be
// done from syntax alone. Two signals are combined:
//   * a block may only get DEEPER straight after a line ending in ':'
//   * otherwise a line belongs to whichever open level its indent is NEAREST to
// That survives mixed tabs and spaces and random widths (3 here, 8 there) without
// inventing block boundaries. Triple-quoted strings and bracket continuations are
// copied through untouched.
function reindentPython(text, tabSize = 4) {
  if (!text) return '';
  const tab = ' '.repeat(Math.max(1, tabSize));
  const src = text.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const widths = [0];      // the author's indent width at each open level
  let triple = null;       // the triple-quote delimiter we are inside, or null
  let depth = 0;           // open ( [ { carried across lines
  let afterColon = false;  // the previous code line opened a block

  for (const raw of src) {
    const line = raw.replace(/\t/g, tab).replace(/\s+$/, '');

    if (triple) { out.push(raw.replace(/\s+$/, '')); triple = scanLine(line, triple).triple; continue; }
    if (!line.trim()) { out.push(''); continue; }
    if (depth > 0) {
      out.push(line);
      const s = scanLine(line, triple);
      triple = s.triple; depth = Math.max(0, depth + s.delta);
      continue;
    }

    const width = line.length - line.trimStart().length;
    const body = line.trimStart();
    const isDedentWord = /^(elif|else|except|finally|case)\b/.test(body);

    if (afterColon && !isDedentWord) {
      // The body of the block just opened: one level deeper, whatever width was typed
      widths.push(width);
    } else {
      // A dedent keyword closes the branch above it before we match levels
      if (isDedentWord && widths.length > 1) widths.pop();
      // Snap to the nearest open level; ties go to the deeper one, which keeps nesting
      let best = 0;
      for (let l = 0; l < widths.length; l++) {
        if (Math.abs(width - widths[l]) <= Math.abs(width - widths[best])) best = l;
      }
      // Keep the width that first established the level: overwriting it lets the
      // level drift toward whatever odd width came last, and later lines then
      // snap to the wrong block.
      widths.length = best + 1;
    }

    const level = widths.length - 1;
    out.push(tab.repeat(level) + body);

    const s = scanLine(line, triple);
    triple = s.triple; depth = Math.max(0, depth + s.delta);
    // A ':' that ends the code part of the line opens a block
    afterColon = depth === 0 && !triple && /:\s*(#.*)?$/.test(line);
  }
  return out.join('\n');
}

// Walk one line's characters, tracking string state and bracket depth so the
// re-indenter never mistakes text inside a string or comment for code.
function scanLine(line, triple) {
  let delta = 0;
  let i = 0;
  while (i < line.length) {
    const three = line.slice(i, i + 3);
    if (triple) {
      if (three === triple) { triple = null; i += 3; continue; }
      i += 1; continue;
    }
    if (three === '"""' || three === "'''") { triple = three; i += 3; continue; }
    const ch = line[i];
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      const q = ch; i += 1;
      while (i < line.length && line[i] !== q) { if (line[i] === '\\') i += 1; i += 1; }
      i += 1; continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') delta += 1;
    else if (ch === ')' || ch === ']' || ch === '}') delta -= 1;
    i += 1;
  }
  return { triple, delta };
}

module.exports.reindentPython = reindentPython;

// ---------- pylint / pycodestyle tidy-up ----------
// The complaints a strict linter makes about generated code, fixed without a model:
// line-too-long, missing docstrings, blank lines around definitions, trailing
// whitespace, a missing final newline, and `class X(page: Page):` which is not
// valid Python at all. Anything it cannot fix safely it leaves alone.
function fixPythonLint(text, { maxLen = 100, addDocstrings = true, tabSize = 4 } = {}) {
  if (!text) return '';
  let lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  // Which lines sit inside a triple-quoted string: never touch those
  const inString = [];
  {
    let triple = null;
    for (const line of lines) {
      inString.push(Boolean(triple));
      triple = scanLine(line, triple).triple;
    }
  }

  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (inString[i]) { out.push(line); continue; }

    line = line.replace(/\s+$/, '');                       // W291 trailing whitespace
    const indent = line.slice(0, line.length - line.trimStart().length);
    const body = line.trimStart();

    // A class cannot take annotated parameters. `class X(page: Page):` is a syntax
    // error; `class X(Base):` is ordinary inheritance and must be left alone.
    const cls = /^class\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/.exec(body);
    if (cls && /:|^\s*self\b/.test(cls[2])) {
      line = `${indent}class ${cls[1]}:`;
      out.push(line);
      continue;
    }

    // C0301 line too long — wrap a comment, which is always safe
    if (line.length > maxLen && /^\s*#/.test(line)) {
      const prefix = `${indent}# `;
      const words = body.replace(/^#\s?/, '').split(/\s+/);
      let cur = prefix;
      for (const w of words) {
        if (cur.length > prefix.length && (cur + ' ' + w).length > maxLen) { out.push(cur.replace(/\s+$/, '')); cur = prefix + w; }
        else cur = cur.length > prefix.length ? cur + ' ' + w : cur + w;
      }
      out.push(cur.replace(/\s+$/, ''));
      continue;
    }

    // C0301 on code — split at the commas of a single call, which keeps it valid.
    // Only when the line is one balanced call ending in ) or ):, so nothing subtle breaks.
    if (line.length > maxLen && /\($/.test(body) === false) {
      const split = splitPyCall(indent, body, maxLen, tabSize);
      if (split) { out.push(...split); continue; }
    }

    out.push(line);
  }

  lines = out;
  if (addDocstrings) lines = addPyDocstrings(lines);
  lines = fixPyBlankLines(lines);

  // W391 / W292 — exactly one newline at the end, no trailing blank lines
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join('\n') + '\n';
}

// Break one over-long call across lines at its top-level commas.
// Returns null when the line is not a shape we can split safely.
function splitPyCall(indent, body, maxLen, tabSize) {
  const open = body.indexOf('(');
  if (open < 0 || !/\)\s*:?$/.test(body)) return null;
  const head = body.slice(0, open + 1);
  const tailMatch = /(\)\s*:?)$/.exec(body);
  const tail = tailMatch[1];
  const inner = body.slice(open + 1, body.length - tail.length);
  if (!inner.trim()) return null;

  // Split on commas that are not inside nested brackets or strings
  const parts = [];
  let depth = 0, q = null, cur = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (q) { cur += ch; if (ch === '\\') { cur += inner[++i] || ''; } else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  if (parts.length < 2) return null;

  const pad = indent + ' '.repeat(Math.max(1, tabSize));
  const res = [indent + head];
  parts.forEach((p, i) => res.push(pad + p + (i < parts.length - 1 ? ',' : ',')));
  res.push(indent + tail);
  // Only worth it if every produced line now fits
  return res.every((l) => l.length <= maxLen) ? res : null;
}

// C0114 / C0115 / C0116 — add the docstrings a strict linter asks for.
function addPyDocstrings(lines) {
  const out = [];
  let triple = null;

  // C0114 module docstring, above the imports
  const firstCode = lines.findIndex((l) => l.trim() && !/^\s*#/.test(l));
  const hasModuleDoc = firstCode >= 0 && /^\s*("""|''')/.test(lines[firstCode]);
  if (!hasModuleDoc && lines.some((l) => l.trim())) {
    const at = firstCode < 0 ? lines.length : firstCode;
    lines = [...lines.slice(0, at), '"""Playwright page objects and tests."""', '', ...lines.slice(at)];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    out.push(line);
    const wasInString = Boolean(triple);
    triple = scanLine(line, triple).triple;
    if (wasInString || triple) continue;

    const def = /^(\s*)(class|def)\s+([A-Za-z_]\w*)/.exec(line);
    if (!def || !/:\s*(#.*)?$/.test(line)) continue;

    // Already documented?
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && /^\s*("""|''')/.test(lines[j])) continue;

    const indent = def[1] + '    ';
    const name = def[3];
    if (def[2] === 'class') out.push(`${indent}"""${name} page object."""`);
    else if (!name.startsWith('__')) out.push(`${indent}"""${name.replace(/_/g, ' ').replace(/^test /, '').trim() || name}."""`);
  }
  return out;
}

// E301 / E302 / E303 — blank lines around definitions.
function fixPyBlankLines(lines) {
  const out = [];
  let triple = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const wasInString = Boolean(triple);
    triple = scanLine(line, triple).triple;
    if (wasInString) { out.push(line); continue; }

    const def = /^(\s*)(class|def|@)/.exec(line);
    if (def && out.length) {
      const topLevel = def[1].length === 0;
      // Do not separate a decorator from what it decorates, or the first line of a body
      const prev = out[out.length - 1] || '';
      if (prev.trim() && !/^\s*@/.test(prev) && !/:\s*(#.*)?$/.test(prev)) {
        const want = topLevel ? 2 : 1;
        let have = 0;
        for (let k = out.length - 1; k >= 0 && !out[k].trim(); k--) have++;
        for (let k = have; k < want; k++) out.push('');
      }
    }
    // E303 — never more than two blank lines in a row
    if (!line.trim()) {
      let run = 0;
      for (let k = out.length - 1; k >= 0 && !out[k].trim(); k--) run++;
      if (run >= 2) continue;
    }
    out.push(line);
  }
  return out;
}

module.exports.fixPythonLint = fixPythonLint;
