/**
 * Minimal version-range support for requirement checks.
 * Supported ranges: "*", "22", "22.x", "^22.1", "~22.1", ">=20", ">=20.3.1", ">20", "<24",
 * "<=22", "=22.4.0", "22.4.0" and space separated intersections such as ">=20 <24".
 */
export type Version = [number, number, number];

export function parseVersion(input: string): Version | null {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?$/.exec(input.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

function cmp(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

type Comparator = (v: Version) => boolean;

function parseComparator(token: string): Comparator | null {
  if (token === "*" || token === "x") return () => true;
  const op = /^(>=|<=|>|<|=|\^|~)?\s*v?(\d+)(?:\.(\d+|x))?(?:\.(\d+|x))?$/.exec(token);
  if (!op) return null;
  const [, sign = "", majS, minS, patS] = op;
  const major = Number(majS);
  const minorWild = minS === undefined || minS === "x";
  const patchWild = patS === undefined || patS === "x";
  const minor = minorWild ? 0 : Number(minS);
  const patch = patchWild ? 0 : Number(patS);
  const base: Version = [major, minor, patch];
  switch (sign) {
    case ">=":
      return (v) => cmp(v, base) >= 0;
    case ">":
      return (v) => cmp(v, base) > 0;
    case "<":
      return (v) => cmp(v, base) < 0;
    case "<=":
      return (v) => cmp(v, base) <= 0;
    case "^":
      return (v) => v[0] === major && cmp(v, base) >= 0;
    case "~":
      return (v) => v[0] === major && (minorWild || v[1] === minor) && cmp(v, base) >= 0;
    default:
      // "=" or bare: wildcards allowed.
      return (v) => v[0] === major && (minorWild || v[1] === minor) && (patchWild || v[2] === patch);
  }
}

export function isValidRange(range: string): boolean {
  const tokens = range.trim().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => parseComparator(t) !== null);
}

export function satisfies(version: string, range: string): boolean {
  const v = parseVersion(version);
  if (!v || !isValidRange(range)) return false;
  return range
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => (parseComparator(t) as Comparator)(v));
}

export function majorOf(version: string): number | null {
  const v = parseVersion(version);
  return v ? v[0] : null;
}
