import type { Metadata } from 'next'
import { ExtensionPopupDemo } from '@/components/extension-popup-demo'
import type { ExtensionStatus } from '@/components/ExtensionPopup'

export const metadata: Metadata = {
  title: 'Extension popup',
}

type PopupPageProps = {
  searchParams: Promise<{ state?: string }>
}

export default async function PopupPage({ searchParams }: PopupPageProps) {
  const params = await searchParams
  const initialStatus: ExtensionStatus =
    params.state === 'scanning' || params.state === 'done' ? params.state : 'idle'

  return (
    <main className="flex min-h-screen w-full items-start justify-center bg-zinc-950 sm:items-center sm:p-6">
      <ExtensionPopupDemo initialStatus={initialStatus} />
    </main>
  )
}
