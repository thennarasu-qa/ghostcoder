// Context engine: works out what kind of file is being edited, gives the model rules for that
// file type, and indexes the project's existing page objects (their names AND locator expressions).

const path = require('path');

// ---------- file roles ----------

// Playwright has a Python API too. The two differ enough (snake_case calls, pytest
// instead of test(), no braces) that the model needs its own rules for them.
function isPython(fileName, languageId) {
  return languageId === 'python' || /\.py$/i.test(String(fileName || ''));
}

function fileRole(fileName, languageId) {
  const f = fileName.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(f);
  if (isPython(fileName, languageId)) {
    if (base === 'conftest.py') return 'fixtures';
    if (/^test_.+\.py$/.test(base) || /.+_test\.py$/.test(base)) return 'test';
    if (/\/(pages?|page_objects?|page-objects?|pageobjects|pom)\//.test(f) || /_page\.py$/.test(base)) return 'page-object';
    if (/\/(e2e|tests?|specs?)\//.test(f)) return 'test';
    if (/\/(utils?|helpers?|support|common)\//.test(f)) return 'utils';
    return 'code';
  }
  if (/^\.env(\..*)?$/.test(base)) return 'env';
  if (/playwright\.config\.[jt]s$/.test(base) || /cypress\.config\.[jt]s$/.test(base)) return 'pw-config';
  if (/\/\.github\/workflows\/.+\.ya?ml$/.test(f) || /\.gitlab-ci\.ya?ml$/.test(base) || /azure-pipelines\.ya?ml$/.test(base) || base === 'jenkinsfile') return 'ci';
  if (['package.json', 'tsconfig.json', 'jsconfig.json', '.eslintrc.json', '.prettierrc', '.prettierrc.json'].includes(base)) return 'config';
  if (/\.(spec|test)\.[cm]?[jt]sx?$/.test(base) || /\/(e2e|tests?|specs?)\/.+\.[cm]?[jt]sx?$/.test(f) && !/\/(pages?|page-objects?|pageobjects|pom|utils?|helpers?|fixtures?|support)\//.test(f)) return 'test';
  if (/\/(pages?|page-objects?|pageobjects|pom)\//.test(f) || /\.page\.[jt]s$/.test(base) || /page\.[jt]s$/.test(base) && /[a-z]page\.[jt]s$/.test(base)) return 'page-object';
  if (languageId === 'json' || languageId === 'jsonc' || base.endsWith('.json')) {
    if (/\/(data|test-?data|fixtures?|mocks?|payloads?)\//.test(f)) return 'test-data';
    return 'json';
  }
  if (/\/(utils?|helpers?|support|lib|common)\//.test(f)) return 'utils';
  if (/\/fixtures?\//.test(f)) return 'fixtures';
  return 'code';
}

const RULES = {
  test: [
    'Playwright + TypeScript test file.',
    'Each test: test(\'<title>\', async ({ page }) => { ... }) with one test.step per user action.',
    'Prefer locators from the existing page objects listed below.',
    "If a locator is unknown, write page.locator('TODO: <short description>') e.g. page.locator('TODO: email input'). Never invent CSS ids or XPath.",
    'Read credentials and secrets from process.env, never hardcode them.',
    'Every test must assert with expect(). No waitForTimeout.',
  ],
  'page-object': [
    'Page Object Model class for Playwright.',
    'Constructor takes page: Page. Expose locators as readonly properties and user actions as async methods.',
    'No expect() assertions inside page objects.',
    "Prefer getByRole / getByLabel / getByTestId. Unknown locators: this.page.locator('TODO: <short description>').",
  ],
  utils: [
    'Reusable helper/utility module for a test automation project.',
    'For Excel test data reuse readExcel(file, sheet) if it exists; for CSV/JSON data use fs + JSON.parse, no extra packages.',
    'Small, pure, typed functions with a one-line JSDoc each. Export every function.',
    'No hardcoded URLs, credentials or test data; take them as parameters or read process.env.',
  ],
  fixtures: [
    'Playwright fixtures file: use test.extend<...>() to provide page objects and logged-in state.',
  ],
  'test-data': [
    'JSON test data file. Output must be valid JSON only, no comments, no trailing commas.',
    'Use realistic but fake values. Include valid, invalid (negative) and boundary records when the structure allows.',
    'Never include real passwords, tokens or personal data.',
  ],
  json: ['Valid JSON only. No comments. No trailing commas.'],
  config: ['Configuration file. Follow the official schema for this file. Valid syntax only. Keep existing keys.'],
  'pw-config': [
    'Playwright config (defineConfig). Use baseURL from process.env.BASE_URL, retries on CI, html + list reporters,',
    'trace: on-first-retry, screenshot: only-on-failure, and projects for chromium/firefox/webkit or mobile when relevant.',
  ],
  ci: ['CI pipeline file for running Playwright tests: install deps, npx playwright install --with-deps, run tests, upload the HTML report as an artifact. Secrets via the CI secret store.'],
  env: ['.env file: KEY=value lines only. Use obvious placeholders (e.g. TEST_USER=your-test-user). Never real secrets.'],
  code: [],
};

// Same roles as RULES, written for Playwright's Python API and pytest.
const RULES_PY = {
  test: [
    'Playwright + Python test file, run by pytest.',
    "Each test: def test_<snake_case_name>(page: Page): with one action per line.",
    'Prefer locators from the existing page objects listed below.',
    "If a locator is unknown, write page.locator('TODO: <short description>') e.g. page.locator('TODO: email input'). Never invent CSS ids or XPath.",
    'Read credentials and secrets from os.environ, never hardcode them.',
    'Every test must assert with expect() from playwright.sync_api. No page.wait_for_timeout().',
    'Playwright Python is snake_case: page.get_by_role, page.get_by_label, page.get_by_test_id, page.fill, page.click.',
  ],
  'page-object': [
    'Page Object Model class for Playwright Python.',
    '__init__ takes page: Page. Assign locators to self in __init__ and expose user actions as methods.',
    'No expect() assertions inside page objects.',
    "Prefer get_by_role / get_by_label / get_by_test_id. Unknown locators: self.page.locator('TODO: <short description>').",
  ],
  fixtures: [
    'pytest conftest.py: provide page objects and logged-in state with @pytest.fixture.',
    'Use yield for anything needing teardown, and scope="session" only for things no test changes.',
  ],
  utils: [
    'Reusable helper module for a Python test automation project.',
    'Small, pure functions with type hints and a one-line docstring each.',
    'No hardcoded URLs, credentials or test data; take them as parameters or read os.environ.',
  ],
};

function rulesFor(role, python) {
  if (python && RULES_PY[role]) return RULES_PY[role];
  return RULES[role] || [];
}

const COMMENTLESS = new Set(['test-data', 'json', 'config']);

function commentPrefix(languageId, role) {
  if (role === 'env') return '# ';
  const hash = ['python', 'shellscript', 'ruby', 'perl', 'r', 'yaml', 'dockerfile', 'makefile', 'powershell',
    'coffeescript', 'elixir', 'julia', 'toml', 'nim', 'properties', 'dotenv', 'ini'];
  const dash = ['sql', 'lua', 'haskell', 'ada', 'elm'];
  if (hash.includes(languageId)) return '# ';
  if (dash.includes(languageId)) return '-- ';
  if (['latex', 'tex', 'matlab', 'erlang'].includes(languageId)) return '% ';
  if (['html', 'xml', 'vue', 'svelte', 'markdown'].includes(languageId)) return null;
  return '// ';
}

// ---------- page object index ----------

const LOC_EXPR = /(getBy(?:Role|Label|TestId|Placeholder|Text|AltText|Title)\((?:[^()]|\([^()]*\))*\)|locator\((?:[^()]|\([^()]*\))*\)|frameLocator\((?:[^()]|\([^()]*\))*\)(?:\.\w+\((?:[^()]|\([^()]*\))*\))*)/;

const LOC_EXPR_PY = /(get_by_(?:role|label|test_id|placeholder|text|alt_text|title)\((?:[^()]|\([^()]*\))*\)|locator\((?:[^()]|\([^()]*\))*\)|frame_locator\((?:[^()]|\([^()]*\))*\)(?:\.\w+\((?:[^()]|\([^()]*\))*\))*)/;

// Python classes are delimited by indentation, not braces, so each class body runs
// until the next line that starts a top-level statement.
function parsePageObjectPy(text, relPath) {
  const classes = [];
  const classRe = /^class\s+(\w+)\s*(?:\([^)]*\))?\s*:/gm;
  const starts = [];
  let m;
  while ((m = classRe.exec(text))) starts.push({ name: m[1], at: m.index });
  for (let i = 0; i < starts.length; i++) {
    const body = text.slice(starts[i].at, i + 1 < starts.length ? starts[i + 1].at : undefined);
    const props = [];
    const methods = [];
    const locators = [];
    // self.email = page.get_by_placeholder("Email")   |   self.email = self.page.locator("...")
    const propRe = new RegExp(String.raw`self\.(\w+)\s*=\s*(?:self\.)?page\.` + LOC_EXPR_PY.source, 'g');
    let q;
    while ((q = propRe.exec(body))) {
      if (!props.includes(q[1])) { props.push(q[1]); locators.push({ prop: q[1], expr: q[2] }); }
    }
    const methRe = /^\s+def\s+(\w+)\s*\(([^)]*)\)/gm;
    while ((q = methRe.exec(body))) {
      if (q[1] === '__init__' || q[1].startsWith('_')) continue;
      const args = q[2].split(',').map((a) => a.split(':')[0].split('=')[0].trim()).filter((a) => a && a !== 'self');
      methods.push(`${q[1]}(${args.join(', ')})`);
    }
    classes.push({ name: starts[i].name, file: relPath, props, methods, locators });
  }
  return classes;
}

function parsePageObject(text, relPath) {
  if (/\.py$/i.test(String(relPath || ''))) return parsePageObjectPy(text, relPath);
  const classes = [];
  const classRe = /class\s+(\w+)[^{]*\{/g;
  let m;
  while ((m = classRe.exec(text))) {
    const name = m[1];
    const props = [];
    const methods = [];
    const locators = [];
    const body = text.slice(m.index);
    // property = page.getBy...(...)  |  this.prop = page.locator(...)  |  get prop() { return this.page.getBy...(...) }
    const propRe = new RegExp(String.raw`(?:this\.)?(\w+)\s*(?::\s*Locator\s*)?=\s*(?:\(\)\s*=>\s*)?(?:this\.)?page\.` + LOC_EXPR.source, 'g');
    let p;
    while ((p = propRe.exec(body))) {
      if (!props.includes(p[1])) { props.push(p[1]); locators.push({ prop: p[1], expr: p[2] }); }
    }
    const getRe = new RegExp(String.raw`get\s+(\w+)\s*\(\)\s*(?::\s*\w+\s*)?\{\s*return\s+(?:this\.)?page\.` + LOC_EXPR.source, 'g');
    while ((p = getRe.exec(body))) {
      if (!props.includes(p[1])) { props.push(p[1]); locators.push({ prop: p[1], expr: p[2] }); }
    }
    // readonly emailInput: Locator;  (assigned in constructor, maybe already captured)
    const declRe = /readonly\s+(\w+)\s*:\s*Locator/g;
    while ((p = declRe.exec(body))) if (!props.includes(p[1])) props.push(p[1]);
    const methRe = /async\s+(\w+)\s*\(([^)]*)\)/g;
    while ((p = methRe.exec(body))) {
      if (p[1] === 'constructor') continue;
      const args = p[2].split(',').map((a) => a.split(':')[0].replace(/[?=].*$/, '').trim()).filter(Boolean);
      methods.push(`${p[1]}(${args.join(', ')})`);
    }
    classes.push({ name, file: relPath, props, methods, locators });
  }
  return classes;
}

function summary(classes, maxChars = 1500) {
  const lines = classes.map((c) => {
    const parts = [];
    if (c.props.length) parts.push(c.props.join(', '));
    if (c.methods.length) parts.push(c.methods.join(', '));
    return `${c.name} (${c.file}): ${parts.join('; ')}`;
  });
  let out = '';
  for (const l of lines) {
    if (out.length + l.length > maxChars) break;
    out += l + '\n';
  }
  return out.trim();
}

// Turn page-object locators into the same element shape used by the capture flow.
function poElements(classes) {
  const out = [];
  for (const c of classes) {
    for (const l of c.locators) {
      out.push({
        source: 'pageobject',
        name: l.prop,
        testId: null, label: null, placeholder: null, nameAttr: null, id: null, text: null, type: null,
        role: /Button|Btn$/i.test(l.prop) ? 'button' : /Link$/i.test(l.prop) ? 'link' : /(Input|Field|Box)$/i.test(l.prop) ? 'textbox' : /(Error|Alert|Message|Toast)$/i.test(l.prop) ? 'alert' : null,
        locator: { code: l.expr, strategy: 'pageobject', verified: true },
        confidence: 'existing',
        codeRef: `${c.file} → ${c.name}.${l.prop}`,
      });
    }
  }
  return out;
}

// Build the rules header that goes in front of the prompt.
function header({ fileName, languageId, role, rulesFile, poSummary, task, dataDriven = false, startUrl = '' }) {
  const py = isPython(fileName, languageId);
  const cp = commentPrefix(languageId, role) || '// ';
  const lines = [`File: ${path.basename(fileName)} (${role})`];
  rulesFor(role, py).forEach((r) => lines.push(r));
  if (role === 'test' && dataDriven) {
    lines.push(py
      ? "Data-driven: @pytest.mark.parametrize('row', read_excel('test-data/<name>.xlsx', '<Sheet>')) and use row['<column>'] inside the test."
      : "Data-driven: loop over readExcel rows: for (const row of readExcel('test-data/<name>.xlsx', '<Sheet>')) { test(`${row.tcId}: ${row.scenario}`, async ({ page }) => { ... row.<column> ... }); }");
  }
  if (task && isCodeRequest(task)) {
    // A plain coding request. Everything below about page.goto, locators and
    // test.step would turn "write a function" into a browser test typing the
    // function's own source into a text box.
    const want = task.replace(/^[^:\n]{0,24}:\s*/, '');
    lines.push(`TASK: below the comment "${task}", write exactly what it asks for: ${want}`);
    lines.push('This is a plain coding request, NOT a UI test. Do NOT use page, locators, goto, test(), test.step, expect on a page, or TODO placeholders.');
    lines.push(py
      ? 'Write a normal Python function or class with type hints and a one-line docstring.'
      : 'Write normal TypeScript or JavaScript with types where the language expects them and a short JSDoc line.');
    lines.push('Write only the code. No explanation, no markdown fence, and do not repeat the comment.');
  } else if (task) {
    const go = startUrl || '/';
    const title = task.replace(/^[^:]+:\s*/, '');
    if (py) {
      const fname = 'test_' + title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50);
      lines.push(`TASK: below the comment "${task}", write the COMPLETE test: def ${fname}(page: Page):`);
      lines.push('Use a plain pytest function — not a class. page.goto first, one action per line, TODO locators for unknown elements, at least two expect() checks.');
      lines.push('Do not repeat the TC comment and do not add comments to code lines.');
      if (startUrl) lines.push(`Start page: ${startUrl}`);
      lines.push('Write only the steps this TC describes, in order. Check for an error message only if the TC is about an error. No step to close the browser.');
      lines.push(`Shape: def ${fname}(page: Page):`);
      lines.push(`    page.goto('${go}')`);
      lines.push('    # one line per action in the TC, then expect(...) checks');
    } else {
      lines.push(`TASK: below the comment "${task}", write the COMPLETE test: test('${title.replace(/'/g, "\\'")}', async ({ page }) => { ... });`);
      lines.push('Use test(...) — not describe(...). Every action in its own "await test.step(\'…\', async () => { … });". page.goto first, TODO locators for unknown elements, at least two expect() checks, close every bracket.');
      lines.push('Do not repeat the TC comment and do not add comments to code lines.');
      if (startUrl) lines.push(`Start page: ${startUrl}`);
      lines.push('Write only the steps this TC describes, in order. Check for an error message only if the TC is about an error. No step to close the browser.');
      lines.push(`Shape: test('title', async ({ page }) => { await test.step('Open the page', async () => { await page.goto('${go}'); }); /* one test.step per action in the TC */ });`);
    }
  }
  if (poSummary && ['test', 'fixtures', 'page-object'].includes(role)) {
    lines.push('Existing page objects:');
    poSummary.split('\n').forEach((l) => lines.push('  ' + l));
  }
  if (rulesFile) {
    lines.push('Project rules:');
    rulesFile.split(/\r?\n/).slice(0, 40).forEach((l) => lines.push('  ' + l));
  }
  return lines.map((l) => cp + l).join('\n') + '\n';
}

// Lines the model must never copy into the file (our own instructions).
const HEADER_LINE = /^\s*(?:\/\/|#|--|%|;)\s*(?:File: .+\(\w[\w-]*\)|Playwright \+ TypeScript test file\.|Each test: |Prefer locators from|If a locator is unknown|Read credentials and secrets|Every test must assert|Use test\(\.\.\.\)|Do not repeat the TC comment|Shape: |Start page: |Existing page objects:|TASK: |Include page\.goto|Project rules:|Data-driven: |Page Object Model class|Constructor takes page|No expect\(\) assertions|Prefer getByRole|Reusable helper|Small, pure, typed|No hardcoded URLs|For Excel test data|JSON test data file|Use realistic but fake|Never include real|Valid JSON only|Configuration file\.|Playwright config \(defineConfig\)|trace: on-first-retry|CI pipeline file|\.env file: |Playwright fixtures file|Playwright \+ Python test file|Playwright Python is snake_case|Use a plain pytest function|__init__ takes page|pytest conftest\.py:|Use yield for anything|Prefer get_by_role|Small, pure functions|Reusable helper module for a Python|\s*page\.goto\('[^']*'\)$|\s*# one line per action|\s{2}\w+Page \([^)]*\): )/;

function stripHeaderEcho(text, header = '') {
  const own = new Set(header.split('\n').map((l) => l.trim()).filter(Boolean));
  return text.split('\n').filter((l) => !own.has(l.trim()) && !HEADER_LINE.test(l)).join('\n');
}

module.exports = { fileRole, isPython, RULES, RULES_PY, rulesFor, COMMENTLESS, commentPrefix, parsePageObject, summary, poElements, header, stripHeaderEcho };

// ---------- is this comment asking for a program, or for a UI test? ----------
// "// TC-104: login fails with wrong password"  → a UI test
// "// write a function that reverses a string"  → a program, and forcing it through
// the test planner produces nonsense: page.goto, TODO locators, and the code itself
// typed into an input box.
const CODE_ASK = /\b(write|create|implement|add|make|generate|build|refactor|convert)\b[\s\S]{0,80}?\b(function|func|method|class|program|script|snippet|utility|helper|algorithm|regex|regular expression|interface|type|enum|component|hook|parser|validator|converter|formatter|query|sql|fixture|decorator|generator|comparator|sorting|recursion|loop)\b/i;
const UI_WORDS = /\b(click|tap|login|log in|sign in|sign up|logout|navigate|page|button|form|field|dropdown|checkbox|radio|url|screen|browser|tab|menu|cart|checkout|modal|dialog|popup|link|textbox|text box|input box|website|web page|scroll|hover|upload|search bar|placeholder|visible|displayed)\b/i;

function isCodeRequest(text) {
  if (!text) return false;
  // Drop a leading "TC-104:" style id before judging the words
  const t = String(text).replace(/^[^:\n]{0,24}:\s*/, '');
  if (!CODE_ASK.test(t)) return false;
  // A program that drives a browser is still a UI test
  return !UI_WORDS.test(t);
}

module.exports.isCodeRequest = isCodeRequest;
