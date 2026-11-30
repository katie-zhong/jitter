import {
  activeBreakpoints,
  applyNodeOverrides,
  boxToLayout,
  docFontRequests,
  Engine,
  loadDocFonts,
  type Box,
  type RenderList,
} from '@jitter/engine'
import { DomRenderer } from '@jitter/render-dom'
import type { Doc } from '@jitter/schema'
import {
  INSERT_MIME,
  insertImageFiles,
  insertKind,
  insertTextAt,
  type InsertKind,
  type PagePoint,
} from './actions'
import { removeNode, updateNode } from './ops'
import { editingBreakpoint, type EditorStore } from './store'

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
}

interface Drag {
  id: string
  mode: 'move' | Handle
  start: PagePoint
  box: Box
  moved: boolean
  /** Keep the aspect ratio (images and corner handles; shift toggles). */
  aspect: boolean
}

export interface StageOptions {
  /** Called with a user-facing message when an import or drop fails. */
  onError?: (message: string) => void
}

/**
 * The canvas: lays out the doc with the engine on every change (next animation frame), paints it
 * with the DOM renderer, and handles selection, move/resize, drops, paste and keyboard. It lives
 * outside React so dragging never re-renders the UI tree.
 */
export class Stage {
  readonly engine = new Engine()
  private readonly renderer: DomRenderer
  private readonly sizer: HTMLDivElement
  private readonly wrap: HTMLDivElement
  private readonly host: HTMLDivElement
  private readonly overlay: HTMLDivElement
  private readonly outlines: HTMLDivElement
  private readonly selection: HTMLDivElement
  private readonly emptyHint: HTMLDivElement
  private list: RenderList | null = null
  private zoom = 1
  private scheduled = 0
  private settleTimer = 0
  private fontTimer = 0
  private fontKey = ''
  private drag: Drag | null = null
  private readonly frameListeners = new Set<(list: RenderList) => void>()
  private readonly cleanups: (() => void)[] = []

  constructor(
    private readonly root: HTMLElement,
    private readonly store: EditorStore,
    private readonly options: StageOptions = {},
  ) {
    const d = root.ownerDocument
    this.sizer = d.createElement('div')
    this.sizer.className = 'jitter-stage-sizer'
    Object.assign(this.sizer.style, { position: 'relative', margin: '32px auto 96px' })

    this.wrap = d.createElement('div')
    Object.assign(this.wrap.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      transformOrigin: '0 0',
    })

    this.host = d.createElement('div')
    this.host.dataset.jitterStage = ''
    Object.assign(this.host.style, {
      position: 'relative',
      boxShadow: '0 1px 3px rgb(0 0 0 / 0.14), 0 8px 24px rgb(0 0 0 / 0.06)',
      userSelect: 'none',
      WebkitUserSelect: 'none',
    })
    this.renderer = new DomRenderer(this.host)

