# Changelog

All notable changes to this project are documented here.

## 1.5.23 — 2026-12-07

### Added

- Added Obsidian `1.15.1` (`Electron 39.8.3` / `arm64`) to the verified native runtime profile after inspecting `obsidian-1.15.1.asar`.
- Upgraded the native module to `vibrancy_hud.node` (protocol v4) with selectable low-fog `NSVisualEffectMaterial` presets: `HUDWindow (13)` (default, 40% dark / 48% light fill opacity vs 80% / 84% on `Sidebar` and `UnderWindowBackground`), `FullScreenUI (15)`, `Popover (6)`, `Menu (5)`, `UnderWindowBackground (21)`, and `Sidebar (7)`.
- Added `nativeActiveWhenUnfocused` (`NSVisualEffectStateActive`) so the window stays translucent when unfocused, and `restoreBaseline()` for full `alpha`, `material`, and `state` recovery.
- Added `glassSheenStrength` (`液态玻璃高光与层级`, default `80%`) for static specular rim highlights, luminous active/hover pills, frosted popups/menus/command palette (`.menu`, `.prompt`, `.suggestion-container`, `.popover`, `.modal`), and translucent Markdown property/callout/code cards without putting `backdrop-filter` on scrolling regions or the status bar.
- Added one-click presets & rollback buttons/commands (`强效 Liquid Glass`, `回退 v1.5.21`, `恢复 v1.5.10`).

### Fixed

- Preserved host `NSWindow.isOpaque = YES` and `NSVisualEffectView` ownership to prevent Chromium `CALayerTreeCoordinator` scroll ghosting/corruption on Obsidian's non-`transparent` `BrowserWindow`, and added automatic cleanup of any leftover injected `liquid-glass.native-glass-view` from intermediate experiments.
- Updated sidebar and Current Note AI selectors to support Obsidian 1.15+ `.mod-primary-split` and `.mod-secondary-split` alongside `.mod-left-split` and `.mod-right-split`, and cleared `.workspace-tab-header.is-active` pseudo-element corner artifacts when glass pill styling is active.

## 1.5.21 — 2026-10-02

### Fixed

- Removed duplicate slider values on Obsidian 1.13+: sliders now use the host's inline formatter instead of adding a second value inside a fixed-size icon button.
- Kept values such as `150 / 150` on one line with intrinsic width and non-shrinking layout. Older Obsidian hosts retain a single plain-text fallback label.
- Preserved all translucency settings, native material behavior, and EPUB/Gallery compatibility.

## 1.5.20 — 2026-10-02

### Fixed

- Corrected the native-depth direction following the user's on-device report: reducing the entire visual-effect view fades out the backdrop itself, rather than only reducing fog. Depth now increases native backdrop contribution: 0 is the weakest setting; 150 restores the captured full backdrop (the previous version's 0).
- Added a persisted direction-schema marker. Earlier depth and retention settings migrate once while preserving their exact or rounding-equivalent alpha; later reloads do not reverse them again.

### Added

- Added an opt-in experimental under-window material profile to try a clearer backdrop without further fading out the whole native view. System appearance determines its actual appearance; it is not a private blur or refraction shader.
- Native state now captures, validates, applies, reads back, and restores both material and alpha. The v2 addon uses `vibrancy_material.node` to avoid Electron's cached alpha-only addon.
- Added monotonic-direction, migration, material-state, and background-only native validation tests. These do not substitute for live visual comparison after a plugin reload.

## 1.5.19 — 2026-10-02

### Added

- Extended native translucency depth to 150%, reducing captured material alpha from 35% to 18% in the new range. This was incorrectly described as stronger translucency; the user's visual report showed the opposite. Corrected in 1.5.20.
- Added an exact Obsidian 1.13.7 / Electron 39.8.3 / macOS arm64 host profile. Every native write still requires the browser process and exactly one full-window behind-window visual-effect view.
- Added regression checks for the depth curve, legacy migration, and runtime rejection guards.

### Validation

- The installed Obsidian archive and Electron framework confirm the 1.13.7 / 39.8.3 fingerprint and the host's sidebar vibrancy path. Live native application and visual verification require reloading the installed plugin; archive inspection alone does not validate the running window hierarchy.

## 1.5.18 — 2026-09-30

### Fixed

- Extended the stable document material to Obsidian's empty new-tab view, so closing every page no longer reveals the opaque host background.
- Added a scoped compatibility layer for Gallery Explorer's main workspace view: the gallery root now reuses note transmission and its fixed toolbar reuses interface transmission.

### Preserved

- The empty view reuses note transmission on its fixed `view-content` shell; no scroll container, CodeMirror node, filter, backdrop filter, observer, or native material behavior was changed.
- Gallery cards, PDF/EPUB cover images, SVG, selection states, opacity, filters, and media rendering remain owned by Gallery Explorer and are not modified.

