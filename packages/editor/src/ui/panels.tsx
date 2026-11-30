import { migrateDoc, type Node } from '@jitter/schema'
import { useRef, type DragEvent, type ReactNode } from 'react'
import { INSERT_MIME, type InsertKind } from '../actions'
import { removeNode, reorder, updateNode } from '../ops'
import { downloadDoc } from '../persistence'
import { previewWidthFor } from '../store'
import { TEMPLATES } from '../templates'
import { useBreakpoint, useEditor, useEditorContext } from './context'

// ---- insert -------------------------------------------------------------------------------------------

const TILES: { kind: InsertKind; label: string; glyph: ReactNode; hint: string }[] = [
  {
    kind: 'text',
    label: 'Text block',
    glyph: <span className="font-serif text-[15px]">¶</span>,
    hint: 'Flowing text, wraps around everything',
  },
  {
    kind: 'headline',
    label: 'Headline',
    glyph: <span className="font-serif text-[15px] font-black">H</span>,
    hint: 'Sizes itself to fit its box',
  },
  {
    kind: 'circle',
    label: 'Circle',
    glyph: <span className="inline-block size-3.5 rounded-full bg-[#e4572e]" />,
    hint: 'A shape text wraps around',
  },
  {
    kind: 'rect',
    label: 'Rectangle',
    glyph: <span className="inline-block h-3 w-4 bg-[#d9d1c3]" />,
    hint: 'A block text wraps around',
  },
  {
    kind: 'blob',
    label: 'Blob',
    glyph: (
      <span className="inline-block size-3.5 rotate-12 rounded-[40%_60%_55%_45%] bg-[#ffc914]" />
    ),
    hint: 'An organic shape',
  },
]

