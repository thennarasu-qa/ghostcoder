const test = require('node:test');
const assert = require('node:assert');
const ctx = require('../../lib/context');
const frameworks = require('../../lib/frameworks');
const tcin = require('../../lib/tcinput');

// ---------- file roles ----------

test('python test, page object and conftest files get the right role', () => {
  assert.strictEqual(ctx.fileRole('/p/tests/test_login.py', 'python'), 'test');
  assert.strictEqual(ctx.fileRole('/p/tests/login_test.py', 'python'), 'test');
  assert.strictEqual(ctx.fileRole('/p/e2e/checkout.py', 'python'), 'test');
  assert.strictEqual(ctx.fileRole('/p/conftest.py', 'python'), 'fixtures');
  assert.strictEqual(ctx.fileRole('/p/pages/login_page.py', 'python'), 'page-object');
  assert.strictEqual(ctx.fileRole('/p/page_objects/cart.py', 'python'), 'page-object');
  assert.strictEqual(ctx.fileRole('/p/utils/helpers.py', 'python'), 'utils');
});

test('javascript roles are unchanged', () => {
  assert.strictEqual(ctx.fileRole('/p/tests/checkout.spec.ts', 'typescript'), 'test');
  assert.strictEqual(ctx.fileRole('/p/pages/LoginPage.ts', 'typescript'), 'page-object');
  assert.strictEqual(ctx.fileRole('/p/playwright.config.ts', 'typescript'), 'pw-config');
});

// ---------- rules ----------

test('a python test file is told to write pytest, not TypeScript', () => {
  const h = ctx.header({ fileName: '/p/tests/test_login.py', languageId: 'python', role: 'test', task: 'TC-01: user can log in' });
  assert.match(h, /Playwright \+ Python test file, run by pytest/);
  assert.match(h, /def test_user_can_log_in\(page: Page\)/);
  assert.match(h, /snake_case/);
  assert.doesNotMatch(h, /TypeScript/);
  assert.doesNotMatch(h, /test\.step/);
  assert.doesNotMatch(h, /async \(\{ page \}\)/);
});

test('a typescript test file still gets the TypeScript rules', () => {
  const h = ctx.header({ fileName: '/p/tests/login.spec.ts', languageId: 'typescript', role: 'test', task: 'TC-01: user can log in' });
  assert.match(h, /Playwright \+ TypeScript test file/);
  assert.match(h, /test\.step/);
  assert.doesNotMatch(h, /pytest/);
});

test('python page objects and conftest get python rules', () => {
  const po = ctx.header({ fileName: '/p/pages/login_page.py', languageId: 'python', role: 'page-object' });
  assert.match(po, /__init__ takes page: Page/);
  assert.match(po, /get_by_role/);
  const cf = ctx.header({ fileName: '/p/conftest.py', languageId: 'python', role: 'fixtures' });
  assert.match(cf, /@pytest\.fixture/);
  assert.doesNotMatch(cf, /test\.extend/);
});

test('our own python instructions are stripped if the model echoes them', () => {
  const h = ctx.header({ fileName: '/p/tests/test_login.py', languageId: 'python', role: 'test', task: 'TC-01: log in' });
  const left = ctx.stripHeaderEcho(h + '\ndef test_log_in(page: Page):\n    page.goto("/")\n');
  assert.doesNotMatch(left, /Playwright \+ Python test file/);
  assert.doesNotMatch(left, /snake_case/);
  assert.match(left, /def test_log_in/);
});

// ---------- python page object parsing ----------

const PY_PO = `from playwright.sync_api import Page, expect


class LoginPage:
    def __init__(self, page: Page):
        self.page = page
        self.email = page.get_by_placeholder('Email')
        self.sign_in = page.get_by_role('button', name='Sign in')
        self.message = self.page.locator('#msg')

    def login(self, email: str, password: str = 'x'):
        self.email.fill(email)

    def _helper(self):
        pass


class CartPage:
    def __init__(self, page: Page):
        self.page = page
        self.total = page.get_by_test_id('total')
`;

