#!/usr/bin/env bash
set -euo pipefail

# --- CONFIGURATION ---
BASE_APK="${1:-app-release.apk}"
if [ ! -f "$BASE_APK" ] && [ -f "android/app/build/outputs/apk/release/app-arm64-v8a-release.apk" ]; then
  BASE_APK="android/app/build/outputs/apk/release/app-arm64-v8a-release.apk"
fi
OUTPUT_APK="${2:-app-swapped.apk}"
ENTRY_FILE="index.tsx"
HERMES_ENABLED=true # Set to false if Hermes is disabled in android/app/build.gradle

# Signing Config (Match android/app/build.gradle keystore when available)
if [ -n "${KEYSTORE:-}" ] && [ -f "$KEYSTORE" ]; then
  :
elif [ -f "android/app/debug.keystore" ]; then
  KEYSTORE="android/app/debug.keystore"
elif [ -f ".cache/base-apk/debug.keystore" ]; then
  KEYSTORE=".cache/base-apk/debug.keystore"
else
  KEYSTORE="$HOME/.android/debug.keystore"
fi
KEY_ALIAS="androiddebugkey"
KEY_PASS="android"
STORE_PASS="android"

# Temp directories (in system tmp so extracted files never pollute the workspace)
WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/bundle_swap.XXXXXX")
trap 'rm -rf "$WORK_DIR"' EXIT
BUNDLE_DIR="$WORK_DIR/bundle_out"
UNPACKED_DIR="$WORK_DIR/unpacked_apk"

# --- PRE-FLIGHT CHECKS ---
ANDROID_SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
if [ -d "$ANDROID_SDK/build-tools" ]; then
  LATEST_BT=$(ls -d "$ANDROID_SDK/build-tools"/* 2>/dev/null | sort -V | tail -n 1 || true)
  if [ -n "$LATEST_BT" ]; then
    export PATH="$LATEST_BT:$PATH"
  fi
fi

for cmd in npx apktool zipalign apksigner; do
  if ! command -v "$cmd" &>/dev/null; then
    echo "Error: '$cmd' is not installed or not in PATH."
    exit 1
  fi
done

if [ ! -f "$BASE_APK" ]; then
  echo "Error: Base APK '$BASE_APK' not found in current directory."
  exit 1
fi

mkdir -p "$BUNDLE_DIR/res"

# --- 1. GENERATE JS BUNDLE ---
echo "1. Generating React Native Android bundle..."
npx expo export:embed \
  --platform android \
  --dev false \
  --entry-file "$ENTRY_FILE" \
  --bundle-output "$BUNDLE_DIR/index.android.bundle" \
  --assets-dest "$BUNDLE_DIR/res"

# --- 2. COMPILE HERMES BYTECODE (IF ENABLED) ---
if [ "$HERMES_ENABLED" = true ]; then
  echo "2. Compiling bundle to Hermes bytecode..."
  case "$(uname -s)" in
    Darwin) HERMES_OS_DIR="osx-bin" ;;
    Linux)  HERMES_OS_DIR="linux64-bin" ;;
    *)      HERMES_OS_DIR="" ;;
  esac
  HERMESC=""
  if [ -n "$HERMES_OS_DIR" ]; then
    HERMESC=$(find node_modules/hermes-compiler/hermesc node_modules/react-native/sdks/hermesc -path "*/$HERMES_OS_DIR/hermesc" -type f 2>/dev/null | head -n 1 || true)
  fi
  if [ -z "$HERMESC" ]; then
    HERMESC=$(find node_modules/hermes-compiler/hermesc node_modules/react-native/sdks/hermesc -name "hermesc" -type f 2>/dev/null | head -n 1 || true)
  fi
  if [ -z "$HERMESC" ]; then
    echo "Error: hermesc binary not found in node_modules. Set HERMES_ENABLED=false or verify RN path."
    exit 1
  fi
  "$HERMESC" -emit-binary -out "$BUNDLE_DIR/index.android.bundle.hbc" "$BUNDLE_DIR/index.android.bundle"
  mv "$BUNDLE_DIR/index.android.bundle.hbc" "$BUNDLE_DIR/index.android.bundle"
else
  echo "2. Skipping Hermes compilation..."
fi

# --- 3. UNPACK BASE APK ---
echo "3. Unpacking base APK..."
apktool d -s -f "$BASE_APK" -o "$UNPACKED_DIR" >/dev/null

# --- 4. SWAP BUNDLE & ASSETS ---
echo "4. Swapping bundle and assets..."
mkdir -p "$UNPACKED_DIR/assets"
cp "$BUNDLE_DIR/index.android.bundle" "$UNPACKED_DIR/assets/index.android.bundle"
if [ -d "$BUNDLE_DIR/res" ] && [ "$(ls -A "$BUNDLE_DIR/res")" ]; then
  cp -r "$BUNDLE_DIR/res/"* "$UNPACKED_DIR/res/"
fi

# --- 5. REPACKAGE, ALIGN & SIGN ---
echo "5. Repackaging, aligning, and signing APK..."
apktool b "$UNPACKED_DIR" -o "$WORK_DIR/unsigned.apk" >/dev/null
zipalign -p -f 4 "$WORK_DIR/unsigned.apk" "$WORK_DIR/aligned.apk"
apksigner sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STORE_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --out "$OUTPUT_APK" \
  "$WORK_DIR/aligned.apk"

# --- CLEANUP ---
# Handled automatically by EXIT trap
echo "Done! Swapped APK saved to: $OUTPUT_APK"
