import { activeBreakpoints, applyNodeOverrides, applyStoryOverrides } from '@jitter/engine'
import type { Doc, Node, Story, TextStyle } from '@jitter/schema'
import { FONT_PRESETS, presetFor } from '../fonts'
import {
  removeNode,
  renameDoc,
  reorder,
  resetOverride,
  resetStoryStyle,
  storyForFrame,
  updateBreakpointWidth,
  updateNode,
  updatePage,
  updateStory,
  type StoryPatch,
} from '../ops'
import { useBreakpoint, useEditor, useEditorContext, useRenderList } from './context'
import {
  ColorField,
  Hint,
  NumberField,
  Section,
  SelectField,
  TextArea,
  TextField,
  Toggle,
} from './fields'

const CONSTRAINT_X = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'center', label: 'Center' },
  { value: 'stretch', label: 'Left & right' },
  { value: 'scale', label: 'Scale' },
] as const
const CONSTRAINT_Y = [
  { value: 'top', label: 'Top' },
  { value: 'scale', label: 'Scale' },
] as const
const CASES = [
  { value: 'none', label: 'As typed' },
  { value: 'upper', label: 'UPPERCASE' },
  { value: 'lower', label: 'lowercase' },
] as const

const TYPE_LABEL: Record<Node['type'], string> = {
  frame: 'Text block',
  fitText: 'Headline',
  obstacle: 'Shape',
  image: 'Image',
}

export function Inspector() {
  const selection = useEditor((s) => s.selection)
  const exists = useEditor((s) => s.selection !== null && s.doc.nodes[s.selection] !== undefined)
  return (
    <div className="text-stone-800">
      <BreakpointNote />
      {selection !== null && exists ? <NodePanel key={selection} id={selection} /> : <PagePanel />}
    </div>
  )
}

function BreakpointNote() {
  const { editing } = useBreakpoint()
  const doc = useEditor((s) => s.doc)
  if (editing === null) {
    return (
      <p className="border-b border-stone-200 bg-stone-50 px-4 py-2 text-[12px] text-stone-600">
        Editing the <strong>base layout</strong>. Narrower breakpoints inherit these values.
      </p>
    )
  }
  const name = doc.breakpoints.find((b) => b.id === editing)?.name ?? editing
  return (
    <p className="border-b border-violet-200 bg-violet-50 px-4 py-2 text-[12px] text-violet-900">
      Editing <strong>{name}</strong> overrides. Changes to layout, columns, sizes and visibility
      apply at this width and below;{' '}
      <span className="inline-block size-1.5 rounded-full bg-violet-500 align-middle" /> marks an
      override.
    </p>
  )
}

// ---- nodes -----------------------------------------------------------------------------------------

