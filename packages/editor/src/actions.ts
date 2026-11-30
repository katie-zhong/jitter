import { boxToLayout } from '@jitter/engine'
import type { ConstraintX, ConstraintY } from '@jitter/schema'
import { importImageFile, isAcceptedImage } from './assets'
import { insertHeadline, insertImage, insertShape, insertTextBlock, type Placement } from './ops'
import type { EditorStore } from './store'

/** Things the insert panel offers. */
export type InsertKind = 'text' | 'headline' | 'circle' | 'rect' | 'blob'

/** dataTransfer type the insert panel uses for drag-and-drop onto the page. */
export const INSERT_MIME = 'application/x-jitter-insert'

/** Default on-screen size (page px) of each insertable thing. */
const SIZES: Record<InsertKind, { w: number; h: number }> = {
  text: { w: 520, h: 240 },
  headline: { w: 640, h: 170 },
  circle: { w: 180, h: 180 },
  rect: { w: 260, h: 160 },
  blob: { w: 240, h: 200 },
}

const CONSTRAINTS: Record<
  InsertKind | 'image',
  { constraintX: ConstraintX; constraintY: ConstraintY }
> = {
  text: { constraintX: 'scale', constraintY: 'top' },
  headline: { constraintX: 'scale', constraintY: 'top' },
  circle: { constraintX: 'scale', constraintY: 'scale' },
  rect: { constraintX: 'scale', constraintY: 'scale' },
  blob: { constraintX: 'scale', constraintY: 'scale' },
  image: { constraintX: 'scale', constraintY: 'scale' },
}

/** A point on the page in page px at the current preview width. */
export interface PagePoint {
  x: number
  y: number
}

/**
 * Design-space placement for something of `size` centred on `center`, at the current preview
 * width: what you drop is exactly where and how big it appears, whichever width you're viewing.
 */
function place(
  store: EditorStore,
  center: PagePoint,
  size: { w: number; h: number },
  kind: InsertKind | 'image',
): Placement {
  const { doc, previewWidth } = store.getState()
  const w = Math.min(size.w, previewWidth - 40)
  const h = size.h * (w / size.w)
  const x = Math.max(0, Math.min(previewWidth - w, center.x - w / 2))
  const y = Math.max(0, center.y - h / 2)
  return boxToLayout({ x, y, w, h }, CONSTRAINTS[kind], previewWidth, doc.page.designWidth)
}

export function insertKind(store: EditorStore, kind: InsertKind, center: PagePoint): string {
  const at = place(store, center, SIZES[kind], kind)
  let id = ''
  store.update((doc) => {
    const r =
      kind === 'text'
        ? insertTextBlock(doc, at)
        : kind === 'headline'
          ? insertHeadline(doc, at)
          : insertShape(doc, kind, at)
    id = r.id
    return r.doc
  })
  store.select(id)
  return id
}

/** Inserts dropped or pasted text as a new text block. */
export function insertTextAt(store: EditorStore, text: string, center: PagePoint): string {
  const at = place(store, center, SIZES.text, 'text')
  let id = ''
  store.update((doc) => {
    const r = insertTextBlock(doc, at, text.trim().slice(0, 50_000))
    id = r.id
    return r.doc
  })
  store.select(id)
  return id
}

/**
 * Imports image files and places them (cascaded slightly when several are dropped). Images with
 * transparency wrap text by their outline; opaque ones by their box. Returns per-file errors.
 */
export async function insertImageFiles(
  store: EditorStore,
  files: readonly File[],
  center: PagePoint,
): Promise<{ ids: string[]; errors: string[] }> {
  const ids: string[] = []
  const errors: string[] = []
  let offset = 0
  for (const file of files) {
    if (!isAcceptedImage(file)) {
      errors.push(`${file.name}: not a PNG, JPEG, WebP, GIF or SVG image`)
      continue
    }
    try {
      const { asset, hull } = await importImageFile(file)
      const longest = 380
      const scale = longest / Math.max(asset.width, asset.height)
      const size = { w: asset.width * scale, h: asset.height * scale }
      const at = place(store, { x: center.x + offset, y: center.y + offset }, size, 'image')
      store.update((doc) => {
        const r = insertImage(doc, asset, hull, at)
        ids.push(r.id)
        return r.doc
      })
      offset += 24
    } catch (e) {
      errors.push(`${file.name}: ${e instanceof Error ? e.message : 'could not be imported'}`)
    }
  }
  if (ids.length > 0) store.select(ids[ids.length - 1]!)
  return { ids, errors }
}
