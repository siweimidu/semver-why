import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareVersions,
  explain,
  explainSatisfaction,
  parseRange,
  parseVersion,
  satisfies,
} from '../src/index.js';

describe('parseVersion', () => {
  it('parses a plain X.Y.Z version', () => {
    const v = parseVersion('1.2.3');
    assert.equal(v.major, 1);
    assert.equal(v.minor, 2);
    assert.equal(v.patch, 3);
    assert.deepEqual(v.prerelease, []);
    assert.equal(v.raw, '1.2.3');
  });

  it('accepts a leading v and build metadata', () => {
    const v = parseVersion('v2.0.0-beta.1+build.7');
    assert.equal(v.major, 2);
    assert.deepEqual(v.prerelease, ['beta', '1']);
    assert.deepEqual(v.build, ['build', '7']);
    assert.equal(v.raw, '2.0.0-beta.1+build.7');
  });

  it('rejects malformed versions', () => {
    for (const bad of ['', '1', '1.2', '1.2.3.4', '01.2.3', '1.02.3', '1.2.03', '1.2.3-01', 'x.y.z', 'latest']) {
      assert.throws(() => parseVersion(bad), RangeError, `expected ${JSON.stringify(bad)} to be rejected`);
    }
    assert.throws(() => parseVersion(123), TypeError);
  });
});

