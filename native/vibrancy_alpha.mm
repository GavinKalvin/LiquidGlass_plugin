#include <node_api.h>

#import <Cocoa/Cocoa.h>
#import <objc/runtime.h>

#include <algorithm>
#include <cmath>
#include <cstring>
#include <string>
#include <unistd.h>

@interface LGBaselineSnapshot : NSObject
@property(nonatomic, assign) double vibrancyAlpha;
@property(nonatomic, assign) NSVisualEffectMaterial vibrancyMaterial;
@property(nonatomic, assign) NSVisualEffectState vibrancyState;
@end

@implementation LGBaselineSnapshot
@end

namespace {

const void* kBaselineAssocKey = &kBaselineAssocKey;
NSString* const kLegacyGlassViewIdentifier = @"liquid-glass.native-glass-view";

napi_value Throw(napi_env env, const char* message) {
  napi_throw_error(env, nullptr, message);
  return nullptr;
}

NSView* ViewFromHandle(napi_env env, napi_value value) {
  bool is_buffer = false;
  if (napi_is_buffer(env, value, &is_buffer) != napi_ok || !is_buffer) {
    Throw(env, "Expected BrowserWindow.getNativeWindowHandle() Buffer");
    return nil;
  }

  void* data = nullptr;
  size_t length = 0;
  if (napi_get_buffer_info(env, value, &data, &length) != napi_ok ||
      data == nullptr || length < sizeof(void*)) {
    Throw(env, "Invalid native window handle Buffer");
    return nil;
  }

  void* raw_pointer = nullptr;
  std::memcpy(&raw_pointer, data, sizeof(raw_pointer));
  return (__bridge NSView*)raw_pointer;
}

NSVisualEffectView* VibrancyViewForNativeView(NSView* native_view) {
  if (native_view == nil) return nil;

  NSWindow* window = [native_view window];
  if (window == nil) return nil;

  NSView* content_view = [window contentView];
  if (content_view == nil) return nil;

  NSVisualEffectView* match = nil;
  NSUInteger match_count = 0;
  NSRect content_bounds = [content_view bounds];
  constexpr CGFloat tolerance = 1.0;
  for (NSView* child in [content_view subviews]) {
    if (![child isKindOfClass:[NSVisualEffectView class]]) continue;
    NSVisualEffectView* candidate = static_cast<NSVisualEffectView*>(child);
    if ([candidate window] != window) continue;
    if ([candidate blendingMode] != NSVisualEffectBlendingModeBehindWindow) continue;

    NSRect effect_frame = [candidate frame];
    const bool covers_content =
        std::abs(NSMinX(content_bounds) - NSMinX(effect_frame)) <= tolerance &&
        std::abs(NSMinY(content_bounds) - NSMinY(effect_frame)) <= tolerance &&
        std::abs(NSWidth(content_bounds) - NSWidth(effect_frame)) <= tolerance &&
        std::abs(NSHeight(content_bounds) - NSHeight(effect_frame)) <= tolerance;
    if (!covers_content) continue;

    match = candidate;
    match_count += 1;
  }
  if (match_count != 1 || match == nil) return nil;
  return match;
}

void CleanupLegacyGlassViewIfPresent(NSWindow* window,
                                     NSView* content_view,
                                     NSVisualEffectView* vibrancy_view) {
  if (content_view == nil) return;
  for (NSView* child in [[content_view subviews] copy]) {
    if ([[child identifier] isEqualToString:kLegacyGlassViewIdentifier]) {
      [child removeFromSuperview];
    }
  }
  if (vibrancy_view != nil && [vibrancy_view isHidden]) {
    [vibrancy_view setHidden:NO];
  }
  if (window != nil && ![window isOpaque]) {
    [window setOpaque:YES];
  }
}

bool IsPublicMaterial(double value) {
  if (!std::isfinite(value) || value < 0 || value > 22 ||
      value != std::floor(value)) {
    return false;
  }
  switch (static_cast<int>(value)) {
    case 0:
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6:
    case 7:
    case 8:
    case 9:
    case 10:
    case 11:
    case 12:
    case 13:
    case 15:
    case 17:
    case 18:
    case 21:
    case 22:
      return true;
    default:
      return false;
  }
}

LGBaselineSnapshot* EnsureBaseline(NSWindow* window,
                                   NSVisualEffectView* vibrancy_view) {
  LGBaselineSnapshot* existing =
      objc_getAssociatedObject(window, kBaselineAssocKey);
  if (existing != nil) return existing;

  LGBaselineSnapshot* snap = [[LGBaselineSnapshot alloc] init];
  snap.vibrancyAlpha = [vibrancy_view alphaValue];
  snap.vibrancyMaterial = [vibrancy_view material];
  snap.vibrancyState = [vibrancy_view state];
  objc_setAssociatedObject(window, kBaselineAssocKey, snap,
                           OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  return snap;
}

napi_value GetState(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok ||
      argc < 1) {
    return Throw(env, "getState(handle) requires a native handle");
  }
  NSView* native_view = ViewFromHandle(env, argv[0]);
  bool pending = false;
  napi_is_exception_pending(env, &pending);
  if (pending) return nullptr;

  __block double alpha = -1.0;
  __block NSInteger material = -1;
  __block bool active_state = false;

  void (^read_state)(void) = ^{
    @autoreleasepool {
      NSVisualEffectView* view = VibrancyViewForNativeView(native_view);
      if (view != nil) {
        NSWindow* window = [native_view window];
        CleanupLegacyGlassViewIfPresent(window, [window contentView], view);
        alpha = [view alphaValue];
        material = [view material];
        active_state = ([view state] == NSVisualEffectStateActive);
      }
    }
  };
  if ([NSThread isMainThread]) {
    read_state();
  } else {
    dispatch_sync(dispatch_get_main_queue(), read_state);
  }

  napi_value result;
  if (alpha < 0) {
    napi_get_null(env, &result);
    return result;
  }
  napi_create_object(env, &result);
  napi_value alpha_value, material_value, active_value;
  napi_create_double(env, alpha, &alpha_value);
  napi_create_int64(env, material, &material_value);
  napi_get_boolean(env, active_state, &active_value);
  napi_set_named_property(env, result, "alpha", alpha_value);
  napi_set_named_property(env, result, "material", material_value);
  napi_set_named_property(env, result, "activeState", active_value);
  return result;
}

napi_value SetState(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok ||
      argc < 2) {
    return Throw(env, "setState(handle, state) requires two arguments");
  }
  napi_valuetype state_type = napi_undefined;
  if (napi_typeof(env, argv[1], &state_type) != napi_ok ||
      state_type != napi_object) {
    return Throw(env, "state must be an object");
  }

