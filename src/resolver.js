// Turns whatever the user typed ("airport", "central", "gundy", "B22") into one metro station.
//
// Order of attempts:
//   1. exact station name, alias or station code      -> "Airport", "alandur", "B22"
//   2. every typed word is the start of a name word    -> "anna nagar tower", "thousand"
//   3. small typo(s)                                   -> "gundy" -> Guindy
// If more than one station fits, we return them all so the caller can ask the user.

import { stations, aliases, stationByCode } from './data.js'

export const norm = s =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')       // pachaiyappa's -> pachaiyappas
    .replace(/[^a-z0-9]+/g, ' ') // "AG-DMS" / "St." -> "ag dms" / "st"
    .trim()

// Everything a user could type, each pointing at a station code.
const corpus = []
for (const s of stations) corpus.push({ text: norm(s.name), code: s.code })
for (const [alias, code] of Object.entries(aliases)) corpus.push({ text: norm(alias), code })
for (const c of corpus) c.tokens = c.text.split(' ')

const order = new Map(stations.map((s, i) => [s.code, i]))
const byOrder = codes => [...codes].sort((a, b) => order.get(a) - order.get(b)).map(c => stationByCode.get(c))

function levenshtein(a, b) {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

const distanceTo = (q, c) => {
  let d = levenshtein(q, c.text)
  if (!q.includes(' ')) for (const t of c.tokens) d = Math.min(d, levenshtein(q, t)) // single word vs any word
  return d
}

/**
 * @returns {{status:'ok', station, via:'exact'|'partial'|'fuzzy'}
 *         | {status:'ambiguous', candidates:Array}
 *         | {status:'none', suggestions:Array}}
 */
export function resolveStation(input) {
  const q = norm(input)
  if (!q) return { status: 'none', suggestions: [] }

  // 1. exact name / alias / code
  if (/^[bgy]\d{2}d?$/.test(q.replace(/\s/g, ''))) {
    const st = stationByCode.get(q.replace(/\s/g, '').toUpperCase())
    if (st) return { status: 'ok', station: st, via: 'exact' }
  }
  const exact = new Set(corpus.filter(c => c.text === q).map(c => c.code))
  if (exact.size === 1) return { status: 'ok', station: stationByCode.get([...exact][0]), via: 'exact' }
  if (exact.size > 1) return { status: 'ambiguous', candidates: byOrder(exact) }

  // 2. every typed word is the beginning of some word in the name/alias
  const qt = q.split(' ')
  const partial = new Set(
    corpus.filter(c => qt.every(w => c.tokens.some(t => t.startsWith(w)))).map(c => c.code)
  )
  if (partial.size === 1) return { status: 'ok', station: stationByCode.get([...partial][0]), via: 'partial' }
  if (partial.size > 1) return { status: 'ambiguous', candidates: byOrder(partial) }

  // 3. typo tolerance
  const scored = corpus.map(c => ({ c, d: distanceTo(q, c) }))
  const best = Math.min(...scored.map(x => x.d))
  const limit = Math.max(1, Math.floor(q.length / 4))
  if (best <= limit) {
    const codes = new Set(scored.filter(x => x.d === best).map(x => x.c.code))
    if (codes.size === 1) return { status: 'ok', station: stationByCode.get([...codes][0]), via: 'fuzzy' }
    return { status: 'ambiguous', candidates: byOrder(codes) }
  }

  // nothing close enough to auto-accept: offer up to three names, but only reasonably near ones
  // (otherwise "Marina Beach" would "suggest" random stations)
  const seen = new Set()
  const suggestions = []
  const near = Math.max(2, Math.floor(q.length / 3))
  for (const x of scored.sort((a, b) => a.d - b.d)) {
    if (x.d > near) break
    if (seen.has(x.c.code)) continue
    seen.add(x.c.code)
    suggestions.push(stationByCode.get(x.c.code))
    if (suggestions.length === 3) break
  }
  return { status: 'none', suggestions }
}
