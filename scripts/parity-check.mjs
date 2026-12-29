/**
 * Differential check: compare semver-why against the semver implementation
 * bundled with npm. This script is a development tool only; semver-why itself
 * has no dependencies.
 *
 * Usage: node scripts/parity-check.mjs [--verbose]
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { explain, satisfies } from '../src/index.js';

const require = createRequire(import.meta.url);
const candidates = [
  path.join(path.dirname(process.execPath), 'node_modules/npm/node_modules/semver'),
  path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'node_modules', 'semver'),
  'semver',
];
let semver = null;
let semverPath = '';
for (const candidate of candidates) {
  try {
    semver = require(candidate);
    semverPath = candidate;
    break;
  } catch (err) {
    // try next candidate
  }
}
if (!semver) {
  console.error('parity-check: cannot locate a reference semver install.');
  console.error('Install semver as a dev dependency or run with npm bundled semver available.');
  process.exit(2);
}

const verbose = process.argv.includes('--verbose');

const VERSIONS = [
  '0.0.0', '0.0.1', '0.0.2', '0.0.3', '0.0.4', '0.1.0', '0.1.1', '0.2.0', '0.2.3', '0.3.0',
  '1.0.0', '1.2.2', '1.2.3', '1.2.4', '1.3.0', '1.9.9', '2.0.0', '2.3.4', '2.3.5', '3.0.0', '10.0.0',
  '0.0.3-beta', '0.0.3-beta.2', '0.0.4-0', '1.2.3-alpha', '1.2.3-alpha.1', '1.2.3-beta',
  '1.2.3-beta.2', '1.2.3-beta.11', '1.2.4-alpha', '1.3.0-0', '1.3.0-alpha', '2.0.0-0',
  '2.0.0-alpha', '2.0.0-beta.1', '2.3.4-beta', '2.3.4-beta.2', '2.3.5-0', '3.0.0-0',
  '1.2.3+build.1', '1.2.3-alpha+build.9',
];

const RANGES = [
  '*', '', 'x', 'X', '1', '1.x', '1.X', '1.2', '1.2.x', '1.2.*',
  '>=1.2.3', '>1.2.3', '<=1.2.3', '<1.2.3', '=1.2.3', '1.2.3', 'v1.2.3',
  '~1.2.3', '~1.2', '~1', '~0.2.3', '~0.2', '~0.0.1', '~0.0', '~1.2.3-beta.2', '~>1.2.3',
  '^1.2.3', '^0.2.3', '^0.0.3', '^0.0.0', '^1.2.x', '^1.x', '^0.x', '^0.0.x', '^0.2', '^0.0',
  '^1.2.3-beta.2', '^0.0.3-beta', '^0.2.3-beta.2',
  '1.2.3 - 2.3.4', '1.2 - 2.3.4', '1.2.3 - 2.3', '1.2.3 - 2', '* - 2.0.0', '1.2.3 - *',
  '>=1.2.3 <2.0.0', '>=1.2.3 <=2.0.0', '>1.2.3 <2.0.0',
  '1.2.3 || 2.3.4', '^1.2.3 || ^2.3.4', '<1.0.0 || >=2.0.0', '>=1.2.3 <2.0.0 || >=3.0.0',
  '1.2.3 ||', '|| 1.2.3', '||',
  '>= 1.2.3 < 2.0.0', '= 1.2.3', '> 1.2.3', '^ 1.2.3', '~ 1.2.3',
  '>1.2', '<=1.2', '<1.2', '>=1.2', '>1', '<=1', '<1', '>=1',
  '<=2.x', '>2.x', '<2.x', '>=2.x', '<=*', '<*', '>*', '>=*',
  '1.2.3-0', '1.2.3-alpha.1', '<1.2.3-beta', '<=1.2.3-beta', '>1.2.3-alpha', '>=1.2.3-alpha.1',
  '^0.0.0-beta', '0.0.0 - 0.0.0', '>=0.0.0-0 <0.0.0', '~0.0.0', '^0.0.0-0',
  '>=1.2.3-alpha <2.0.0', '>=1.2.3-alpha <1.2.4', '1.2.3-alpha - 1.2.3-beta',
];

let satTotal = 0;
let satMismatch = 0;
let rangeTotal = 0;
let rangeMismatch = 0;
const satDiffs = [];
const rangeDiffs = [];

for (const range of RANGES) {
  rangeTotal++;
  let refValid = null;
  try {
    refValid = semver.validRange(range);
  } catch (err) {
    refValid = null;
  }
  let mine = null;
  try {
    mine = explain(range).normalized;
  } catch (err) {
    mine = null;
  }
  if (refValid !== mine) {
    rangeMismatch++;
    rangeDiffs.push({ range, ref: refValid, mine });
  }
  for (const version of VERSIONS) {
    satTotal++;
    const ref = semver.satisfies(version, range);
    const got = satisfies(version, range);
    if (ref !== got) {
      satMismatch++;
      satDiffs.push({ version, range, ref, got });
    }
  }
}

let refVersion = '?';
try {
  refVersion = require(semverPath + '/package.json').version;
} catch (err) {
  refVersion = '?';
}
console.log(`reference: semver ${refVersion} (${semverPath})`);
console.log(`satisfies: ${satTotal - satMismatch}/${satTotal} agree (${satMismatch} mismatches)`);
console.log(`validRange/normalized: ${rangeTotal - rangeMismatch}/${rangeTotal} agree (${rangeMismatch} mismatches)`);

const limit = verbose ? 200 : 25;
if (rangeDiffs.length) {
  console.log('\nRange normalization differences (ours vs reference):');
  for (const d of rangeDiffs.slice(0, limit)) {
    console.log(`  ${JSON.stringify(d.range)}: ours=${JSON.stringify(d.mine)} ref=${JSON.stringify(d.ref)}`);
  }
}
if (satDiffs.length) {
  console.log('\nSatisfies differences (version, range):');
  for (const d of satDiffs.slice(0, limit)) {
    console.log(`  ${d.version} in ${JSON.stringify(d.range)}: ours=${d.got} ref=${d.ref}`);
  }
}

process.exitCode = satMismatch === 0 && rangeMismatch === 0 ? 0 : 1;
