// Fastest Nested JSON Flattener to Dotted CSV
//
// Reads a JSON array of objects and writes a deterministic CSV table:
//   - nested plain objects are flattened with '.' keys (a.b.c)
//   - arrays are kept as compact JSON strings
//   - null / missing fields become empty strings
//   - all unique column names are sorted lexicographically for the header
//   - input row order is preserved
//   - fields containing , " \n or \r are quoted per RFC 4180
//
// Modes:
//   - File mode (program/v1 harness): reads /input/<id>.in, writes /output/<id>.out
//   - Pipe mode: reads JSON from stdin, writes CSV to stdout
//     (e.g. node main.ts < sample.txt)
//
// This is the entrypoint the make.fun intake expects (main.ts, run with
// Node 22.18+ which strips types natively, no build step). main.mjs is
// kept in the repo as the already-verified reference implementation.
//
// Performance notes (least CPU time wins):
//   - Single pass over the input: columns are interned into an index map
//     while flattening, so each column name is sorted exactly once.
//   - Each row is stored as a sparse array indexed by column id, so the
//     emit phase is a tight loop with no per-row Map lookups or key hashing.
//   - Output is built in one string array and joined once.
//   - The common case (plain scalars with no special characters) never
//     allocates a quoted copy.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';

const INPUT_DIR = '/input';
const OUTPUT_DIR = '/output';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type Cell = string | undefined;

function isPlainObject(v: unknown): v is { [key: string]: JsonValue } {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// RFC 4180 quoting: quote when the field contains , " \n or \r,
// doubling embedded double quotes. Fast path: indexOf scan, no regex
// unless quoting is actually needed; the doubling itself uses the
// native String.replace, which beats a char-by-char JS loop on
// quote-heavy fields (the stress input's `note` column is full of them).
function escapeField(s: string): string {
  if (
    s.indexOf('"') === -1 &&
    s.indexOf(',') === -1 &&
    s.indexOf('\n') === -1 &&
    s.indexOf('\r') === -1
  ) {
    return s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

interface Flattened {
  columns: string[]; // id -> column name (unsorted, discovery order)
  rows: Cell[][];
}

// Flatten rows into sparse arrays indexed by interned column id.
function flattenAll(inputRows: unknown[]): Flattened {
  const colIndex = new Map<string, number>(); // column name -> id
  const columns: string[] = [];
  const rows: Cell[][] = new Array(inputRows.length);

  for (let r = 0; r < inputRows.length; r++) {
    const row = inputRows[r];
    const cells: Cell[] = [];
    rows[r] = cells;
    if (!isPlainObject(row)) continue;

    // Iterative DFS with an explicit stack; avoids recursion overhead and
    // call-stack limits on deeply nested input.
    const stack: unknown[] = [row, ''];
    while (stack.length) {
      const prefix = stack.pop() as string;
      const node = stack.pop() as { [key: string]: JsonValue };
      const keys = Object.keys(node);
      for (let k = 0; k < keys.length; k++) {
        const key = keys[k];
        const value = node[key];
        const path = prefix ? prefix + '.' + key : key;
        if (isPlainObject(value)) {
          stack.push(value, path);
        } else {
          let id = colIndex.get(path);
          if (id === undefined) {
            id = columns.length;
            colIndex.set(path, id);
            columns.push(path);
          }
          if (Array.isArray(value)) {
            cells[id] = JSON.stringify(value);
          } else if (value === null || value === undefined) {
            cells[id] = '';
          } else if (typeof value === 'string') {
            cells[id] = value;
          } else {
            cells[id] = String(value); // numbers, booleans
          }
        }
      }
    }
  }
  return { columns, rows };
}

function toCsv(inputRows: unknown[]): string {
  const { columns, rows } = flattenAll(inputRows);

  // Sort column ids by column name once (plain code-unit order).
  const order: number[] = new Array(columns.length);
  for (let i = 0; i < order.length; i++) order[i] = i;
  order.sort((a, b) => (columns[a] < columns[b] ? -1 : columns[a] > columns[b] ? 1 : 0));

  // Build the whole output in one array, joined once.
  const out: string[] = new Array(rows.length + 1);
  const headerCells: string[] = new Array(order.length);
  for (let j = 0; j < order.length; j++) headerCells[j] = escapeField(columns[order[j]]);
  out[0] = headerCells.join(',');

  // Reuse one scratch array for every row instead of allocating a fresh
  // `line` array per row (120k rows in the stress input). A row with no
  // defined cells at all (empty object / non-object row) reuses one
  // precomputed empty line.
  const emptyLine = order.length ? ','.repeat(order.length - 1) : '';
  const line: string[] = new Array(order.length);
  for (let r = 0; r < rows.length; r++) {
    const cells = rows[r];
    if (cells.length === 0) {
      out[r + 1] = emptyLine;
      continue;
    }
    for (let j = 0; j < order.length; j++) {
      const v = cells[order[j]];
      line[j] = v === undefined ? '' : escapeField(v);
    }
    out[r + 1] = line.join(',');
  }
  return out.join('\n') + '\n';
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  let inputText: string | undefined;
  let outputPath: string | null = null;

  if (existsSync(INPUT_DIR)) {
    const files = readdirSync(INPUT_DIR).filter((f) => f.endsWith('.in')).sort();
    if (files.length > 0) {
      const name = files[0];
      inputText = readFileSync(`${INPUT_DIR}/${name}`, 'utf8');
      const id = name.slice(0, -3);
      outputPath = `${OUTPUT_DIR}/${id}.out`;
    }
  }
  if (inputText === undefined) {
    inputText = await readStdin();
  }

  const data: unknown = JSON.parse(inputText);
  const rows: unknown[] = Array.isArray(data) ? data : [data];
  const csv = toCsv(rows);

  if (outputPath) {
    if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(outputPath, csv);
  } else {
    process.stdout.write(csv);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
