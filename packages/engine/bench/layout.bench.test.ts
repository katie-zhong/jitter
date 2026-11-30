import { expect, it } from 'vitest'
import { Engine } from '../src'
import {
  BUDGET,
  medianRound,
  percentiles,
  REFERENCE_WIDTH,
  referenceScene,
  type Percentiles,
} from './reference-scene'

const FRAMES = 300
const ROUNDS = 3

it('reference scene lays out within the frame budget', async () => {
  await document.fonts.load('18px Inter', 'abc')
  const env = { width: REFERENCE_WIDTH, viewportHeight: 900 }
  // Docs are built outside the timed region: in the editor a drag mutates the doc, not re-parses it.
  const docs = Array.from({ length: FRAMES + 20 }, (_, t) => referenceScene(t))

  const rounds: Percentiles[] = []
  let cold = 0
  let lines = 0
  let passes = 0
  for (let round = 0; round < ROUNDS; round++) {
    const engine = new Engine()
    const c0 = performance.now()
    engine.layout(docs[0]!, env)
    cold = performance.now() - c0
    for (let t = 1; t < 20; t++) engine.layout(docs[t]!, env) // warm-up (JIT, grow memo)
    const samples: number[] = []
    lines = 0
    passes = 0
    for (let t = 20; t < FRAMES + 20; t++) {
      const t0 = performance.now()
      const list = engine.layout(docs[t]!, env)
      samples.push(performance.now() - t0)
      lines += list.stats.lines
      passes += list.stats.flowPasses
      expect(list.overflow).toEqual([])
    }
    rounds.push(percentiles(samples))
  }
  const p = medianRound(rounds)
  console.log(
    `[bench] layout  p50 ${p.p50.toFixed(2)}ms  p95 ${p.p95.toFixed(2)}ms  max ${p.max.toFixed(2)}ms  ` +
      `(rounds p95: ${rounds.map((r) => r.p95.toFixed(2)).join(', ')})  cold ${cold.toFixed(1)}ms  ` +
      `~${Math.round(lines / FRAMES)} lines  ~${(passes / FRAMES).toFixed(1)} passes/frame  (budget p95 ${BUDGET.layoutP95}ms)`,
  )
  expect(p.p95).toBeLessThanOrEqual(BUDGET.layoutP95)
})
