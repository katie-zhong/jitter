import { Engine, loadDocFonts, type RenderList } from '@jitter/engine'
import { referenceScene } from '@jitter/engine/bench'
import { DomRenderer } from '@jitter/render-dom'
import { migrateDoc, type Doc, type Node } from '@jitter/schema'

/**
 * Phase 0 playground: renders a Jitter doc from JSON with the engine and DOM renderer. Obstacles
 * can be dragged (the story reflows every frame), the container width can be changed to exercise
 * breakpoints and constraints, and the panel shows live layout/commit timings against the budget.
 */

const DOCS = ['editorial', 'reference'] as const

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (el === null) throw new Error(`#${id} missing`)
  return el as T
}
const host = $<HTMLDivElement>('host')
const overlay = $<HTMLDivElement>('overlay')
const stats = $<HTMLPreElement>('stats')
const widthInput = $<HTMLInputElement>('width')
const widthOut = $<HTMLOutputElement>('width-out')
const docSelect = $<HTMLSelectElement>('doc')
const animateInput = $<HTMLInputElement>('animate')
const outlinesInput = $<HTMLInputElement>('outlines')

const engine = new Engine()
const renderer = new DomRenderer(host)
let doc: Doc | null = null
let list: RenderList | null = null
let containerWidth = Math.min(1200, document.documentElement.clientWidth - 32)
let scheduled = false
let settleTimer = 0
const layoutMs: number[] = []
const commitMs: number[] = []

interface Drag {
  nodeId: string
  startX: number
  startY: number
  origin: { x: number; y: number }
}
let drag: Drag | null = null

function schedule(): void {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(frame)
}

function frame(now: number): void {
  scheduled = false
  if (doc === null) return
  if (animateInput.checked) animate(doc, now)

  const t0 = performance.now()
  list = engine.layout(doc, { width: containerWidth, viewportHeight: window.innerHeight })
  const t1 = performance.now()
  const commit = renderer.render(list)
  push(layoutMs, t1 - t0)
  push(commitMs, commit.ms)
  drawOverlay(list)
  drawStats(list, commit.textWrites)

  // Restore DOM reading order (selection, copy, screen readers) once motion stops.
  clearTimeout(settleTimer)
  settleTimer = window.setTimeout(() => renderer.settle(), 150)
  if (animateInput.checked) schedule()
}

function push(buf: number[], v: number): void {
  buf.push(v)
  if (buf.length > 120) buf.shift()
}

const p95 = (buf: number[]): number => {
  if (buf.length === 0) return 0
  const s = [...buf].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]!
}
const avg = (buf: number[]): number => buf.reduce((a, b) => a + b, 0) / Math.max(1, buf.length)

function drawStats(l: RenderList, textWrites: number): void {
  const fmt = (n: number) => n.toFixed(2).padStart(6)
  stats.textContent = [
    `layout  avg ${fmt(avg(layoutMs))}ms  p95 ${fmt(p95(layoutMs))}ms  (budget 4)`,
    `commit  avg ${fmt(avg(commitMs))}ms  p95 ${fmt(p95(commitMs))}ms  JS only`,
    `lines ${l.stats.lines}  text writes ${textWrites}  passes ${l.stats.flowPasses}  prepares ${l.stats.prepares}`,
    `width ${containerWidth}px  breakpoints [${l.breakpoints.join(', ') || 'base'}]  page ${Math.round(l.height)}px`,
    l.overflow.length > 0 ? `overflow: ${l.overflow.join(', ')}` : 'overflow: none',
  ].join('\n')
}

