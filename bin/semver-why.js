#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { explain, explainSatisfaction } from '../src/index.js';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
);

const HELP = `semver-why ${pkg.version} - explain npm semver ranges in plain English

Usage
  semver-why <range>                  Explain what a range means
  semver-why <version> <range>        Explain why a version does or does not satisfy a range
  semver-why explain <range>          Same as the first form
  semver-why why <version> <range>    Same as the second form

Options
  --json          Print the result as JSON
  -h, --help      Show this help
  -v, --version   Show the version number

Examples
  semver-why "^1.2.3"
  semver-why "1.5.0" "^1.2.3"
  semver-why why "2.0.0" "^1.2.3"
  semver-why --json "^1.2.3"

Exit codes
  0  range explained, or version satisfies the range
  1  version does not satisfy the range
  2  invalid usage or invalid semver input
`;

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = { json: false, help: false, version: false };
  const positional = [];
  for (const arg of argv) {
    if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '-v' || arg === '--version') opts.version = true;
    else if (arg.startsWith('--') || /^-[A-Za-z]/.test(arg)) {
      throw new UsageError(`Unknown option: ${arg}`);
    } else positional.push(arg);
  }
  return { opts, positional };
}

function printExplain(result) {
  const label = result.range === '' ? '(empty string)' : result.range;
  console.log(label);
  console.log(`  Means:      ${result.text}`);
  console.log(`  Normalized: ${result.normalized}`);
  if (result.clauses.length === 1) {
    const clause = result.clauses[0];
    console.log(`  Rule:       ${clause.rule}`);
    for (const c of clause.comparators) console.log(`    ${c.operator.padEnd(2)} ${c.version}`);
  } else {
    result.clauses.forEach((clause, i) => {
      console.log(`  Clause ${i + 1} (${clause.rule}, from "${clause.source}"): ${clause.text}`);
      console.log(`    Normalized: ${clause.normalized}`);
    });
  }
}

function printWhy(result) {
  console.log(result.summary);
  result.clauses.forEach((clause, i) => {
    const label = result.clauses.length > 1 ? `Clause ${i + 1}` : 'Clause';
    console.log('');
    console.log(`${label} (${clause.rule}): ${clause.text}`);
    console.log(`  Normalized: ${clause.normalized}`);
    console.log(`  Result: ${clause.satisfied ? 'satisfied' : 'not satisfied'} - ${clause.reason}`);
    for (const check of clause.checks) {
      console.log(`    [${check.ok ? 'ok' : 'x'}] ${check.comparator} - ${check.detail}`);
    }
  });
}

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof UsageError) {
      console.error(`semver-why: ${err.message}`);
      console.error('Run "semver-why --help" for usage.');
      return 2;
    }
    throw err;
  }
  const { opts, positional } = parsed;
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  if (opts.version) {
    console.log(pkg.version);
    return 0;
  }
  if (positional.length === 0) {
    console.error(HELP);
    return 2;
  }
  const args = [...positional];
  let command = null;
  if (args[0] === 'explain' || args[0] === 'why') command = args.shift();

  if (command === 'explain' || (command === null && args.length === 1)) {
    if (args.length !== 1) {
      console.error('semver-why: explain needs exactly one range argument');
      return 2;
    }
    const result = explain(args[0]);
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else printExplain(result);
    return 0;
  }

  if (command === 'why' || args.length === 2) {
    if (args.length !== 2) {
      console.error('semver-why: why needs a version and a range, e.g. semver-why 1.5.0 "^1.2.3"');
      return 2;
    }
    const [version, range] = args;
    const result = explainSatisfaction(range, version);
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else printWhy(result);
    return result.satisfies ? 0 : 1;
  }

  console.error(`semver-why: unexpected arguments: ${args.join(' ')}`);
  console.error('Run "semver-why --help" for usage.');
  return 2;
}

try {
  process.exitCode = main();
} catch (err) {
  if (err instanceof RangeError || err instanceof TypeError) {
    console.error(`semver-why: ${err.message}`);
    process.exitCode = 2;
  } else {
    throw err;
  }
}