test('python page objects are parsed into props, locators and methods', () => {
  const classes = ctx.parsePageObject(PY_PO, 'pages/login_page.py');
  assert.deepStrictEqual(classes.map((c) => c.name), ['LoginPage', 'CartPage']);
  assert.deepStrictEqual(classes[0].props, ['email', 'sign_in', 'message']);
  assert.deepStrictEqual(classes[0].methods, ['login(email, password)']);
  assert.strictEqual(classes[0].locators[1].expr, "get_by_role('button', name='Sign in')");
  assert.deepStrictEqual(classes[1].props, ['total']);
});

test('private python methods and __init__ are not offered as actions', () => {
  const classes = ctx.parsePageObject(PY_PO, 'pages/login_page.py');
  const all = classes.flatMap((c) => c.methods).join(' ');
  assert.doesNotMatch(all, /__init__/);
  assert.doesNotMatch(all, /_helper/);
});

test('javascript page objects still parse', () => {
  const js = `export class LoginPage {
    readonly email: Locator;
    constructor(page: Page) { this.email = page.getByPlaceholder('Email'); }
    async login(user: string) {}
  }`;
  const classes = ctx.parsePageObject(js, 'pages/login.page.ts');
  assert.strictEqual(classes[0].name, 'LoginPage');
  assert.ok(classes[0].props.includes('email'));
});

// ---------- pytest export ----------

const KNOWN = {
  'email input': "page.getByPlaceholder('Email')",
  'password input': "page.getByLabel('Password', { exact: true })",
  'sign in button': "page.getByRole('button', { name: 'Sign in' })",
  banner: "page.getByRole('alert')",
  rows: "page.locator('table tr')",
};

function gen(steps, title = 'User can log in') {
  return frameworks.toPytest([{ title, steps }], { known: KNOWN, title: 'login.spec.ts' });
}

test('playwright locators convert to the python API, not to CSS', () => {
  const code = gen([
    { action: 'fill', target: 'email input', value: 'a@b.com' },
    { action: 'click', target: 'sign in button' },
    { action: 'fill', target: 'password input', value: 'x' },
  ]);
  assert.match(code, /page\.get_by_placeholder\("Email"\)\.fill\("a@b\.com"\)/);
  assert.match(code, /page\.get_by_role\("button", name="Sign in"\)\.click\(\)/);
  assert.match(code, /page\.get_by_label\("Password", exact=True\)/);
  assert.doesNotMatch(code, /getBy/);
});

test('assertions use playwright expect and the right imports are added', () => {
  const code = gen([
    { action: 'expectVisible', target: 'banner' },
    { action: 'expectText', target: 'banner', value: 'Welcome' },
    { action: 'expectCount', target: 'rows', value: '3' },
  ]);
  assert.match(code, /from playwright\.sync_api import Page, expect/);
  assert.match(code, /expect\(page\.get_by_role\("alert"\)\)\.to_be_visible\(\)/);
  assert.match(code, /\.to_have_text\("Welcome"\)/);
  assert.match(code, /\.to_have_count\(3\)/);
  assert.doesNotMatch(code, /^import re$/m);
  assert.doesNotMatch(code, /^import os$/m);
});

test('secrets are read from os.environ and import os is added', () => {
  const code = gen([{ action: 'fill', target: 'password input', value: '$TEST_PASSWORD' }]);
  assert.match(code, /^import os$/m);
  assert.match(code, /os\.environ\.get\("TEST_PASSWORD", ""\)/);
  assert.doesNotMatch(code, /TEST_PASSWORD"\)\.fill\("\$/);
});

test('url assertions use a python regex, with no stray slash escape', () => {
  const code = gen([{ action: 'expectUrl', value: '/dashboard' }]);
  assert.match(code, /^import re$/m);
  assert.match(code, /to_have_url\(re\.compile\(r"\/dashboard"\)\)/);
  assert.doesNotMatch(code, /\\\\\//);
});

test('unknown locators become a visible TODO rather than an invented selector', () => {
  const code = gen([{ action: 'click', target: 'mystery button' }]);
  assert.match(code, /page\.locator\("TODO: mystery button"\)\.click\(\)/);
});

test('test names are snake_case and duplicates are numbered', () => {
  const code = frameworks.toPytest(
    [{ title: 'User can log in', steps: [{ action: 'open', value: '/' }] },
     { title: 'User can log in', steps: [{ action: 'open', value: '/' }] }],
    { known: KNOWN, title: 'x' }
  );
  assert.match(code, /def test_user_can_log_in\(page: Page\)/);
  assert.match(code, /def test_user_can_log_in_2\(page: Page\)/);
});

test('a plan with no usable steps still produces a valid function body', () => {
  const code = frameworks.toPytest([{ title: 'empty', steps: [] }], { known: {} });
  assert.match(code, /def test_empty\(page: Page\) -> None:\n {4}"""empty"""\n {4}pass/);
});

// --- TC trigger comments in Python ---------------------------------------
test('a # TC comment is found in python, with its detail lines', () => {
  const cases = tcin.findCases([
    '# TC-104: login fails with wrong password',
    '# Enter a wrong password',
    '# Expected: error message shown',
  ]);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].id, 'TC-104');
  assert.equal(cases[0].title, 'login fails with wrong password');
  assert.equal(cases[0].details.length, 2);
});

