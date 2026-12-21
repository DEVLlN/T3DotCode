#!/bin/bash
# Run on macOS with Go and Xcode command-line tools. Input is a git-archived kit.
set -euo pipefail
out="$(cd "$1" && pwd)"
work="$(mktemp -d "$out/native.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
cd "$(dirname "$0")"
cp setup_windows.go "$work/"
cp "$out/kit.zip" "$work/"
(
  cd "$work"
  export GOOS=windows CGO_ENABLED=0 GOCACHE="$out/go-cache"
  for cpu in amd64 arm64; do
    GOARCH="$cpu" go build -trimpath -ldflags="-H windowsgui -s -w" -o "$out/T3DotCode-Setup-$cpu.exe" setup_windows.go
  done
)
app="$work/disk/T3DotCode Setup.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
ditto -x -k "$out/kit.zip" "$app/Resources"
for cpu in arm64 x86_64; do
  swiftc -O -module-cache-path "$out/swift" -target "$cpu-apple-macos13.0" mac.swift -o "$work/$cpu"
done
lipo -create "$work/arm64" "$work/x86_64" -output "$app/MacOS/T3DotCode"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>T3DotCode</string>
<key>CFBundleName</key><string>T3DotCode Setup</string>
<key>CFBundleIdentifier</key><string>app.t3dotcode.setup</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
PLIST
lipo -verify_arch arm64 x86_64 "$app/MacOS/T3DotCode"
plutil -lint "$app/Info.plist"
hdiutil create -quiet -volname "T3DotCode Setup" -srcfolder "$work/disk" -format UDZO "$out/T3DotCode-Setup.dmg"
