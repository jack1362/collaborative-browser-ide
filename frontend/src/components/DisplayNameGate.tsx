import { useState, type FormEvent } from 'react'

type DisplayNameGateProps = {
  isInvited: boolean
  onJoin: (displayName: string) => void
}

export function DisplayNameGate({ isInvited, onJoin }: DisplayNameGateProps) {
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const normalizedName = displayName.trim().replace(/\s+/g, ' ')
    if (normalizedName.length < 2) {
      setError('Use at least 2 characters.')
      return
    }

    onJoin(normalizedName)
  }

  return (
    <main className="join-screen">
      <section className="join-card" aria-labelledby="join-title">
        <div className="join-brand" aria-label="Collab IDE">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span className="brand-name">Collab</span>
          <span className="brand-product">IDE</span>
        </div>

        <div className="join-copy">
          <span className="join-eyebrow">
            {isInvited ? 'Collaboration invite' : 'New coding environment'}
          </span>
          <h1 id="join-title">
            {isInvited
              ? "You've been invited to a coding room"
              : 'Start your workspace'}
          </h1>
          <p>
            {isInvited
              ? 'Enter a display name so your collaborator knows who joined.'
              : 'Choose the name that will appear beside your cursor while you code.'}
          </p>
        </div>

        <form className="join-form" onSubmit={handleSubmit}>
          <label htmlFor="display-name">Display name</label>
          <input
            id="display-name"
            name="displayName"
            type="text"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value)
              setError(null)
            }}
            placeholder="e.g. Jack"
            autoComplete="nickname"
            autoFocus
            maxLength={32}
            aria-invalid={error !== null}
            aria-describedby={error ? 'display-name-error' : undefined}
          />
          {error && (
            <span className="join-error" id="display-name-error" role="alert">
              {error}
            </span>
          )}
          <button type="submit">
            {isInvited ? 'Join collaboration' : 'Start coding'}
          </button>
        </form>

        <p className="join-note">
          {isInvited
            ? 'Anyone with this invitation link can currently join.'
            : 'You can invite a collaborator after entering the workspace.'}
        </p>
      </section>
    </main>
  )
}
