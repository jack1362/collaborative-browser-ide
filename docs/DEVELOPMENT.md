# Collab IDE development guide

[Back to the project overview](../README.md)

Run the backend commands below from the repository root. The frontend commands
run from the `frontend` directory.

A browser-based collaborative IDE built incrementally. Python, JavaScript,
TypeScript, Lua, and SQL run locally in each browser, while a FastAPI WebSocket relay
synchronizes one in-memory Yjs project document between collaborators. There is
no server database, authentication, durable persistence, Redis, or AI yet.
Docker, Caddy, GitHub Actions, and an optional AWS demo stack support deployment;
see the [deployment guide](DEPLOYMENT.md).

## What works

- Edit Python, JavaScript, TypeScript, Lua, and SQL in Monaco Editor.
- Switch between files in a shared in-memory project tree.
- Keep multiple files open in a local tab strip and close unneeded tabs.
- Preserve file edits while navigating between files.
- Create `.py`, `.js`, `.ts`, `.lua`, and `.sql` files and see them appear for every collaborator.
- Create shared folders at the project root.
- Drag files into folders and synchronize the move.
- Rename files and folders for every collaborator.
- Delete files or complete folder subtrees with confirmation.
- Collapse and expand directory hierarchies.
- Run Python entirely in the browser with Pyodide.
- Run JavaScript in a native browser Web Worker.
- Compile and run TypeScript in a dedicated browser Web Worker.
- Run Lua 5.4 in a Web Worker using Wasmoon.
- Run SQLite queries in a Web Worker using sql.js and WebAssembly.
- View SQL rows and columns in a structured results table.
- See standard output and Python tracebacks in the output panel.
- Answer Python, JavaScript, TypeScript, and Lua input prompts from an inline
  terminal-style input field.
- Stop running Python without freezing the editor.
- Stop running JavaScript or Lua without freezing the editor.
- Automatically stop any supported language after five seconds.
- Collaboratively edit the same file across separate browser windows.
- See collaborator presence, selections, and named cursors in Monaco.
- See which collaborators are viewing each file in the explorer.
- Merge simultaneous text edits with a Yjs CRDT.
- Ask each visitor for a display name before loading the workspace.
- Create an isolated project room when visiting the bare homepage.
- Copy a project-specific link to invite a collaborator into the same room.
- Rebuild the complete project inside Pyodide before each execution.
- Discover and run `unittest` files matching `tests/test_*.py`.
- Show structured passed, failed, errored, and skipped test results.

## Run locally

Node.js 20.19+ or 22.12+ is required by Vite 8.

```bash
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd frontend
pnpm install
pnpm dev
```

In a second terminal, start the collaboration server:

```bash
.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --reload-dir backend --port 8000
```

Open the local URL printed by Vite once, then use **Share** and open the copied
project URL in the second browser window.

## Load-test collaboration

The frontend includes a Node-based load test that creates real Yjs clients in
one collaboration room, sends valid document and awareness updates, verifies
fan-out delivery, and reports connection time, delivery percentage, errors,
and p50/p95/p99 relay latency. Start the backend, then run:

```bash
cd frontend
pnpm load-test -- --clients 10,25,50,75,100
```

Each room size uses a new isolated project ID. The ramp stops if delivery falls
below 99% or any socket reports an error. Results from localhost measure the
application itself; production results also include Cloudflare, the tunnel,
the NAS, and the tester's network.

For a visible production demonstration, run:

```bash
pnpm load-test -- --url wss://ide.jacklenhart.com/ws --origin https://ide.jacklenhart.com --clients 75 --room load-demo --demo-seconds 60
```

Named load bots will appear as collaborators, move valid Yjs cursors, and five
of them will append labeled edits to a seeded Python file. Open the printed room
URL while the command is running and enter a display name. Always use a fresh
throwaway room: demo edits intentionally change that room's shared document.

