import { Code, FolderOpen, Terminal } from 'lucide-react'

const views = [
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'editor', label: 'Editor', icon: Code },
  { id: 'output', label: 'Output', icon: Terminal },
] as const

export type WorkspaceView = (typeof views)[number]['id']

type MobileWorkspaceNavProps = {
  view: WorkspaceView
  onViewChange: (view: WorkspaceView) => void
}

export function MobileWorkspaceNav({
  view,
  onViewChange,
}: MobileWorkspaceNavProps) {
  return (
    <nav className="mobile-workspace-nav" aria-label="Workspace views">
      {views.map(({ id, label, icon: Icon }) => (
        <button
          type="button"
          key={id}
          aria-controls={`workspace-${id}`}
          aria-pressed={view === id}
          onClick={() => onViewChange(id)}
        >
          <Icon aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  )
}
