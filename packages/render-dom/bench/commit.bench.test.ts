import { Engine } from '@jitter/engine'
import {
  BUDGET,
  medianRound,
  percentiles,
  REFERENCE_WIDTH,
  referenceScene,
  type Percentiles,
} from '@jitter/engine/bench'
import { expect, it } from 'vitest'
import { DomRenderer } from '../src'

const FRAMES = 300
const ROUNDS = 5

it('reference scene commits to the DOM within the frame budget', async () => {
  await document.fonts.load('18px Inter', 'abc')
  const engine = new Engine()
  const env = { width: REFERENCE_WIDTH, viewportHeight: 900 }
  const lists = Array.from({ length: FRAMES + 20 }, (_, t) => engine.layout(referenceScene(t), env))

  const rounds: Percentiles[] = []
  let textWrites = 0
  let styleWrites = 0
  for (let round = 0; round < ROUNDS; round++) {
    const host = document.createElement('div')
    host.style.width = `${REFERENCE_WIDTH}px`
    document.body.append(host)
    const renderer = new DomRenderer(host)
    for (let t = 0; t < 20; t++) {
      renderer.render(lists[t]!)
      host.getBoundingClientRect()
    }
    const samples: number[] = []
    textWrites = 0
    styleWrites = 0
    for (let t = 20; t < FRAMES + 20; t++) {
      const t0 = performance.now()
      const stats = renderer.render(lists[t]!)
      // Force the style recalc and layout the writes cause, so they are inside the measurement.
      // (Paint and compositing happen later and are not measured here.)
      host.getBoundingClientRect()
      samples.push(performance.now() - t0)
      textWrites += stats.textWrites
      styleWrites += stats.styleWrites
    }
    rounds.push(percentiles(samples))
    renderer.destroy()
    host.remove()
  }
  const p = medianRound(rounds)
  console.log(
    `[bench] commit  p50 ${p.p50.toFixed(2)}ms  p95 ${p.p95.toFixed(2)}ms  max ${p.max.toFixed(2)}ms  ` +
      `(rounds p95: ${rounds.map((r) => r.p95.toFixed(2)).join(', ')})  ~${Math.round(textWrites / FRAMES)} text writes  ` +
      `~${Math.round(styleWrites / FRAMES)} style writes per frame  (budget p95 ${BUDGET.commitP95}ms)`,
  )
  expect(p.p95).toBeLessThanOrEqual(BUDGET.commitP95)
})
