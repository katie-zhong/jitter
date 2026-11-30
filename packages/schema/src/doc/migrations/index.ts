import { Doc } from '../doc'
import { DOC_VERSION } from '../version'

/**
 * `MIGRATIONS[n]` upgrades a raw doc from version n to n + 1. Each migration works on plain JSON
 * (never on parsed types, which only describe the current version) and must have a test.
 */
export const MIGRATIONS: Readonly<
  Record<number, (raw: Record<string, unknown>) => Record<string, unknown>>
> = {
  // 1 → 2: image nodes need an asset table.
  1: (raw) => ({ ...raw, assets: raw.assets ?? {} }),
}

export class DocVersionError extends Error {
  override name = 'DocVersionError'
}

/** Upgrades a stored or imported doc of any known version to the current one, then validates it. */
export function migrateDoc(raw: unknown): Doc {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new DocVersionError('doc must be a JSON object')
  }
  let current = raw as Record<string, unknown>
  const version = current.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new DocVersionError('doc has no valid version')
  }
  if (version > DOC_VERSION) {
    throw new DocVersionError(`doc version ${version} is newer than this build (${DOC_VERSION})`)
  }
  for (let v = version; v < DOC_VERSION; v++) {
    const step = MIGRATIONS[v]
    if (step === undefined) throw new DocVersionError(`no migration from version ${v}`)
    current = { ...step(current), version: v + 1 }
  }
  return Doc.parse(current)
}