function drawOverlay(l: RenderList): void {
  const r = host.getBoundingClientRect()
  const parent = overlay.parentElement!.getBoundingClientRect()
  Object.assign(overlay.style, {
    left: `${r.left - parent.left}px`,
    top: `${r.top - parent.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  })
  if (!outlinesInput.checked) {
    overlay.replaceChildren()
    return
  }
  const s = l.scale
  overlay.replaceChildren(
    ...l.boxes.map(({ nodeId, type, box }) => {
      const d = document.createElement('div')
      d.dataset.type = type
      d.title = nodeId
      Object.assign(d.style, {
        left: `${box.x * s}px`,
        top: `${box.y * s}px`,
        width: `${box.w * s}px`,
        height: `${box.h * s}px`,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : '',
      })
      return d
    }),
  )
}

// ---- dragging obstacles ------------------------------------------------------------------------

function pagePoint(e: PointerEvent): { x: number; y: number } {
  const r = renderer.pageElement.getBoundingClientRect()
  const s = list?.scale ?? 1
  return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s }
}

function hit(x: number, y: number): string | null {
  if (list === null) return null
  for (let i = list.boxes.length - 1; i >= 0; i--) {
    const { nodeId, type, box } = list.boxes[i]!
    if (type !== 'obstacle') continue
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return nodeId
  }
  return null
}

/** The layout record a drag edits: the narrowest active breakpoint's override if it sets x/y. */
function editableLayout(node: Node): { x: unknown; y: unknown } {
  for (const bp of [...(list?.breakpoints ?? [])].reverse()) {
    const o = node.overrides?.[bp]?.layout
    if (o !== undefined && (o.x !== undefined || o.y !== undefined)) {
      o.x ??= node.layout.x
      o.y ??= node.layout.y
      return o as { x: unknown; y: unknown }
    }
  }
  return node.layout
}

host.addEventListener('pointerdown', (e) => {
  if (doc === null) return
  const p = pagePoint(e)
  const id = hit(p.x, p.y)
  if (id === null) return
  const node = doc.nodes[id]!
  const l = editableLayout(node)
  if (typeof l.x !== 'number' || typeof l.y !== 'number') return // fluid units: not draggable here
  drag = { nodeId: id, startX: p.x, startY: p.y, origin: { x: l.x, y: l.y } }
  host.setPointerCapture(e.pointerId)
  host.style.cursor = 'grabbing'
  e.preventDefault()
})

host.addEventListener('pointermove', (e) => {
  if (doc === null) return
  const p = pagePoint(e)
  if (drag === null) {
    host.style.cursor = hit(p.x, p.y) !== null ? 'grab' : ''
    return
  }
  const node = doc.nodes[drag.nodeId]!
  const l = editableLayout(node)
  const k =
    node.layout.constraintX === 'scale' && list !== null ? doc.page.designWidth / list.width : 1
  l.x = Math.round(drag.origin.x + (p.x - drag.startX) * k)
  l.y = Math.round(drag.origin.y + (p.y - drag.startY))
  schedule()
})

const endDrag = (): void => {
  drag = null
  host.style.cursor = ''
}
host.addEventListener('pointerup', endDrag)
host.addEventListener('pointercancel', endDrag)

// ---- animation (stand-in for the Phase 2 physics behavior) -------------------------------------

const homes = new Map<string, { x: number; y: number }>()
function animate(d: Doc, now: number): void {
  let i = 0
  for (const node of Object.values(d.nodes)) {
    if (node.type !== 'obstacle' || node.id === drag?.nodeId) continue
    const l = node.layout as { x: unknown; y: unknown }
    if (typeof l.x !== 'number' || typeof l.y !== 'number') continue
    const home = homes.get(node.id) ?? { x: l.x, y: l.y }
    homes.set(node.id, home)
    const t = now / 1000
    l.x = Math.round(home.x + Math.sin(t * 0.7 + i * 1.7) * 90)
    l.y = Math.round(home.y + Math.cos(t * 0.5 + i * 2.3) * 60)
    i++
  }
}

// ---- wiring --------------------------------------------------------------------------------------

function setWidth(w: number): void {
  containerWidth = w
  host.style.width = `${w}px`
  widthInput.value = String(w)
  widthOut.value = `${w}px`
  schedule()
}

async function loadDoc(name: string): Promise<void> {
  // The reference scene is the perf-gate doc from the engine bench (SPEC §8).
  const next =
    name === 'reference'
      ? referenceScene(0)
      : migrateDoc(await (await fetch(`/docs/${name}.json`)).json())
  doc = next
  homes.clear()
  document.documentElement.lang = next.lang
  schedule()
  // Measure with fallback fonts now, and again once the real faces arrive.
  if (await loadDocFonts(next)) {
    engine.invalidateFonts()
    schedule()
  }
}

for (const name of DOCS) docSelect.add(new Option(name, name))
docSelect.addEventListener('change', () => void loadDoc(docSelect.value))
widthInput.addEventListener('input', () => setWidth(Number(widthInput.value)))
animateInput.addEventListener('change', schedule)
outlinesInput.addEventListener('change', schedule)
window.addEventListener('resize', schedule)

setWidth(containerWidth)
void loadDoc(DOCS[0])
