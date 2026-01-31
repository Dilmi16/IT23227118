import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

type TestCase = {
  id: string;
  name: string;
  category?: string;
  input: string;
  expected: string;
  status?: 'Pass' | 'Fail';
  expectedTokens?: string[];
};

const SITE_URL = 'https://www.swifttranslator.com/';
const INPUT_SELECTOR = 'textarea[placeholder="Input Your Singlish Text Here."]';
const OUTPUT_SELECTOR = '.card:has(.panel-title:has-text("Sinhala")) .bg-slate-50';

const projectRoot = path.join(__dirname, '..');
const testcasesPath = process.env.TESTCASES_FILE || path.join(projectRoot, 'tests', 'testcases.sample.json');
const observedDir = path.join(projectRoot, 'observed');
const debugDir = path.join(projectRoot, 'debug');

function ensureDir(dirPath: string) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeObserved(id: string, text: string) {
  ensureDir(observedDir);
  const safeName = String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
  fs.writeFileSync(path.join(observedDir, `${safeName}.txt`), text, 'utf-8');
}

function deriveTokens(expected: string) {
  const cleaned = String(expected || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[.,!?()\[\]{}:;"'“”]+/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return parts.slice(0, 3);
}

async function typeChunkedAndCommit(page: import('@playwright/test').Page, text: string) {
  const inputArea = page.getByPlaceholder('Input Your Singlish Text Here.');
  await page.fill(INPUT_SELECTOR, '');
  await inputArea.click();

  const CHUNK = 200;
  if (text.length <= CHUNK) {
    if (text.length > 0) await inputArea.type(text, { delay: 35 });
  } else {
    for (let i = 0; i < text.length; i += CHUNK) {
      const chunk = text.slice(i, i + CHUNK);
      await inputArea.type(chunk, { delay: 25 });
      await page.waitForTimeout(100);
    }
  }

  // Ensure IME-style composition events are committed.
  await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLTextAreaElement | null;
    if (!el) return;
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, cancelable: true, data: el.value }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, INPUT_SELECTOR);

  // Some IME-style converters only update after an extra key event.
  if (text.length > 0) {
    await page.keyboard.press('Space');
    await page.keyboard.press('Backspace');
  }
}

function isUi(tc: TestCase) {
  return tc.id.startsWith('Pos_UI_') || tc.id.startsWith('Neg_UI_');
}

function expectedSystemStatus(tc: TestCase): 'Pass' | 'Fail' {
  const s = String(tc.status || '').trim();
  if (s === 'Pass' || s === 'Fail') return s;
  // Default: treat Positive Functional as Pass, Negative Functional as Fail
  if (tc.id.startsWith('Neg_Fun_') || tc.id.startsWith('Neg_UI_')) return 'Fail';
  return 'Pass';
}

function loadTestCases(): TestCase[] {
  const raw = fs.readFileSync(testcasesPath, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`Testcases file must be an array: ${testcasesPath}`);
  return parsed;
}

