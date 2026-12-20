const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const frameworks = require('../../lib/frameworks');
const plan = require('../../lib/plan');
const { reindentPython } = require('../../lib/guard');

const samplePlan = {
  title: 'login fails with wrong password',
  type: 'Negative',
  description: '',
  preconditions: ['User is on the login page'],
  notes: [],
  steps: [
    { action: 'open', target: '', value: '/' },
    { action: 'fill', target: 'username input', value: 'standard_user' },
    { action: 'fill', target: 'password input', value: '$APP_PASSWORD' },
    { action: 'click', target: 'login button', value: '' },
    { action: 'expectContains', target: 'error message', value: 'do not match' },
    { action: 'expectUrl', target: '', value: '/login' },
  ],
};

// --- the bug from the screenshot: JavaScript written into a .py file ---

test('a python test is generated as pytest, not as JavaScript', () => {
  const code = frameworks.toPytestBlock(samplePlan, {});
  // the shape pytest needs
  assert.match(code, /^def test_login_fails_with_wrong_password\(page: Page\) -> None:/m);
  assert.match(code, /page\.goto\("\/"\)/);
  assert.match(code, /expect\(.*\)\.to_contain_text\("do not match"\)/);
  // and none of the JavaScript that used to land there
  assert.ok(!/\bawait\b/.test(code), 'must not contain await');
  assert.ok(!/\btest\(/.test(code), 'must not contain a test( call');
  assert.ok(!/test\.step/.test(code), 'must not contain test.step');
  assert.ok(!/\}\);/.test(code), 'must not contain });');
});

test('a secret is read from os.environ and the needed imports are reported', () => {
  const code = frameworks.toPytestBlock(samplePlan, {});
  assert.match(code, /os\.environ\.get\("APP_PASSWORD", ""\)/);
  const need = frameworks.pyImportsFor(samplePlan.steps);
  assert.equal(need.os, true, 'import os is needed');
  assert.equal(need.re, true, 'import re is needed for the URL assertion');
});