describe('compareVersions', () => {
  it('orders release versions numerically', () => {
    assert.equal(compareVersions('1.2.3', '1.2.4'), -1);
    assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
    assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
  });

  it('ranks a release above its prereleases', () => {
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0'), -1);
    assert.equal(compareVersions('1.0.0', '1.0.0-rc.1'), 1);
    assert.equal(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.beta'), -1);
    assert.equal(compareVersions('1.0.0-beta.2', '1.0.0-beta.11'), -1);
  });

  it('ignores build metadata', () => {
    assert.equal(compareVersions('1.2.3+build.1', '1.2.3+build.2'), 0);
  });
});

describe('explain', () => {
  it('explains caret ranges with npm zero-major rules', () => {
    assert.equal(explain('^1.2.3').text, 'Any version from 1.2.3 up to, but not including, 2.0.0');
    assert.equal(explain('^0.2.3').text, 'Any version from 0.2.3 up to, but not including, 0.3.0');
    assert.equal(explain('^0.0.3').text, 'Any version from 0.0.3 up to, but not including, 0.0.4');
  });

  it('explains tilde and legacy tilde-arrow ranges', () => {
    assert.equal(explain('~1.2.3').normalized, '>=1.2.3 <1.3.0-0');
    assert.equal(explain('~>1.2.3').normalized, '>=1.2.3 <1.3.0-0');
    assert.equal(explain('~1.2').normalized, '>=1.2.0 <1.3.0-0');
    assert.equal(explain('~1').normalized, '>=1.0.0 <2.0.0-0');
  });

  it('explains x-ranges and the any range', () => {
    assert.equal(explain('*').text, 'Any version');
    assert.equal(explain('').normalized, '*');
    assert.equal(explain('1.x').normalized, '>=1.0.0 <2.0.0-0');
    assert.equal(explain('1.2.x').normalized, '>=1.2.0 <1.3.0-0');
  });

  it('explains hyphen ranges', () => {
    assert.equal(explain('1.2.3 - 2.3.4').normalized, '>=1.2.3 <=2.3.4');
    assert.equal(explain('1.2 - 2.3').normalized, '>=1.2.0 <2.4.0-0');
    assert.equal(explain('1.2.3 - 2').normalized, '>=1.2.3 <3.0.0-0');
  });

  it('explains unions and compound clauses', () => {
    const r = explain('^1.2.3 || ^2.0.0');
    assert.equal(r.clauses.length, 2);
    assert.equal(r.normalized, '>=1.2.3 <2.0.0-0||>=2.0.0 <3.0.0-0');
    assert.match(r.text, /^Either any version from 1\.2\.3/);
    assert.equal(explain('>=1.2.3 <2.0.0').normalized, '>=1.2.3 <2.0.0');
  });

  it('shows clean versions in prose instead of the -0 upper-bound sentinel', () => {
    const r = explain('^1.2.3');
    assert.equal(r.clauses[0].comparators[1].version, '2.0.0');
    assert.equal(r.clauses[0].comparators[1].normalized, '<2.0.0-0');
  });

  it('rejects malformed ranges', () => {
    for (const bad of ['latest', '1.2.3.4', '^', '>=1.2.3 <', '1.2.3 -', '01.2.3']) {
      assert.throws(() => explain(bad), RangeError, `expected ${JSON.stringify(bad)} to be rejected`);
    }
    assert.throws(() => explain(null), TypeError);
  });
});

describe('satisfies', () => {
  it('matches release versions', () => {
    assert.equal(satisfies('1.5.0', '^1.2.3'), true);
    assert.equal(satisfies('2.0.0', '^1.2.3'), false);
    assert.equal(satisfies('1.2.3', '^1.2.3'), true);
    assert.equal(satisfies('0.2.9', '^0.2.3'), true);
    assert.equal(satisfies('0.3.0', '^0.2.3'), false);
    assert.equal(satisfies('2.5.0', '^1.2.3 || ^2.0.0'), true);
  });

  it('applies npm prerelease gating', () => {
    assert.equal(satisfies('1.2.3-beta.2', '^1.2.3-beta.2'), true);
    assert.equal(satisfies('1.2.3-beta.3', '^1.2.3-beta.2'), true);
    assert.equal(satisfies('1.2.4-beta.2', '^1.2.3-beta.2'), false);
    assert.equal(satisfies('1.2.4-alpha', '^1.2.3'), false);
    assert.equal(satisfies('1.0.0-alpha', '*'), false);
  });

  it('returns false for invalid input instead of throwing', () => {
    assert.equal(satisfies('1.5.0', 'latest'), false);
    assert.equal(satisfies('nope', '^1.2.3'), false);
  });
});

describe('explainSatisfaction', () => {
  it('explains a satisfied range with a readable summary', () => {
    const r = explainSatisfaction('^1.2.3', '1.5.0');
    assert.equal(r.satisfies, true);
    assert.equal(
      r.summary,
      '1.5.0 satisfies ^1.2.3 (any version from 1.2.3 up to, but not including, 2.0.0).',
    );
    assert.equal(r.clauses[0].checks.every((c) => c.ok), true);
  });

  it('names the failing comparator when a version is too old', () => {
    const r = explainSatisfaction('^1.2.3', '1.0.0');
    assert.equal(r.satisfies, false);
    assert.match(r.summary, /fails >=1\.2\.3/);
  });

  it('explains the prerelease gate when comparators would pass', () => {
    const r = explainSatisfaction('^1.2.3', '1.2.4-alpha');
    assert.equal(r.satisfies, false);
    assert.match(r.summary, /prerelease tag/);
    assert.equal(r.clauses[0].prerelease, 'blocked');
    assert.equal(r.clauses[0].checks.every((c) => c.ok), true);
  });

  it('allows a prerelease named by a comparator', () => {
    const r = explainSatisfaction('^1.2.3-beta.2', '1.2.3-beta.3');
    assert.equal(r.satisfies, true);
    assert.equal(r.clauses[0].prerelease, 'allowed');
  });

  it('reports the matching clause of a union', () => {
    const r = explainSatisfaction('^1.2.3 || ^2.0.0', '2.5.0');
    assert.equal(r.satisfies, true);
    assert.equal(r.clauses[0].satisfied, false);
    assert.equal(r.clauses[1].satisfied, true);
  });
});

describe('parseRange', () => {
  it('exposes structured clauses', () => {
    const r = parseRange('~1.2.3 || >=2.0.0 <3.0.0');
    assert.equal(r.clauses.length, 2);
    assert.equal(r.clauses[0].rule, 'tilde');
    assert.equal(r.clauses[1].comparators.length, 2);
  });
});
