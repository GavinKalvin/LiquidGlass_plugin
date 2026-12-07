import {
  App,
  FileSystemAdapter,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  apiVersion,
} from "obsidian";
import { existsSync, unlinkSync, writeFileSync } from "fs";
import { isAbsolute, join } from "path";
import { EpubGlassBridge } from "./epub-bridge";
import { configureSliderValue } from "./settings-slider";
import {
  ENHANCED_NATIVE_MATERIAL,
  FULLSCREEN_UI_NATIVE_MATERIAL,
  HUD_NATIVE_MATERIAL,
  MENU_NATIVE_MATERIAL,
  NATIVE_DEPTH_MAX,
  NATIVE_DEPTH_SCHEMA,
  NATIVE_PROFILE,
  NativeMaterialState,
  POPOVER_NATIVE_MATERIAL,
  SIDEBAR_NATIVE_MATERIAL,
  isNativeMaterialState,
  migrateNativeDepth,
  nativeStatesEqual,
  nativeTargetState,
  supportsNativeRuntime,
} from "./native-material";

interface LiquidGlassSettings {
  enabled: boolean;
  interfaceTransparency: number;
  noteTransparency: number;
  radius: number;
  borderOpacity: number;
  shadowStrength: number;
  textHaloStrength: number;
  glassSheenStrength: number;
  noteMaterial: boolean;
  nativeFogEnabled: boolean;
  nativeGlassDepth: number;
  nativeDepthSchema: number;
  nativeEnhancedMaterial: boolean;
  nativeVisualEffectMaterial: number;
  nativeActiveWhenUnfocused: boolean;
}

interface LegacySettings extends Partial<LiquidGlassSettings> {
  transparency?: number;
  opacity?: number;
  blur?: number;
  floatBlur?: number;
  saturation?: number;
  noteSheet?: boolean;
  motion?: boolean;
  nativeFogRetention?: number;
  polishMedia?: boolean;
  nativeGlassEngine?: unknown;
  nativeGlassTintStrength?: unknown;
}

const DEFAULT_SETTINGS: LiquidGlassSettings = {
  enabled: true,
  interfaceTransparency: 94,
  noteTransparency: 92,
  radius: 18,
  borderOpacity: 46,
  shadowStrength: 14,
  textHaloStrength: 0,
  glassSheenStrength: 80,
  noteMaterial: true,
  nativeFogEnabled: false,
  nativeGlassDepth: NATIVE_DEPTH_MAX,
  nativeDepthSchema: NATIVE_DEPTH_SCHEMA,
  nativeEnhancedMaterial: true,
  nativeVisualEffectMaterial: HUD_NATIVE_MATERIAL,
  nativeActiveWhenUnfocused: true,
};

interface NativeWindowBridge {
  getNativeWindowHandle(): Uint8Array;
}

interface NativeRemoteProcess {
  arch: string;
  pid: number;
  platform: string;
  type?: string;
  versions: {
    electron?: string;
  };
}

interface NativeRemote {
  process: NativeRemoteProcess;
  require(modulePath: string): unknown;
}

interface NativeHostWindow extends Window {
  electron?: {
    remote?: NativeRemote;
  };
  electronWindow?: NativeWindowBridge;
}

interface NativeVibrancyAddon {
  getState(handle: Uint8Array): unknown;
  inspect(handle: Uint8Array): string;
  processId(): number;
  restoreBaseline?(handle: Uint8Array): boolean;
  setState(handle: Uint8Array, state: NativeMaterialState): boolean;
  stateVersion(): number;
}

interface NativeWindowState {
  applied: NativeMaterialState;
  baseline: NativeMaterialState;
  document: Document;
}

const ROOT_CLASS = "liquid-glass-enabled";
const NOTE_MATERIAL_CLASS = "liquid-glass-note-material";
const TEXT_HALO_CLASS = "liquid-glass-text-halo";
const GLASS_SHEEN_CLASS = "liquid-glass-sheen";
const REMOVED_CLASSES = [
  "liquid-glass-material",
  "liquid-glass-note-sheet",
  "liquid-glass-motion",
  "liquid-glass-polish-media",
  "liquid-glass-resizing",
  "liquid-glass-window-resizing",
  "liquid-glass-pane-dragging",
] as const;
const CSS_VARIABLES = [
  "--lg-interface-alpha",
  "--lg-note-alpha",
  "--lg-note-alpha-percent",
  "--lg-radius",
  "--lg-border-opacity",
  "--lg-shadow-strength",
  "--lg-sheen-strength",
  "--lg-glass-edge-alpha",
  "--lg-glass-fill-alpha",
  "--lg-glass-card-alpha",
  "--lg-glass-overlay-blur",
  "--lg-text-halo-alpha",
  "--lg-text-halo-blur",
] as const;

