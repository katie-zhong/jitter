import { migrateDoc } from '@jitter/schema'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ensureFontStylesheet } from '../fonts'
import { loadSavedDoc, saveDoc } from '../persistence'
import { Stage } from '../stage'
import { EditorStore } from '../store'
import { TEMPLATES } from '../templates'
import { EditorContext, type EditorContextValue } from './context'
import { Inspector } from './Inspector'
import { InsertPanel, LayersPanel, TopBar } from './panels'

/**
 * The Jitter editor (MVP1). Client-only: Pretext needs a browser Canvas. Loads the last project
 * from this browser (or the first template), autosaves every change, and lays out the page with the
 * engine on every frame of a drag.
 */
export function Editor() {
  const [store] = useState(() => new EditorStore(TEMPLATES[0]!.build()))
  const [stage, setStage] = useState<Stage | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const stageRoot = useRef<HTMLDivElement>(null)
  const loaded = useRef(false)

  const notify = useCallback((m: string) => setMessage(m), [])

  // Restore the last project before autosave is allowed to write anything.
  useEffect(() => {
    ensureFontStylesheet()
    let cancelled = false
    void loadSavedDoc().then((raw) => {
      if (cancelled) return
      if (raw !== null) {
        try {
          store.replace(migrateDoc(raw))
        } catch {
          setMessage('Your saved project could not be opened, so a template was loaded instead.')
        }
      }
      loaded.current = true
    })
    return () => {
      cancelled = true
    }
  }, [store])

  // Autosave (debounced) after the initial load.
  useEffect(() => {
    let timer = 0
    let last = store.getState().revision
    return store.subscribe(() => {
      const { revision, doc } = store.getState()
      if (!loaded.current || revision === last) return
      last = revision
      setSaveState('saving')
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        saveDoc(doc).then(
          () => setSaveState('saved'),
          () => setSaveState('error'),
        )
      }, 500)
    })
  }, [store])

  useEffect(() => {
    const root = stageRoot.current
    if (root === null) return
    const s = new Stage(root, store, { onError: notify })
    setStage(s)
    return () => {
      s.destroy()
      setStage(null)
    }
  }, [store, notify])

  useEffect(() => {
    if (message === null) return
    const t = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(t)
  }, [message])

  const ctx = useMemo<EditorContextValue>(() => ({ store, stage, notify }), [store, stage, notify])

  return (
    <EditorContext.Provider value={ctx}>
      <div className="flex h-dvh flex-col bg-stone-100 font-sans text-stone-900 antialiased">
        <style>{'.jitter-drop-target{outline:2px dashed #2f6fed;outline-offset:-10px}'}</style>
        <TopBar saveState={saveState} />
        <div className="flex min-h-0 flex-1">
          <aside className="w-60 shrink-0 overflow-y-auto border-r border-stone-200 bg-white">
            <InsertPanel />
            <LayersPanel />
          </aside>
          <main
            ref={stageRoot}
            aria-label="Page"
            className="relative min-w-0 flex-1 overflow-auto bg-stone-200/70"
          />
          <aside
            aria-label="Inspector"
            className="w-80 shrink-0 overflow-y-auto border-l border-stone-200 bg-white"
          >
            <Inspector />
          </aside>
        </div>
        {message !== null && (
          <div
            role="alert"
            className="fixed bottom-4 left-1/2 max-w-lg -translate-x-1/2 whitespace-pre-line rounded-md bg-stone-900 px-4 py-2.5 text-[13px] text-white shadow-lg"
          >
            {message}
          </div>
        )}
      </div>
    </EditorContext.Provider>
  )
}
