import { activeBreakpoints } from '@jitter/engine'
import type { Doc } from '@jitter/schema'

export interface EditorState {
  doc: Doc
  /** Selected node id. */
  selection: string | null
  /** Width the page is previewed (and laid out) at. */
  previewWidth: number
  /** Bumped on every doc change; persistence watches it. */
  revision: number
}

type Listener = () => void

/**
 * The editor's single source of state. React panels read it with `useEditor(selector)`; the stage
 * subscribes directly and re-lays out on the next animation frame, so canvas updates never go
 * through React rendering.
 */
export class EditorStore {
  private state: EditorState
  private readonly listeners = new Set<Listener>()

  constructor(doc: Doc) {
    this.state = { doc, selection: null, previewWidth: doc.page.designWidth, revision: 0 }
  }

  getState = (): EditorState => this.state

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(next: Partial<EditorState>): void {
    this.state = { ...this.state, ...next }
    for (const l of this.listeners) l()
  }

  /** Applies a doc operation (see ops.ts). Drops the selection if its node is gone. */
  update(op: (doc: Doc) => Doc): void {
    const doc = op(this.state.doc)
    if (doc === this.state.doc) return
    const selection =
      this.state.selection !== null && doc.nodes[this.state.selection] !== undefined
        ? this.state.selection
        : null
    this.set({ doc, selection, revision: this.state.revision + 1 })
  }

  /** Replaces the whole doc (load, import, template). */
  replace(doc: Doc): void {
    this.set({
      doc,
      selection: null,
      previewWidth: doc.page.designWidth,
      revision: this.state.revision + 1,
    })
  }

  select(id: string | null): void {
    if (id !== this.state.selection) this.set({ selection: id })
  }

  setPreviewWidth(width: number): void {
    const w = Math.round(Math.max(280, Math.min(2400, width)))
    if (w !== this.state.previewWidth) this.set({ previewWidth: w })
  }
}

/**
 * The breakpoint edits write to at a preview width: the narrowest active one (it wins the cascade,
 * so what you change is what you see), or null for the base layout.
 */
export function editingBreakpoint(doc: Doc, width: number): string | null {
  if (doc.page.scaleToFit) return null
  const active = activeBreakpoints(doc.breakpoints, width)
  return active.length === 0 ? null : active[active.length - 1]!.id
}

/** A sensible preview width for a breakpoint tab. */
export function previewWidthFor(doc: Doc, bpId: string | null): number {
  if (bpId === null) return doc.page.designWidth
  const bp = doc.breakpoints.find((b) => b.id === bpId)
  if (bp === undefined) return doc.page.designWidth
  return bp.maxWidth <= 640 ? Math.min(bp.maxWidth, 390) : Math.min(bp.maxWidth, 820)
}