export function InsertPanel() {
  const { stage } = useEditorContext()
  const fileInput = useRef<HTMLInputElement>(null)
  const onDragStart = (e: DragEvent, kind: InsertKind) => {
    e.dataTransfer.setData(INSERT_MIME, kind)
    e.dataTransfer.effectAllowed = 'copy'
  }
  return (
    <section aria-label="Insert" className="border-b border-stone-200 p-3">
      <h2 className="mb-2 px-1 text-xs font-semibold text-stone-800">Insert</h2>
      <div className="grid grid-cols-2 gap-1.5">
        {TILES.map((t) => (
          <button
            key={t.kind}
            type="button"
            draggable
            title={`${t.hint}. Drag onto the page, or click to add.`}
            onDragStart={(e) => onDragStart(e, t.kind)}
            onClick={() => stage?.insert(t.kind)}
            className="flex cursor-grab items-center gap-2 rounded-md border border-stone-200 bg-white px-2 py-2 text-left text-[12px] text-stone-700 hover:border-stone-300 hover:bg-stone-50 active:cursor-grabbing"
          >
            <span className="grid size-5 place-items-center text-stone-800">{t.glyph}</span>
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="flex items-center gap-2 rounded-md border border-stone-200 bg-white px-2 py-2 text-left text-[12px] text-stone-700 hover:border-stone-300 hover:bg-stone-50"
          title="Choose image files (PNG/SVG with transparency wrap by their outline)"
        >
          <span className="grid size-5 place-items-center">▣</span>
          Image…
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          multiple
          hidden
          data-testid="image-input"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            if (files.length > 0) void stage?.insertFiles(files)
          }}
        />
      </div>
      <p className="mt-2 px-1 text-[11px] leading-snug text-stone-500">
        Tip: drop image files or text straight onto the page, or paste them.
      </p>
    </section>
  )
}

// ---- layers -------------------------------------------------------------------------------------------

const ICON: Record<Node['type'], string> = { frame: '¶', fitText: 'H', obstacle: '◯', image: '▣' }

export function LayersPanel() {
  const { store } = useEditorContext()
  const doc = useEditor((s) => s.doc)
  const selection = useEditor((s) => s.selection)
  const { editing, active } = useBreakpoint()
  const ids = [...doc.order].reverse()
  return (
    <div className="p-3">
      <h2 className="mb-2 px-1 text-xs font-semibold text-stone-800">Layers</h2>
      {ids.length === 0 && (
        <p className="px-1 text-[12px] text-stone-500">Nothing on the page yet.</p>
      )}
      <ul className="space-y-0.5" aria-label="Layers">
        {ids.map((id) => {
          const node = doc.nodes[id]!
          let hidden = node.hidden
          for (const bp of active) {
            const h = node.overrides?.[bp]?.hidden
            if (h !== undefined) hidden = h
          }
          const selected = id === selection
          return (
            <li key={id}>
              <div
                className={`group flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] ${selected ? 'bg-blue-50 text-blue-900' : 'text-stone-700 hover:bg-stone-100'}`}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  onClick={() => store.select(id)}
                >
                  <span className="w-4 text-center text-stone-500">{ICON[node.type]}</span>
                  <span className={`truncate ${hidden ? 'text-stone-400 line-through' : ''}`}>
                    {node.name ?? id}
                  </span>
                </button>
                <button
                  type="button"
                  title={hidden ? 'Show' : editing === null ? 'Hide' : 'Hide at this breakpoint'}
                  aria-label={hidden ? `Show ${node.name ?? id}` : `Hide ${node.name ?? id}`}
                  className="text-stone-400 opacity-0 hover:text-stone-700 group-hover:opacity-100"
                  onClick={() =>
                    store.update((d) => updateNode(d, id, { hidden: !hidden }, editing))
                  }
                >
                  {hidden ? '◌' : '●'}
                </button>
                <button
                  type="button"
                  aria-label={`Bring ${node.name ?? id} forward`}
                  className="text-stone-400 opacity-0 hover:text-stone-700 group-hover:opacity-100"
                  onClick={() => store.update((d) => reorder(d, id, 'up'))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${node.name ?? id}`}
                  className="text-stone-400 opacity-0 hover:text-red-600 group-hover:opacity-100"
                  onClick={() => store.update((d) => removeNode(d, id))}
                >
                  ✕
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---- top bar ------------------------------------------------------------------------------------------

export function TopBar({ saveState }: { saveState: 'saved' | 'saving' | 'error' }) {
  const { store, notify } = useEditorContext()
  const doc = useEditor((s) => s.doc)
  const width = useEditor((s) => s.previewWidth)
  const { editing } = useBreakpoint()
  const importInput = useRef<HTMLInputElement>(null)
  const tabs: { id: string | null; label: string }[] = [
    { id: null, label: `Desktop` },
    ...doc.breakpoints
      .slice()
      .sort((a, b) => b.maxWidth - a.maxWidth)
      .map((b) => ({ id: b.id, label: b.name })),
  ]
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-3">
      <div className="flex items-center gap-2 pr-2">
        <span className="grid size-6 place-items-center rounded bg-stone-900 text-[13px] font-black text-white">
          J
        </span>
        <span className="text-sm font-semibold text-stone-900">Jitter</span>
        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
          MVP1
        </span>
      </div>
      <select
        aria-label="New from template"
        className="rounded border border-stone-300 bg-white px-2 py-1 text-[12px]"
        value=""
        onChange={(e) => {
          const t = TEMPLATES.find((x) => x.id === e.currentTarget.value)
          if (
            t !== undefined &&
            (store.getState().doc.order.length === 0 ||
              window.confirm(`Replace the current page with “${t.label}”?`))
          ) {
            store.replace(t.build())
          }
        }}
      >
        <option value="" disabled>
          New from template…
        </option>
        {TEMPLATES.map((t) => (
          <option key={t.id} value={t.id} title={t.description}>
            {t.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="rounded px-2 py-1 text-[12px] text-stone-700 hover:bg-stone-100"
        onClick={() => importInput.current?.click()}
      >
        Import
      </button>
      <input
        ref={importInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file === undefined) return
          try {
            store.replace(migrateDoc(JSON.parse(await file.text())))
          } catch (err) {
            notify(
              `Could not import ${file.name}: ${err instanceof Error ? err.message.slice(0, 300) : 'invalid file'}`,
            )
          }
        }}
      />
      <button
        type="button"
        className="rounded px-2 py-1 text-[12px] text-stone-700 hover:bg-stone-100"
        onClick={() => downloadDoc(store.getState().doc)}
      >
        Export JSON
      </button>

      <div className="mx-auto flex items-center gap-2">
        <div role="tablist" aria-label="Breakpoint" className="flex rounded-md bg-stone-100 p-0.5">
          {tabs.map((t) => (
            <button
              key={t.id ?? 'base'}
              type="button"
              role="tab"
              aria-selected={editing === t.id}
              onClick={() => store.setPreviewWidth(previewWidthFor(doc, t.id))}
              className={`rounded px-2.5 py-1 text-[12px] ${editing === t.id ? (t.id === null ? 'bg-white text-stone-900 shadow-sm' : 'bg-violet-600 text-white shadow-sm') : 'text-stone-600 hover:text-stone-900'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-[12px] text-stone-600">
          <input
            type="range"
            aria-label="Preview width"
            min={320}
            max={Math.max(1600, doc.page.designWidth)}
            step={10}
            value={width}
            onChange={(e) => store.setPreviewWidth(e.currentTarget.valueAsNumber)}
            className="w-32 accent-stone-700"
          />
          <span className="w-12 tabular-nums">{width}px</span>
        </label>
      </div>

      <span
        className={`text-[11px] ${saveState === 'error' ? 'text-red-600' : 'text-stone-500'}`}
        aria-live="polite"
      >
        {saveState === 'saving'
          ? 'Saving…'
          : saveState === 'saved'
            ? 'Saved in this browser'
            : 'Could not save'}
      </span>
    </header>
  )
}
