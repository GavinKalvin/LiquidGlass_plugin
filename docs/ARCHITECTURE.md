# Architecture

## Ownership boundary

Obsidian owns the native macOS translucent-window material. The plugin normally owns only static CSS state attached to Obsidian documents.

The optional native profile owns only the primary workspace window's existing full-window `NSVisualEffectView`. As of v1.5.23 (`vibrancy_hud.node`, protocol v4), it controls that view's `alphaValue`, public `NSVisualEffectMaterial` enum, and `NSVisualEffectState` (`Active` vs `FollowsWindowActiveState`). It never creates or replaces the native view, changes `NSWindow.isOpaque`, changes Electron background/vibrancy settings, or touches WebContents opacity. (Forcing `NSWindow.isOpaque = NO` with `NSGlassEffectView` on Obsidian's non-`transparent` `BrowserWindow` triggers Chromium `CALayerTreeCoordinator` scroll tile corruption and ghosting, so v1.5.23 explicitly stays on the opaque-window `NSVisualEffectView` path and cleans up any leftover injected view.)

The user-facing depth is mapped relative to the captured host alpha. Depth 0 produces `baseline × 0.18`; depth 150 restores `baseline`. A schema marker migrates old values exactly once. On macOS 27.2.1, `NSVisualEffectMaterialHUDWindow` (`13`) reduces the material's `fill` haze layer from `0.80`/`0.84` (`Sidebar` / `UnderWindowBackground`) to `0.40`/`0.48`, producing visibly stronger backdrop transmission without sacrificing scroll stability.

## Renderer layers

1. Obsidian creates the native behind-window `NSVisualEffectView`.
2. The plugin clears only `.app-container` and Obsidian 1.15+ sidedock sub-container fills (`mod-primary-split` / `mod-secondary-split` as well as `mod-left-split` / `mod-right-split`) required to reveal that material.
3. Fixed interface shells receive the interface alpha and optional static specular glass gradients/hairline borders (`glassSheenStrength`).
4. The fixed EPUB reading toolbar receives the same interface alpha; its scroll/paged control uses translucent static fills.
5. The fixed Markdown `.view-content` shell receives the note alpha. Transient overlays (`.menu`, `.prompt`, `.suggestion-container`, `.popover.hover-popover`, `.modal:not(.mod-settings)`) receive frosted `backdrop-filter` glass styling when sheen is enabled; `.status-bar` uses static translucent fills without `backdrop-filter`.
6. A bridged EPUB `.view-content` receives the same alpha, tinted by the EPUB reader's selected background theme.
7. The same-origin EPUB iframe clears only its `html` and `body` background colors. At near-clear note alpha, guarded semantic prose blocks inherit Obsidian's normal text color for contrast; blocks containing media are excluded so SVG `currentColor`, author media, and descendant rendering remain unchanged.
8. CodeMirror, reading-mode nodes, and EPUB rendition nodes move text only and do not carry `backdrop-filter` or material opacity.

## Native path

The renderer obtains Electron's current-window handle through Obsidian's existing bridge. The addon itself is loaded in the browser process and verifies its PID. AppKit work is executed on the main thread.

The target is accepted only when the content view contains exactly one direct `NSVisualEffectView` that:

- belongs to the same `NSWindow`;
- uses `NSVisualEffectBlendingModeBehindWindow`;
- covers the complete content bounds within a one-point tolerance.

Settings, auxiliary, and fullscreen documents still receive safe CSS management but never native fog ownership.

## Transaction and recovery

Before the first write, the plugin captures the target's baseline `alpha`, `material`, and `state` (both in TypeScript and in an `LGBaselineSnapshot` associated object on the `NSWindow`). Every native setter call is wrapped by `.native-alpha-pending` and followed by state readback. The addon treats material, state, and alpha as one transaction and attempts rollback on an Objective-C setter exception. A normal return removes the sentinel; an interrupted call leaves it behind, causing native deepening to be disabled at the next startup.

Disabling, restoring the v1.5.10 baseline, entering fullscreen, or unloading the plugin reacquires the current native handle and restores all captured properties via `restoreBaseline()`, verifying them by readback. Failed restoration retains state for a later retry. The v4 addon uses the distinct `vibrancy_hud.node` filename so Electron cannot return cached older modules.

## Performance boundary

Native setters run only during enable/disable, debounced setting changes, fullscreen/theme changes, and window lifecycle operations. No native or CSS update is scheduled by document scrolling or resizing.

The EPUB bridge has no polling, animation frame, scroll, wheel, or resize path. Scoped observers react only when an EPUB leaf, rendition iframe, selected theme, host appearance class, or Obsidian CSS theme changes. The bridge never observes mutations inside the book document.
