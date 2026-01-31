# IT23349292 – IT3040 Assignment 1 (Option 1)

Automated Playwright tests to assess Singlish → Sinhala transliteration accuracy and UI behavior for:
- https://www.swifttranslator.com/

## Prerequisites
- Node.js 18+ recommended

## Install
```bash
npm install
npx playwright install
```

## Run tests
Strict mode (normal run):
```bash
npx playwright test
```

Discovery mode (captures current site outputs into `observed/*.txt`):
```bash
# PowerShell
$env:DISCOVERY = "1"
npx playwright test
```

Open the HTML report:
```bash
npx playwright show-report
```

## Test data
- Test cases: `tests/testcases.sample.json`
- Observed outputs (generated): `observed/*.txt`

## Excel generation (Appendix 2 format)
Generate Excel:
```bash
npm run excel
```

Notes:
- The generator calculates **Input length type** automatically (S/M/L).
- If `observed/*.txt` exists, it auto-fills **Actual output** and computes **Status** for non-UI cases.
- Fill/verify **Accuracy justification** and **What is covered by the test** columns to match Appendix 2 rules.
