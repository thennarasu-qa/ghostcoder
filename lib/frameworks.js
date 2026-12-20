'use strict';
// Plan (plain-English steps) → Cypress, Selenium Java (JUnit 5) or WebdriverIO tests.
// Playwright locators GhostCoder already resolved are translated; unresolved ones stay as visible TODOs.

const unq = (s) => { s = String(s).trim(); return /^(['"`]).*\1$/s.test(s) ? s.slice(1, -1).replace(/\\(['"`\\])/g, '$1') : s; };
const xq = (s) => (String(s).includes("'") ? `concat('${String(s).split("'").join("', \"'\", '")}')` : `'${s}'`);
const STR = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\`)`;
const fn = (name, extra = '(?:\\s*,[\\s\\S]*)?') => new RegExp(`^${name}\\(${STR}${extra}\\)$`);
const ROLE_TAG = { button: 'button', link: 'a', heading: 'h1|h2|h3|h4|h5|h6', checkbox: "input[@type='checkbox']", textbox: 'input|textarea', combobox: 'select', option: 'option', img: 'img', listitem: 'li', cell: 'td', row: 'tr' };
const ROLE_CSS = { button: 'button', link: 'a', heading: 'h1, h2, h3, h4, h5, h6', checkbox: 'input[type="checkbox"]', textbox: 'input, textarea', combobox: 'select', img: 'img', listitem: 'li' };

// → { css } | { xpath, text?, tag? } | { todo }
function translateLocator(code, { testIdAttr = 'data-testid' } = {}) {
  if (!code) return null;
  let s = String(code).trim().replace(/^page\./, '');
  let nth = null;
  const tail = s.match(/\.(first|last)\(\)$|\.nth\((\d+)\)$/);
  if (tail) { nth = tail[1] === 'first' ? 0 : tail[1] === 'last' ? -1 : Number(tail[2]); s = s.slice(0, tail.index); }
  let m;
  let out = null;
  if ((m = s.match(/^locator\((.+)\)$/s))) {
    const sel = unq(m[1]);
    if (/^TODO:/.test(sel)) return { todo: sel.replace(/^TODO:\s*/, '') };
    if (/^(xpath=|\/\/|\(\/\/)/.test(sel)) out = { xpath: sel.replace(/^xpath=/, '') };
    else if (/^text=/.test(sel)) { const t = unq(sel.slice(5)); out = { xpath: `//*[normalize-space()=${xq(t)}]`, text: t }; }
    else if (/>>|:has-text|:text|:visible|internal:/.test(sel)) return { unsupported: sel };
    else out = { css: sel };
  } else if ((m = s.match(fn('getByTestId', '')))) out = { css: `[${testIdAttr}="${unq(m[1])}"]` };
  else if ((m = s.match(fn('getByPlaceholder')))) out = { css: `[placeholder="${unq(m[1])}"]` };
  else if ((m = s.match(fn('getByAltText')))) out = { css: `[alt="${unq(m[1])}"]` };
  else if ((m = s.match(fn('getByTitle')))) out = { css: `[title="${unq(m[1])}"]` };
  else if ((m = s.match(fn('getByLabel')))) {
    const t = unq(m[1]);
    out = { xpath: `//*[@aria-label=${xq(t)}] | //input[@id=//label[normalize-space()=${xq(t)}]/@for] | //label[normalize-space()=${xq(t)}]//input`, label: t };
  } else if ((m = s.match(fn('getByText', '(?:\\s*,\\s*\\{[^}]*\\})?')))) {
    const t = unq(m[1]);
    out = { xpath: `//*[normalize-space()=${xq(t)}]`, text: t };
  } else if ((m = s.match(/^getByRole\((['"`]\w+['"`])(?:\s*,\s*\{([^}]*)\})?\)$/))) {
    const role = unq(m[1]);
    const nm = m[2] && m[2].match(/name:\s*(['"`])(.*?)\1/);
    const tag = ROLE_TAG[role];
    if (!nm) out = tag ? { xpath: `//${tag.includes('|') ? '*[' + tag.split('|').map((t) => 'self::' + t.replace(/\[.*/, '')).join(' or ') + ']' : tag}`, css: ROLE_CSS[role] } : { css: `[role="${role}"]` };
    else {
      const name = nm[2];
      const tagSel = tag ? tag.split('|').map((t) => `//${t}`) : [];
      if (role === 'button') tagSel.push("//input[@type='submit' or @type='button']");
      const parts = [...tagSel, `//*[@role='${role}']`].map((p) => `${p}[normalize-space()=${xq(name)} or @aria-label=${xq(name)} or @value=${xq(name)}]`);
      const cyTag = { button: 'button, input[type="submit"], input[type="button"], [role="button"]', link: 'a, [role="link"]' }[role] || (tag && !tag.includes('|') && !tag.includes('[') ? tag : null);
      out = { xpath: parts.join(' | '), text: name, tag: cyTag, role };
    }
  } else return { unsupported: s };
  if (nth !== null) out.nth = nth;
  return out;
}

const js = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const javaStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const envOf = (v) => { const m = /^\s*(?:\$|env:)\{?([A-Z_][A-Z0-9_]*)\}?\s*$/.exec(String(v)); return m ? m[1] : null; };
const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

function locFor(target, known, opts) {
  const code = known && known[target];
  return translateLocator(code, opts) || { todo: target };
}

// ---------- Cypress ----------
function cyGet(l) {
  if (l.todo || l.unsupported) return `cy.get(${js('TODO: ' + (l.todo || l.unsupported))})`;
  let base;
  if (l.css) base = `cy.get(${js(l.css)})`;
  else if (l.text) base = l.tag ? `cy.contains(${js(l.tag)}, ${js(l.text)})` : `cy.contains(${js(l.text)})`;
  else if (l.label) base = `cy.get(${js(`[aria-label="${l.label}"]`)})`;
  else base = `cy.get(${js('TODO: ' + l.xpath)})`;
  if (l.nth === 0) base += '.first()'; else if (l.nth === -1) base += '.last()'; else if (l.nth != null) base += `.eq(${l.nth})`;
  return base;
}
function cyValue(v) { const e = envOf(v); return e ? `Cypress.env(${js(e)})` : js(v); }

function toCypress(plans, { known = {}, title = 'GhostCoder tests', opts } = {}) {
  const L = ['// Cypress tests generated by GhostCoder from the plain-English steps.', `describe(${js(title)}, () => {`];
  plans.forEach((p, pi) => {
    if (pi) L.push('');
    L.push(`  it(${js(p.title)}, () => {`);
    for (const st of p.steps) {
      const el = () => cyGet(locFor(st.target, known, opts));
      let line;
      switch (st.action) {
        case 'open': line = `cy.visit(${js(st.value || '/')});`; break;
        case 'fill': line = `${el()}.clear().type(${cyValue(st.value)}${envOf(st.value) ? ', { log: false }' : ''});`; break;
        case 'click': line = `${el()}.click();`; break;
        case 'select': line = `${el()}.select(${js(st.value)});`; break;
        case 'check': line = `${el()}.check();`; break;
        case 'uncheck': line = `${el()}.uncheck();`; break;
        case 'press': line = `${el()}.type(${js('{' + String(st.value || 'Enter').toLowerCase() + '}')});`; break;
        case 'hover': line = `${el()}.trigger('mouseover');`; break;
        case 'expectVisible': line = `${el()}.should('be.visible');`; break;
        case 'expectHidden': line = `${el()}.should('not.be.visible');`; break;
        case 'expectText': line = `${el()}.invoke('text').invoke('trim').should('eq', ${js(st.value)});`; break;
        case 'expectContains': line = `${el()}.should('contain.text', ${js(st.value)});`; break;
        case 'expectUrl': line = `cy.url().should('match', /${reEsc(st.value)}/);`; break;
        case 'expectTitle': line = `cy.title().should('eq', ${js(st.value)});`; break;
        case 'expectCount': line = `${el()}.should('have.length', ${parseInt(st.value, 10) || 0});`; break;
        case 'expectAccessible': line = `cy.injectAxe(); cy.checkA11y(); // needs cypress-axe`; break;
        case 'expectScreenshot': line = `cy.screenshot(); // compare with a visual plugin (e.g. cypress-image-snapshot)`; break;
        default: continue;
      }
      L.push(`    // ${stepName(st)}`, `    ${line}`);
    }
    L.push('  });');
  });
  L.push('});', '');
  return L.join('\n');
}

// ---------- WebdriverIO ----------
function wdioSel(l) {
  if (l.todo || l.unsupported) return js('TODO: ' + (l.todo || l.unsupported));
  return js(l.css && !l.xpath ? l.css : l.xpath || l.css);
}
function wdioEl(l) {
  const sel = wdioSel(l);
  if (l.nth === 0 || l.nth == null) return `$(${sel})`;
  if (l.nth === -1) return `(await $$(${sel})).at(-1)`;
  return `(await $$(${sel}))[${l.nth}]`;
}
function wdioValue(v) { const e = envOf(v); return e ? `process.env.${e} ?? ''` : js(v); }

function toWdio(plans, { known = {}, title = 'GhostCoder tests', opts } = {}) {
  const L = ['// WebdriverIO (Mocha) tests generated by GhostCoder from the plain-English steps.', "import { browser, $, $$, expect } from '@wdio/globals';", '', `describe(${js(title)}, () => {`];
  plans.forEach((p, pi) => {
    if (pi) L.push('');
    L.push(`  it(${js(p.title)}, async () => {`);
    for (const st of p.steps) {
      const l = () => locFor(st.target, known, opts);
      const el = () => wdioEl(l());
      let line;
      switch (st.action) {
        case 'open': line = `await browser.url(${js(st.value || '/')});`; break;
        case 'fill': line = `await ${el()}.setValue(${wdioValue(st.value)});`; break;
        case 'click': line = `await ${el()}.click();`; break;
        case 'select': line = `await ${el()}.selectByVisibleText(${js(st.value)});`; break;
        case 'check': line = `if (!(await ${el()}.isSelected())) await ${el()}.click();`; break;
        case 'uncheck': line = `if (await ${el()}.isSelected()) await ${el()}.click();`; break;
        case 'press': line = `await ${el()}.click();\n    await browser.keys(${js(st.value || 'Enter')});`; break;
        case 'hover': line = `await ${el()}.moveTo();`; break;
        case 'expectVisible': line = `await expect(${el()}).toBeDisplayed();`; break;
        case 'expectHidden': line = `await expect(${el()}).not.toBeDisplayed();`; break;
        case 'expectText': line = `await expect(${el()}).toHaveText(${js(st.value)});`; break;
        case 'expectContains': line = `await expect(${el()}).toHaveText(expect.stringContaining(${js(st.value)}));`; break;
        case 'expectUrl': line = `await expect(browser).toHaveUrl(expect.stringContaining(${js(st.value)}));`; break;
        case 'expectTitle': line = `await expect(browser).toHaveTitle(${js(st.value)});`; break;
        case 'expectCount': line = `await expect($$(${wdioSel(l())})).toBeElementsArrayOfSize(${parseInt(st.value, 10) || 0});`; break;
        case 'expectAccessible': line = `// accessibility: add @axe-core/webdriverio and check results.violations`; break;
        case 'expectScreenshot': line = `await expect(browser).toMatchFullPageSnapshot('page'); // needs @wdio/visual-service`; break;
        default: continue;
      }
      L.push(`    // ${stepName(st)}`, `    ${line}`);
    }
    L.push('  });');
  });
  L.push('});', '');
  return L.join('\n');
}

// ---------- Selenium Java (JUnit 5) ----------
function javaBy(l) {
  if (l.todo || l.unsupported) return `By.cssSelector(${javaStr('TODO: ' + (l.todo || l.unsupported))})`;
  if (l.css && !l.xpath) return `By.cssSelector(${javaStr(l.css)})`;
  return `By.xpath(${javaStr(l.xpath)})`;
}
function javaEl(l) {
  const by = javaBy(l);
  if (l.nth === 0 || l.nth == null) return `wait.until(ExpectedConditions.visibilityOfElementLocated(${by}))`;
  if (l.nth === -1) return `last(driver.findElements(${by}))`;
  return `driver.findElements(${by}).get(${l.nth})`;
}
function javaValue(v) { const e = envOf(v); return e ? `env(${javaStr(e)})` : javaStr(v); }
const javaKeys = (k) => ({ enter: 'ENTER', tab: 'TAB', escape: 'ESCAPE', esc: 'ESCAPE', backspace: 'BACK_SPACE', arrowdown: 'ARROW_DOWN', arrowup: 'ARROW_UP' }[String(k || 'Enter').toLowerCase()] || 'ENTER');
const className = (s) => (String(s).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Generated').replace(/^(\d)/, 'T$1') + 'Test';
const method = (s, used) => {
  let n = String(s).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join('').slice(0, 60) || 'test';
  if (/^\d/.test(n)) n = 't' + n;
  let k = n, i = 2;
  while (used.has(k)) k = n + i++;
  used.add(k);
  return k;
};

function toSeleniumJava(plans, { known = {}, title = 'GhostCoder tests', pkg = '', opts } = {}) {
  const cls = className(title);
  const used = new Set();
  const L = [];
  if (pkg) L.push(`package ${pkg};`, '');
  L.push(
    'import java.time.Duration;',
    'import java.util.List;',
    'import org.junit.jupiter.api.*;',
    'import org.openqa.selenium.*;',
    'import org.openqa.selenium.chrome.ChromeDriver;',
    'import org.openqa.selenium.support.ui.ExpectedConditions;',
    'import org.openqa.selenium.support.ui.Select;',
    'import org.openqa.selenium.support.ui.WebDriverWait;',
    'import static org.junit.jupiter.api.Assertions.*;',
    '',
    '// Selenium (Java, JUnit 5) tests generated by GhostCoder from the plain-English steps.',
    `public class ${cls} {`,
    '    private WebDriver driver;',
    '    private WebDriverWait wait;',
    '',
    '    @BeforeEach',
    '    void setUp() {',
    '        driver = new ChromeDriver();',
    '        wait = new WebDriverWait(driver, Duration.ofSeconds(10));',
    '    }',
    '',
    '    @AfterEach',
    '    void tearDown() {',
    '        if (driver != null) driver.quit();',
    '    }',
    '',
    '    private static String env(String name) {',
    '        String v = System.getenv(name);',
    '        return v == null ? "" : v;',
    '    }',
    '',
    '    private static WebElement last(List<WebElement> els) {',
    '        return els.get(els.size() - 1);',
    '    }',
  );
  for (const p of plans) {
    L.push('', '    @Test', `    @DisplayName(${javaStr(p.title)})`, `    void ${method(p.title, used)}() {`);
    for (const st of p.steps) {
      const l = () => locFor(st.target, known, opts);
      const el = () => javaEl(l());
      let line;
      switch (st.action) {
        case 'open': line = /^https?:/.test(st.value) ? `driver.get(${javaStr(st.value)});` : `driver.get(env("BASE_URL") + ${javaStr(st.value || '/')});`; break;
        case 'fill': line = `WebElement e = ${el()};\n        e.clear();\n        e.sendKeys(${javaValue(st.value)});`; break;
        case 'click': line = `wait.until(ExpectedConditions.elementToBeClickable(${javaBy(l())})).click();`; if (l().nth != null && l().nth !== 0) line = `${el()}.click();`; break;
        case 'select': line = `new Select(${el()}).selectByVisibleText(${javaStr(st.value)});`; break;
        case 'check': line = `WebElement e = ${el()};\n        if (!e.isSelected()) e.click();`; break;
        case 'uncheck': line = `WebElement e = ${el()};\n        if (e.isSelected()) e.click();`; break;
        case 'press': line = `${el()}.sendKeys(Keys.${javaKeys(st.value)});`; break;
        case 'hover': line = `new org.openqa.selenium.interactions.Actions(driver).moveToElement(${el()}).perform();`; break;
        case 'expectVisible': line = `assertTrue(${el()}.isDisplayed());`; break;
        case 'expectHidden': line = `assertTrue(wait.until(ExpectedConditions.invisibilityOfElementLocated(${javaBy(l())})));`; break;
        case 'expectText': line = `assertEquals(${javaStr(st.value)}, ${el()}.getText().trim());`; break;
        case 'expectContains': line = `assertTrue(${el()}.getText().contains(${javaStr(st.value)}));`; break;
        case 'expectUrl': line = `wait.until(ExpectedConditions.urlContains(${javaStr(st.value)}));`; break;
        case 'expectTitle': line = `assertEquals(${javaStr(st.value)}, driver.getTitle());`; break;
        case 'expectCount': line = `assertEquals(${parseInt(st.value, 10) || 0}, driver.findElements(${javaBy(l())}).size());`; break;
        case 'expectAccessible': line = `// accessibility: add com.deque.html.axe-core:selenium and assert no violations`; break;
        case 'expectScreenshot': line = `// visual check: compare ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE) with a baseline`; break;
        default: continue;
      }
      L.push(`        // ${stepName(st)}`);
      L.push(/\n/.test(line) ? `        {\n            ${line.replace(/\n {8}/g, '\n            ')}\n        }` : `        ${line}`);
    }
    L.push('    }');
  }
  L.push('}', '');
  return { code: L.join('\n'), className: cls };
}

// ---------- Playwright Python (pytest) ----------
// Playwright's Python API is the same API in snake_case, so a locator GhostCoder already
// resolved converts directly. The other exporters have to flatten to CSS or XPath and lose
// the role/label semantics; here that is unnecessary.

const pyStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const pyValue = (v) => { const e = envOf(v); return e ? `os.environ.get(${pyStr(e)}, "")` : pyStr(v); };
// Python regex: '/' is not a metacharacter, so reEsc (built for JS /.../ literals) would
// leave a stray backslash. Fall back to re.escape when the text cannot sit in a raw string.
const pyReEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function pyUrlPattern(v) {
  const pat = pyReEsc(v);
  if (pat.includes('"') || /\\$/.test(pat)) return `re.compile(re.escape(${pyStr(v)}))`;
  return `re.compile(r"${pat}")`;
}

const PY_METHOD = {
  getByRole: 'get_by_role', getByLabel: 'get_by_label', getByTestId: 'get_by_test_id',
  getByPlaceholder: 'get_by_placeholder', getByText: 'get_by_text',
  getByAltText: 'get_by_alt_text', getByTitle: 'get_by_title',
  locator: 'locator', frameLocator: 'frame_locator',
};

function pyOptions(body) {
  if (!body) return [];
  return body.split(',').map((kv) => {
    const m = kv.match(/^\s*(\w+)\s*:\s*([\s\S]+?)\s*$/);
    if (!m) return null;
    let v = m[2].trim();
    if (/^(true|false)$/i.test(v)) v = v.toLowerCase() === 'true' ? 'True' : 'False';
    else if (/^(['"`])[\s\S]*\1$/.test(v)) v = pyStr(unq(v));
    else if (/^-?\d+(\.\d+)?$/.test(v)) { /* number: leave as is */ }
    else return null;
    return `${m[1]}=${v}`;
  }).filter(Boolean);
}

// → { expr, todo }
function pyLocator(target, known) {
  const todo = { expr: `page.locator(${pyStr('TODO: ' + String(target))})`, todo: true };
  const code = known && known[target];
  if (!code) return todo;
  let s = String(code).trim().replace(/^page\./, '');
  let tail = '';
  const t = s.match(/\.(first|last)\(\)$|\.nth\((\d+)\)$/);
  if (t) { tail = t[1] ? `.${t[1]}` : `.nth(${t[2]})`; s = s.slice(0, t.index); }
  const m = s.match(/^(\w+)\(\s*(['"`])((?:[^\\]|\\.)*?)\2\s*(?:,\s*\{([\s\S]*)\})?\s*\)$/);
  if (!m || !PY_METHOD[m[1]]) return todo;
  const first = pyStr(m[3].replace(/\\(['"`\\])/g, '$1'));
  const opts = pyOptions(m[4]);
  return { expr: `page.${PY_METHOD[m[1]]}(${[first, ...opts].join(', ')})${tail}`, todo: false };
}

function pyTestName(title, used) {
  let base = 'test_' + String(title).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  if (base === 'test_') base = 'test_case';
  let name = base;
  let n = 2;
  while (used.has(name)) name = `${base}_${n++}`;
  used.add(name);
  return name;
}

// One pytest function from one plan, with no imports and no file header.
// Used when a single test is inserted at the cursor in a file that already exists;
// toPytest() below wraps this to build a whole file.
function toPytestBlock(plan, { known = {}, indent = '', used = new Set() } = {}) {
  const I = indent;
  const L = [];
  L.push(`${I}def ${pyTestName(plan.title, used)}(page: Page) -> None:`);
  L.push(`${I}    """${String(plan.title).replace(/"/g, "'")}"""`);
  let wrote = 0;
  for (const st of plan.steps) {
    const el = () => pyLocator(st.target, known).expr;
    let line;
    switch (st.action) {
      case 'open': line = `page.goto(${pyStr(st.value || '/')})`; break;
      case 'fill': line = `${el()}.fill(${pyValue(st.value)})`; break;
      case 'click': line = `${el()}.click()`; break;
      case 'select': line = `${el()}.select_option(${pyStr(st.value)})`; break;
      case 'check': line = `${el()}.check()`; break;
      case 'uncheck': line = `${el()}.uncheck()`; break;
      case 'press': line = `${el()}.press(${pyStr(st.value || 'Enter')})`; break;
      case 'hover': line = `${el()}.hover()`; break;
      case 'expectVisible': line = `expect(${el()}).to_be_visible()`; break;
      case 'expectHidden': line = `expect(${el()}).to_be_hidden()`; break;
      case 'expectText': line = `expect(${el()}).to_have_text(${pyStr(st.value)})`; break;
      case 'expectContains': line = `expect(${el()}).to_contain_text(${pyStr(st.value)})`; break;
      case 'expectUrl': line = `expect(page).to_have_url(${pyUrlPattern(st.value)})`; break;
      case 'expectTitle': line = `expect(page).to_have_title(${pyStr(st.value)})`; break;
      case 'expectCount': line = `expect(${el()}).to_have_count(${parseInt(st.value, 10) || 0})`; break;
      case 'expectAccessible': line = 'pass  # accessibility check: add axe-playwright-python'; break;
      case 'expectScreenshot': line = 'page.screenshot(path="screenshot.png")  # compare with pytest-playwright-visual or similar'; break;
      default: continue;
    }
    L.push(`${I}    # ${stepName(st)}`, `${I}    ${line}`);
    wrote += 1;
  }
  if (!wrote) L.push(`${I}    pass`);
  return L.join('\n');
}

// Which imports a generated Python test needs, given its steps.
function pyImportsFor(steps) {
  return {
    os: steps.some((st) => envOf(st.value)),
    re: steps.some((st) => st.action === 'expectUrl'),
  };
}

function toPytest(plans, { known = {}, title = 'GhostCoder tests', opts } = {}) {
  const steps = plans.flatMap((p) => p.steps);
  const needOs = steps.some((st) => envOf(st.value));
  const needRe = steps.some((st) => st.action === 'expectUrl');
  const L = ['# Playwright Python (pytest) tests generated by GhostCoder from the plain-English steps.', `# Source: ${title}`];
  if (needOs) L.push('import os');
  if (needRe) L.push('import re');
  L.push('from playwright.sync_api import Page, expect', '');

  const used = new Set();
  plans.forEach((p, pi) => {
    if (pi) L.push('');
    L.push(toPytestBlock(p, { known, used }));
  });
  L.push('');
  return L.join('\n');
}

let stepName = (st) => st.action;
function useSentence(fn) { stepName = fn; }

module.exports = { translateLocator, toCypress, toWdio, toSeleniumJava, toPytest, toPytestBlock, pyImportsFor, useSentence, className };
useSentence(require('./plan').sentence);