  napi_value alpha_value, material_value, active_value;
  double alpha = 0.0, material = -1.0;
  bool active_state = false;
  if (napi_get_named_property(env, argv[1], "alpha", &alpha_value) != napi_ok ||
      napi_get_named_property(env, argv[1], "material", &material_value) != napi_ok ||
      napi_get_named_property(env, argv[1], "activeState", &active_value) != napi_ok ||
      napi_get_value_double(env, alpha_value, &alpha) != napi_ok ||
      napi_get_value_double(env, material_value, &material) != napi_ok ||
      napi_get_value_bool(env, active_value, &active_state) != napi_ok ||
      !std::isfinite(alpha) || alpha < 0 || alpha > 1 ||
      !IsPublicMaterial(material)) {
    return Throw(env,
                 "state requires alpha in [0, 1], public material enum, and activeState boolean");
  }

  NSView* native_view = ViewFromHandle(env, argv[0]);
  bool pending = false;
  napi_is_exception_pending(env, &pending);
  if (pending) return nullptr;

  __block bool applied = false;
  void (^apply_state)(void) = ^{
    @autoreleasepool {
      NSVisualEffectView* view = VibrancyViewForNativeView(native_view);
      if (view == nil) return;
      NSWindow* window = [native_view window];
      CleanupLegacyGlassViewIfPresent(window, [window contentView], view);
      EnsureBaseline(window, view);

      const CGFloat old_alpha = [view alphaValue];
      const NSVisualEffectMaterial old_material = [view material];
      const NSVisualEffectState old_state = [view state];
      @try {
        const auto target_material =
            static_cast<NSVisualEffectMaterial>(static_cast<NSInteger>(material));
        const NSVisualEffectState target_state =
            active_state ? NSVisualEffectStateActive
                         : NSVisualEffectStateFollowsWindowActiveState;
        if (old_material != target_material) [view setMaterial:target_material];
        if (old_state != target_state) [view setState:target_state];
        [view setAlphaValue:alpha];
        applied = true;
      } @catch (NSException* exception) {
        @try {
          [view setMaterial:old_material];
          [view setState:old_state];
          [view setAlphaValue:old_alpha];
        } @catch (NSException* restore_exception) {
          (void)restore_exception;
        }
        (void)exception;
      }
    }
  };
  if ([NSThread isMainThread]) {
    apply_state();
  } else {
    dispatch_sync(dispatch_get_main_queue(), apply_state);
  }
  napi_value result;
  napi_get_boolean(env, applied, &result);
  return result;
}

