import { activeBreakpoints, type RenderList } from '@jitter/engine'
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { Stage } from '../stage'
import { editingBreakpoint, type EditorState, type EditorStore } from '../store'

export interface EditorContextValue {
  store: EditorStore
  stage: Stage | null
  notify: (message: string) => void
}

export const EditorContext = createContext<EditorContextValue | null>(null)

export function useEditorContext(): EditorContextValue {
  const ctx = useContext(EditorContext)
  if (ctx === null) throw new Error('useEditorContext outside <Editor>')
  return ctx
}

/** Subscribes to a slice of editor state. The selector must return a stable value (a primitive or an existing object). */
export function useEditor<T>(selector: (s: EditorState) => T): T {
  const { store } = useEditorContext()
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  )
}

/** The breakpoint edits write to, and the breakpoints in effect, at the preview width. */
export function useBreakpoint(): { editing: string | null; active: string[] } {
  const doc = useEditor((s) => s.doc)
  const width = useEditor((s) => s.previewWidth)
  const editing = editingBreakpoint(doc, width)
  const activeKey = activeBreakpoints(doc.breakpoints, width)
    .map((b) => b.id)
    .join(',')
  return { editing, active: activeKey === '' ? [] : activeKey.split(',') }
}

/** The latest RenderList from the stage (re-renders on each laid-out frame). */
export function useRenderList(): RenderList | null {
  const { stage } = useEditorContext()
  const [list, setList] = useState<RenderList | null>(stage?.lastList ?? null)
  useEffect(() => stage?.onFrame(setList), [stage])
  return list
}