function NodePanel({ id }: { id: string }) {
  const { store, stage } = useEditorContext()
  const doc = useEditor((s) => s.doc)
  const width = useEditor((s) => s.previewWidth)
  const { editing } = useBreakpoint()
  const list = useRenderList()
  const raw = doc.nodes[id]!
  const active = doc.page.scaleToFit ? [] : activeBreakpoints(doc.breakpoints, width)
  const node = applyNodeOverrides(raw, active)
  const box = list?.boxes.find((b) => b.nodeId === id)?.box

  const set = (patch: Record<string, unknown>) =>
    store.update((d) => updateNode(d, id, patch, editing))
  const overrides =
    editing === null ? undefined : (raw.overrides?.[editing] as Record<string, unknown> | undefined)
  const ov = (key: string) => ({
    overridden: overrides?.[key] !== undefined,
    onReset:
      editing === null ? undefined : () => store.update((d) => resetOverride(d, id, editing, key)),
  })
  const layoutOv = (field: string) => ({
    overridden: (overrides?.layout as Record<string, unknown> | undefined)?.[field] !== undefined,
    onReset:
      editing === null
        ? undefined
        : () => store.update((d) => resetOverride(d, id, editing, 'layout', field)),
  })
  const writeBox = (patch: Partial<{ x: number; y: number; w: number; h: number }>) => {
    if (box !== undefined) stage?.writeBox(id, { ...box, ...patch }, false)
  }

  return (
    <>
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wide text-stone-500">
            {TYPE_LABEL[raw.type]}
          </div>
          <div className="text-sm font-semibold">{raw.name ?? raw.id}</div>
        </div>
        <div className="flex gap-1">
          <IconButton
            label="Bring forward"
            onClick={() => store.update((d) => reorder(d, id, 'up'))}
          >
            ↑
          </IconButton>
          <IconButton
            label="Send backward"
            onClick={() => store.update((d) => reorder(d, id, 'down'))}
          >
            ↓
          </IconButton>
          <IconButton label="Delete" danger onClick={() => store.update((d) => removeNode(d, id))}>
            ✕
          </IconButton>
        </div>
      </div>

      <Section title="Layer">
        <TextField
          label="Name"
          value={raw.name ?? ''}
          onChange={(v) => store.update((d) => updateNode(d, id, { name: v }, null))}
        />
        <Toggle
          label={editing === null ? 'Hidden' : 'Hidden at this breakpoint'}
          checked={node.hidden}
          onChange={(v) => set({ hidden: v })}
          {...ov('hidden')}
        />
      </Section>

      <Section title="Position & size (px at this width)">
        <NumberField
          label="X"
          value={box?.x ?? 0}
          onChange={(v) => writeBox({ x: v })}
          {...layoutOv('x')}
        />
        <NumberField
          label="Y"
          value={box?.y ?? 0}
          onChange={(v) => writeBox({ y: v })}
          {...layoutOv('y')}
        />
        <NumberField
          label="W"
          min={8}
          value={box?.w ?? 0}
          onChange={(v) => writeBox({ w: v })}
          {...layoutOv('w')}
        />
        <NumberField
          label={raw.type === 'frame' ? 'H (grows to fit)' : 'H'}
          min={8}
          value={box?.h ?? 0}
          onChange={(v) => writeBox({ h: v })}
          {...layoutOv('h')}
        />
        {(raw.type === 'obstacle' || raw.type === 'image') && (
          <NumberField
            label="Rotation°"
            wide
            value={node.layout.rotation}
            onChange={(v) => set({ layout: { rotation: v } })}
            {...layoutOv('rotation')}
          />
        )}
        <SelectField
          label="Horizontal"
          value={node.layout.constraintX}
          options={CONSTRAINT_X}
          onChange={(v) => set({ layout: { constraintX: v } })}
          {...layoutOv('constraintX')}
        />
        <SelectField
          label="Vertical"
          value={node.layout.constraintY}
          options={CONSTRAINT_Y}
          onChange={(v) => set({ layout: { constraintY: v } })}
          {...layoutOv('constraintY')}
        />
        <Hint>Constraints decide how this keeps its place as the page gets narrower or wider.</Hint>
      </Section>

      {node.type === 'frame' && <FrameSection doc={doc} node={node} set={set} ov={ov} />}
      {node.type === 'fitText' && <HeadlineSection node={node} set={set} ov={ov} />}
      {node.type === 'obstacle' && <ShapeSection node={node} set={set} ov={ov} />}
      {node.type === 'image' && <ImageSection doc={doc} node={node} set={set} ov={ov} />}
    </>
  )
}

type Set = (patch: Record<string, unknown>) => void
type Ov = (key: string) => { overridden: boolean; onReset: (() => void) | undefined }

function FrameSection({
  doc,
  node,
  set,
  ov,
}: {
  doc: Doc
  node: Extract<Node, { type: 'frame' }>
  set: Set
  ov: Ov
}) {
  const story = storyForFrame(doc, node.id)
  return (
    <>
      <Section title="Columns & wrapping">
        <NumberField
          label="Columns"
          min={1}
          max={12}
          value={node.columns}
          onChange={(v) => set({ columns: Math.round(v) })}
          {...ov('columns')}
        />
        <NumberField
          label="Gap"
          min={0}
          value={typeof node.columnGap === 'number' ? node.columnGap : 24}
          onChange={(v) => set({ columnGap: v })}
          {...ov('columnGap')}
        />
        <SelectField
          label="Around shapes"
          wide
          value={node.wrapMode}
          options={[
            { value: 'all', label: 'Fill both sides' },
            { value: 'largest', label: 'Widest side only' },
          ]}
          onChange={(v) => set({ wrapMode: v })}
          {...ov('wrapMode')}
        />
      </Section>
      {story !== undefined && <StorySection story={story} />}
    </>
  )
}

