# Collab IDE

A browser-based coding IDE for writing, running, and sharing code together.

## Code together

Share a room with friends and see their edits, selections, and named cursors in real time.

![Three collaborators editing Python with cursors and an input prompt in the output](docs/screenshots/collaboration.png)

## Start a workspace or join a friend

Choose a display name to start your own workspace. Share its invitation link to bring someone into the same room.

| Your workspace | Joining a room |
| --- | --- |
| ![Screen for starting a workspace](docs/screenshots/new-workspace.png) | ![Screen for joining a collaboration room](docs/screenshots/invitation.png) |

## Five languages, one editor

Write and run Python, JavaScript, TypeScript, Lua, and SQL in the browser.
Keep several files open in tabs, with output, errors, and execution controls alongside your code.

![Multiple editor tabs with a JavaScript program open](docs/screenshots/editor-tabs.png)

## Shared files and folders

Create, rename, delete, and organize project files together. Colored dots show which files collaborators are viewing.

<img src="docs/screenshots/file-explorer.png" alt="Shared file explorer with folders, five language types, and collaborator presence dots" width="280">

## Explore a local database

Run SQLite queries, view results as tables, and browse columns or preview rows from the database explorer.
The database is local, not shared with collaborators, and resets on refresh.

![SQL editor with a teammates query, three result rows, and the local database explorer](docs/screenshots/sql-results.png)

---

Built with React, TypeScript, Monaco Editor, Python/FastAPI, Yjs, WebSockets, and browser runtimes including Pyodide, Wasmoon, and sql.js.
