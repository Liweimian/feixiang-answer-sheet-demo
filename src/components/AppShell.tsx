import type { PropsWithChildren } from 'react'

export function AppShell({ children }: PropsWithChildren) {
  return (
    <div className="fx-app answer-sheet-app">
      <main className="fx-content">
        <div className="fx-zoom-area">{children}</div>
      </main>

    </div>
  )
}