function StorySection({ story: raw }: { story: Story }) {
  const { store } = useEditorContext()
  const doc = useEditor((s) => s.doc)
  const width = useEditor((s) => s.previewWidth)
  const { editing } = useBreakpoint()
  const story = applyStoryOverrides(
    raw,
    doc.page.scaleToFit ? [] : activeBreakpoints(doc.breakpoints, width),
  )
  const patch = (p: StoryPatch, base = false) =>
    store.update((d) => updateStory(d, raw.id, p, base ? null : editing))
  const styleOv = (key: string) => ({
    overridden:
      editing !== null &&
      (raw.overrides?.[editing]?.style as Record<string, unknown> | undefined)?.[key] !== undefined,
    onReset:
      editing === null
        ? undefined
        : () => store.update((d) => resetStoryStyle(d, raw.id, editing, key)),
  })
  return (
    <>
      <Section title="Text">
        <TextArea
          label="Story (blank line = new paragraph)"
          value={raw.text}
          onChange={(v) => patch({ text: v }, true)}
          rows={9}
        />
        <SelectField
          label="If text runs out of room"
          wide
          value={raw.overflow}
          options={[
            { value: 'grow', label: 'Grow the block to fit' },
            { value: 'clip', label: 'Keep the height, cut off' },
          ]}
          onChange={(v) => patch({ overflow: v }, true)}
        />
        <TextField
          label="Content slot (for developers)"
          value={raw.slot ?? ''}
          onChange={(v) => patch({ slot: v.trim() === '' ? null : v.trim().slice(0, 64) }, true)}
        />
      </Section>
      <TypeSection
        style={story.style}
        onStyle={(s) => patch({ style: s })}
        ov={styleOv}
        sizeControls={
          <>
            <NumberField
              label="Size"
              min={6}
              value={story.style.size}
              onChange={(v) => patch({ style: { size: v } })}
              {...styleOv('size')}
            />
            <NumberField
              label="Line height"
              min={6}
              value={story.style.lineHeight}
              onChange={(v) => patch({ style: { lineHeight: v } })}
              {...styleOv('lineHeight')}
            />
            <NumberField
              label="Paragraph gap"
              min={0}
              value={story.paragraphSpacing}
              onChange={(v) => patch({ paragraphSpacing: v })}
            />
          </>
        }
      />
    </>
  )
}

/** Font, weight, italic, tracking, case and colour. Size controls differ per node type. */
function TypeSection({
  style,
  onStyle,
  ov,
  sizeControls,
}: {
  style: TextStyle
  onStyle: (s: Partial<TextStyle>) => void
  ov?: Ov
  sizeControls: React.ReactNode
}) {
  const preset = presetFor(style.family)
  const o = (key: string) => (ov === undefined ? {} : ov(key))
  return (
    <Section title="Type">
      <SelectField
        label="Font"
        wide
        value={preset?.label ?? 'custom'}
        options={[
          ...FONT_PRESETS.map((p) => ({ value: p.label, label: p.label })),
          ...(preset === undefined
            ? [{ value: 'custom', label: style.family[0] ?? 'Custom' }]
            : []),
        ]}
        onChange={(label) => {
          const p = FONT_PRESETS.find((x) => x.label === label)
          if (p === undefined) return
          const weight = p.weights.includes(style.weight)
            ? style.weight
            : p.weights.reduce((a, b) =>
                Math.abs(b - style.weight) < Math.abs(a - style.weight) ? b : a,
              )
          onStyle({ family: p.family, weight, italic: style.italic && p.italic })
        }}
        {...o('family')}
      />
      <SelectField
        label="Weight"
        value={String(style.weight)}
        options={(preset?.weights ?? [style.weight]).map((w) => ({
          value: String(w),
          label: String(w),
        }))}
        onChange={(v) => onStyle({ weight: Number(v) })}
        {...o('weight')}
      />
      <SelectField
        label="Case"
        value={style.case}
        options={CASES}
        onChange={(v) => onStyle({ case: v })}
        {...o('case')}
      />
      {sizeControls}
      <NumberField
        label="Tracking (em)"
        step={0.01}
        min={-0.5}
        max={2}
        value={style.trackingEm}
        onChange={(v) => onStyle({ trackingEm: v })}
        {...o('trackingEm')}
      />
      <ColorField
        label="Colour"
        value={style.color}
        onChange={(v) => onStyle({ color: v })}
        {...o('color')}
      />
      {preset?.italic !== false && (
        <Toggle
          label="Italic"
          checked={style.italic}
          onChange={(v) => onStyle({ italic: v })}
          {...o('italic')}
        />
      )}
    </Section>
  )
}

