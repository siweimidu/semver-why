/**
 * semver-why — explain npm semver ranges in plain English, and explain why a
 * version does or does not satisfy a range.
 *
 * Zero runtime dependencies. Works in Node.js (>= 18), bundlers and browsers.
 * MIT License.
 */

const VERSION_RE =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const TOKEN_RE =
  /^(<=|>=|~>|<|>|=|~|\^)?v?(\d+|x|X|\*)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const PARTIAL_RE =
  /^v?(\d+|x|X|\*)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const NUMERIC_RE = /^(0|[1-9]\d*)$/;

function isX(value) {
  return value === undefined || value === null || value === '' || value === 'x' || value === 'X' || value === '*';
}

function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function joinWithAnd(items) {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Parse a single semver version such as "1.2.3", "v1.2.3-beta.1" or
 * "1.2.3+build.7". Throws RangeError when the string is not valid semver.
 */
export function parseVersion(input) {
  if (typeof input !== 'string') {
    throw new TypeError(`Version must be a string, got ${typeof input}`);
  }
  const raw = input.trim();
  const m = VERSION_RE.exec(raw);
  if (!m) throw new RangeError(`Invalid version: "${input}"`);
  const majorStr = m[1];
  const minorStr = m[2];
  const patchStr = m[3];
  const preStr = m[4];
  const buildStr = m[5];
  if (!NUMERIC_RE.test(majorStr) || !NUMERIC_RE.test(minorStr) || !NUMERIC_RE.test(patchStr)) {
    throw new RangeError(`Invalid version: "${input}" (leading zeros are not allowed)`);
  }
  const prerelease = preStr ? preStr.split('.') : [];
  for (const id of prerelease) {
    if (/^\d+$/.test(id) && !NUMERIC_RE.test(id)) {
      throw new RangeError(`Invalid version: "${input}" (leading zeros are not allowed in prerelease identifiers)`);
    }
  }
  return {
    major: Number(majorStr),
    minor: Number(minorStr),
    patch: Number(patchStr),
    prerelease,
    build: buildStr ? buildStr.split('.') : [],
    raw: raw.startsWith('v') ? raw.slice(1) : raw,
  };
}

function makeVersion(major, minor, patch, prerelease = []) {
  const version = { major, minor, patch, prerelease, build: [] };
  version.raw = `${major}.${minor}.${patch}${prerelease.length ? '-' + prerelease.join('.') : ''}`;
  return version;
}

function compareIdentifiers(a, b) {
  const an = /^\d+$/.test(a);
  const bn = /^\d+$/.test(b);
  if (an && bn) {
    const x = Number(a);
    const y = Number(b);
    return x === y ? 0 : x < y ? -1 : 1;
  }
  if (an) return -1;
  if (bn) return 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

function comparePrerelease(a, b) {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (i >= a.length) return -1;
    if (i >= b.length) return 1;
    const c = compareIdentifiers(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

/**
 * Compare two versions (strings or objects from parseVersion). Returns -1, 0
 * or 1. Build metadata is ignored, as required by the semver specification.
 */
export function compareVersions(a, b) {
  const va = typeof a === 'string' ? parseVersion(a) : a;
  const vb = typeof b === 'string' ? parseVersion(b) : b;
  for (const key of ['major', 'minor', 'patch']) {
    if (va[key] !== vb[key]) return va[key] < vb[key] ? -1 : 1;
  }
  return comparePrerelease(va.prerelease, vb.prerelease);
}

function makeComparator(op, major, minor, patch, prerelease = []) {
  const version = makeVersion(major, minor, patch, prerelease);
  const full = `${op}${version.raw}`;
  let display = version.raw;
  // Internal <X.Y.Z-0 upper bounds exclude every prerelease of X.Y.Z. In
  // prose we show the clean release version instead of the -0 sentinel.
  if ((op === '<' || op === '<=') && prerelease.length === 1 && prerelease[0] === '0') {
    display = `${major}.${minor}.${patch}`;
  }
  return { op, version, full, display };
}

function upperBound(major, minor, patch) {
  return makeComparator('<', major, minor, patch, ['0']);
}

function toNumber(text, token) {
  if (!NUMERIC_RE.test(text)) {
    throw new RangeError(`Invalid comparator: "${token}" (leading zeros are not allowed)`);
  }
  return Number(text);
}

function checkPrerelease(preStr, token) {
  if (!preStr) return [];
  const ids = preStr.split('.');
  for (const id of ids) {
    if (/^\d+$/.test(id) && !NUMERIC_RE.test(id)) {
      throw new RangeError(`Invalid comparator: "${token}" (leading zeros are not allowed in prerelease identifiers)`);
    }
  }
  return ids;
}

function expandToken(token) {
  const m = TOKEN_RE.exec(token);
  if (!m) throw new RangeError(`Invalid comparator: "${token}"`);
  const rawOp = m[1] || '';
  const op = rawOp === '~>' ? '~' : rawOp;
  const majorStr = m[2];
  const minorStr = m[3];
  const patchStr = m[4];
  const preStr = m[5];
  const majorWild = isX(majorStr);
  const minorWild = majorWild || isX(minorStr);
  const patchWild = minorWild || isX(patchStr);
  const prerelease = checkPrerelease(preStr, token);

  if (majorWild) {
    if (op === '>' || op === '<') {
      return { rule: 'comparator', comparators: [upperBound(0, 0, 0)] };
    }
    return { rule: 'any', comparators: [] };
  }

  const M = toNumber(majorStr, token);
  const mi = minorWild ? null : toNumber(minorStr, token);
  const p = patchWild ? null : toNumber(patchStr, token);

  if (prerelease.length && patchWild) {
    throw new RangeError(`Invalid comparator: "${token}" (a prerelease tag requires a full X.Y.Z version)`);
  }

  if (op === '^') {
    if (minorWild) {
      return { rule: 'caret', comparators: [makeComparator('>=', M, 0, 0), upperBound(M + 1, 0, 0)] };
    }
    if (patchWild) {
      const comparators = [makeComparator('>=', M, mi, 0)];
      comparators.push(M === 0 ? upperBound(0, mi + 1, 0) : upperBound(M + 1, 0, 0));
      return { rule: 'caret', comparators };
    }
    const comparators = [makeComparator('>=', M, mi, p, prerelease)];
    if (M === 0 && mi === 0) comparators.push(upperBound(0, 0, p + 1));
    else if (M === 0) comparators.push(upperBound(0, mi + 1, 0));
    else comparators.push(upperBound(M + 1, 0, 0));
    return { rule: 'caret', comparators };
  }

  if (op === '~') {
    if (minorWild) {
      return { rule: 'tilde', comparators: [makeComparator('>=', M, 0, 0), upperBound(M + 1, 0, 0)] };
    }
    if (patchWild) {
      return { rule: 'tilde', comparators: [makeComparator('>=', M, mi, 0), upperBound(M, mi + 1, 0)] };
    }
    return {
      rule: 'tilde',
      comparators: [makeComparator('>=', M, mi, p, prerelease), upperBound(M, mi + 1, 0)],
    };
  }

  if (patchWild) {
    // Bare partial versions and explicit x-ranges, e.g. 1, 1.2, 1.2.x, >=1.2.x
    let comparators;
    if (minorWild) {
      switch (op) {
        case '':
        case '=':
          comparators = [makeComparator('>=', M, 0, 0), upperBound(M + 1, 0, 0)];
          break;
        case '>':
          comparators = [makeComparator('>=', M + 1, 0, 0)];
          break;
        case '>=':
          comparators = [makeComparator('>=', M, 0, 0)];
          break;
        case '<':
          comparators = [upperBound(M, 0, 0)];
          break;
        case '<=':
          comparators = [upperBound(M + 1, 0, 0)];
          break;
        default:
          throw new RangeError(`Invalid comparator: "${token}"`);
      }
    } else {
      switch (op) {
        case '':
        case '=':
          comparators = [makeComparator('>=', M, mi, 0), upperBound(M, mi + 1, 0)];
          break;
        case '>':
          comparators = [makeComparator('>=', M, mi + 1, 0)];
          break;
        case '>=':
          comparators = [makeComparator('>=', M, mi, 0)];
          break;
        case '<':
          comparators = [upperBound(M, mi, 0)];
          break;
        case '<=':
          comparators = [upperBound(M, mi + 1, 0)];
          break;
        default:
          throw new RangeError(`Invalid comparator: "${token}"`);
      }
    }
    return { rule: 'x-range', comparators };
  }

  if (op === '' || op === '=') {
    return { rule: 'exact', comparators: [makeComparator('', M, mi, p, prerelease)] };
  }
  if (op === '>' || op === '>=' || op === '<' || op === '<=') {
    return { rule: 'comparator', comparators: [makeComparator(op, M, mi, p, prerelease)] };
  }
  throw new RangeError(`Invalid comparator: "${token}"`);
}

function expandHyphen(fromStr, toStr, source) {
  const f = PARTIAL_RE.exec(fromStr);
  const t = PARTIAL_RE.exec(toStr);
  if (!f || !t) throw new RangeError(`Invalid hyphen range: "${source}"`);
  const fParts = [f[1], f[2], f[3]];
  const tParts = [t[1], t[2], t[3]];
  const fpre = checkPrerelease(f[4], fromStr);
  const tpre = checkPrerelease(t[4], toStr);
  if (fpre.length && (isX(fParts[1]) || isX(fParts[2]))) {
    throw new RangeError(`Invalid hyphen range: "${source}" (a prerelease tag requires a full X.Y.Z version)`);
  }
  if (tpre.length && (isX(tParts[1]) || isX(tParts[2]))) {
    throw new RangeError(`Invalid hyphen range: "${source}" (a prerelease tag requires a full X.Y.Z version)`);
  }
  const comparators = [];
  if (!isX(fParts[0])) {
    const fM = toNumber(fParts[0], fromStr);
    if (isX(fParts[1])) comparators.push(makeComparator('>=', fM, 0, 0));
    else if (isX(fParts[2])) comparators.push(makeComparator('>=', fM, toNumber(fParts[1], fromStr), 0));
    else {
      comparators.push(
        makeComparator('>=', fM, toNumber(fParts[1], fromStr), toNumber(fParts[2], fromStr), fpre),
      );
    }
  }
  if (!isX(tParts[0])) {
    const tM = toNumber(tParts[0], toStr);
    if (isX(tParts[1])) comparators.push(upperBound(tM + 1, 0, 0));
    else if (isX(tParts[2])) comparators.push(upperBound(tM, toNumber(tParts[1], toStr) + 1, 0));
    else {
      const tMinor = toNumber(tParts[1], toStr);
      const tPatch = toNumber(tParts[2], toStr);
      if (tpre.length) comparators.push(makeComparator('<=', tM, tMinor, tPatch, tpre));
      else comparators.push(makeComparator('<=', tM, tMinor, tPatch));
    }
  }
  return { rule: 'hyphen', comparators, source };
}

function describeComparators(comparators) {
  if (comparators.length === 0) return 'Any version';
  if (comparators.length === 1) {
    const c = comparators[0];
    switch (c.op) {
      case '':
      case '=':
        return `Exactly ${c.display}`;
      case '>=':
        return `Any version at least ${c.display}`;
      case '>':
        return `Any version newer than ${c.display}`;
      case '<=':
        return `Any version at most ${c.display}`;
      case '<':
        return `Any version older than ${c.display}`;
      default:
        return `Must satisfy ${c.full}`;
    }
  }
  if (comparators.length === 2) {
    const lowers = comparators.filter((c) => c.op === '>=' || c.op === '>');
    const uppers = comparators.filter((c) => c.op === '<' || c.op === '<=');
    if (lowers.length === 1 && uppers.length === 1) {
      const lo = lowers[0];
      const hi = uppers[0];
      if (lo.op === '>=' && hi.op === '<') {
        return `Any version from ${lo.display} up to, but not including, ${hi.display}`;
      }
      if (lo.op === '>=' && hi.op === '<=') {
        return `Any version from ${lo.display} through ${hi.display} (inclusive)`;
      }
      if (lo.op === '>' && hi.op === '<') {
        return `Any version newer than ${lo.display} and older than ${hi.display}`;
      }
      if (lo.op === '>' && hi.op === '<=') {
        return `Any version newer than ${lo.display} and at most ${hi.display}`;
      }
    }
  }
  const phrases = comparators.map((c) => {
    switch (c.op) {
      case '':
      case '=':
        return `exactly ${c.display}`;
      case '>=':
        return `at least ${c.display}`;
      case '>':
        return `newer than ${c.display}`;
      case '<=':
        return `at most ${c.display}`;
      case '<':
        return `older than ${c.display}`;
      default:
        return c.full;
    }
  });
  return `Must be ${joinWithAnd(phrases)}`;
}

function parseClause(part) {
  if (part === '') {
    return { source: '*', rule: 'any', comparators: [], normalized: '*', text: 'Any version' };
  }
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(part);
  let result;
  if (hyphen) {
    result = expandHyphen(hyphen[1], hyphen[2], part);
  } else {
    const cleaned = part.replace(/(<=|>=|~>|<|>|=|~|\^)\s+/g, '$1');
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    const comparators = [];
    let rule = null;
    for (const token of tokens) {
      const expanded = expandToken(token);
      comparators.push(...expanded.comparators);
      if (rule === null) rule = expanded.rule;
      else if (rule !== expanded.rule) rule = 'compound';
    }
    result = { rule: rule || 'any', comparators, source: part };
  }
  // node-semver treats >=0.0.0 as equivalent to no lower bound and drops it
  // from the normalized form; mirror that so normalized output matches
  // validRange() exactly.
  const comparators = result.comparators.filter((c) => c.full !== '>=0.0.0');
  const normalized = comparators.length === 0 ? '*' : comparators.map((c) => c.full).join(' ');
  const text = describeComparators(comparators);
  return {
    source: result.source,
    rule: comparators.length === 0 ? 'any' : result.rule,
    comparators,
    normalized,
    text,
  };
}

/**
 * Parse an npm-style range into its clauses and normalized comparators.
 * A range is a union (||) of clauses; each clause is an intersection (space)
 * of comparators. Throws RangeError for malformed ranges.
 */
export function parseRange(range) {
  if (typeof range !== 'string') {
    throw new TypeError(`Range must be a string, got ${typeof range}`);
  }
  const trimmed = range.trim();
  const parts = trimmed === '' ? ['*'] : trimmed.split('||');
  const clauses = parts.map((part) => parseClause(part.trim()));
  const normalized = clauses.some((clause) => clause.comparators.length === 0)
    ? '*'
    : clauses.map((clause) => clause.normalized).join('||');
  let text;
  if (clauses.some((clause) => clause.comparators.length === 0)) {
    text = 'Any version';
  } else if (clauses.length === 1) {
    text = clauses[0].text;
  } else {
    text = `Either ${clauses.map((clause) => lowerFirst(clause.text)).join(', or ')}`;
  }
  return { raw: trimmed, normalized, text, clauses };
}

function testComparator(v, c) {
  const cmp = compareVersions(v, c.version);
  switch (c.op) {
    case '':
    case '=':
      return cmp === 0;
    case '>':
      return cmp > 0;
    case '>=':
      return cmp >= 0;
    case '<':
      return cmp < 0;
    case '<=':
      return cmp <= 0;
    default:
      return false;
  }
}

function prereleaseAllowed(v, clause) {
  return clause.comparators.some((c) => {
    const cv = c.version;
    return (
      cv.prerelease.length > 0 &&
      cv.major === v.major &&
      cv.minor === v.minor &&
      cv.patch === v.patch
    );
  });
}

function testClause(v, clause) {
  for (const c of clause.comparators) {
    if (!testComparator(v, c)) return false;
  }
  if (v.prerelease.length > 0) return prereleaseAllowed(v, clause);
  return true;
}

/**
 * Test whether a version satisfies a range, following npm semver rules
 * (including prerelease gating). Argument order matches node-semver:
 * satisfies(version, range).
 */
export function satisfies(version, range) {
  try {
    const v = typeof version === 'string' ? parseVersion(version) : version;
    const parsed = typeof range === 'string' ? parseRange(range) : range;
    return parsed.clauses.some((clause) => testClause(v, clause));
  } catch (err) {
    if (err instanceof RangeError || err instanceof TypeError) return false;
    throw err;
  }
}

/**
 * Explain a range in plain English.
 *
 * @param {string} range
 */
export function explain(range) {
  const parsed = parseRange(range);
  return {
    range: parsed.raw,
    normalized: parsed.normalized,
    text: parsed.text,
    valid: true,
    clauses: parsed.clauses.map((clause) => ({
      source: clause.source,
      rule: clause.rule,
      normalized: clause.normalized,
      text: clause.text,
      comparators: clause.comparators.map((c) => ({
        operator: c.op === '' ? '=' : c.op,
        version: c.display,
        normalized: c.full,
      })),
    })),
  };
}

/**
 * Explain both the range and why a specific version does or does not satisfy
 * it. The result contains a one-line summary plus per-clause checks.
 */
export function explainSatisfaction(range, version) {
  const parsed = parseRange(range);
  const v = typeof version === 'string' ? parseVersion(version) : version;
  const rangeLabel = parsed.raw === '' ? '*' : parsed.raw;
  let firstFail = null;

  const clauses = parsed.clauses.map((clause, index) => {
    const checks = clause.comparators.map((c) => {
      const ok = testComparator(v, c);
      const op = c.op === '' ? '=' : c.op;
      let relation = 'satisfied';
      if (!ok) {
        if (op === '>=') relation = `${v.raw} is below ${c.display}`;
        else if (op === '>') relation = `${v.raw} is not newer than ${c.display}`;
        else if (op === '<=') relation = `${v.raw} is above ${c.display}`;
        else if (op === '<') relation = `${v.raw} is not older than ${c.display}`;
        else relation = `${v.raw} is not equal to ${c.display}`;
      }
      return {
        comparator: `${op}${c.display}`,
        normalized: c.full,
        operator: op,
        version: c.display,
        ok,
        relation,
        detail: `${v.raw} ${op} ${c.display}: ${ok}`,
      };
    });
    const comparatorsOk = checks.every((x) => x.ok);
    let satisfied;
    let prerelease = null;
    let reason;
    if (!comparatorsOk) {
      satisfied = false;
      const failedChecks = checks.filter((x) => !x.ok);
      reason = `Fails ${failedChecks.map((x) => x.detail).join('; ')}`;
      if (!firstFail) firstFail = { clauseIndex: index, checks: failedChecks, prerelease: null };
    } else if (v.prerelease.length > 0) {
      if (prereleaseAllowed(v, clause)) {
        satisfied = true;
        prerelease = 'allowed';
        reason = `Every comparator passes, and the prerelease tag is allowed because ${v.raw} shares its ${v.major}.${v.minor}.${v.patch} version tuple with a comparator that names a prerelease.`;
      } else {
        satisfied = false;
        prerelease = 'blocked';
        reason = `Every comparator passes, but ${v.raw} has a prerelease tag and no comparator in this clause names a prerelease of ${v.major}.${v.minor}.${v.patch}. npm semver excludes it.`;
        if (!firstFail) firstFail = { clauseIndex: index, checks: [], prerelease: 'blocked' };
      }
    } else {
      satisfied = true;
      reason = 'Every comparator passes.';
    }
    return { index, rule: clause.rule, text: clause.text, normalized: clause.normalized, satisfied, prerelease, checks, reason };
  });

  const satisfying = clauses.find((clause) => clause.satisfied);
  const ok = Boolean(satisfying);
  let summary;
  if (ok) {
    summary = `${v.raw} satisfies ${rangeLabel} (${lowerFirst(parsed.text)}).`;
  } else if (firstFail && firstFail.prerelease === 'blocked') {
    summary = `${v.raw} does not satisfy ${rangeLabel}: every comparator passes, but ${v.raw} carries a prerelease tag and no comparator names a prerelease of ${v.major}.${v.minor}.${v.patch}.`;
  } else if (firstFail && firstFail.checks.length > 0) {
    const why = firstFail.checks
      .map((x) => `fails ${x.comparator} (${x.relation})`)
      .join(', and ');
    summary = `${v.raw} does not satisfy ${rangeLabel}: ${why}.`;
  } else {
    summary = `${v.raw} does not satisfy ${rangeLabel}.`;
  }

  return {
    range: parsed.raw,
    version: v.raw,
    satisfies: ok,
    summary,
    rangeText: parsed.text,
    normalized: parsed.normalized,
    clauses,
  };
}