## 1.5.17 — 2026-08-09

### Added

- Added a scoped Liquid Glass compatibility layer for the Current Note AI 0.1.3 right-sidebar view.
- Reused the side dock's single native-material tint while adding restrained static surfaces for conversation context, proposals, assistant messages, and the composer.

### Fixed

- Removed Current Note AI's opaque root, operation, textarea, and diff backgrounds when Liquid Glass is active in a translucent, non-fullscreen right sidebar.
- Preserved high-contrast user messages and semantic added/removed diff colors without stacking opaque interface layers.

### Preserved

- No renderer blur, backdrop filter, element opacity, polling, animation, or native-module change was added.
- Disabling Liquid Glass, disabling the translucent window, entering fullscreen, or moving the view outside the right sidebar restores Current Note AI's original styling.

## 1.5.16 — 2026-08-06

### Added

- Extended the fixed interface material to EPUB Reader and Highlighter's reading toolbar.
- Replaced the opaque scroll/paged toggle track and thumb with stable translucent control fills.

### Preserved

- The toolbar uses interface transmission while the book viewport continues to use note transmission.
- No renderer blur, backdrop filter, opacity, polling, or scroll/resize listener was added.

## 1.5.15 — 2026-08-06

### Added

- Added an event-driven compatibility bridge for EPUB Reader and Highlighter 0.2.1.
- Preserved each EPUB background theme as a tint on the fixed Obsidian viewport while allowing the native material to show through.
- Extended the optional static text halo into same-origin EPUB documents.
- At near-clear note transparency, media-free EPUB prose blocks inherit Obsidian's normal text color so light-theme books remain readable over dark glass and vice versa.

### Safety

- The iframe bridge clears only `html` and `body` backgrounds. Near-clear color and halo rules target guarded semantic prose blocks and exclude any block containing images, SVG, audio, video, canvas, embedded objects, nested frames, or MathML, preserving media `currentColor`, filters, and opacity.
- EPUB observers are scoped to view, iframe, theme, and window lifecycle events. They never observe book text, scrolling, wheel, or resize activity.
- Disabling, closing a window, or unloading removes every injected class, style, listener, observer, and host theme variable.

## 1.5.14 — 2026-08-06

### Fixed

- Replaced the reversed “system fog retained” control with an intuitive **native translucency depth** control.
- Defined 0% as the exact captured Obsidian baseline and 100% as the clearest safe-glass endpoint.
- Added a visual-preserving migration from the v1.5.13 retention value to the new depth value, so old 0% becomes new 100%, old 100% becomes new 0%, and the established 65% visual point remains approximately 65%.

### Preserved

- The native material floor, baseline-relative restoration, renderer scroll path, CSS, and native binary are unchanged.

## 1.5.13 — 2026-08-06

### Fixed

- Replaced the absolute `0–1` native view-alpha mapping with a baseline-relative safe-translucency curve.
- Kept 0% as the clearest setting without hiding the macOS blur, vibrancy, and material layer.
- Made 100% restore the captured Obsidian baseline instead of assuming that the host alpha is always exactly `1.0`.
- Reapplied the target when the host resets the native view behind the plugin's cached state.
- Removed the silent 100% → 65% preference rewrite when native deepening is enabled.

### Preserved

- The v1.5.10 renderer benchmark and its scroll/resize hot path remain unchanged.
- The native binary and its runtime, main-window, main-thread, uniqueness, and crash-sentinel guards remain unchanged.

## 1.5.12 — 2026-08-05

### Fixed

- Restricted native fog ownership to the primary workspace window.
- Prevented Obsidian's detached `about:blank` settings window from disabling and rolling back the working main-window material.
- Changed the native selector to require exactly one full-window, behind-window `NSVisualEffectView` rather than exactly one visual-effect child of any size.
- Preserved the native retention preference when the feature is toggled off.
- Retained native restore state when a restore attempt fails, allowing a later retry.

### Added

- Continuous native fog retention control from 0% to 100%.
- Runtime locks for macOS arm64, Obsidian 1.13.4, and Electron 39.8.3.
- Main-process PID and AppKit main-thread validation.
- Crash sentinel and one-click v1.5.10 native-material restoration.
- English open-source documentation and reproducible native build metadata.

### Preserved

- The complete v1.5.10 CSS benchmark, byte-for-byte.
- Independent interface and Markdown transmission controls.
- Static text halo without scroll-time style updates.

## 1.5.10

- Established the stable Core-owned material architecture.
- Removed plugin ownership of Electron vibrancy and background color.
- Removed scroll/resize compensation, renderer blur, dynamic color sampling, polling, and broad transparency selectors.