Opening the bare homepage creates a random project ID and adds it to the URL,
for example `?project=8aef...`. Use the **Share** button to copy that complete
URL with an additional `invite=1` marker. Browsers with the same project ID join
the same Yjs room; separately generated IDs remain isolated. The invitation
marker changes only the display-name screen, not the room identity.

Duplicating an existing project tab also duplicates its project URL, so it joins
the same room by design. Use **New** in the IDE header to open the bare homepage
in another tab and generate a separate workspace with a new project ID.

### Launch from VS Code

Open the **Run and Debug** view, select
**Launch Collab IDE + Collaboration**, and choose **Run Without Debugging**
(`Ctrl+F5`). VS Code starts both Vite and FastAPI, then opens the IDE.

The equivalent npm setup for a new empty directory is:

```bash
mkdir frontend
cd frontend
npm create vite@latest . -- --template react-ts
npm install
npm install @monaco-editor/react monaco-editor pyodide wasmoon sql.js yjs y-protocols lucide-react
npm install --save-dev @types/sql.js
npm run dev
```

## Architecture

`App.tsx` coordinates collaboration, the locally selected file, and output
state. `languageRegistry.ts` is the central map from a file extension to a
language ID, Monaco language mode, display metadata, and execution runner.
`CodeEditor.tsx` adapts Monaco's editor API to React and asks that registry which
syntax mode to use.
`useProjectFiles.ts` converts the shared Yjs nodes into the project tree used by
React and implements shared create and move operations. `usePyodide.ts` manages
the Python Web Worker, while `useJavaScriptRunner.ts` manages the JavaScript Web
Worker. `useTypeScriptRunner.ts` manages a worker containing the TypeScript
compiler, and `useLuaRunner.ts` manages a worker containing Wasmoon’s Lua 5.4
WebAssembly runtime. `useCodeRunner.ts` dispatches Run and Stop to the selected
language's runner so `App.tsx` does not need language-specific execution logic.
`python.worker.ts` loads Pyodide away from React's UI thread, executes source,
captures `stdout` and `stderr`, and sends a typed result back to the hook.
When a supported language calls its input function, the worker sends the prompt
to React and waits for an `input-response` worker message. Submitting the inline
form resolves a pending Promise inside the worker. Pyodide's `run_sync` bridge
lets normal Python `input()` wait on that Promise, while Wasmoon lets Lua await
it internally. JavaScript and TypeScript use `await input()` or
`await readline()` because browser messages are asynchronous.
`javascript.worker.ts` executes the selected `.js` file with a captured console
and sends the same typed result shape back to React.
`typescript.worker.ts` transpiles the selected `.ts` file, reports syntax and
emit diagnostics, then executes the generated JavaScript with the same captured
console behavior.
`lua.worker.ts` loads Wasmoon from the locally bundled WebAssembly asset,
replaces Lua's global `print` function with an output collector, and returns the
same result shape.
`sql.worker.ts` loads SQLite through sql.js from a locally bundled WebAssembly
asset. It creates one in-memory database when the worker starts, executes every
selected `.sql` file against that same database, and returns column names and
rows as structured data. After each operation it reads table names from
`sqlite_schema` and column metadata from `PRAGMA table_info`. The Database
Explorer renders that schema. Expanding a table shows its columns; its **Rows**
button previews up to 100 records in the Results panel.
**Reset DB** replaces the database with a new empty one.
`OutputPanel.tsx` renders normal output, Python test results, or SQL result tables.

Before a file or test run, React serializes every project file and the worker
rebuilds it under Pyodide's `/project` virtual filesystem. `/project/src` is
added to Python's import path, so tests can import application modules. The
**Tests** button uses Python's standard-library `unittest` discovery with the
pattern `tests/test_*.py`; a custom result class converts individual outcomes
into structured data for the test panel. No third-party Python test package is
required.

`useCollaboration.ts` creates one Yjs document for the entire project and
connects it to one FastAPI WebSocket project room. Its `project-nodes` Yjs map is
keyed by stable node ID. Each value is another Yjs map containing a node's name,
type, parent ID, and ordering; file nodes also contain a nested `Y.Text` value.
That structure lets file creation, folder creation, moves, and file contents all
merge through the same CRDT document.

