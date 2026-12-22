# Changelog

## 1.12.2

- Fixed the extension logo showing as a blank placeholder on the Visual Studio Marketplace. The icon was always inside the package and always correct in VS Code itself, but the gallery reads the listing icon from an asset entry in the VSIX manifest, and that entry was never written.
- The listing now also carries a Changelog tab, the dark gallery banner, and Repository, Issues and Learn-more links.
- The build now fails if the icon or the listing assets are missing, so this cannot ship unnoticed again.

## 1.12.1

- The listing page now says what 1.12.0 actually added, newest first.

## 1.12.0

The first release with full Playwright + Python + pytest support, and a set of fixes for
problems that made Python unusable in 1.2.0. Everything from 1.3.0 to 1.11.0 was a local
build; this is the release that carries all of it.

**Python and pytest**

- Ghost text in `.py` files follows Python rules: pytest functions, `expect()` from
  `playwright.sync_api`, secrets from `os.environ`, and the snake_case API
  (`get_by_role`, `get_by_label`, `get_by_test_id`).
- `test_*.py`, `*_test.py`, `conftest.py` and `pages/*.py` are each given the right rules.
- Python page objects are indexed, including `page_objects/` folders, with a parser for
  indentation-delimited classes, `self.x = page.get_by_*(...)` locators and public methods.
- New export target: Playwright (Python, pytest). Locators convert to the Python API
  instead of being flattened to CSS, so `getByRole('button', { name: 'Sign in' })`
  becomes `get_by_role("button", name="Sign in")`.
- `# TC-101: ...` comments work. Previously only `//` was recognised, so a test case in a
  Python file was invisible and nothing happened.
- Generated Python is pytest, not JavaScript. A `.py` file used to receive `test(...)`,
  `await test.step(...)` and a `/** */` block, none of which are valid Python.
- The TypeScript Playwright import is no longer inserted into `.py` files;
  `from playwright.sync_api import Page, expect` is used, with `os` and `re` when needed.
- Indentation is corrected automatically when code is inserted, and the JavaScript-only
  clean-up passes no longer run on Python.

**A comment that asks for a program now gets a program**

- `// write a function that reverses a string` writes that function. It used to go through
  the test planner and come back as a browser test that typed the function's own source
  into an input box.
- Test cases are unaffected: a comment that mentions clicking, logging in, a page or a form
  still becomes a Playwright test.

**New buttons**

- A labelled **GhostCoder** menu in the editor title bar, plus a **GhostCoder** button in
  the status bar and `Ctrl+Alt+G`. Previously the buttons were icon-only and several were
  hidden behind the editor's overflow menu, or filtered out entirely on page-object files.
- **Fix Errors in This File** — reads the problems the editor reports, repairs what can be
  repaired without a model, then asks the model only about what is left.
- **Fix Indentation** — re-indents a Python file cleanly. No model, instant.
- **Fix Lint Warnings** — missing docstrings, over-long lines, blank lines around
  definitions, trailing whitespace, trailing newlines, and the invalid
  `class X(page: Page):` shape a model sometimes writes.

**Fixes**

- Chat models no longer fail with `does not support insert`. Fill-in-the-middle is sent
  only to code models, and a model that rejects it is retried immediately without it.
- Request timeout raised from 60 to 240 seconds, which a 7B model on a CPU needs.
- Rewriting a whole file no longer leaves two newlines at the end (pylint C0305).
- The status bar says why the model could not be reached instead of giving a generic error.

Nothing about JavaScript or TypeScript behaviour has changed.

## 1.3.0 to 1.11.0 (local builds, never published)

Playwright with Python and pytest.

- Ghost text in `.py` files now gets Python rules instead of the TypeScript ones: pytest
  functions, `expect()` from `playwright.sync_api`, secrets from `os.environ`, and the
  snake_case API (`get_by_role`, `get_by_label`, `get_by_test_id`).
- `test_*.py`, `*_test.py`, `conftest.py` and `pages/*.py` are recognised, so each gets the
  right rules. `conftest.py` is treated as a fixtures file.
- Python page objects are indexed: the page-object scan now includes `.py` files and
  `page_objects/` folders, and a parser reads indentation-delimited classes, `self.x =
  page.get_by_*(...)` locators and public methods.
- New export target: **Playwright (Python, pytest)**. Locators convert straight to the
  Python API rather than being flattened to CSS or XPath, so `getByRole('button', { name:
  'Sign in' })` becomes `get_by_role("button", name="Sign in")`.

JavaScript and TypeScript behaviour is unchanged.

## 1.2.0
Security testing with testwhisper 0.4.0 or newer (OWASP Top 10:2025):
- **🔒 Security cases** button above the first test case in `tests/cases/*.md`: writes security test cases for that file into `tests/security/` (wrong password 10 times, script and SQL text in fields, another user's ID in the address, negative quantities…), with your field and button names. Also in the right-click menu: **GhostCoder: Write Security Test Cases for This File**.
- **GhostCoder: Security Check of the Test Site**: read-only checks of the site in `ai.config` (security headers, cookies, CORS, public `.env` / `.git`, stack traces, mixed content, old libraries) with an HTML report. Nothing is typed, sent or attacked.

## 1.1.1
- Added a link to the website, [whisperstudio.pro](https://whisperstudio.pro/), on the Marketplace page.

## 1.1.0
Less typing while you write plain-English test cases (`tests/cases/*.md`, `*.txt`) in testwhisper projects (testwhisper 0.3.0 or newer):
- **Type a title, press Enter:** the whole test case appears as grey text. Tab keeps it.
- **Titles and steps are finished as you type**, and the next step is suggested.
- **Instant suggestions with no AI**, using the real button, field, dropdown, checkbox and page names of your app.
- **Instant, with no AI:** a title is finished as you type (`# Book a boat trip` → `with valid details`), and the empty line under a title gets the whole test case at once from the real names of your pages.
- **Buttons above each test case:** ⚡ Write steps (instant), ✨ Write with AI (shows the seconds; falls back to the instant steps if the AI does not answer), ▶ Run (only this test case), ➕ Negative & boundary cases.
- Works in projects where testwhisper was added with `--add` (ai.config in `ai-tests/`).
- Setting: **GhostCoder: Test Case Files**. **GhostCoder: Diagnose** explains why a test case file gets no suggestion.

## 1.0.2
- Extension page shows the email address for support and feedback.

## 1.0.1
- Contact line on the extension page now shows only the email address.

## 1.0.0
- Write Playwright tests from plain-English test cases (`// create test case for login`, `// TC-104: …`, Excel/CSV rows) using a local Ollama model or an OpenAI-compatible API.
- Dummy locators resolved automatically in a real browser (with your permission) and from your code; ▶ Run, 🩺 Heal, ↻ Rebuild from steps, 🧪 More scenarios.
- Page Objects, Excel data-driven tests, login once (credentials only from environment variables), API tests from curl / OpenAPI.
- Export test cases to Excel, TestRail and Xray; export tests to Cypress, Selenium Java and WebdriverIO.
- Side panel with test status, setup wizard, and a `ghostcoder` command line for CI.
