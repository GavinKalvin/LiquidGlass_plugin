# Liquid Glass for Obsidian

An experimental macOS-only Obsidian plugin that makes the workspace, Markdown, Current Note AI sidebar, and supported EPUB reading surfaces genuinely translucent while preserving a stable scrolling path.

**V1.5.23** strengthens the Liquid Glass look while remaining scroll-safe on Obsidian 1.15.1:

- Adds **Obsidian 1.15.1** (`Electron 39.8.3` / `arm64`) to the verified native profile and ships **`vibrancy_hud.node`** (protocol v4).
- Switches the default enhanced native material to **`NSVisualEffectMaterialHUDWindow` (`13`)** (`40%` dark / `48%` light fill opacity on macOS 27.2.1 vs `80%` / `84%` on `Sidebar` and `UnderWindowBackground`), plus selectable `FullScreenUI (15)`, `Popover (6)`, `Menu (5)`, `UnderWindowBackground (21)`, and `Sidebar (7)` profiles, along with **`activeState`** (`NSVisualEffectStateActive`) so glass stays vibrant when unfocused.
- Keeps the host `NSWindow.isOpaque = YES` intact so Chromium's scrolling compositor stays 100% glitch-free (no `opaque=NO` scroll ghosting or tile corruption).
- Adds **Glass Sheen & Hierarchy** (`glassSheenStrength`) for luminous specular rim highlights, floating active tab/nav pills, frosted transient overlays (`.menu`, `.prompt`, `.suggestion-container`, `.popover`, `.modal`), Obsidian 1.15 `.mod-primary-split`/`.mod-secondary-split` sidebar compatibility, and translucent Markdown property/callout/code cards — with zero `backdrop-filter` in scrolling note viewports.
- Includes one-click rollback presets (**Restore v1.5.21** and **Restore v1.5.10**).

[简体中文说明](README.zh-CN.md)

> [!IMPORTANT]
> The bundled optional native translucency-depth control is intentionally locked to **macOS arm64, Obsidian 1.13.4 / 1.13.7 / 1.15.1, and Electron 39.8.3**. On any other runtime it fails safely and leaves Obsidian's native material unchanged. Native window structure is checked again before application.

## What it does