`bindCollaboration.ts` connects the selected file's nested `Y.Text` value to
Monaco. It translates local text edits and cursor selections into Yjs changes,
then turns remote Yjs changes into Monaco edits and decorations. The server in
`backend/app/main.py` does not understand or rewrite the project; it only relays
encoded Yjs document and awareness updates to other browsers in the project
room.

`App.tsx` reads the project ID from the URL. If the bare homepage has no valid
ID, it generates one with `crypto.randomUUID()` and updates the address using
`history.replaceState()`, which does not reload the page. This URL is currently
the access mechanism. The Share button copies an `invite=1` version so guests see
invitation-specific entry copy; anyone who has it can currently enter the room.

After joining, the display name is stored in browser `sessionStorage` under that
project ID. Refreshing the same tab rejoins with the same name without showing
the entry screen again. A new browser session still asks for a display name.

The collaboration server keeps Yjs updates only in process memory. Restarting
FastAPI clears the shared room. File nodes, folder nodes, moves, and contents are
collaborative. The selected file and collapsed-folder state remain local UI
preferences, while awareness broadcasts the active file so the explorer can
show who is looking at it.

Open editor tabs are local React state. Selecting a file adds its stable ID to
the tab list without duplicating it; closing a tab removes only that local tab
and never deletes the shared file. Each collaborator can therefore organize a
different set of open files. Closing every tab shows an empty-editor state and
clears that collaborator's active-file awareness until another file is opened.

Test execution currently happens locally in each person's Pyodide worker. Test
results are not yet broadcast to collaborators or persisted as execution
history. The structured Tests button supports Python only for now.

An infinite loop cannot be interrupted by an ordinary JavaScript timer on the
same thread because the loop keeps that thread busy. Both execution engines run
inside Web Workers. Stop or the five-second timeout terminates the active worker,
then starts a fresh one. This keeps React and Monaco responsive, but it also
resets variables or packages that existed only inside the terminated runtime.

Interactive runtime input uses typed messages and Promises, so it does not need
shared browser memory or cross-origin isolation. The five-second execution timer
pauses while the program is waiting for a person and starts again after each
submitted line. Stop still terminates the worker while an input prompt is open.

The first JavaScript, TypeScript, Lua, and SQL runners intentionally execute one
selected file at a time. JavaScript supports console output, errors, promises,
and top-level `await`; TypeScript compiles type syntax before using the same
JavaScript engine; Lua supports `print` output and Lua errors. JavaScript and
TypeScript programs can call `await input(prompt)` or `await readline(prompt)`;
these are IDE-provided runtime functions, not standard Node.js globals. Lua can
call `input(prompt)` or `io.read()` for basic line input. SQL executes every
statement in the selected file against the worker's current SQLite database.
Tables and rows survive file changes and later runs, but remain local to that
browser and disappear after Reset DB, a worker restart, or a page refresh. ES module imports,
Lua `require` between project files, complete TypeScript project type-checking,
and language-specific test frameworks are later steps. Python remains the
example of a multi-file runtime because Pyodide rebuilds the complete virtual
project.

JavaScript, TypeScript, Lua, and SQL workers are lazy: each starts only when its
language is selected for the first time. This prevents newly added runtime
bundles—especially the TypeScript compiler—from increasing every visitor's
initial download. A started worker remains available when switching tabs.

The project tree is intentionally not durable yet. Refreshing reconnects to the
current in-memory room, but restarting FastAPI clears that room and the first
browser seeds the starter project again. Database persistence belongs to a later
phase.

New file and folder names are validated in `useProjectFiles.ts`. File names
without an extension receive `.py`; `.py`, `.js`, `.ts`, `.lua`, and `.sql` are
recognized through the language registry. Other extensions, duplicate sibling
names, and path separators are rejected. Renaming between supported extensions
updates the file's language for every collaborator.

