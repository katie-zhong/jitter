import type { Metadata } from 'next'
import { EditorClient } from './EditorClient'

export const metadata: Metadata = { title: 'Editor · Jitter' }

export default function EditorPage() {
  return <EditorClient />
}
