import type { Doc } from '@jitter/schema'

/**
 * Local-first persistence (SPEC §10): the current doc lives in IndexedDB (localStorage is too small
 * once images are embedded). Cloud save replaces this in the accounts phase.
 */
const DB = 'jitter'
const STORE = 'docs'
const KEY = 'current'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** The saved doc as raw JSON (run it through `migrateDoc`), or null. */
export async function loadSavedDoc(): Promise<unknown> {
  if (typeof indexedDB === 'undefined') return null
  try {
    const db = await open()
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

export async function saveDoc(doc: Doc): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await open()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(doc, KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** Downloads the doc as a .jitter.json file. */
export function downloadDoc(doc: Doc): void {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: `${doc.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'jitter'}.jitter.json`,
  })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