function HeadlineSection({
  node,
  set,
  ov,
}: {
  node: Extract<Node, { type: 'fitText' }>
  set: Set
  ov: Ov
}) {
  const { store } = useEditorContext()
  const base = (patch: Record<string, unknown>) =>
    store.update((d) => updateNode(d, node.id, patch, null))
  return (
    <>
      <Section title="Headline">
        <TextArea label="Text" value={node.text} onChange={(v) => base({ text: v })} rows={3} />
        <Toggle
          label="Body text wraps around it"
          checked={node.wrap !== null}
          onChange={(v) => base({ wrap: v ? { padX: 0, padY: 16 } : null })}
        />
        <Hint>The size is the largest between min and max at which every word fits the box.</Hint>
      </Section>
      <TypeSection
        style={node.style}
        onStyle={(s) => base({ style: { ...node.style, ...s } })}
        sizeControls={
          <>
            <NumberField
              label="Min size"
              min={4}
              value={node.minSize}
              onChange={(v) => set({ minSize: v })}
              {...ov('minSize')}
            />
            <NumberField
              label="Max size"
              min={4}
              value={node.maxSize}
              onChange={(v) => set({ maxSize: v })}
              {...ov('maxSize')}
            />
            <NumberField
              label="Line height ×"
              step={0.02}
              min={0.5}
              value={node.lineHeightRatio}
              onChange={(v) => base({ lineHeightRatio: v })}
            />
          </>
        }
      />
    </>
  )
}

function ShapeSection({
  node,
  set,
  ov,
}: {
  node: Extract<Node, { type: 'obstacle' }>
  set: Set
  ov: Ov
}) {
  return (
    <Section title="Shape">
      <ColorField
        label="Fill"
        value={node.fill ?? 'transparent'}
        onChange={(v) => set({ fill: v })}
        {...ov('fill')}
      />
      <div />
      <NumberField
        label="Text gap X"
        min={0}
        value={node.wrap.padX}
        onChange={(v) => set({ wrap: { ...node.wrap, padX: v } })}
        {...ov('wrap')}
      />
      <NumberField
        label="Text gap Y"
        min={0}
        value={node.wrap.padY}
        onChange={(v) => set({ wrap: { ...node.wrap, padY: v } })}
        {...ov('wrap')}
      />
    </Section>
  )
}

