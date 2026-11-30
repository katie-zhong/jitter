import { alphaHull } from '@jitter/engine'
import type { Asset, Point } from '@jitter/schema'
import { newId } from './ops'

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'] as const
type AcceptedMime = (typeof ACCEPTED)[number]

/** Largest side kept for raster images. Bigger files are downscaled so docs stay small. */
const MAX_SIDE = 2400
const MAX_BYTES = 20 * 1024 * 1024

export class ImportError extends Error {
  override name = 'ImportError'
}

export function isAcceptedImage(file: File): boolean {
  return (ACCEPTED as readonly string[]).includes(file.type)
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new ImportError('could not read file'))
    r.readAsDataURL(blob)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new ImportError('the image could not be decoded'))
    img.src = src
  })
}

/**
 * Turns a dropped or picked image file into a doc asset plus its opaque outline (null for opaque
 * images, which then wrap by their box). Large rasters are downscaled; transparency is kept.
 */
export async function importImageFile(file: File): Promise<{ asset: Asset; hull: Point[] | null }> {
  if (!isAcceptedImage(file))
    throw new ImportError(`${file.type || 'this file type'} is not a supported image`)
  if (file.size > MAX_BYTES) throw new ImportError('images up to 20 MB are supported')
  const mime = file.type as AcceptedMime

  let src = await readAsDataUrl(file)
  let img = await loadImage(src)
  // SVGs without intrinsic size report 0; give them a square default.
  let width = img.naturalWidth || 600
  let height = img.naturalHeight || 600

  if (mime !== 'image/svg+xml' && Math.max(width, height) > MAX_SIDE) {
    const scale = MAX_SIDE / Math.max(width, height)
    width = Math.round(width * scale)
    height = Math.round(height * scale)
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    canvas.getContext('2d')?.drawImage(img, 0, 0, width, height)
    src = canvas.toDataURL(mime === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9)
    img = await loadImage(src)
  }

  const hull = mime === 'image/jpeg' ? null : alphaHull(img, width, height)
  const outMime: AcceptedMime =
    src.startsWith('data:image/png') && mime !== 'image/png' ? 'image/png' : mime
  return {
    asset: {
      id: newId('asset'),
      name: file.name.slice(0, 200) || 'image',
      mime: outMime,
      width,
      height,
      src,
    },
    hull,
  }
}
