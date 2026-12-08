<img width="1920" height="1080" alt="CollabIDEDemo" src="https://github.com/user-attachments/assets/eb5324bb-75ab-4420-9f98-f8ca42da018f" />


# Collab IDE

A browser-based coding IDE for writing, running, and sharing code together.
https://ide.jacklenhart.com

## Code together

Share a room with friends and see their edits, selections, and named cursors in real time.

![Three collaborators editing Python with cursors and an input prompt in the output](docs/screenshots/collaboration.png)

## Start a workspace or join a friend

Choose a display name to start your own workspace. Share its invitation link to bring someone into the same room.

| Your workspace | Joining a room |
| --- | --- |
| ![Screen for starting a workspace](docs/screenshots/new-workspace.png) | ![Screen for joining a collaboration room](docs/screenshots/invitation.png) |

## Five languages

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

## Repository layout

The React/Vite application and its JavaScript dependencies live in
`frontend/`. The FastAPI application, Python dependencies, and backend tests
live in `backend/`. Deployment definitions remain at the repository root so
they can build and run both applications together.

## Deployment

The permanent production deployment runs in Synology Container Manager. The
NAS's existing reverse proxy or Cloudflare Tunnel terminates public HTTPS, while
an internal Caddy container serves the frontend and forwards WebSockets. GitHub
Actions tests the application, publishes frontend and backend images to GHCR,
and updates the NAS over Tailscale after CI passes. A separate Terraform stack
provides optional AWS uptime monitoring for the public homepage and backend
health endpoint. The optional S3 and CloudFront frontend demo has its own stack.

See [Deployment guide](docs/DEPLOYMENT.md) for the architecture, server
bootstrap, required GitHub settings, DNS steps, and AWS teardown instructions.
