import { readFileSync } from 'fs';
import path from 'path';

// tests/test-cases.csv is the test plan (also imported into Jira). Every spec tags its tests
// from it via tc('TC-06'), so priority, area and Jira key live in one place.

export const CASES_CSV = path.join(__dirname, '..', 'test-cases.csv');

// The CSV was imported into the Jira project KAN after three existing items, so TC-n is KAN-(n+3).
const JIRA_PROJECT = 'KAN';
const JIRA_KEY_OFFSET = 3;

export type TestCase = { id: string; summary: string; priority: string; area: string };

// Minimal RFC 4180 parser: quoted fields may contain commas, doubled quotes and newlines.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function loadCases(): Map<string, TestCase> {
  const [header, ...rows] = parseCsv(readFileSync(CASES_CSV, 'utf8'));
  const col = (name: string) => header.indexOf(name);
  const labelCols = header.map((h, i) => (h === 'Labels' ? i : -1)).filter((i) => i >= 0);
  const cases = new Map<string, TestCase>();
  for (const r of rows) {
    if (!r[col('Summary')]) continue;
    const m = /^(TC-\d+)\s+(.*)$/.exec(r[col('Summary')]);
    if (!m) throw new Error('Test case without a TC id: ' + r[col('Summary')]);
    const area = labelCols.map((i) => r[i]).find((l) => l && l !== 'cinemap-test') || 'misc';
    cases.set(m[1], { id: m[1], summary: m[2], priority: r[col('Priority')], area });
  }
  return cases;
}

export const CASES = loadCases();

export function jiraKey(id: string) {
  return `${JIRA_PROJECT}-${Number(id.slice(3)) + JIRA_KEY_OFFSET}`;
}

// Test details for a case: tags (@area, @high) for filtering with --grep, and annotations that
// show the test case and Jira key in the HTML report and UI mode.
export function tc(id: string) {
  const c = CASES.get(id);
  if (!c) throw new Error(`${id} is not in tests/test-cases.csv`);
  return {
    tag: [`@${c.area}`, `@${c.priority.toLowerCase()}`],
    annotation: [
      { type: 'Test case', description: `${id} ${c.summary}` },
      { type: 'Jira', description: jiraKey(id) },
    ],
  };
}
