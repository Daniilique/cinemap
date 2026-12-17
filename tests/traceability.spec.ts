import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { test, expect } from '@playwright/test';
import { CASES } from './support/cases';

// Keeps the suite and the test plan (tests/test-cases.csv, imported into Jira) in step:
// every case has an automated test, and every test points at a real case.
test('Every test case in test-cases.csv has an automated test', { tag: '@meta' }, () => {
  const specs = readdirSync(__dirname).filter((f) => f.endsWith('.spec.ts') && f !== path.basename(__filename));
  const titled = new Map<string, string[]>();
  for (const file of specs) {
    const src = readFileSync(path.join(__dirname, file), 'utf8');
    for (const m of src.matchAll(/test\(\s*'(TC-\d+) [^']*',\s*tc\('(TC-\d+)'\)/g)) {
      expect(m[2], `${file}: title and tc() disagree for ${m[1]}`).toBe(m[1]);
      titled.set(m[1], [...(titled.get(m[1]) || []), file]);
    }
  }

  const missing = [...CASES.keys()].filter((id) => !titled.has(id));
  const unknown = [...titled.keys()].filter((id) => !CASES.has(id));
  expect(missing, 'test cases without a test').toEqual([]);
  expect(unknown, 'tests for cases that are not in the CSV').toEqual([]);
  expect(CASES.size).toBe(60);
});
