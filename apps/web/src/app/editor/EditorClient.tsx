'use client'

import dynamic from 'next/dynamic'

// Pretext measures text with a browser Canvas, so the editor never renders on the server.
const Editor = dynamic(() => import('@jitter/editor').then((m) => m.Editor), {
  ssr: false,
  loading: () => (
    <div className="grid h-dvh place-items-center text-sm text-stone-500">Loading the editor…</div>
  ),
})

export function EditorClient() {
  return <Editor />
}
