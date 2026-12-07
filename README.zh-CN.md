# Liquid Glass for Obsidian

[English documentation](README.md)

一个只提供 **Liquid Glass** 的 macOS Obsidian 插件。**`1.5.23`** 在保持零滚动花屏与稳定渲染路径的前提下大幅增强液态玻璃观感：适配 **Obsidian 1.15.1**，默认启用更通透的 macOS **`HUDWindow (13)`** 原生材质与失焦保活（`vibrancy_hud.node`），新增 UI 镜面高光与层次调节（`glassSheenStrength`），并内置 `v1.5.21` / `v1.5.10` 一键回退。

## 1.5.23 的核心升级

- **适配 Obsidian 1.15.1**：在验证 `obsidian-1.15.1.asar` 仍使用 `Electron 39.8.3` 与 `setVibrancy("sidebar")` 后，将 `1.15.1` 加入原生白名单；同步适配 Obsidian 1.15+ 的 `.mod-primary-split` / `.mod-secondary-split` 侧边栏与激活标签样式。
- **更通透、零滚动花屏的原生玻璃（`vibrancy_hud.node` v4）**：
  - 全程保持宿主 `NSWindow.isOpaque = YES`（不在非 `transparent` 的 `BrowserWindow` 上强改窗口不透明标志，也不在 `WebContentsView` 下方插入 `NSGlassEffectView`，彻底杜绝上下滚动文本时的重影与噪点花屏）；
  - 默认切到 macOS 原生 **`HUDWindow (13)`**（实测在 macOS 27.2.1 深色模式下 `fill` 雾层仅 `40%`、浅色模式下仅 `48%`，而默认的 `Sidebar (7)` 与 `v1.5.21` 的 `UnderWindowBackground (21)` 均为 `80%`/`84%`），并支持切换 `FullScreenUI (15)`、`Popover (6)`、`Menu (5)`、`UnderWindowBackground (21)` 与 `Sidebar (7)`；
  - 新增 **「失焦保持透景」**（`NSVisualEffectStateActive`），切到其他窗口时不再变成灰底；
  - 保留主进程 PID、唯一全窗 `NSVisualEffectView` 检查、基线捕获与回读（`restoreBaseline()`）以及 `.native-alpha-pending` 崩溃哨兵。
- **UI 液态玻璃高光与层级（`glassSheenStrength`）**：
  - 即使界面与正文透光率设为 `100%`，也可为侧边栏、顶部栏、激活标签胶囊、导航悬停/激活项、状态栏、菜单/命令面板/弹窗，以及 Markdown 属性框/Callout/代码块提供镜面高光与半透明层次；
  - 正文滚动视口继续保持零 `backdrop-filter` 与零滚动监听，调至 `0%` 即可瞬间回到极简外观。
- **多级一键回退**：设置页顶部与命令面板提供 **「强效 Liquid Glass」**、**「回退 v1.5.21」**（切回 `UnderWindowBackground (21)` + 关闭高光）与 **「恢复 v1.5.10」**（停用全部原生调节与高光）。

## 安装与更新

将以下 **4 个文件** 放入 `<vault>/.obsidian/plugins/liquid-glass/`：

- `manifest.json`
- `main.js`
- `styles.css`
- **`vibrancy_hud.node`（新版使用此原生模块名避开旧缓存）**

然后在 **设置 → 外观** 开启 **半透明窗口**，在 **设置 → 第三方插件** 关闭再重新开启 **Liquid Glass**（或重启 Obsidian）即可生效。

## 保留的 1.5.10 核心稳定原则

- 不调用 Electron `setBackgroundColor` / `setVibrancy`，不强行修改宿主 `NSWindow.isOpaque`；
- 不监听 `scroll`、`wheel`、`resize`，不轮询，不在滚动区添加 `backdrop-filter`；
- 不改变正文文字、光标、图片、SVG 或媒体的透明度与滤镜；
- 兼容 [EPUB Reader and Highlighter v0.2.1](https://github.com/okkio-31mon/epub-reader-highlighter)、Gallery Explorer 与 Current Note AI 右侧栏。

## 从源码构建

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:native
```

## License

MIT