Renames keep the node's stable ID, so changing a file or folder name does not
replace its shared contents. Deletes remove the selected node and all of its
descendants in one Yjs transaction. The project root and the last remaining
code file are protected from deletion.

File moves update only a file node's `parentId`. The file keeps its stable ID and
content, while its calculated path and Monaco model path change. Collapsed folder
IDs are presentation state owned by `FileExplorer`; collapsing never changes the
project data.

Pyodide's JavaScript loader is bundled from npm. Its WebAssembly runtime assets
are loaded from the version-matched official jsDelivr distribution when the app
starts, so the first load requires a network connection.

## Phase 1 test cases

1. Wait for **Python ready**, then run the starter program.
2. Replace it with `print(2 + 2)` and verify the output is `4`.
3. Run `print("before")\nraise ValueError("boom")` and verify both the printed
   line and traceback appear in the error color.
4. Run `x = 1` and verify the empty-output message appears.
5. Edit `main.py`, switch to `calculations.py`, then switch back and verify the
   `main.py` edit is still present.
6. Create `helpers`, verify it becomes `helpers.py`, type code, and run it.
7. Create a root folder named `tests` and verify it appears beside `src`.
8. Try to create another `tests` folder and verify the duplicate-name error.
9. Drag `main.py` onto `tests`, verify its path changes, and run it again.
10. Click the arrow beside `tests` to hide and reveal its contents.
11. After moving the original `main.py` to `tests`, select a file in `src`, create
    another `main.py`, and try moving it to `tests`. Verify the conflicting move
    is rejected rather than overwriting either file.
12. Run `while True:\n    pass`, verify the editor remains responsive, and click
    **Stop**. Verify the output reports that execution stopped and Python reloads.
13. Run the same loop without clicking **Stop**. Verify it ends after five
    seconds, then wait for **Python ready** and successfully run `print("ready")`.
14. Start both servers, open the IDE, and use **Share** to open its project URL
    in a second browser window. Enter a different display name in each, then
    select the same file. Verify the header shows `2 online`, typing appears in
    both editors, and moving or selecting the cursor displays the other person's
    colored cursor and name.
15. Type at the same time in different parts of the file and verify both edits
    remain. Close one window and verify the remaining window returns to
    `1 online`.
16. Click **Tests** and verify the two starter calculation tests pass.
17. Change `total_numbers([2, 3, 5])` in the starter test to expect `11`, rerun
    tests, and verify the failed case and traceback appear. Restore `10` and
    verify the suite returns to green.
18. Create a file in one window and verify it appears in the other window without
    refreshing.
19. Create a folder and drag a file into it. Verify the same hierarchy appears in
    the other window and that the file contents are unchanged.
20. Select different files in the two windows. Verify the explorer's colored
    dots identify which collaborator is viewing each file.
21. Hover over a file, rename it, and verify its tab, path, and name update in
    both windows without losing its contents.
22. Rename a folder and verify all descendant paths update in both windows.
23. Delete a folder, confirm the warning, and verify its complete subtree is
    removed for both collaborators. Try to delete the last remaining file and
    verify the operation is rejected.
24. Open the bare homepage in two windows independently and verify their project
    query parameters differ and edits do not cross between them.
25. Use **Share** in one project, open the copied URL in another window, and
    verify it shows the collaboration-invite display-name screen. Join and
    verify both windows now share files, edits, and presence.
26. Refresh either joined window and verify it reconnects directly to the IDE
    with the same display name instead of returning to the entry screen.
27. Click **New** and verify the new tab receives a different project ID. Edit
    files there and confirm those changes do not appear in the original room.
28. Open several files from the explorer, switch between their tabs, and close
    active and inactive tabs. Close the final tab, verify the empty-editor
    message appears and Run is disabled, then reopen a file from the explorer.
29. Open the starter `hello.js`, verify Monaco shows JavaScript syntax colors,
    click **Run**, and verify each `console.log` line appears in Output.