    this.overlay = d.createElement('div')
    Object.assign(this.overlay.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      transformOrigin: '0 0',
      pointerEvents: 'none',
    })
    this.outlines = d.createElement('div')
    this.selection = d.createElement('div')
    this.selection.dataset.jitterSelection = ''
    Object.assign(this.selection.style, {
      position: 'absolute',
      display: 'none',
      outline: '1.5px solid #2f6fed',
      transformOrigin: 'center',
    })
    for (const h of HANDLES) {
      const el = d.createElement('div')
      el.dataset.handle = h
      el.style.cssText =
        'position:absolute;background:#fff;border:1.5px solid #2f6fed;border-radius:2px;pointer-events:auto;box-sizing:border-box'
      el.style.cursor = CURSORS[h]
      this.selection.append(el)
    }
    this.emptyHint = d.createElement('div')
    this.emptyHint.textContent =
      'Drop images or text here, drag in a block from the left, or start from a template.'
    Object.assign(this.emptyHint.style, {
      position: 'absolute',
      left: '0',
      right: '0',
      top: '120px',
      textAlign: 'center',
      color: '#8a857c',
      font: '15px/1.5 Inter, system-ui, sans-serif',
      display: 'none',
    })
    this.overlay.append(this.outlines, this.selection, this.emptyHint)
    this.wrap.append(this.host, this.overlay)
    this.sizer.append(this.wrap)
    root.append(this.sizer)

    this.listen(store.subscribe(() => this.schedule()))
    this.on(this.wrap, 'pointerdown', (e) => this.onPointerDown(e))
    this.on(this.wrap, 'pointermove', (e) => this.onPointerMove(e))
    this.on(this.wrap, 'pointerup', () => this.endDrag())
    this.on(this.wrap, 'pointercancel', () => this.endDrag())
    this.on(root, 'dragover', (e) => this.onDragOver(e))
    this.on(root, 'dragleave', () => root.classList.remove('jitter-drop-target'))
    this.on(root, 'drop', (e) => void this.onDrop(e))
    this.on(d.defaultView!, 'keydown', (e) => this.onKey(e))
    this.on(d.defaultView!, 'paste', (e) => void this.onPaste(e))
    const ro = new ResizeObserver(() => this.schedule())
    ro.observe(root)
    this.listen(() => ro.disconnect())
    this.schedule()
  }

  destroy(): void {
    cancelAnimationFrame(this.scheduled)
    clearTimeout(this.settleTimer)
    clearTimeout(this.fontTimer)
    for (const c of this.cleanups) c()
    this.renderer.destroy()
    this.sizer.remove()
  }

  /** Last laid-out boxes etc. Panels subscribe to show live positions. */
  onFrame(listener: (list: RenderList) => void): () => void {
    this.frameListeners.add(listener)
    if (this.list !== null) listener(this.list)
    return () => this.frameListeners.delete(listener)
  }

  get lastList(): RenderList | null {
    return this.list
  }

  /** Centre of the visible part of the page, in page px. */
  visibleCenter(): PagePoint {
    const r = this.root.getBoundingClientRect()
    const p = this.toPage(r.left + r.width / 2, r.top + Math.min(r.height / 2, 320))
    const width = this.store.getState().previewWidth
    return { x: Math.max(0, Math.min(width, p.x)), y: Math.max(40, p.y) }
  }

  insert(kind: InsertKind): void {
    insertKind(this.store, kind, this.visibleCenter())
  }

  async insertFiles(files: readonly File[]): Promise<void> {
    const { errors } = await insertImageFiles(this.store, files, this.visibleCenter())
    if (errors.length > 0) this.options.onError?.(errors.join('\n'))
  }

  // ---- rendering ----------------------------------------------------------------------------

  private schedule(): void {
    if (this.scheduled !== 0) return
    this.scheduled = requestAnimationFrame(() => {
      this.scheduled = 0
      this.frame()
    })
  }

  private frame(): void {
    const { doc, previewWidth, selection } = this.store.getState()
    this.watchFonts(doc)
    const list = this.engine.layout(doc, {
      width: previewWidth,
      viewportHeight: this.root.clientHeight || 800,
    })
    this.list = list
    this.renderer.render(list)

    const pageW = list.width * list.scale
    const pageH = list.height * list.scale
    this.zoom = Math.min(1, Math.max(0.1, (this.root.clientWidth - 64) / pageW))
    this.host.style.width = `${pageW}px`
    this.wrap.style.transform = this.zoom === 1 ? '' : `scale(${this.zoom})`
    Object.assign(this.sizer.style, {
      width: `${pageW * this.zoom}px`,
      height: `${pageH * this.zoom}px`,
    })
    Object.assign(this.overlay.style, {
      width: `${list.width}px`,
      height: `${list.height}px`,
      transform: list.scale === 1 ? '' : `scale(${list.scale})`,
    })
    this.drawOverlay(list, selection)
    for (const l of this.frameListeners) l(list)

    clearTimeout(this.settleTimer)
    this.settleTimer = window.setTimeout(() => this.renderer.settle(), 200)
  }

  /** Loads the faces the doc uses; once new ones arrive, measured widths are stale. */
  private watchFonts(doc: Doc): void {
    const key = docFontRequests(doc)
      .map((r) => r.font)
      .join('|')
    const changed = key !== this.fontKey
    this.fontKey = key
    clearTimeout(this.fontTimer)
    this.fontTimer = window.setTimeout(
      () => {
        void loadDocFonts(doc).then((loaded) => {
          if (loaded) {
            this.engine.invalidateFonts()
            this.schedule()
          }
        })
      },
      changed ? 0 : 400,
    )
  }

  private drawOverlay(list: RenderList, selection: string | null): void {
    const unit = 1 / (this.zoom * list.scale)
    // Faint outlines for frames and headline boxes: their bounds are otherwise invisible.
    const frames = list.boxes.filter((b) => b.type === 'frame' || b.type === 'fitText')
    while (this.outlines.children.length > frames.length) this.outlines.lastElementChild!.remove()
    frames.forEach((b, i) => {
      let el = this.outlines.children[i] as HTMLDivElement | undefined
      if (el === undefined) {
        el = this.root.ownerDocument.createElement('div')
        el.style.position = 'absolute'
        this.outlines.append(el)
      }
      Object.assign(el.style, {
        left: `${b.box.x}px`,
        top: `${b.box.y}px`,
        width: `${b.box.w}px`,
        height: `${Math.max(b.box.h, 8)}px`,
        outline: `${unit}px dashed rgb(47 111 237 / 0.28)`,
      })
    })
    this.emptyHint.style.display = list.boxes.length === 0 ? '' : 'none'

    const sel = selection === null ? undefined : list.boxes.find((b) => b.nodeId === selection)
    if (sel === undefined) {
      this.selection.style.display = 'none'
      return
    }
    const { x, y, w, h, rotation } = sel.box
    Object.assign(this.selection.style, {
      display: '',
      left: `${x}px`,
      top: `${y}px`,
      width: `${w}px`,
      height: `${Math.max(h, 4)}px`,
      transform: rotation === 0 ? '' : `rotate(${rotation}deg)`,
      outlineWidth: `${1.5 * unit}px`,
    })
    const size = 9 * unit
    for (const el of Array.from(this.selection.children) as HTMLElement[]) {
      const hd = el.dataset.handle as Handle
      const fx = hd.includes('w') ? 0 : hd.includes('e') ? 1 : 0.5
      const fy = hd.startsWith('n') ? 0 : hd.startsWith('s') ? 1 : 0.5
      Object.assign(el.style, {
        width: `${size}px`,
        height: `${size}px`,
        left: `calc(${fx * 100}% - ${size / 2}px)`,
        top: `calc(${fy * 100}% - ${size / 2}px)`,
        borderWidth: `${1.5 * unit}px`,
      })
    }
  }

  // ---- pointer ------------------------------------------------------------------------------

  /** Client coordinates → page px at the current preview width. */
  toPage(clientX: number, clientY: number): PagePoint {
    const r = this.wrap.getBoundingClientRect()
    const s = this.zoom * (this.list?.scale ?? 1)
    return { x: (clientX - r.left) / s, y: (clientY - r.top) / s }
  }

  private hitTest(p: PagePoint): string | null {
    if (this.list === null) return null
    const inside = (box: Box): boolean => {
      // undo the box rotation around its centre
      const cx = box.x + box.w / 2
      const cy = box.y + box.h / 2
      const a = (-box.rotation * Math.PI) / 180
      const dx = p.x - cx
      const dy = p.y - cy
      const lx = cx + dx * Math.cos(a) - dy * Math.sin(a)
      const ly = cy + dx * Math.sin(a) + dy * Math.cos(a)
      return lx >= box.x && lx <= box.x + box.w && ly >= box.y && ly <= box.y + Math.max(box.h, 8)
    }
    const boxes = this.list.boxes
    // Shapes, images and headlines first (topmost first), then the large text frames behind them.
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i]!
      if (b.type !== 'frame' && inside(b.box)) return b.nodeId
    }
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i]!
      if (b.type === 'frame' && inside(b.box)) return b.nodeId
    }
    return null
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || this.list === null) return
    const p = this.toPage(e.clientX, e.clientY)
    const handle = (e.target as HTMLElement).dataset?.handle as Handle | undefined
    const selected = this.store.getState().selection
    let id: string | null
    let mode: Drag['mode']
    if (handle !== undefined && selected !== null) {
      id = selected
      mode = handle
    } else {
      id = this.hitTest(p)
      mode = 'move'
    }
    this.store.select(id)
    if (id === null) return
    const box = this.list.boxes.find((b) => b.nodeId === id)?.box
    if (box === undefined) return
    const node = this.store.getState().doc.nodes[id]
    const corner = mode.length === 2
    this.drag = { id, mode, start: p, box, moved: false, aspect: node?.type === 'image' && corner }
    this.wrap.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  private onPointerMove(e: PointerEvent): void {
    const drag = this.drag
    if (drag === null) {
      if (this.list !== null) {
        const over = (e.target as HTMLElement).dataset?.handle
        this.wrap.style.cursor =
          over !== undefined
            ? ''
            : this.hitTest(this.toPage(e.clientX, e.clientY)) !== null
              ? 'move'
              : ''
      }
      return
    }
    const p = this.toPage(e.clientX, e.clientY)
    const dx = p.x - drag.start.x
    const dy = p.y - drag.start.y
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    drag.moved = true
    const b = drag.box
    let next: Box
    if (drag.mode === 'move') {
      next = { ...b, x: b.x + dx, y: b.y + dy }
    } else {
      next = resizeBox(b, drag.mode, dx, dy, drag.aspect !== e.shiftKey)
    }
    this.writeBox(drag.id, next, drag.mode === 'move')
  }

  private endDrag(): void {
    this.drag = null
  }

  /** Writes a page-px box back to the node at the breakpoint being edited. */
  writeBox(id: string, box: Box, positionOnly: boolean): void {
    const { doc, previewWidth } = this.store.getState()
    const node = doc.nodes[id]
    if (node === undefined) return
    const width = doc.page.scaleToFit ? doc.page.designWidth : previewWidth
    const effective = applyNodeOverrides(node, activeBreakpoints(doc.breakpoints, width))
    const layout = boxToLayout(box, effective.layout, width, doc.page.designWidth)
    const round = (n: number) => Math.round(n * 10) / 10
    const patch = positionOnly
      ? { x: round(layout.x), y: round(layout.y) }
      : { x: round(layout.x), y: round(layout.y), w: round(layout.w), h: round(layout.h) }
    this.store.update((d) =>
      updateNode(d, id, { layout: patch }, editingBreakpoint(d, previewWidth)),
    )
  }

  // ---- drop, paste, keyboard ------------------------------------------------------------------

  private onDragOver(e: DragEvent): void {
    const types = Array.from(e.dataTransfer?.types ?? [])
    if (types.includes('Files') || types.includes(INSERT_MIME) || types.includes('text/plain')) {
      e.preventDefault()
      if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'copy'
      this.root.classList.add('jitter-drop-target')
    }
  }

  private async onDrop(e: DragEvent): Promise<void> {
    this.root.classList.remove('jitter-drop-target')
    const dt = e.dataTransfer
    if (dt === null) return
    e.preventDefault()
    const p = this.toPage(e.clientX, e.clientY)
    const kind = dt.getData(INSERT_MIME)
    if (kind !== '') {
      insertKind(this.store, kind as InsertKind, p)
      return
    }
    const files = Array.from(dt.files)
    if (files.length > 0) {
      const { errors } = await insertImageFiles(this.store, files, p)
      if (errors.length > 0) this.options.onError?.(errors.join('\n'))
      return
    }
    const text = dt.getData('text/plain')
    if (text.trim() !== '') insertTextAt(this.store, text, p)
  }

  private async onPaste(e: ClipboardEvent): Promise<void> {
    if (isEditable(e.target)) return
    const dt = e.clipboardData
    if (dt === null) return
    const files = Array.from(dt.files)
    if (files.length > 0) {
      e.preventDefault()
      await this.insertFiles(files)
      return
    }
    const text = dt.getData('text/plain')
    if (text.trim() !== '') {
      e.preventDefault()
      insertTextAt(this.store, text, this.visibleCenter())
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (isEditable(e.target)) return
    const id = this.store.getState().selection
    if (e.key === 'Escape') {
      this.store.select(null)
      return
    }
    if (id === null) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      this.store.update((d) => removeNode(d, id))
      return
    }
    const step = e.shiftKey ? 10 : 1
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const d = delta[e.key]
    const box = this.list?.boxes.find((b) => b.nodeId === id)?.box
    if (d === undefined || box === undefined) return
    e.preventDefault()
    this.writeBox(id, { ...box, x: box.x + d[0], y: box.y + d[1] }, true)
  }

  private on<K extends keyof WindowEventMap>(
    target: Window | HTMLElement,
    type: K,
    fn: (e: WindowEventMap[K]) => void,
  ): void {
    const handler = fn as EventListener
    target.addEventListener(type, handler)
    this.cleanups.push(() => target.removeEventListener(type, handler))
  }

  private listen(cleanup: () => void): void {
    this.cleanups.push(cleanup)
  }
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/** Resizes a box from a handle, keeping the opposite edge fixed; `aspect` keeps the ratio. */
export function resizeBox(b: Box, handle: Handle, dx: number, dy: number, aspect: boolean): Box {
  const MIN = 16
  let { x, y, w, h } = b
  if (handle.includes('e')) w = Math.max(MIN, b.w + dx)
  if (handle.includes('w')) {
    w = Math.max(MIN, b.w - dx)
    x = b.x + b.w - w
  }
  if (handle.includes('s')) h = Math.max(MIN, b.h + dy)
  if (handle.startsWith('n')) {
    h = Math.max(MIN, b.h - dy)
    y = b.y + b.h - h
  }
  if (aspect && handle.length === 2 && b.w > 0 && b.h > 0) {
    const ratio = b.w / b.h
    if (w / h > ratio) w = h * ratio
    else h = w / ratio
    if (handle.includes('w')) x = b.x + b.w - w
    if (handle.startsWith('n')) y = b.y + b.h - h
  }
  return { ...b, x, y, w, h }
}
