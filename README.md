# LifeBoard

A canvas-based life & project board — sections, post-its, text cards, to-do
lists with nested drag-reorderable items, connectors, and a calendar view.

## Installing

There are no prebuilt downloads — you build the app from this source, then
install the result. The steps are the same everywhere:

```bash
git clone https://github.com/gufranSabri/LifeBoard.git
cd LifeBoard
npm install
```

You need **Node.js 20 or newer** (`node -v` to check) and git. Then follow the
section for your OS below.

> **Build on the OS you're installing to.** Cross-compiling Electron apps is
> possible but needs extra tooling (Wine for Windows installers, for example),
> so building Windows on Windows and Linux on Linux is by far the smoothest
> path.

### macOS

```bash
npm run package:mac
```

This produces, in `release/`:

| File | Use |
| --- | --- |
| `mac-arm64/LifeBoard.app` | the built app |
| `LifeBoard-0.1.0-arm64.dmg` | for archiving / moving to another Mac |
| `LifeBoard-0.1.0-arm64-mac.zip` | unzips straight to a runnable `.app` |

Install it:

```bash
cp -R release/mac-arm64/LifeBoard.app /Applications/
xattr -dr com.apple.quarantine /Applications/LifeBoard.app
open -a /Applications/LifeBoard.app
```

Then **right-click the Dock icon → Options → Keep in Dock**.

The `xattr` line matters: the app is not code-signed with an Apple Developer
ID (that needs a paid account), so Gatekeeper would otherwise refuse to open
it with a "damaged / unidentified developer" warning. Clearing the quarantine
flag is a one-time step per build, and is only appropriate because you built
this app yourself from this source. If you skip it and get blocked, the
alternative is **System Settings → Privacy & Security → "Open Anyway"**.

The build targets Apple Silicon (`arm64`). On an Intel Mac, change `--arm64`
to `--x64` in the `package:mac` script.

If `package:mac` fails during its icon step (`Cannot read properties of
undefined (reading 'whenReady')`), the committed `resources/icon.icns` is
already up to date — skip the regeneration and package directly:

```bash
npm run build && npx electron-builder --mac --arm64
```

### Windows

```bash
npm run package:win
```

This produces, in `release\`:

| File | Use |
| --- | --- |
| `LifeBoard Setup 0.1.0.exe` | normal installer (Start Menu + desktop shortcut) |
| `LifeBoard 0.1.0.exe` | portable — runs directly, no install |
| `win-unpacked\LifeBoard.exe` | the built app |

Run the installer and follow the prompts; you can choose the install
directory. It installs for the current user, so **no administrator rights are
needed**.

The app is unsigned, so SmartScreen will likely show *"Windows protected your
PC"*. Click **More info → Run anyway**. As with macOS, this is only reasonable
because you built the binary yourself.

### Linux

```bash
npm run package:linux
```

This produces, in `release/`:

| File | Use |
| --- | --- |
| `LifeBoard-0.1.0.AppImage` | runs on any distro, no install |
| `lifeboard_0.1.0_amd64.deb` | Debian / Ubuntu package |
| `linux-unpacked/LifeBoard` | the built app |

**AppImage** — just mark it executable and run:

```bash
chmod +x release/LifeBoard-0.1.0.AppImage
./release/LifeBoard-0.1.0.AppImage
```

**Debian / Ubuntu** — install with apt so it lands in your applications menu:

```bash
sudo apt install ./release/lifeboard_0.1.0_amd64.deb
```

If the AppImage fails to start, the usual cause is a missing FUSE library
(`sudo apt install libfuse2` on Ubuntu 22.04+), or missing Electron runtime
libraries — on a minimal install:

```bash
sudo apt install libgtk-3-0 libnss3 libasound2
```

### Rebuilding after a code change

Re-run the same `package:*` command. On macOS, replace the installed copy:

```bash
npm run package:mac
rm -rf /Applications/LifeBoard.app
cp -R release/mac-arm64/LifeBoard.app /Applications/
xattr -dr com.apple.quarantine /Applications/LifeBoard.app
```

On Windows, run the new installer over the old version. On Linux, replace the
AppImage or reinstall the `.deb`.

**Your board is never touched by any of this** — it lives outside the app, as
described next.

## Where your data lives

| OS | Location |
| --- | --- |
| macOS | `~/Library/Application Support/LifeBoardData/` |
| Windows | `%APPDATA%\LifeBoardData\` |
| Linux | `~/.config/LifeBoardData/` |

```
LifeBoardData/
├── board.json       # sections, items, connectors — the whole board
├── board.json.bak   # previous good copy, restored automatically if the main file is corrupt
└── settings.json    # preferences (chmod 600 — may hold API keys)
```

This location is **fixed and independent of the app itself**. It is
deliberately *not* Electron's default `userData` directory, because that path
is derived from the app's name — `lifeboard` when run via `npm run dev`,
`LifeBoard` once packaged — which would mean the dev app and the installed
app silently used two different boards.

The practical consequence, and the point of the design:

- Rebuilding, repackaging, or reinstalling the app **never touches your data**.
- Editing the code and recompiling **never touches your data**.
- Bumping the version, or even renaming the app, **never touches your data**.
- Uninstalling the app leaves the board fully intact.

The only way to move the board is the `LIFEBOARD_DATA_DIR` environment
variable, which is useful for testing against a throwaway board:

```bash
LIFEBOARD_DATA_DIR=/tmp/lb-scratch npm run dev
```

### Durability

Writes are debounced (300 ms) and then written **atomically** — to a temp file
that is renamed over the target — so an interrupted write can never leave a
half-written board. Before each write the previous file is copied to
`board.json.bak`. On load, a corrupt `board.json` automatically falls back to
that backup; if both fail validation the bad file is preserved as
`board.json.corrupt-<timestamp>` rather than discarded.

Pending edits are flushed when the last window closes, on quit, on
`SIGINT`/`SIGTERM`/`SIGHUP`, and on an uncaught exception.

### Backing it up

It's plain JSON in a stable location, so a backup is just a copy:

```bash
# macOS
cp -R ~/Library/Application\ Support/LifeBoardData ~/Desktop/lifeboard-backup

# Linux
cp -R ~/.config/LifeBoardData ~/Desktop/lifeboard-backup
```

```powershell
# Windows (PowerShell)
Copy-Item -Recurse $env:APPDATA\LifeBoardData $env:USERPROFILE\Desktop\lifeboard-backup
```

## The icon

`resources/icon.svg` is the source of truth. `npm run icons` rasterizes it
with Electron's own Chromium into `resources/icon.icns` (all ten sizes macOS
wants, including Retina `@2x` variants) plus a 1024px `icon.png`. Edit the
SVG and re-run to change the icon.

`package:mac` runs this automatically, since macOS needs the `.icns`. The
Windows and Linux builds use the committed `icon.png` directly and skip the
step — the rasterizer drives Electron, which is unnecessary overhead when
only the PNG is required.

## Development

```bash
npm run dev         # run in development with hot reload
npm run typecheck   # tsc over main + renderer
npm run lint
```
