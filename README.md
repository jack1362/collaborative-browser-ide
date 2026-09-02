# Collab IDE

A browser-based coding workspace for writing, running, and sharing code together.
Built by [Jack Lenhart](https://github.com/jack1362).

## Code together

Share a room with friends and see their edits, selections, and named cursors in real time.
Run code and answer input prompts without leaving the editor.

![Three collaborators editing Python with named cursors and an interactive input prompt](docs/screenshots/collaboration.png)

## Start a workspace or join a friend

Choose a display name to start your own workspace. Share its invitation link to bring someone into the same room.

| Your workspace | Joining a room |
| --- | --- |
| ![Display-name screen for starting a workspace](docs/screenshots/new-workspace.png) | ![Display-name screen for joining an invited collaboration room](docs/screenshots/invitation.png) |

## Five languages, one editor

Write and run Python, JavaScript, TypeScript, Lua, and SQL in the browser.
Keep several files open in tabs, with output, errors, and execution controls alongside your code.
Web Workers keep execution off the editor's UI thread.

![Multiple editor tabs with a JavaScript program open](docs/screenshots/editor-tabs.png)

## Shared files and folders

Create, rename, delete, and organize project files together. Colored dots show which files collaborators are viewing.

<img src="docs/screenshots/file-explorer.png" alt="Shared file explorer with folders, five language types, and collaborator presence dots" width="280">

## Explore a local database

Run SQLite queries, view results as tables, and browse columns or preview rows from the database explorer.
SQL files in the same tab use the same running database. The database is local to that tab, not shared with collaborators, and resets on refresh.

![SQL editor with a teammates query, three result rows, and the local database explorer](docs/screenshots/sql-results.png)

---

Built with React, TypeScript, Monaco Editor, Python/FastAPI, Yjs, WebSockets, and browser runtimes including Pyodide, Wasmoon, and sql.js.

This is a portfolio project in development: shared projects currently live in server memory, and anyone with a room link can join. Durable saving and authentication are not implemented yet.

[Local setup, architecture, and testing guide](docs/DEVELOPMENT.md)
