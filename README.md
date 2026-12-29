# semver-why

Explain npm semver ranges in plain English — and explain exactly why a version does or does not satisfy a range.

`semver-why` is a zero-dependency ES module for Node.js 18+, bundlers and browsers, with a matching command-line tool. It is aimed at JavaScript and npm developers who want to answer questions like:

- What does `^1.2.3` actually allow?
- Why is `2.0.0` rejected by `^1.2.3`?
- Why does `1.2.4-alpha` fail `^1.2.3` even though `1.2.4-alpha >= 1.2.3`?
- Which branch of `^1.2.3 || ^2.0.0` matched `2.5.0`?

It is **not** a package installer or a replacement for npm's resolver. It mirrors the range semantics of [`semver`](https://github.com/npm/node-semver) and turns the result into readable prose and structured checks.

## Highlights

- Zero runtime dependencies; one self-contained ES module in `src/index.js`.
- Explains caret, tilde, tilde-arrow (`~>`), x-ranges, hyphen ranges, comparator compounds, `||` unions and wildcards.
- Explains prerelease gating, the most common source of "but it looks in range" confusion.
- `satisfies(version, range)` follows npm semantics, including prerelease gating and returning `false` for invalid input.
- CLI with human-readable and `--json` output, plus meaningful exit codes for scripts.
- Differential test harness against the `semver` implementation bundled with npm: **3690/3690** version/range decisions and **90/90** normalized ranges agree on both semver 7.8.1 and 7.8.5.

## Install

The package is not yet on the npm registry; install it directly from GitHub:

```sh
npm install github:siweimidu/semver-why
```

Or clone and run it locally:

```sh
git clone https://github.com/siweimidu/semver-why.git
cd semver-why
npm test
```

There is nothing to build. `src/index.js` is the published module and `bin/semver-why.js` is the CLI.

## Quick start

```js
import { explain, explainSatisfaction, satisfies } from 'semver-why';

explain('^1.2.3').text;
// "Any version from 1.2.3 up to, but not including, 2.0.0"

explain('^1.2.3').normalized;
// ">=1.2.3 <2.0.0-0"

satisfies('1.5.0', '^1.2.3');
// true

explainSatisfaction('^1.2.3', '2.0.0').summary;
// "2.0.0 does not satisfy ^1.2.3: fails <2.0.0 (2.0.0 is not older than 2.0.0)."

explainSatisfaction('^1.2.3', '1.2.4-alpha').summary;
// "1.2.4-alpha does not satisfy ^1.2.3: every comparator passes, but 1.2.4-alpha carries a prerelease tag and no comparator names a prerelease of 1.2.4."
```

## CLI

```sh
# Explain a range
semver-why "^1.2.3"

# Explain why a version does or does not satisfy a range
semver-why "1.5.0" "^1.2.3"
semver-why why "2.0.0" "^1.2.3"

# Machine-readable output
semver-why --json "^0.2.3"
```

Exit codes: `0` means the range was explained or the version satisfies it; `1` means the version does not satisfy the range; `2` means invalid usage or invalid semver input.

Without a global install:

```sh
node bin/semver-why.js "^1.2.3"
node bin/semver-why.js why "1.2.4-alpha" "^1.2.3"
```

## API

### `explain(range)`

Returns a structured explanation:

```js
{
  range: '^1.2.3',
  normalized: '>=1.2.3 <2.0.0-0',
  text: 'Any version from 1.2.3 up to, but not including, 2.0.0',
  valid: true,
  clauses: [
    {
      source: '^1.2.3',
      rule: 'caret',
      normalized: '>=1.2.3 <2.0.0-0',
      text: 'Any version from 1.2.3 up to, but not including, 2.0.0',
      comparators: [
        { operator: '>=', version: '1.2.3', normalized: '>=1.2.3' },
        { operator: '<', version: '2.0.0', normalized: '<2.0.0-0' },
      ],
    },
  ],
}
```

Throws `RangeError` for a malformed range and `TypeError` for a non-string.

### `explainSatisfaction(range, version)`

Tests the version and explains each clause and comparator:

```js
const result = explainSatisfaction('^1.2.3 || ^2.0.0', '2.5.0');
result.satisfies;   // true
result.summary;     // "2.5.0 satisfies ^1.2.3 || ^2.0.0 (...)"
result.clauses[0];  // { rule: 'caret', satisfied: false, checks: [...], reason: '...' }
result.clauses[1];  // { rule: 'caret', satisfied: true,  checks: [...], reason: '...' }
```

Each check has `comparator`, `normalized`, `operator`, `version`, `ok`, `relation` and `detail`. Each clause has `rule`, `text`, `normalized`, `satisfied`, `prerelease` (`null`, `'allowed'` or `'blocked'`), `checks` and `reason`.

Throws `RangeError` or `TypeError` for invalid ranges or versions.

### `satisfies(version, range)`

Boolean test with npm semantics. Argument order matches `semver.satisfies(version, range)`. Returns `false` for invalid versions or ranges instead of throwing.

### `parseRange(range)` and `parseVersion(version)`

Lower-level parsers used by the functions above. `parseRange` returns `{ raw, normalized, text, clauses }`; `parseVersion` returns `{ major, minor, patch, prerelease, build, raw }`.

### `compareVersions(a, b)`

Returns `-1`, `0` or `1`. Build metadata is ignored, as required by the SemVer specification.

## Semantics worth knowing

| Range | Plain English | Normalized |
| --- | --- | --- |
| `^1.2.3` | `>=1.2.3` and `<2.0.0` | `>=1.2.3 <2.0.0-0` |
| `^0.2.3` | `>=0.2.3` and `<0.3.0` | `>=0.2.3 <0.3.0-0` |
| `^0.0.3` | `>=0.0.3` and `<0.0.4` | `>=0.0.3 <0.0.4-0` |
| `~1.2.3` | `>=1.2.3` and `<1.3.0` | `>=1.2.3 <1.3.0-0` |
| `1.2.x` | `>=1.2.0` and `<1.3.0` | `>=1.2.0 <1.3.0-0` |
| `1.2.3 - 2.3.4` | `>=1.2.3` and `<=2.3.4` | `>=1.2.3 <=2.3.4` |
| `^1.2.3 \|\| ^2.0.0` | either caret branch | `>=1.2.3 <2.0.0-0\|\|>=2.0.0 <3.0.0-0` |

**Prereleases are gated.** A version with a prerelease tag only satisfies a clause if at least one comparator in that clause names a prerelease of the same `major.minor.patch` tuple. That is why `1.2.4-alpha` does not satisfy `^1.2.3`, while `1.2.3-beta.3` does satisfy `^1.2.3-beta.2`.

The `-0` in a normalized upper bound is node-semver's sentinel for excluding prereleases of the upper-bound version. In prose, `semver-why` shows the clean version (`2.0.0`) and keeps `-0` only in the normalized comparator.

## Verification

```sh
npm test          # 22 unit tests on Node's built-in test runner
npm run parity    # differential check against npm's bundled semver
```

Latest local run (Node 24.18.1, Windows):

| Check | Result |
| --- | --- |
| Unit tests | 22/22 pass |
| `satisfies` vs semver 7.8.1 (npm bundled in Node 24.18.1) | 3690/3690 agree |
| `validRange` vs normalized output, semver 7.8.1 | 90/90 agree |
| `satisfies` vs semver 7.8.5 (second local Node install) | 3690/3690 agree |
| `validRange` vs normalized output, semver 7.8.5 | 90/90 agree |

The parity script covers 41 versions (including prereleases and build metadata) across 90 ranges (caret, tilde, tilde-arrow, x-ranges, hyphen ranges, comparator compounds, unions, wildcards and edge cases around zero-major and prereleases).

## Scope and limitations

- Supports the standard npm range grammar, including legacy `~>` and `||` unions. Loose-mode parsing and `includePrerelease` options are not implemented.
- `explain` and `explainSatisfaction` throw for malformed input; `satisfies` returns `false`, matching `semver.satisfies`.
- The library explains ranges and membership; it does not select a version from a list or resolve a dependency graph.

## License

MIT © siweimidu
<!-- diag -->