const ALLOWED_VISUAL_EFFECT_MATERIALS = new Set([
  HUD_NATIVE_MATERIAL,
  FULLSCREEN_UI_NATIVE_MATERIAL,
  POPOVER_NATIVE_MATERIAL,
  MENU_NATIVE_MATERIAL,
  ENHANCED_NATIVE_MATERIAL,
  SIDEBAR_NATIVE_MATERIAL,
]);

export default class LiquidGlassPlugin extends Plugin {
  settings: LiquidGlassSettings = { ...DEFAULT_SETTINGS };
  private primaryDocument: Document | null = null;
  private managedDocuments = new Set<Document>();
  private saveTimer: number | null = null;
  private nativeApplyTimer: number | null = null;
  private nativeAddon: NativeVibrancyAddon | null = null;
  private nativeAddonPath: string | null = null;
  private nativeSentinelPath: string | null = null;
  private nativeWindows = new Map<NativeWindowBridge, NativeWindowState>();
  private nativeErrorNotified = false;
  private epubBridge = new EpubGlassBridge(
    () => ({
      enabled: this.settings.enabled,
      noteMaterial: this.settings.noteMaterial,
      textHaloStrength: this.settings.textHaloStrength,
    }),
    (message, error) => console.warn(message, error),
  );

  async onload(): Promise<void> {
    await this.loadSettings();
    const recoveredNativeCrash = await this.recoverNativeCrashSentinel();
    this.primaryDocument = document;

    this.addRibbonIcon("sparkles", "切换 Liquid Glass", () => {
      void this.toggleEnabled();
    });

    this.addCommand({
      id: "toggle-liquid-glass",
      name: "切换 Liquid Glass 效果",
      callback: () => {
        void this.toggleEnabled();
      },
    });

    this.addCommand({
      id: "apply-strong-liquid-glass",
      name: "开启强效 Liquid Glass（HUD 深透 + 棱镜高光）",
      callback: () => {
        void this.applyStrongLiquidGlassPreset();
      },
    });

    this.addCommand({
      id: "restore-liquid-glass-material",
      name: "恢复标准 Liquid Glass 材质",
      callback: () => {
        void this.applyLiquidGlassPreset();
      },
    });

    this.addCommand({
      id: "restore-liquid-glass-v1521-legacy",
      name: "回退至 v1.5.21 传统透景模式",
      callback: () => {
        void this.restoreV1521LegacyPreset();
      },
    });

    this.addCommand({
      id: "restore-liquid-glass-v1510-native-material",
      name: "仅恢复 v1.5.10 原生雾层",
      callback: () => {
        void this.restoreNativeBenchmark();
      },
    });

    this.addSettingTab(new LiquidGlassSettingTab(this.app, this));

    this.manageDocument(document);
    const handleFullscreenChange = () => {
      this.refreshDocuments();
    };
    this.registerDomEvent(document, "fullscreenchange", handleFullscreenChange);
    window.addEventListener("fullscreenchange", handleFullscreenChange);
    this.register(() => {
      window.removeEventListener("fullscreenchange", handleFullscreenChange);
    });

    this.registerEvent(
      this.app.workspace.on("window-open", (_workspaceWindow, win) => {
        this.manageDocument(win.document);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("window-close", (_workspaceWindow, win) => {
        this.releaseDocument(win.document);
      }),
    );
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        for (const doc of this.managedDocuments) {
          this.epubBridge.refreshDocument(doc);
        }
      }),
    );
    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.refreshDocuments();
      }),
    );
    this.app.workspace.onLayoutReady(() => {
      this.refreshDocuments();
      if (recoveredNativeCrash) {
        new Notice("原生透景上次未正常完成，已自动恢复 v1.5.10 安全基准");
      }
    });
  }

  onunload(): void {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    if (this.nativeApplyTimer !== null) window.clearTimeout(this.nativeApplyTimer);
    for (const doc of Array.from(this.managedDocuments)) this.releaseDocument(doc);
    this.epubBridge.releaseAll();
    this.restoreAllNativeWindows();
    this.primaryDocument = null;
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as LegacySettings | null;
    const legacyTransparency = typeof saved?.transparency === "number"
      ? saved.transparency
      : typeof saved?.opacity === "number"
        ? 100 - saved.opacity
        : undefined;

    // Migrate old v1.5.22 glass-clear or unconfigured settings to glitch-free HUD material.
    let visualMaterial = typeof saved?.nativeVisualEffectMaterial === "number"
      && ALLOWED_VISUAL_EFFECT_MATERIALS.has(saved.nativeVisualEffectMaterial)
      ? saved.nativeVisualEffectMaterial
      : DEFAULT_SETTINGS.nativeVisualEffectMaterial;
    if (
      saved?.nativeGlassEngine === "glass-clear"
      || saved?.nativeGlassEngine === "glass-regular"
    ) {
      visualMaterial = HUD_NATIVE_MATERIAL;
    }

    this.settings = {
      enabled: booleanSetting(saved?.enabled, DEFAULT_SETTINGS.enabled),
      interfaceTransparency: numberSetting(
        saved?.interfaceTransparency,
        legacyTransparency ?? DEFAULT_SETTINGS.interfaceTransparency,
        0,
        100,
      ),
      noteTransparency: numberSetting(
        saved?.noteTransparency,
        legacyTransparency ?? DEFAULT_SETTINGS.noteTransparency,
        0,
        100,
      ),
      radius: numberSetting(saved?.radius, DEFAULT_SETTINGS.radius, 0, 40),
      borderOpacity: numberSetting(
        saved?.borderOpacity,
        DEFAULT_SETTINGS.borderOpacity,
        0,
        100,
      ),
      shadowStrength: numberSetting(
        saved?.shadowStrength,
        DEFAULT_SETTINGS.shadowStrength,
        0,
        100,
      ),
      textHaloStrength: numberSetting(
        saved?.textHaloStrength,
        DEFAULT_SETTINGS.textHaloStrength,
        0,
        100,
      ),
      glassSheenStrength: numberSetting(
        saved?.glassSheenStrength,
        DEFAULT_SETTINGS.glassSheenStrength,
        0,
        100,
      ),
      noteMaterial: booleanSetting(
        saved?.noteMaterial,
        booleanSetting(saved?.noteSheet, DEFAULT_SETTINGS.noteMaterial),
      ),
      nativeFogEnabled: booleanSetting(
        saved?.nativeFogEnabled,
        DEFAULT_SETTINGS.nativeFogEnabled,
      ),
      nativeGlassDepth: migrateNativeDepth(
        saved?.nativeGlassDepth, saved?.nativeDepthSchema, saved?.nativeFogRetention,
      ),
      nativeDepthSchema: NATIVE_DEPTH_SCHEMA,
      nativeEnhancedMaterial: booleanSetting(
        saved?.nativeEnhancedMaterial, DEFAULT_SETTINGS.nativeEnhancedMaterial,
      ),
      nativeVisualEffectMaterial: visualMaterial,
      nativeActiveWhenUnfocused: booleanSetting(
        saved?.nativeActiveWhenUnfocused,
        DEFAULT_SETTINGS.nativeActiveWhenUnfocused,
      ),
    };

    await this.saveData({ ...this.settings });
  }

  async saveSettings(): Promise<void> {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    await this.saveData({ ...this.settings });
    this.refreshDocuments();
  }

  scheduleSettingsSave(): void {
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.saveData({ ...this.settings });
    }, 180);
  }

  scheduleNativeApply(): void {
    if (this.nativeApplyTimer !== null) window.clearTimeout(this.nativeApplyTimer);
    this.nativeApplyTimer = window.setTimeout(() => {
      this.nativeApplyTimer = null;
      this.refreshDocuments();
    }, 120);
  }

  manageDocument(doc: Document): void {
    if (!doc.body || !doc.defaultView || doc.defaultView.closed) return;
    this.managedDocuments.add(doc);
    this.applyToDocument(doc);
    this.epubBridge.manageDocument(doc);
  }

  refreshDocuments(): void {
    const documents = new Set<Document>([document]);

    for (const doc of Array.from(this.managedDocuments)) {
      if (doc.defaultView && !doc.defaultView.closed) {
        documents.add(doc);
      } else {
        this.releaseDocument(doc);
      }
    }

    this.app.workspace.iterateAllLeaves((leaf) => {
      documents.add(leaf.view.containerEl.ownerDocument);
    });

    for (const doc of documents) this.manageDocument(doc);
  }

  private releaseDocument(doc: Document): void {
    this.epubBridge.releaseDocument(doc);
    this.clearDocument(doc);
    this.managedDocuments.delete(doc);
  }

  private applyToDocument(doc: Document): void {
    const { body, documentElement: root } = doc;
    if (!body) return;

    const settings = this.settings;
    const interfaceAlpha = 1 - settings.interfaceTransparency / 100;
    const noteAlpha = 1 - settings.noteTransparency / 100;
    const haloRatio = settings.textHaloStrength / 100;
    const sheenRatio = settings.glassSheenStrength / 100;

    root.style.setProperty("--lg-interface-alpha", interfaceAlpha.toFixed(3));
    root.style.setProperty("--lg-note-alpha", noteAlpha.toFixed(3));
    root.style.setProperty("--lg-note-alpha-percent", `${(noteAlpha * 100).toFixed(1)}%`);
    root.style.setProperty("--lg-radius", `${settings.radius}px`);
    root.style.setProperty("--lg-border-opacity", `${settings.borderOpacity / 100}`);
    root.style.setProperty("--lg-shadow-strength", `${settings.shadowStrength / 100}`);
    root.style.setProperty("--lg-sheen-strength", sheenRatio.toFixed(3));
    root.style.setProperty("--lg-glass-edge-alpha", (sheenRatio * 0.34).toFixed(3));
    root.style.setProperty("--lg-glass-fill-alpha", (sheenRatio * 0.14).toFixed(3));
    root.style.setProperty("--lg-glass-card-alpha", (sheenRatio * 0.24).toFixed(3));
    root.style.setProperty(
      "--lg-glass-overlay-blur",
      `${(8 + sheenRatio * 18).toFixed(1)}px`,
    );
    root.style.setProperty("--lg-text-halo-alpha", (haloRatio * 0.1).toFixed(3));
    root.style.setProperty(
      "--lg-text-halo-blur",
      `${(4 + haloRatio * 8).toFixed(1)}px`,
    );

    body.classList.remove(...REMOVED_CLASSES);
    delete body.dataset.liquidGlassPalette;
    body.classList.toggle(
      NOTE_MATERIAL_CLASS,
      settings.enabled && settings.noteMaterial,
    );
    body.classList.toggle(
      TEXT_HALO_CLASS,
      settings.enabled && settings.textHaloStrength > 0,
    );
    body.classList.toggle(
      GLASS_SHEEN_CLASS,
      settings.enabled && settings.glassSheenStrength > 0,
    );
    body.classList.toggle(ROOT_CLASS, settings.enabled);
    this.epubBridge.refreshDocument(doc);
    this.applyNativeFog(doc);
  }

  private clearDocument(doc: Document): void {
    this.restoreNativeDocument(doc);
    const { body, documentElement: root } = doc;
    if (body) {
      body.classList.remove(
        ROOT_CLASS,
        NOTE_MATERIAL_CLASS,
        TEXT_HALO_CLASS,
        GLASS_SHEEN_CLASS,
        ...REMOVED_CLASSES,
      );
      delete body.dataset.liquidGlassPalette;
    }
    for (const variable of CSS_VARIABLES) root.style.removeProperty(variable);

    for (const variable of [
      "--lg-interface-opacity",
      "--lg-note-opacity",
      "--lg-float-opacity",
      "--lg-float-blur",
      "--lg-opacity",
      "--lg-effective-blur",
      "--lg-saturation",
      "--lg-blur",
      "--lg-ambient-opacity",
      "--lg-tint-rgb",
      "--lg-tint-opacity",
      "--lg-pointer-x",
      "--lg-pointer-y",
    ]) root.style.removeProperty(variable);
  }

  private async toggleEnabled(): Promise<void> {
    this.settings.enabled = !this.settings.enabled;
    await this.saveSettings();

    if (this.settings.enabled && !document.body.classList.contains("is-translucent")) {
      new Notice("请先在 Obsidian 外观设置中开启“半透明窗口”");
      return;
    }
    new Notice(this.settings.enabled ? "Liquid Glass 已开启" : "Liquid Glass 已关闭");
  }

  async applyStrongLiquidGlassPreset(): Promise<void> {
    this.settings = {
      ...this.settings,
      enabled: true,
      interfaceTransparency: 100,
      noteTransparency: 100,
      noteMaterial: true,
      glassSheenStrength: 80,
      nativeFogEnabled: true,
      nativeGlassDepth: NATIVE_DEPTH_MAX,
      nativeDepthSchema: NATIVE_DEPTH_SCHEMA,
      nativeEnhancedMaterial: true,
      nativeVisualEffectMaterial: HUD_NATIVE_MATERIAL,
      nativeActiveWhenUnfocused: true,
    };
    await this.saveSettings();
    new Notice("已开启强效 Liquid Glass（HUD 深透玻璃 + 棱镜高光）");
  }

  async applyLiquidGlassPreset(): Promise<void> {
    this.restoreAllNativeWindows();
    this.settings = { ...DEFAULT_SETTINGS };
    await this.saveSettings();
    new Notice("已恢复标准 Liquid Glass 材质");
  }

  async restoreV1521LegacyPreset(): Promise<void> {
    this.settings = {
      ...this.settings,
      enabled: true,
      glassSheenStrength: 0,
      nativeFogEnabled: true,
      nativeEnhancedMaterial: true,
      nativeVisualEffectMaterial: ENHANCED_NATIVE_MATERIAL,
      nativeGlassDepth: NATIVE_DEPTH_MAX,
      nativeActiveWhenUnfocused: false,
    };
    await this.saveSettings();
    new Notice("已回退至 v1.5.21 传统透景模式");
  }

  async restoreNativeBenchmark(): Promise<void> {
    this.restoreAllNativeWindows();
    this.settings.nativeFogEnabled = false;
    this.settings.nativeGlassDepth = NATIVE_DEPTH_MAX;
    this.settings.nativeEnhancedMaterial = false;
    this.settings.nativeVisualEffectMaterial = SIDEBAR_NATIVE_MATERIAL;
    this.settings.glassSheenStrength = 0;
    await this.saveSettings();
    new Notice("已恢复 v1.5.10 安全基准（原生雾层与高光已关闭）");
  }

  getNativeDiagnostics(): { supported: boolean; summary: string } {
    try {
      const hostWindow = (this.primaryDocument?.defaultView ?? window) as NativeHostWindow;
      const addon = this.getNativeAddon(hostWindow);
      const bridge = hostWindow.electronWindow;
      const summary = bridge
        ? addon.inspect(bridge.getNativeWindowHandle())
        : "window handle unavailable";
      return { supported: true, summary };
    } catch (error) {
      return {
        supported: false,
        summary: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private applyNativeFog(doc: Document): void {
    const hostWindow = doc.defaultView as NativeHostWindow | null;
    const bridge = hostWindow?.electronWindow;
    const isPrimaryDocument = doc === this.primaryDocument;
    const shouldApply = this.settings.enabled
      && this.settings.nativeFogEnabled
      && doc.body?.classList.contains("is-translucent")
      && !doc.body?.classList.contains("is-fullscreen");

    if (!bridge || !isPrimaryDocument || !shouldApply) {
      if (bridge) this.restoreNativeBridge(bridge);
      return;
    }

    try {
      const addon = this.getNativeAddon(hostWindow);
      const handle = bridge.getNativeWindowHandle();
      const current = addon.getState(handle);
      if (!isNativeMaterialState(current)) {
        throw new Error(`主工作区原生玻璃层不可用：${addon.inspect(handle)}`);
      }

      const priorState = this.nativeWindows.get(bridge);
      const state: NativeWindowState = priorState ?? {
        applied: { ...current },
        baseline: { ...current },
        document: doc,
      };
      const target = nativeTargetState(
        {
          depth: this.settings.nativeGlassDepth,
          enhanced: this.settings.nativeEnhancedMaterial,
          visualEffectMaterial: this.settings.nativeVisualEffectMaterial,
          activeWhenUnfocused: this.settings.nativeActiveWhenUnfocused,
        },
        state.baseline,
      );
      if (
        priorState
        && nativeStatesEqual(priorState.applied, target)
        && nativeStatesEqual(current, target)
      ) return;

      this.nativeWindows.set(bridge, state);
      this.withNativeSentinel(() => {
        if (!addon.setState(handle, target)) {
          throw new Error("原生玻璃层拒绝了状态更新");
        }
        const readback = addon.getState(handle);
        if (!isNativeMaterialState(readback) || !nativeStatesEqual(readback, target)) {
          throw new Error("原生玻璃层状态回读不一致");
        }
      });
      state.applied = target;
      state.document = doc;
      this.nativeWindows.set(bridge, state);
      this.nativeErrorNotified = false;
    } catch (error) {
      this.settings.nativeFogEnabled = false;
      this.restoreAllNativeWindows();
      void this.saveData({ ...this.settings });
      if (!this.nativeErrorNotified) {
        this.nativeErrorNotified = true;
        const reason = error instanceof Error ? error.message : String(error);
        new Notice(`原生透景已安全停用：${reason}`);
      }
    }
  }

  private restoreNativeDocument(doc: Document): void {
    const bridge = (doc.defaultView as NativeHostWindow | null)?.electronWindow;
    if (bridge) this.restoreNativeBridge(bridge);
  }

  private restoreNativeBridge(bridge: NativeWindowBridge): void {
    const state = this.nativeWindows.get(bridge);
    if (!state) return;
    let restored = false;
    try {
      const hostWindow = state.document.defaultView as NativeHostWindow | null;
      if (!hostWindow || hostWindow.closed) {
        this.nativeWindows.delete(bridge);
        return;
      }
      const addon = this.getNativeAddon(hostWindow);
      const handle = bridge.getNativeWindowHandle();
      this.withNativeSentinel(() => {
        const ok = typeof addon.restoreBaseline === "function"
          ? addon.restoreBaseline(handle)
          : addon.setState(handle, state.baseline);
        if (!ok) {
          throw new Error("无法恢复原生玻璃层");
        }
        const restoredState = addon.getState(handle);
        if (!isNativeMaterialState(restoredState)
          || !nativeStatesEqual(restoredState, state.baseline)) {
          throw new Error("原生玻璃层未完整恢复");
        }
      });
      restored = true;
    } catch (error) {
      console.error("Liquid Glass native restore failed", error);
    }
    if (restored) {
      this.nativeWindows.delete(bridge);
    }
  }

  private restoreAllNativeWindows(): void {
    for (const bridge of Array.from(this.nativeWindows.keys())) {
      this.restoreNativeBridge(bridge);
    }
  }

  private getNativeAddon(hostWindow: NativeHostWindow): NativeVibrancyAddon {
    if (this.nativeAddon) return this.nativeAddon;
    const remote = hostWindow.electron?.remote;
    if (!remote) throw new Error("Obsidian 主进程桥接不可用");

    const runtime = remote.process;
    if (!supportsNativeRuntime(runtime, apiVersion)) {
      throw new Error(
        `运行时不匹配（需要 Obsidian ${NATIVE_PROFILE.obsidian.join(" / ")} / Electron ${NATIVE_PROFILE.electron} / arm64；当前 Obsidian ${apiVersion} / Electron ${runtime.versions.electron ?? "未知"} / ${runtime.arch}）`,
      );
    }

    const paths = this.getNativePaths();
    const addon = remote.require(paths.addon) as NativeVibrancyAddon;
    if (
      !addon
      || typeof addon.processId !== "function"
      || typeof addon.getState !== "function"
      || typeof addon.setState !== "function"
      || typeof addon.stateVersion !== "function"
      || addon.stateVersion() !== 4
      || addon.processId() !== runtime.pid
    ) {
      throw new Error("原生模块协议不匹配，或未运行在 Obsidian 主进程");
    }
    this.nativeAddon = addon;
    return addon;
  }

  private getNativePaths(): { addon: string; sentinel: string } {
    if (this.nativeAddonPath && this.nativeSentinelPath) {
      return { addon: this.nativeAddonPath, sentinel: this.nativeSentinelPath };
    }
    const adapter = this.app.vault.adapter;
    const pluginDir = this.manifest.dir;
    if (!(adapter instanceof FileSystemAdapter) || !pluginDir) {
      throw new Error("无法解析本地插件目录");
    }
    const absolutePluginDir = isAbsolute(pluginDir)
      ? pluginDir
      : join(adapter.getBasePath(), pluginDir);
    // Distinct v4 filename avoids Electron remote.require caching v3/v2 addons.
    this.nativeAddonPath = join(absolutePluginDir, "vibrancy_hud.node");
    this.nativeSentinelPath = join(absolutePluginDir, ".native-alpha-pending");
    return { addon: this.nativeAddonPath, sentinel: this.nativeSentinelPath };
  }

  private withNativeSentinel(callback: () => void): void {
    const { sentinel } = this.getNativePaths();
    writeFileSync(
      sentinel,
      JSON.stringify({ at: new Date().toISOString(), version: this.manifest.version }),
      "utf8",
    );
    try {
      callback();
    } finally {
      if (existsSync(sentinel)) unlinkSync(sentinel);
    }
  }

  private async recoverNativeCrashSentinel(): Promise<boolean> {
    try {
      const { sentinel } = this.getNativePaths();
      if (!existsSync(sentinel)) return false;
      unlinkSync(sentinel);
      this.settings.nativeFogEnabled = false;
      this.settings.nativeGlassDepth = NATIVE_DEPTH_MAX;
      this.settings.nativeEnhancedMaterial = false;
      this.settings.nativeVisualEffectMaterial = SIDEBAR_NATIVE_MATERIAL;
      await this.saveData({ ...this.settings });
      return true;
    } catch {
      return false;
    }
  }
}

class LiquidGlassSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: LiquidGlassPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const { settings } = this.plugin;
    this.plugin.manageDocument(containerEl.ownerDocument);
    containerEl.empty();
    containerEl.addClass("liquid-glass-settings");

    new Setting(containerEl)
      .setName("Liquid Glass")
      .setDesc("使用 macOS 原生半透明窗口与 HUD 深透材质（支持 Obsidian 1.15.1，零滚动花屏）。")
      .addToggle((toggle) =>
        toggle.setValue(settings.enabled).onChange(async (value) => {
          settings.enabled = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("快捷预设与安全回退")
      .setDesc("一键切换强效 Liquid Glass，或随时回退至 v1.5.21 / v1.5.10 安全基线。")
      .addButton((button) =>
        button.setButtonText("强效 Liquid Glass").setCta().onClick(async () => {
          await this.plugin.applyStrongLiquidGlassPreset();
          this.display();
        }),
      )
      .addButton((button) =>
        button.setButtonText("回退 v1.5.21").onClick(async () => {
          await this.plugin.restoreV1521LegacyPreset();
          this.display();
        }),
      )
      .addButton((button) =>
        button.setButtonText("恢复 v1.5.10").onClick(async () => {
          await this.plugin.restoreNativeBenchmark();
          this.display();
        }),
      );

    new Setting(containerEl).setName("真实透景与 UI 玻璃质感").setHeading();

    this.addSlider(
      "界面透光率",
      "独立控制固定界面区域；100% 不添加界面底色，0% 为不透明界面。",
      settings.interfaceTransparency,
      0,
      100,
      1,
      (value) => {
        settings.interfaceTransparency = value;
      },
    );

    this.addSlider(
      "正文透光率",
      "单独控制 Markdown 与 EPUB 的固定视口背板；100% 完全透景，0% 为不透明正文。",
      settings.noteTransparency,
      0,
      100,
      1,
      (value) => {
        settings.noteTransparency = value;
      },
    );

    this.addSlider(
      "液态玻璃高光与层级",
      "增强侧边栏、标签胶囊、状态栏、菜单/命令面板与卡片的镜面高光与边缘层次；调至 0% 即回退经典极简外观。",
      settings.glassSheenStrength,
      0,
      100,
      2,
      (value) => {
        settings.glassSheenStrength = value;
      },
    );

    new Setting(containerEl)
      .setName("正文连续玻璃")
      .setDesc("开启后在 Markdown 或 EPUB 的固定视口上绘制一整块连续材质；不改滚动层、图片或媒体。")
      .addToggle((toggle) =>
        toggle.setValue(settings.noteMaterial).onChange(async (value) => {
          settings.noteMaterial = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl).setName("原生透景深化（macOS 本机）").setHeading();

    const diag = this.plugin.getNativeDiagnostics();
    new Setting(containerEl)
      .setName("启用原生透景深化")
      .setDesc(
        `支持 arm64 / Obsidian ${NATIVE_PROFILE.obsidian.join(", ")} / Electron ${NATIVE_PROFILE.electron}。`
        + (diag.supported
          ? " 保持宿主原生窗口不透明标志，无滚动花屏。"
          : ` 原生未激活原因：${diag.summary}`),
      )
      .addToggle((toggle) =>
        toggle.setValue(settings.nativeFogEnabled).onChange(async (value) => {
          settings.nativeFogEnabled = value;
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    new Setting(containerEl)
      .setName("增强透景材质")
      .setDesc("启用下方所选的低雾原生材质；关闭则恢复宿主原始 Sidebar 材质。")
      .addToggle((toggle) =>
        toggle.setValue(settings.nativeEnhancedMaterial).onChange(async (value) => {
          settings.nativeEnhancedMaterial = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("原生透景材质档位")
      .setDesc("macOS 27 下 HUDWindow (13) 仅保留 40%–48% 雾层填充，比 Sidebar/UnderWindowBackground (80%) 通透约一倍。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption(String(HUD_NATIVE_MATERIAL), "HUDWindow（13 · 最通透深透 · 推荐）")
          .addOption(String(FULLSCREEN_UI_NATIVE_MATERIAL), "FullScreenUI（15 · 清透全景）")
          .addOption(String(POPOVER_NATIVE_MATERIAL), "Popover（6 · 轻雾浮层）")
          .addOption(String(MENU_NATIVE_MATERIAL), "Menu（5 · 柔和菜单）")
          .addOption(String(ENHANCED_NATIVE_MATERIAL), "UnderWindowBackground（21 · v1.5.21 传统）")
          .addOption(String(SIDEBAR_NATIVE_MATERIAL), "Sidebar（7 · Obsidian 默认）")
          .setValue(String(settings.nativeVisualEffectMaterial))
          .onChange(async (value) => {
            const parsed = Number(value);
            if (ALLOWED_VISUAL_EFFECT_MATERIALS.has(parsed)) {
              settings.nativeVisualEffectMaterial = parsed;
              settings.nativeEnhancedMaterial = parsed !== SIDEBAR_NATIVE_MATERIAL;
              await this.plugin.saveSettings();
            }
          }),
      );

    new Setting(containerEl)
      .setName("失焦保持透景")
      .setDesc("窗口未激活时仍保持原生透景活力，避免切换到其他应用时变成不透明灰底。")
      .addToggle((toggle) =>
        toggle.setValue(settings.nativeActiveWhenUnfocused).onChange(async (value) => {
          settings.nativeActiveWhenUnfocused = value;
          await this.plugin.saveSettings();
        }),
      );

    this.addSlider(
      "原生透景强度",
      "0 为最弱原生透景，150 为完整原生透景；推荐配合 150 使用，避免淡出整个原生层露出黑底。",
      settings.nativeGlassDepth,
      0,
      NATIVE_DEPTH_MAX,
      1,
      (value) => {
        settings.nativeGlassDepth = value;
      },
      " / 150",
      false,
    );

    new Setting(containerEl).setName("保留的柔化效果").setHeading();

    this.addSlider(
      "文字周围柔化",
      "静态文字柔化；0% 完全关闭，不在滚动或缩放时切换。",
      settings.textHaloStrength,
      0,
      100,
      2,
      (value) => {
        settings.textHaloStrength = value;
      },
    );

    new Setting(containerEl).setName("边缘与控件").setHeading();

    this.addSlider(
      "控件圆角",
      "只控制活动标签等固定控件；不改变正文窗格外形。",
      settings.radius,
      0,
      40,
      1,
      (value) => {
        settings.radius = value;
      },
      " px",
    );

    this.addSlider(
      "边缘高光",
      "控制固定控件的镜面边缘，不增加正文底色。",
      settings.borderOpacity,
      0,
      100,
      2,
      (value) => {
        settings.borderOpacity = value;
      },
    );

    this.addSlider(
      "阴影强度",
      "控制活动标签等固定控件的深度，不给正文滚动层增加滤镜。",
      settings.shadowStrength,
      0,
      100,
      2,
      (value) => {
        settings.shadowStrength = value;
      },
    );

    new Setting(containerEl)
      .setName("稳定渲染路径")
      .setDesc("正文滚动层保持零 JS 监听、零滚动区滤镜与原生窗口安全标志。");
  }

  private addSlider(
    name: string,
    description: string,
    value: number,
    min: number,
    max: number,
    step: number,
    assign: (value: number) => void,
    suffix = "%",
    rendererRefresh = true,
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addSlider((slider) => {
        slider.setLimits(min, max, step).setValue(value);
        const updateValue = configureSliderValue(slider, suffix);
        slider.onChange((nextValue) => {
          assign(nextValue);
          updateValue(nextValue);
          if (rendererRefresh) {
            this.plugin.refreshDocuments();
          } else {
            this.plugin.scheduleNativeApply();
          }
          this.plugin.scheduleSettingsSave();
        });
      });
  }
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function numberSetting(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  return clamp(typeof value === "number" && Number.isFinite(value) ? value : fallback, min, max);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