test('the TC block above a python test uses # comments, never /** */', () => {
  const block = plan.pyPlanBlock(samplePlan, { id: 'TC-104', mark: 'GhostCoder TC' });
  for (const line of block.split('\n')) {
    assert.ok(/^#/.test(line), `every line must be a # comment, got: ${line}`);
  }
  assert.ok(!block.includes('/**'), 'must not open a JSDoc block');
  assert.ok(!block.includes('*/'), 'must not close a JSDoc block');
  assert.match(block, /^# TC-104: login fails with wrong password$/m);
});

test('Rebuild from steps can read a # TC block back into a plan', () => {
  const block = plan.pyPlanBlock(samplePlan, { id: 'TC-104', mark: 'GhostCoder TC' });
  const back = plan.planFromBlock(block, samplePlan.title);
  assert.equal(back.failed.length, 0, 'every step line should parse');
  assert.equal(back.steps.length, samplePlan.steps.length);
  assert.equal(back.type, 'Negative');
});

test('a /** */ TC block still rebuilds, so JavaScript is unaffected', () => {
  const block = plan.planBlock(samplePlan, { id: 'TC-104', mark: 'GhostCoder TC' });
  const back = plan.planFromBlock(block, samplePlan.title);
  assert.equal(back.failed.length, 0);
  assert.equal(back.steps.length, samplePlan.steps.length);
});

// --- Fix indentation ---

test('mixed and inconsistent indentation is snapped to clean levels', () => {
  const messy = [
    'def test_login(page: Page) -> None:',
    '   page.goto("/")',
    '        if page.title():',
    '           page.locator("#a").click()',
    '        else:',
    '              page.locator("#b").click()',
    '   expect(page).to_have_url("/home")',
  ].join('\n');
  assert.equal(reindentPython(messy), [
    'def test_login(page: Page) -> None:',
    '    page.goto("/")',
    '    if page.title():',
    '        page.locator("#a").click()',
    '    else:',
    '        page.locator("#b").click()',
    '    expect(page).to_have_url("/home")',
  ].join('\n'));
});

test('tabs become spaces and a class body nests correctly', () => {
  const src = 'class LoginPage:\n  def __init__(self, page):\n\t\t\tself.page = page';
  assert.equal(reindentPython(src), 'class LoginPage:\n    def __init__(self, page):\n        self.page = page');
});

test('text inside a docstring is never re-indented', () => {
  const src = 'def a():\n     """title\n   indented on purpose\n     """\n   return 1';
  const out = reindentPython(src);
  assert.ok(out.includes('   indented on purpose'), 'docstring content must survive untouched');
  assert.match(out, /^    return 1$/m);
});

test('re-indenting is idempotent and leaves a clean file alone', () => {
  const clean = 'def a():\n    if x:\n        return 1\n    return 2\n';
  assert.equal(reindentPython(clean), clean);
  const messy = 'def a():\n      if x:\n            return 1\n      return 2\n';
  const once = reindentPython(messy);
  assert.equal(reindentPython(once), once, 'running it twice must change nothing');
});

// --- the buttons ---

test('GhostCoder is reachable without depending on a filename regex', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  const c = pkg.contributes;
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');

  // A filename regex in a when clause can silently match nothing. None may remain.
  const allItems = Object.values(c.menus).flat();
  const withRegex = allItems.filter((i) => String(i.when || '').includes('resourceFilename'));
  assert.deepEqual(withRegex, [], 'no menu item may depend on a resourceFilename regex');

  // The title bar entries must be gated on the language only
  for (const item of c.menus['editor/title']) {
    assert.match(item.when, /resourceLangId == python/, 'must show on python');
    assert.match(item.when, /resourceLangId == typescript\b/, 'must show on typescript');
  }

  // The status bar button is the guaranteed route: always visible, no when clause
  assert.match(ext, /actionsItem = vscode\.window\.createStatusBarItem/, 'the actions status bar item must be created');
  assert.match(ext, /actionsItem\.command = 'ghostcoder\.actions'/, 'it must run the actions command');
  assert.match(ext, /actionsItem\.show\(\)/, 'it must be shown');
  assert.match(ext, /registerCommand\('ghostcoder\.actions'/, 'the actions command must be registered');

  // Declared, titled, and bound to a key
  const declared = new Map(c.commands.map((x) => [x.command, x.title]));
  assert.ok(declared.has('ghostcoder.actions'), 'ghostcoder.actions must be declared');
  assert.ok(c.keybindings.some((k) => k.command === 'ghostcoder.actions'), 'it needs a keyboard shortcut');

  // Every action offered in the quick pick must be a real, declared command
  const offered = [...ext.matchAll(/command: '(ghostcoder\.[a-zA-Z]+)' \}/g)].map((m) => m[1]);
  assert.ok(offered.length >= 10, `expected the full action list, found ${offered.length}`);
  for (const cmd of offered) {
    assert.ok(declared.has(cmd), `${cmd} is offered in the menu but not declared in package.json`);
  }

  // Both fixes must be in the list
  for (const needed of ['ghostcoder.fixErrors', 'ghostcoder.fixIndentation']) {
    assert.ok(offered.includes(needed), `${needed} must be offered`);
  }
});

// --- Fix Lint Warnings ---
const { fixPythonLint } = require('../../lib/guard');

test('class X(page: Page) is repaired, but real inheritance is left alone', () => {
  assert.match(fixPythonLint('class WhisperStudioPage(page: Page):\n    pass\n'), /^class WhisperStudioPage:$/m);
  assert.match(fixPythonLint('class Thing(self, page):\n    pass\n'), /^class Thing:$/m);
  // inheritance must survive untouched
  assert.match(fixPythonLint('class LoginPage(BasePage):\n    pass\n'), /^class LoginPage\(BasePage\):$/m);
});

test('missing module, class and function docstrings are added', () => {
  const out = fixPythonLint('class LoginPage:\n    def open(self):\n        pass\n');
  assert.match(out, /^"""/, 'module docstring first');
  assert.match(out, /^\s+"""LoginPage page object\."""$/m);
  assert.match(out, /^\s+"""open\."""$/m);
});

test('an existing docstring is never duplicated', () => {
  const src = '"""Module."""\n\n\nclass A:\n    """Mine."""\n\n    def b(self):\n        """Also mine."""\n        pass\n';
  const out = fixPythonLint(src);
  assert.equal((out.match(/"""Mine\."""/g) || []).length, 1);
  assert.equal((out.match(/"""Also mine\."""/g) || []).length, 1);
  assert.ok(!/page object/.test(out), 'must not add a second class docstring');
});

test('long comments wrap and long calls split, all within the limit', () => {
  const long = '# TC-104: login fails with wrong password (or // create test case for login), or select any test-case text and run "Write Test from Selection".';
  const call = '        self.ask = page.get_by_role("button", name="Ask a question", exact=True, include_hidden=False)';
  const out = fixPythonLint(`${long}\n${call}\n`, { maxLen: 100 });
  for (const l of out.split('\n')) assert.ok(l.length <= 100, `line over 100: ${l}`);
  assert.match(out, /get_by_role\($/m, 'the call should open and continue on later lines');
});

test('a line that cannot be split safely is left alone rather than broken', () => {
  const unsplittable = '    url = "https://example.com/a/very/long/path/that/simply/cannot/be/split/at/a/comma/anywhere"';
  const out = fixPythonLint(unsplittable + '\n', { maxLen: 60 });
  assert.ok(out.includes(unsplittable.trim()), 'the long string must survive intact');
});

test('blank lines, trailing spaces and the final newline are normalised', () => {
  const out = fixPythonLint('"""M."""\nimport os\ndef a():\n    """A."""\n    return os.sep   \n\n\n\n');
  assert.ok(out.endsWith('return os.sep\n'), 'one final newline, no trailing blanks');
  assert.ok(!/[ \t]+\n/.test(out), 'no trailing whitespace anywhere');
  assert.match(out, /\n\n\ndef a\(\):/, 'two blank lines before a top-level def');
  assert.ok(!/\n{4,}/.test(out), 'never more than two blank lines in a row');
});

test('text inside a docstring is not rewrapped or altered', () => {
  const src = '"""M."""\n\n\ndef a():\n    """This docstring line is quite long indeed and must not be touched by the wrapper at all."""\n    return 1\n';
  assert.ok(fixPythonLint(src, { maxLen: 40 }).includes('must not be touched by the wrapper at all.'));
});

test('tidying is idempotent', () => {
  const messy = 'class WhisperStudioPage(page: Page):\n  def __init__(self, page):\n        self.page = page   \n';
  const once = fixPythonLint(messy);
  assert.equal(fixPythonLint(once), once, 'running it twice must change nothing');
});

// --- nothing the model produced may be silently thrown away ---
test('a late suggestion is offered for insertion, not discarded', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  assert.match(ext, /async function insertSaved\(doc, position, text\)/, 'there must be a way to insert a saved suggestion');
  assert.match(ext, /'Insert it', 'Discard'/, 'the user must be offered the choice');
  assert.ok(!/put the cursor back and press/i.test(ext), 'the old dead-end message must be gone');
});

test('a TC comment makes GhostCoder write a test even in a page object', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  // the role must be overridden when a TC task is found
  assert.ok(/if \(task && role !== 'test'/.test(ext) && /role = 'test';/.test(ext), 'a TC comment must force the test role');
  // and tcTask must no longer refuse every non-test file
  assert.ok(!/function tcTask\(doc, position\) \{\s*if \(ctxEngine\.fileRole\([^)]*\) !== 'test'\) return '';/.test(ext),
    'tcTask must not be limited to test files');
});

test('a model too small to do the job is flagged once, by size', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  const m = /function modelParamsB\(name\) \{[\s\S]*?\n\}/.exec(ext);
  assert.ok(m, 'the size parser must exist');
  const modelParamsB = eval(`(${m[0]})`);
  assert.equal(modelParamsB('qwen2.5-coder:1.5b'), 1.5);
  assert.equal(modelParamsB('qwen2.5-coder:7b'), 7);
  assert.equal(modelParamsB('deepseek-coder:6.7b'), 6.7);
  assert.equal(modelParamsB('gpt-4o'), null, 'a hosted model has no local size and must not warn');
  // warned at most once per model
  assert.match(ext, /globalState\.get\('ghostcoder\.smallModelWarned'\)/);
  assert.match(ext, /globalState\.update\('ghostcoder\.smallModelWarned'/);
});

test('a comment is found when the cursor sits on the blank line below it', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  const fn = /function looseCase\(doc, cur\) \{[\s\S]*?\n\}/.exec(ext);
  assert.ok(fn, 'looseCase must exist');
  assert.match(fn[0], /while \(up > 0 && !doc\.lineAt\(up\)\.text\.trim\(\)/, 'it must walk up over blank lines');

  // the exact shape from the bug report: comment on line 1, cursor on line 3
  const lines = ['#write a api GET request for this api url - https://reqres.in/api/users/2', '', '', '', '', '', ''];
  const isC = (l) => l >= 0 && l < lines.length && /^\s*(?:\/\/|#)(?!.*(?:GhostCoder|TODO))\s*\S/.test(lines[l]);
  const find = (cur) => {
    if (isC(cur)) return cur;
    let up = cur;
    while (up > 0 && !lines[up].trim() && cur - up < 5) up--;
    return isC(up) ? up : null;
  };
  assert.equal(find(0), 0, 'cursor on the comment');
  assert.equal(find(1), 0, 'cursor one line below');
  assert.equal(find(2), 0, 'cursor two lines below — the reported case');
  assert.equal(find(6), null, 'but not from six blank lines away');
});

test('a plain request comment counts as a test case, not just TC-nnn', () => {
  const tcin = require('../../lib/tcinput');
  const p = tcin.parseFreeText('#write a api GET request for this api url - https://reqres.in/api/users/2');
  assert.ok(p && p.title && p.title.length >= 3, 'a plain # request must parse into a usable title');
});

// --- "does not support insert" (Ollama fill-in-the-middle) ---
const providers = require('../../lib/providers');

test('only code models are sent a fill-in-the-middle suffix', () => {
  // A general chat model cannot do it — this is what returned HTTP 400
  for (const m of ['qwen2.5:7b', 'llama3.1:8b', 'mistral:7b', 'gemma2:9b', 'phi3:medium']) {
    assert.equal(providers.canInsert(m), false, `${m} must not be sent a suffix`);
  }
  // Code models can
  for (const m of ['qwen2.5-coder:7b', 'deepseek-coder:6.7b', 'codellama:13b', 'codegemma:7b', 'starcoder2:3b', 'codestral:22b']) {
    assert.equal(providers.canInsert(m), true, `${m} should be sent a suffix`);
  }
  assert.equal(providers.canInsert(''), false);
  assert.equal(providers.canInsert(undefined), false);
});

test('the insert rejection is recognised and remembered for that model', () => {
  assert.equal(providers.isNoInsertError(new Error('HTTP 400: {"error":"registry.ollama.ai/library/qwen2.5:7b does not support insert"}')), true);
  assert.equal(providers.isNoInsertError(new Error('HTTP 500: model runner has unexpectedly stopped')), false);

  // A code model that turns out not to support it is never asked again this session
  const odd = 'some-coder:1b';
  assert.equal(providers.canInsert(odd), true, 'looks like a code model at first');
  providers.state.noInsert.add(odd);
  assert.equal(providers.canInsert(odd), false, 'must not be asked a second time');
  providers.state.noInsert.delete(odd);
});

test('a request is given long enough to answer on CPU', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'lib', 'providers.js'), 'utf8');
  const m = /function requestJson\([^)]*timeoutMs = (\d+)/.exec(src);
  assert.ok(m, 'requestJson should declare a default timeout');
  assert.ok(Number(m[1]) >= 180000, `a plan on a CPU-only 7B model needs more than ${m[1]}ms`);
});

// --- trailing newlines (pylint C0305) ---
test('tidying leaves exactly one newline at the end, never two', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');

  // The old range ended at the start of an already-empty last line, so writing text
  // that also ended in a newline left two. No site may use that shape any more.
  assert.ok(!/new vscode\.Range\(0, 0, doc\.lineCount - 1/.test(ext),
    'whole-document replaces must use wholeDoc(doc), not a lineCount-based range');
  assert.ok(/function wholeDoc\(doc\)/.test(ext), 'wholeDoc helper must exist');
  assert.ok(/function oneFinalNewline\(text\)/.test(ext), 'oneFinalNewline helper must exist');
  assert.equal((ext.match(/wholeDoc\(doc\)/g) || []).length >= 4, true, 'all four replace sites must use it');

  // and the lint pass itself must not leave blank lines at the end
  for (const src of ['a = 1\n\n\n\n', 'a = 1', 'a = 1\n', 'a = 1\n   \n\n']) {
    const out = fixPythonLint(src);
    assert.ok(out.endsWith('\n'), 'must end with a newline');
    assert.ok(!out.endsWith('\n\n'), `must not end with a blank line: ${JSON.stringify(out)}`);
  }
});

// --- trailing newlines (pylint C0305) ---
test('tidying leaves exactly one newline at the end, never two', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');

  // The old range ended at the start of an already-empty last line, so writing text
  // that also ended in a newline left two. No site may use that shape any more.
  assert.ok(!/new vscode\.Range\(0, 0, doc\.lineCount - 1/.test(ext),
    'whole-document replaces must use wholeDoc(doc), not a lineCount-based range');
  assert.ok(/function wholeDoc\(doc\)/.test(ext), 'wholeDoc helper must exist');
  assert.ok(/function oneFinalNewline\(text\)/.test(ext), 'oneFinalNewline helper must exist');
  assert.equal((ext.match(/wholeDoc\(doc\)/g) || []).length >= 4, true, 'all four replace sites must use it');

  // and the lint pass itself must not leave blank lines at the end
  for (const src of ['a = 1\n\n\n\n', 'a = 1', 'a = 1\n', 'a = 1\n   \n\n']) {
    const out = fixPythonLint(src);
    assert.ok(out.endsWith('\n'), 'must end with a newline');
    assert.ok(!out.endsWith('\n\n'), `must not end with a blank line: ${JSON.stringify(out)}`);
  }
});

const ctxEngine = require('../../lib/context');

test('a coding request is told apart from a UI test case', () => {
  // these ask for a program
  for (const t of [
    'TC-001: Write a TypeScript function that safely gets a nested property using optional chaining',
    'write a program',
    'write a program to reverse a string',
    'create a class that parses a CSV file',
    'implement a regex that validates an email',
    'make a utility that sorts an array of objects',
  ]) assert.equal(ctxEngine.isCodeRequest(t), true, `should be a coding request: ${t}`);

  // these are test cases and must keep going through the planner
  for (const t of [
    'TC-104: login fails with wrong password',
    'create test case for login',
    'write a test for the login page',
    'TC-7: user clicks the checkout button and sees the total',
    'write a function that clicks the submit button',
    'write a program that opens the website and logs in',
    'verify the cart page shows the right total',
  ]) assert.equal(ctxEngine.isCodeRequest(t), false, `should stay a UI test: ${t}`);
});

test('a coding request never gets browser instructions', () => {
  const h = ctxEngine.header({
    fileName: 'utils.ts', languageId: 'typescript', role: 'code',
    rulesFile: '', poSummary: '', task: 'write a function that reverses a string',
  });
  assert.match(h, /plain coding request, NOT a UI test/);
  // it may name them to forbid them; what matters is that it never ASKS for them
  assert.ok(!/Shape: test\(/.test(h), 'must not give a test() shape to fill in');
  assert.ok(!/Every action in its own/.test(h), 'must not ask for a test.step per action');
  assert.ok(!/at least two expect\(\) checks/.test(h), 'must not ask for assertions on a page');
  assert.match(h, /Do NOT use page, locators, goto/, 'must forbid the browser API outright');

  // a real test case still gets them
  const t = ctxEngine.header({
    fileName: 'login.spec.ts', languageId: 'typescript', role: 'test',
    rulesFile: '', poSummary: '', task: 'TC-104: login fails with wrong password',
  });
  assert.match(t, /test\.step/);
  assert.match(t, /page\.goto/);
});

test('the planner is skipped for a coding request', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  assert.match(ext, /if \(ctxEngine\.isCodeRequest\(tcin\.caseText\(tcase\)\)\) \{[\s\S]{0,240}?return false;/,
    'writeTestFromPlan must bail out before planning a coding request');
  assert.match(ext, /if \(task && role !== 'test' && !ctxEngine\.isCodeRequest\(task\)\)/,
    'a coding request must not force the file into test mode');
});

test('the as-you-type inline feature is gone', () => {
  const ext = fs.readFileSync(path.join(__dirname, '..', '..', 'extension.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  const props = pkg.contributes.configuration.properties || pkg.contributes.configuration[0].properties;
  for (const k of ['ghostcoder.quickSuggest', 'ghostcoder.quickModel', 'ghostcoder.quickMaxTokens', 'ghostcoder.quickContextChars']) {
    assert.equal(props[k], undefined, `${k} must be removed`);
  }
  assert.ok(!/quickSuggest|quickModel|quickMaxTokens|slowQuickWarned/.test(ext),
    'no leftover quick-suggest code in extension.js');
});
