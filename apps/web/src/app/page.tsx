import { redirect } from 'next/navigation'

// No marketing page yet: the app is the editor.
export default function Home() {
  redirect('/editor')
}