napi_value RestoreBaseline(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok ||
      argc < 1) {
    return Throw(env, "restoreBaseline(handle) requires a native handle");
  }
  NSView* native_view = ViewFromHandle(env, argv[0]);
  bool pending = false;
  napi_is_exception_pending(env, &pending);
  if (pending) return nullptr;

  __block bool restored = false;
  void (^do_restore)(void) = ^{
    @autoreleasepool {
      NSVisualEffectView* view = VibrancyViewForNativeView(native_view);
      if (view == nil) return;
      NSWindow* window = [native_view window];
      CleanupLegacyGlassViewIfPresent(window, [window contentView], view);
      LGBaselineSnapshot* snap =
          objc_getAssociatedObject(window, kBaselineAssocKey);
      @try {
        if (snap != nil) {
          [view setMaterial:snap.vibrancyMaterial];
          [view setState:snap.vibrancyState];
          [view setAlphaValue:snap.vibrancyAlpha];
          objc_setAssociatedObject(window, kBaselineAssocKey, nil,
                                   OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        }
        restored = true;
      } @catch (NSException* exception) {
        (void)exception;
      }
    }
  };
  if ([NSThread isMainThread]) {
    do_restore();
  } else {
    dispatch_sync(dispatch_get_main_queue(), do_restore);
  }

  napi_value result;
  napi_get_boolean(env, restored, &result);
  return result;
}

napi_value StateVersion(napi_env env, napi_callback_info info) {
  (void)info;
  napi_value result;
  napi_create_int32(env, 4, &result);
  return result;
}

napi_value Inspect(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  if (napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr) != napi_ok ||
      argc < 1) {
    return Throw(env, "inspect(handle) requires a native handle");
  }

  NSView* native_view = ViewFromHandle(env, argv[0]);
  bool pending = false;
  napi_is_exception_pending(env, &pending);
  if (pending) return nullptr;
  if (native_view == nil) return nullptr;

  __block std::string description = "no-window";
  void (^inspect_view)(void) = ^{
    @autoreleasepool {
      NSWindow* window = [native_view window];
      if (window == nil) return;
      NSView* content_view = [window contentView];
      NSVisualEffectView* vibrancy_view = VibrancyViewForNativeView(native_view);
      NSUInteger direct_effect_count = 0;
      NSUInteger full_window_effect_count = 0;
      NSRect content_bounds = [content_view bounds];
      constexpr CGFloat tolerance = 1.0;
      for (NSView* child in [content_view subviews]) {
        if (![child isKindOfClass:[NSVisualEffectView class]]) continue;
        direct_effect_count += 1;
        NSVisualEffectView* candidate = static_cast<NSVisualEffectView*>(child);
        NSRect frame = [candidate frame];
        const bool full_window =
            [candidate window] == window &&
            [candidate blendingMode] == NSVisualEffectBlendingModeBehindWindow &&
            std::abs(NSMinX(content_bounds) - NSMinX(frame)) <= tolerance &&
            std::abs(NSMinY(content_bounds) - NSMinY(frame)) <= tolerance &&
            std::abs(NSWidth(content_bounds) - NSWidth(frame)) <= tolerance &&
            std::abs(NSHeight(content_bounds) - NSHeight(frame)) <= tolerance;
        if (full_window) full_window_effect_count += 1;
      }
      NSString* native_class = NSStringFromClass([native_view class]);
      NSString* content_class = NSStringFromClass([content_view class]);
      NSString* effect_class =
          vibrancy_view == nil ? @"none" : NSStringFromClass([vibrancy_view class]);
      description = std::string([[NSString
          stringWithFormat:
              @"native=%@; content=%@; directChildren=%lu; directEffects=%lu; "
              @"fullWindowEffects=%lu; effect=%@; alpha=%.3f; material=%ld; "
              @"vevState=%ld; windowOpaque=%d; mainThread=%@",
              native_class, content_class,
              static_cast<unsigned long>([[content_view subviews] count]),
              static_cast<unsigned long>(direct_effect_count),
              static_cast<unsigned long>(full_window_effect_count), effect_class,
              vibrancy_view == nil ? -1.0 : [vibrancy_view alphaValue],
              vibrancy_view == nil ? -1L
                                   : static_cast<long>([vibrancy_view material]),
              vibrancy_view == nil ? -1L
                                   : static_cast<long>([vibrancy_view state]),
              [window isOpaque] ? 1 : 0,
              [NSThread isMainThread] ? @"yes" : @"no"] UTF8String]);
    }
  };

  if ([NSThread isMainThread]) {
    inspect_view();
  } else {
    dispatch_sync(dispatch_get_main_queue(), inspect_view);
  }

  napi_value result;
  napi_create_string_utf8(env, description.c_str(), description.size(), &result);
  return result;
}

napi_value ProcessId(napi_env env, napi_callback_info info) {
  (void)info;
  napi_value result;
  napi_create_int64(env, static_cast<int64_t>(getpid()), &result);
  return result;
}

napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
      {"getState", nullptr, GetState, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"setState", nullptr, SetState, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"restoreBaseline", nullptr, RestoreBaseline, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"stateVersion", nullptr, StateVersion, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"inspect", nullptr, Inspect, nullptr, nullptr, nullptr, napi_default,
       nullptr},
      {"processId", nullptr, ProcessId, nullptr, nullptr, nullptr, napi_default,
       nullptr},
  };
  napi_define_properties(
      env, exports, sizeof(properties) / sizeof(properties[0]), properties);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
