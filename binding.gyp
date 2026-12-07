{
  "targets": [
    {
      "target_name": "vibrancy_hud",
      "sources": ["native/vibrancy_alpha.mm"],
      "xcode_settings": {
        "CLANG_CXX_LANGUAGE_STANDARD": "c++17",
        "CLANG_ENABLE_OBJC_ARC": "YES",
        "MACOSX_DEPLOYMENT_TARGET": "13.0",
        "OTHER_CPLUSPLUSFLAGS": ["-std=c++17", "-fobjc-arc"]
      },
      "link_settings": {
        "libraries": ["-framework Cocoa"]
      }
    }
  ]
}