test('// TC comments still work in javascript', () => {
  const cases = tcin.findCases(['// TC-104: login fails with wrong password', '// Enter a wrong password']);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].id, 'TC-104');
});

test('a javascript private field is not mistaken for a test case', () => {
  assert.equal(tcin.findCases(['  #count = 0;', '  #name = "x";']).length, 0);
});

// --- Python indentation ---------------------------------------------------
const { fixPythonIndent, tidyTest } = require('../../lib/guard');

test('a block written at column 0 keeps its body indented', () => {
  const out = fixPythonIndent('def test_login(page: Page) -> None:\n    page.goto("/login")', 0);
  assert.equal(out, 'def test_login(page: Page) -> None:\n    page.goto("/login")');
});

test('a block the model over-indented is re-based to the cursor', () => {
  const out = fixPythonIndent('        def test_login(page):\n            page.goto("/")', 0);
  assert.equal(out, 'def test_login(page):\n    page.goto("/")');
});

test('a method written inside a class gets the deeper body indent', () => {
  const out = fixPythonIndent('def login(self):\n    self.email.fill("a")', 4);
  assert.equal(out, 'def login(self):\n        self.email.fill("a")');
});

test('tabs become spaces and a markdown fence is dropped', () => {
  const out = fixPythonIndent('```python\ndef t(page):\n\tpage.goto("/")\n```', 0, 4);
  assert.equal(out, 'def t(page):\n    page.goto("/")');
  assert.doesNotMatch(out, /`/);
  assert.doesNotMatch(out, /\t/);
});

test('blank lines inside a block stay blank, not indented', () => {
  const out = fixPythonIndent('def a(page):\n    x = 1\n\n    y = 2', 0);
  assert.equal(out.split('\n')[2], '');
});

test('the javascript step tidy is not applied to python code', () => {
  // tidyTest turns "// Step 1: ..." into await test.step(...) — JS that must never
  // reach a .py file. Python comments use #, so the tidy leaves them alone.
  const py = 'def t(page):\n    # Step 1: open the page\n    page.goto("/")';
  assert.doesNotMatch(tidyTest(py), /test\.step/);
});

// --- regression: comment handling in extension.js must not be // -only ---
// The Python break was never in lib/ alone: two regexes lived inline in
// extension.js and still matched slashes only, so a `# TC-101:` comment was
// invisible to "Write this test". This guards that whole class of bug.
test('the TC trigger and comment probe in extension.js accept # as well as //', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'extension.js'), 'utf8');

  // Pull the live TC_LINE regex straight out of the shipped source
  const decl = src.match(/const TC_LINE = (\/.*\/);/);
  assert.ok(decl, 'TC_LINE should still be declared in extension.js');
  const TC_LINE = eval(decl[1]);

  // Python comments must now trigger it
  assert.ok(TC_LINE.test('# TC-104: login fails with wrong password'), 'must match a python # comment');
  assert.ok(TC_LINE.test('    # TC-7: cart total updates'), 'must match an indented # comment');
  // and JavaScript must keep working
  assert.ok(TC_LINE.test('// TC-104: login fails with wrong password'), 'must still match a // comment');

  // The loose comment probe behind "Write Test from Selection"
  assert.ok(
    src.includes("/^\\s*(?:\\/\\/|#)(?!.*(?:GhostCoder|TODO))\\s*\\S/"),
    'the looseCase comment probe must accept // and #'
  );
});