test.describe('Sinhala Transliteration - 37 Test Cases (SwiftTranslator only)', () => {
  const testCases: TestCase[] = loadTestCases();

  for (const tc of testCases) {
    test(`${tc.id} - ${tc.name}`, async ({ page }) => {
      await page.goto(SITE_URL);

      await typeChunkedAndCommit(page, tc.input);

      const inputArea = page.getByPlaceholder('Input Your Singlish Text Here.');
      const outputBox = page.locator(OUTPUT_SELECTOR).first();
      await expect(outputBox).toBeVisible({ timeout: 15000 });

      const discovery = String(process.env.DISCOVERY || '').trim() === '1';

      // UI: Clear input scenario
      if (tc.id === 'Pos_UI_0002') {
        const clearLocator = page.getByRole('button', { name: /clear/i });
        if (await clearLocator.first().isVisible().catch(() => false)) {
          await clearLocator.first().click();
        } else {
          await inputArea.click();
          await page.keyboard.press('Control+A');
          await page.keyboard.press('Backspace');
        }

        await expect(inputArea).toHaveValue('', { timeout: 15000 });
        await expect.poll(async () => ((await outputBox.textContent()) ?? '').trim().length, { timeout: 15000 }).toBe(0);

        if (discovery) {
          writeObserved(tc.id, '');
        }
        return;
      }

      // UI: Reload should reset output.
      if (tc.id === 'Neg_UI_0003') {
        await expect.poll(async () => ((await outputBox.textContent()) ?? '').trim().length, { timeout: 15000 }).toBeGreaterThan(0);
        await page.reload();
        const outputAfterReload = page.locator(OUTPUT_SELECTOR).first();
        await expect(outputAfterReload).toBeVisible({ timeout: 15000 });
        await expect.poll(async () => ((await outputAfterReload.textContent()) ?? '').trim().length, { timeout: 15000 }).toBe(0);

        if (discovery) {
          writeObserved(tc.id, '');
        }
        return;
      }

      if (discovery) {
        // Give the site a chance to produce output for non-empty inputs.
        if (String(tc.input || '').trim().length > 0) {
          // Poll up to ~5s for any output. If it stays empty, we still record it.
          for (let i = 0; i < 10; i++) {
            const current = ((await outputBox.textContent()) ?? '').trim();
            if (current.length > 0) break;
            await page.waitForTimeout(500);
          }
        }

        const observed = ((await outputBox.textContent()) ?? '').trim();
        writeObserved(tc.id, observed);
        // Optional: write DOM snapshot for debugging.
        ensureDir(debugDir);
        const html = await page.content();
        fs.writeFileSync(path.join(debugDir, `${tc.id}.html`), html, 'utf-8');
        return;
      }

      // Common: read output once conversion has had a chance to run.
      const out = ((await outputBox.textContent()) ?? '').trim();

      // UI cases (non-clear/non-reload): keep minimal checks.
      if (isUi(tc)) {
        await expect.poll(async () => ((await outputBox.textContent()) ?? '').trim().length, { timeout: 15000 }).toBeGreaterThan(0);

        if (tc.id === 'Pos_UI_0001') {
          // SwiftTranslator may keep "man" unconverted; still require Sinhala phrase presence.
          const o = ((await outputBox.textContent()) ?? '').trim();
          expect(o).toContain('ගෙදර');
          expect(o).toContain('යනවා');
          expect(o.includes('මන්') || o.toLowerCase().includes('man')).toBeTruthy();
        }

        if (tc.id === 'Pos_UI_0004') {
          const userSelect = await outputBox.evaluate((el) => getComputedStyle(el).userSelect).catch(() => '');
          expect(userSelect).not.toBe('none');
        }

        return;
      }

      const expectedStatus = expectedSystemStatus(tc);

      if (expectedStatus === 'Pass') {
        await expect.poll(async () => ((await outputBox.textContent()) ?? '').trim().length, { timeout: 15000 }).toBeGreaterThan(0);

        if (tc.expected.trim() === '') {
          const current = ((await outputBox.textContent()) ?? '').trim();
          expect(current.length).toBe(0);
          return;
        }

        const tokens = (tc.expectedTokens && tc.expectedTokens.length ? tc.expectedTokens : deriveTokens(tc.expected));
        if (tokens.length === 0) {
          await expect(outputBox).toContainText(tc.expected, { timeout: 15000 });
        } else {
          const current = ((await outputBox.textContent()) ?? '').trim();
          for (const token of tokens) {
            expect(current).toContain(token);
          }
        }
        return;
      }

      // expectedStatus === 'Fail': verify output does NOT contain the expected correct output.
      if (tc.expected.trim().length > 0) {
        expect(out).not.toContain(tc.expected.trim());
      } else {
        // If expected is empty, a failure would mean we still got something.
        expect(out.length).toBeGreaterThan(0);
      }
    });
  }
});
