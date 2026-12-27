#!/bin/zsh
set -eu
cd "${0:A:h:h}"
mode=${1:-host}
host=$(uname -m)
flags=(-O)
case "$mode" in
  host)      targets=("$host") ;;
  universal) targets=(arm64 x86_64) ;;
  fixture)   targets=("$host"); flags=(-D TESTING) ;;
  *) echo "Use host, universal or fixture" >&2; exit 64 ;;
esac
mkdir -p build/cache
node build-native.mjs
app="build/$mode/Горизонт.app"
bundle="$app/Contents"
mkdir -p "$bundle/MacOS" "$bundle/Resources"
cp native/Info.plist "$bundle/"
cp build/index.html icon/Gorizont.icns art/hero.webp "$bundle/Resources/"
if [[ "$mode" == fixture ]]; then
  /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier local.gorizont.devtest' "$bundle/Info.plist"
  cp tests/qa.js build/
fi
parts=()
for cpu in "${targets[@]}"; do
  binary="build/$mode/Gorizont-$cpu"
  swiftc -swift-version 5 -target "${cpu}-apple-macosx13.0" -module-cache-path build/cache \
    "${flags[@]}" native/main.swift native/SQLiteStore.swift native/AnnualPDF.swift -o "$binary"
  parts+=("$binary")
done
exe="$bundle/MacOS/Gorizont"
if [[ "$mode" == universal ]]; then
  lipo -create "${parts[@]}" -output "$exe"
else
  cp "$parts[1]" "$exe"
fi
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --all-architectures --verbose "$app"
lipo "$exe" -verify_arch "${targets[@]}"
echo "$app"
