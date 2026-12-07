# Compatibility

## Supported baseline

The CSS material path requires macOS and Obsidian's **Translucent window** option. It does not install or replace the native vibrancy material.

## Native fog-depth profile

The v4 `vibrancy_hud.node` in v1.5.23 is accepted only when all of the following match:

| Component | Required value |
| --- | --- |
| Operating system | macOS |
| Architecture | arm64 / Apple Silicon |
| Obsidian API version | 1.13.4, 1.13.7, or 1.15.1 |
| Electron | 39.8.3 |
| Process | Electron browser/main process |

The plugin fails closed when any fingerprint differs. The CSS-only Liquid Glass path remains available.

The `1.13.7` and `1.15.1` profiles were added after inspecting this machine's installed Obsidian archives and Electron framework: the runtime remains Electron 39.8.3, and the host still uses `setBackgroundColor("#00000000")` with `setVibrancy("sidebar")` for translucent windows. This does not substitute for the addon's live check of exactly one full-window behind-window visual-effect view.

Native depth accepts 0–150, with higher values restoring more of the native backdrop. At 150 the captured host alpha is restored; 0 retains 18% of that alpha. The enhanced profile changes only the validated `NSVisualEffectView`'s public `material` (defaulting to `HUDWindow` / `13`, which reduces the fill haze layer from 0.80/0.84 to 0.40/0.48 while keeping `NSWindow.isOpaque = YES`) and optional `state` (`NSVisualEffectStateActive`), and restores the captured original material, state, and alpha via `restoreBaseline()` when disabled.

## Unsupported environments

- Windows and Linux;
- Intel macOS or Rosetta execution;
- a different Obsidian or Electron version for the native fog control;
- detached settings and auxiliary windows for native fog control.

Do not remove the runtime checks merely to make the module load on a newer version. Inspect the host's material contract, verify the native window structure, rebuild against matching headers if Electron changes, and perform a new scroll/resize regression pass before claiming live compatibility.
