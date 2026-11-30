/** A horizontal span [l, r) on one line band. */
export interface Interval {
  l: number
  r: number
}

/** Sorts by `l` and merges overlapping or touching intervals, in place. Returns the same array. */
export function mergeIntervals(list: Interval[]): Interval[] {
  if (list.length < 2) return list
  list.sort((a, b) => a.l - b.l)
  let w = 0
  for (let i = 1; i < list.length; i++) {
    const cur = list[i]!
    const last = list[w]!
    if (cur.l <= last.r) {
      if (cur.r > last.r) last.r = cur.r
    } else {
      list[++w] = cur
    }
  }
  list.length = w + 1
  return list
}

/** Intersection of two sorted, merged interval lists. */
export function intersectIntervals(a: readonly Interval[], b: readonly Interval[]): Interval[] {
  const out: Interval[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const x = a[i]!
    const y = b[j]!
    const l = Math.max(x.l, y.l)
    const r = Math.min(x.r, y.r)
    if (r > l) out.push({ l, r })
    if (x.r < y.r) i++
    else j++
  }
  return out
}

/**
 * `base` minus `blocked`, keeping pieces at least `minWidth` wide. `base` must be sorted and
 * disjoint; `blocked` may be in any order and overlap (it is merged in place).
 */
export function carveSlots(
  base: readonly Interval[],
  blocked: Interval[],
  minWidth: number,
): Interval[] {
  mergeIntervals(blocked)
  const out: Interval[] = []
  for (const b of base) {
    let cursor = b.l
    for (const x of blocked) {
      if (x.r <= cursor) continue
      if (x.l >= b.r) break
      if (x.l - cursor >= minWidth) out.push({ l: cursor, r: x.l })
      if (x.r > cursor) cursor = x.r
      if (cursor >= b.r) break
    }
    if (b.r - cursor >= minWidth) out.push({ l: cursor, r: b.r })
  }
  return out
}
