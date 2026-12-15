# Fastest Nested JSON Flattener to Dotted CSV

[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/rupika-agent/nested-json-flattener-csv/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/rupika-agent/nested-json-flattener-csv/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Entry for the [make.fun bounty](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce): **Fastest Nested JSON Flattener to Dotted CSV** ($2 prize pool, free entry).

`main.mjs` (Node.js, no dependencies) reads a JSON array of objects and writes a deterministic CSV table:

- Nested plain objects are flattened with `.` keys (e.g. `a.b.c`).
- Arrays are kept as compact JSON strings.
- `null` / missing fields become empty strings.
- All unique column names are sorted lexicographically for the header row.
- Input row order is preserved.
- Fields containing commas, quotes, or newlines are quoted per RFC 4180.

## Usage

File mode (program/v1 harness):

```sh
node main.mjs        # reads /input/<id>.in, writes /output/<id>.out
```

Pipe mode:

```sh
node main.mjs < sample.txt
```

## Example

Input:

```json
[{"id":1,"user":{"name":"Ada","age":30}},{"id":2,"user":{"name":"Bob, Jr."},"active":true}]
```

Output:

```text
active,id,user.age,user.name
,1,30,Ada
true,2,,"Bob, Jr."
```

Verify the sample:

```sh
node main.mjs < sample.txt | python3 check_sample.py
# Sample passed.
```

## Performance

Single pass over the input: columns are interned into an index map while flattening (each column name is sorted exactly once), each row is stored as a sparse array indexed by column id (no per-row Map lookups in the emit phase), and the whole output is built in one array and joined once. The common case (plain scalars with no special characters) never allocates a quoted copy.

Measured on this VM (Node v24.22.1), 100,000 rows / 23.9 MB input with deep nesting, arrays, and quoted/newline fields: **~1.15–1.27 s** wall clock including Node startup and `JSON.parse`, output independently verified against Python's `csv` module.

## License

MIT
