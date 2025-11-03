# Local Development

## Installing Dependencies

- Linux / macOS: run `npm install` normally. The `postinstall` hook verifies that the `better-sqlite3` native binding is ready and exits immediately when it finds one.
- Windows (Node 22): run `npm install --ignore-scripts` to skip the failing native build step, then execute `npm run setup:sqlite`. The helper script first attempts to download the prebuilt binary via `prebuild-install`; if no binary exists it falls back to compiling from source.
- If you do not skip scripts, the `postinstall` hook triggers `npm run setup:sqlite` automatically.

## Rebuilding `better-sqlite3`

- Use `npm run rebuild:sqlite` when you intentionally want to rebuild the addon (for example, after installing Build Tools or when switching Node versions). The command runs `npm rebuild better-sqlite3` and verifies that the binding is now available.
- If both the prebuilt download and the automatic rebuild fail, install the Visual Studio Build Tools (C++ workload), Python 3, and Windows SDK, then re-run `npm run rebuild:sqlite`.

Once the binding is available, `npm start` will launch successfully.
