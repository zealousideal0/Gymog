# Gymog Android wrapper

This minimal launcher packages `go/gymog.aar` and loads its Go/JNI library.
The AAR contains a native library for `arm64-v8a` only, so the APK runs on
ARM64 Android devices.

Install Gradle and Android SDK Platform 35, then build from this directory:

```sh
gradle assembleDebug
```

The installable debug APK is written to
`app/build/outputs/apk/debug/app-debug.apk`.