function ImageSection({
  doc,
  node,
  set,
  ov,
}: {
  doc: Doc
  node: Extract<Node, { type: 'image' }>
  set: Set
  ov: Ov
}) {
  const { store } = useEditorContext()
  const asset = doc.assets[node.asset]
  const wrap = node.wrap
  return (
    <Section title="Image">
      {asset !== undefined && (
        <div className="col-span-2 flex items-center gap-3">
          <img
            src={asset.src}
            alt=""
            className="size-14 rounded border border-stone-200 bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-contain"
          />
          <div className="text-[12px] text-stone-500">
            {asset.name}
            <br />
            {asset.width}×{asset.height}px · {node.hull === null ? 'opaque' : 'has transparency'}
          </div>
        </div>
      )}
      <TextField
        label="Alt text"
        value={node.alt}
        onChange={(v) => store.update((d) => updateNode(d, node.id, { alt: v }, null))}
      />
      <SelectField
        label="Fit"
        value={node.fit}
        options={[
          { value: 'contain', label: 'Contain' },
          { value: 'cover', label: 'Cover (crop)' },
        ]}
        onChange={(v) => set({ fit: v })}
        {...ov('fit')}
      />
      <NumberField
        label="Opacity"
        step={0.05}
        min={0}
        max={1}
        value={node.opacity}
        onChange={(v) => set({ opacity: Math.min(1, v) })}
        {...ov('opacity')}
      />
      <Toggle
        label="Text wraps around it"
        checked={wrap !== null}
        onChange={(v) => set({ wrap: v ? { padX: 16, padY: 6 } : null })}
        {...ov('wrap')}
      />
      {wrap !== null && (
        <>
          <SelectField
            label="Wrap along"
            wide
            value={node.wrapShape}
            options={[
              {
                value: 'alpha',
                label: 'Its outline (transparent images)',
                disabled: node.hull === null || node.fit === 'cover',
              },
              { value: 'box', label: 'Its rectangle' },
            ]}
            onChange={(v) => set({ wrapShape: v })}
            {...ov('wrapShape')}
          />
          <NumberField
            label="Text gap X"
            min={0}
            value={wrap.padX}
            onChange={(v) => set({ wrap: { ...wrap, padX: v } })}
            {...ov('wrap')}
          />
          <NumberField
            label="Text gap Y"
            min={0}
            value={wrap.padY}
            onChange={(v) => set({ wrap: { ...wrap, padY: v } })}
            {...ov('wrap')}
          />
          {node.hull === null && (
            <Hint>
              This image has no transparency, so text wraps its rectangle. Drop a PNG or SVG with a
              transparent background to wrap along its outline.
            </Hint>
          )}
        </>
      )}
    </Section>
  )
}

function IconButton({
  label,
  onClick,
  children,
  danger,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`grid size-7 place-items-center rounded text-[13px] ${danger === true ? 'text-red-600 hover:bg-red-50' : 'text-stone-600 hover:bg-stone-100'}`}
    >
      {children}
    </button>
  )
}

// ---- page ------------------------------------------------------------------------------------------

function PagePanel() {
  const { store } = useEditorContext()
  const doc = useEditor((s) => s.doc)
  const page = doc.page
  const set = (patch: Partial<Doc['page']>) => store.update((d) => updatePage(d, patch))
  return (
    <>
      <Section title="Page">
        <TextField
          label="Name"
          value={doc.name}
          onChange={(v) => store.update((d) => renameDoc(d, v))}
        />
        <ColorField
          label="Background"
          value={page.background}
          onChange={(v) => set({ background: v })}
        />
        <NumberField
          label="Design width"
          min={320}
          value={page.designWidth}
          onChange={(v) => set({ designWidth: Math.max(320, v) })}
        />
        <SelectField
          label="Height"
          wide
          value={page.heightMode}
          options={[
            { value: 'content', label: 'Grows with content (article)' },
            { value: 'viewport', label: 'One screen tall (poster)' },
            { value: 'fixed', label: 'Fixed' },
          ]}
          onChange={(v) => set({ heightMode: v })}
        />
        {page.heightMode === 'fixed' && (
          <NumberField
            label="Height"
            min={100}
            value={page.height ?? 900}
            onChange={(v) => set({ height: v })}
          />
        )}
        <NumberField
          label="Bottom padding"
          min={0}
          value={page.paddingBottom}
          onChange={(v) => set({ paddingBottom: v })}
        />
        <Toggle
          label="Scale to fit (poster: shrink everything, no rearranging)"
          checked={page.scaleToFit}
          onChange={(v) => set({ scaleToFit: v })}
        />
      </Section>
      <Section title="Breakpoints">
        {doc.breakpoints.map((bp) => (
          <NumberField
            key={bp.id}
            label={`${bp.name} up to`}
            min={200}
            value={bp.maxWidth}
            onChange={(v) => store.update((d) => updateBreakpointWidth(d, bp.id, v))}
          />
        ))}
        <Hint>
          Each breakpoint applies at its width and below. Pick one in the top bar to edit its
          overrides.
        </Hint>
      </Section>
      <Section title="Tips">
        <Hint>
          Drag blocks from the left onto the page, drop image files or text from your computer, or
          paste. Click to select, drag to move, drag the handles to resize. Delete removes the
          selection; arrow keys nudge it.
        </Hint>
      </Section>
    </>
  )
}