- Uses Obsidian's own macOS translucent-window `NSVisualEffectView` as the single behind-window backdrop source.
- Controls interface and document translucency independently.
- Adds controllable specular glass chrome (`glassSheenStrength`, `0–100%`) across sidebars, tabs, active nav items, status bar, menus, command palette, popovers, and Markdown cards without adding `backdrop-filter` to scrolling note layers.
- Adapts Obsidian 1.15+ `.mod-primary-split` and `.mod-secondary-split` sidebars as well as `.mod-left-split` and `.mod-right-split`.
- Adapts Current Note AI right-sidebar views through static material surfaces that preserve readable cards, messages, diffs, and composer controls.
- Supports [EPUB Reader and Highlighter v0.2.1](https://github.com/okkio-31mon/epub-reader-highlighter) by [@okkio-31mon](https://github.com/okkio-31mon) through a scoped same-origin iframe bridge that keeps images and media untouched; near-clear, media-free EPUB prose inherits Obsidian's text color for contrast.
- Adapts Gallery Explorer's main workspace view and fixed toolbar without changing its cards, covers, SVG, or media rendering.
- Uses one inline slider value with non-wrapping layout; older Obsidian versions receive one plain-text fallback.
- Offers selectable low-fog native `NSVisualEffectMaterial` profiles (`HUDWindow`, `FullScreenUI`, `Popover`, `Menu`, `UnderWindowBackground`, `Sidebar`), unfocused `activeState`, and direction-corrected `0–150` backdrop depth.
- Preserves the optional static text halo (`0–100%`) and provides one-click returns to v1.5.21 and v1.5.10 baselines.

This project does **not** inject `NSGlassEffectView` or flip `NSWindow.isOpaque` to `NO` on Obsidian's non-transparent `BrowserWindow` (doing so triggers Chromium scroll tile corruption). It uses public macOS `NSVisualEffectView` materials plus restrained static CSS glass surfaces.

## Stability principles

The renderer path deliberately avoids techniques that previously caused text flicker, scroll corruption, resize lag, or overshoot:

- no `scroll`, `wheel`, or `resize` listeners;
- no polling or `requestAnimationFrame`; scoped EPUB observers only track view, iframe, and theme lifecycle changes;
- no `backdrop-filter` on scrolling CodeMirror, reading-mode, or status-bar layers over scrolling text;
- no opacity applied to text, cursors, or Markdown scrolling containers;
- no mutation of Electron `setVibrancy()`, `setBackgroundColor()`, or `NSWindow.isOpaque`;
- no native calls from a scrolling or resizing hot path.

## Compatibility

| Feature | Supported environment |
| --- | --- |
| Stable CSS material | macOS Obsidian with **Translucent window** enabled |
| Current Note AI material | Current Note AI in the right sidebar |
| EPUB material | EPUB Reader and Highlighter 0.2.1 with a same-origin epub.js rendition |
| Gallery material | Gallery Explorer (`gallery-explorer-view`) in the main workspace |
| Native fog-depth control | macOS arm64 + Obsidian 1.13.4, 1.13.7, or 1.15.1 + Electron 39.8.3 |
| Windows / Linux | Not supported |
| Intel Mac / Rosetta | Native binary not supported |

See [COMPATIBILITY.md](COMPATIBILITY.md) for the exact safety boundary.

## Installation

### Prebuilt local installation

Copy these four files into your vault:

```text
<vault>/.obsidian/plugins/liquid-glass/
├── main.js
├── manifest.json
├── styles.css
└── vibrancy_hud.node
```

Then:

1. Open **Settings → Appearance** and enable **Translucent window**.
2. Open **Settings → Community plugins** and enable **Liquid Glass**.
3. Open the Liquid Glass settings page (or click **强效 Liquid Glass**).

If macOS blocks the unsigned local native module, do not disable SIP or weaken system security. Restore the v1.5.10 baseline and use the CSS-only path.

## Settings

- **Interface / Note light transmission** — independently control fixed interface chrome and fixed Markdown/EPUB viewports.
- **Glass Sheen & Hierarchy (`glassSheenStrength`)** — `0–100%` specular rims, luminous active/hover pills, frosted popups/menus/command palette, and translucent Markdown cards (`0%` returns to minimal classic styling).
- **Continuous note glass** — enables the stable Markdown/EPUB viewport material.
- **Deepen native translucency** — enables native `NSVisualEffectView` adjustment for the main workspace window.
- **Native material preset** — `HUDWindow (13)` (recommended, lowest fog), `FullScreenUI (15)`, `Popover (6)`, `Menu (5)`, `UnderWindowBackground (21)` (v1.5.21), or `Sidebar (7)` (host default).
- **Keep active when unfocused** — applies `NSVisualEffectStateActive` so glass stays translucent when Obsidian is not the active window.
- **Native translucency depth** — `0–150`, where `150` preserves the full captured backdrop alpha without exposing the opaque window backing underneath.
- **Quick presets & rollback** — one-click **Strong Liquid Glass**, **Rollback v1.5.21**, and **Restore v1.5.10**.
- **Text halo** — optional static glyph softening; `0%` disables it completely.

## Safety design

The native control is isolated behind several guards:

- exact runtime fingerprinting;
- browser-process PID verification;
- main-thread AppKit access;
- selection of exactly one full-window, behind-window `NSVisualEffectView`;
- automatic cleanup of any legacy `liquid-glass.native-glass-view` if present from earlier experiments;
- main-workspace ownership only—settings, auxiliary, and fullscreen windows are skipped/restored;
- per-window baseline capture (`alpha`, `material`, `state`), readback verification, and `restoreBaseline()` restoration;
- a disk crash sentinel (`.native-alpha-pending`) that disables native adjustments after an interrupted native call.

This is still native experimental software. Read [SECURITY.md](SECURITY.md) before enabling the native control.

## Building

Requirements:

- macOS on Apple Silicon;
- Node.js and pnpm;
- Xcode Command Line Tools.

Build the Obsidian plugin bundle:

```bash
pnpm install --frozen-lockfile
pnpm run build
```

Rebuild the version-locked native module:

```bash
pnpm run build:native
```

The native script downloads the Electron 39.8.3 headers through `node-gyp`, builds an arm64 Node-API bundle, copies it to `vibrancy_hud.node`, and applies an ad-hoc signature for local loading. Build it before running `pnpm test` on macOS arm64; native tests use only a null handle and never create or focus a window.

## Privacy

The plugin has no telemetry, analytics, or network requests. It does not read note or EPUB text. The only disk write outside normal Obsidian plugin settings is the temporary `.native-alpha-pending` crash sentinel in the plugin directory.

## Project documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Compatibility](COMPATIBILITY.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## License

MIT — see [LICENSE](LICENSE).