30. Create `error.js` containing `console.log('before'); throw new Error('boom')`.
    Run it and verify both the log and JavaScript stack trace appear.
31. Run `while (true) {}` in a `.js` file. Verify the editor stays responsive,
    Stop works, and the automatic timeout also terminates it after five seconds.
32. Rename a `.py` file to `.js` and verify its icon, Monaco language mode,
    runtime label, and runner all switch for every collaborator.
33. Select a JavaScript file and verify **Tests** is disabled, then select a
    Python file and verify the Python `unittest` runner is available again.
34. Open the starter `hello.lua`, verify Monaco shows Lua syntax colors, run it,
    and verify every `print` line appears in Output.
35. Run `print("before")\nerror("boom")` in a `.lua` file and verify both the
    printed line and Lua stack trace appear.
36. Run `while true do end` in Lua. Verify Stop works and the five-second
    automatic timeout restarts only the Lua worker.
37. Rename a `.js` file to `.lua` and verify its icon, Monaco mode, runtime
    label, and execution engine switch for every collaborator.
38. Open the starter `hello.ts`, verify TypeScript syntax highlighting, run it,
    and verify its compiled JavaScript console output appears.
39. Create a `.ts` file containing `const name: string = 'Collab'` and log the
    value. Verify the type annotation is removed during compilation and the code
    executes.
40. Add malformed TypeScript syntax and verify compiler diagnostics appear in
    Output instead of executing partial JavaScript.
41. Run `while (true) {}` in TypeScript and verify Stop and the five-second
    timeout terminate and restart only the TypeScript worker.
42. Open the starter `team.sql`, wait for **SQLite ready**, and click **Run**.
    Verify the result table has `name`, `role`, and `commits` columns and three
    rows sorted by commits.
43. Add `SELECT COUNT(*) AS teammate_count FROM teammates;` to `team.sql` and
    verify a second result table appears.
44. Run `SELECT missing_column FROM teammates;` and verify the SQLite error is
    shown in the error color instead of a result table.
45. Create a `.sql` file containing only `CREATE TABLE notes (body TEXT);` and
    verify it reports successful completion with no rows returned.
46. Run `name = input("Your name: ")\nprint(f"Hello, {name}!")`, enter a name in
    the output panel, and verify the greeting appears.
47. Run four consecutive `int(input(...))` calls, answer every prompt, and
    verify the calculated result uses all four values.
48. Leave a Python input prompt open for longer than five seconds and verify the
    program remains waiting. Submit a value and verify normal execution resumes.
49. Open an input prompt, click **Stop**, and verify the worker restarts without
    freezing the editor.
50. Run `const name = await input('Name: '); console.log('Hello', name)` in JavaScript
    and verify the inline prompt and final output.
51. Run `const age: number = Number(await input('Age: ')); console.log(age + 1)` in
    TypeScript and verify Monaco recognizes `input`, compilation succeeds, and
    the submitted value is used.
52. Run `local name = input('Name: ')\nprint('Hello, ' .. name)` in Lua and
    verify the inline prompt and final output.
53. Run `print('Enter a value')\nlocal value = io.read()\nprint(value)` in Lua
    and verify basic `io.read()` uses the same input panel.
54. Leave each language waiting for input longer than five seconds, verify it
    remains waiting, then submit a value and confirm the execution timer resumes.
55. Reset SQLite, run one `.sql` file that creates a `notes` table, then run a
    separate file containing `INSERT INTO notes VALUES ('remembered');`.
56. Run a third SQL file containing `SELECT * FROM notes;` and verify it returns
    the row created by the other files.
57. Click **Reset DB**, rerun the SELECT, and verify SQLite reports that the
    `notes` table no longer exists.
58. Create a table and verify it appears under **Database** with its columns,
    declared types, and primary-key marker.
59. Click **Rows** beside the table and verify Output previews up to 100 rows without
    changing the active editor file.
60. Drop the table or reset SQLite and verify it disappears from Database.
