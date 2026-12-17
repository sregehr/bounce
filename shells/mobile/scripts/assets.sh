#!/bin/sh
# Makes the app icons and launch screens for both phone projects from the artwork in
# ../../mobile/assets. Run it from shells/mobile after the artwork changes (macOS, needs Xcode).
set -e
cd "$(dirname "$0")/.."
art=../../mobile/assets
# The generator only looks inside the project.
tmp=.assets-tmp
rm -rf "$tmp"
mkdir -p "$tmp/assets"
cp "$art/icon.png" "$tmp/assets/icon-only.png"
cp "$art/android-icon-foreground.png" "$tmp/assets/icon-foreground.png"
cp "$art/android-icon-background.png" "$tmp/assets/icon-background.png"
# The launch screen: the mark, small, in the middle of the app's own background.
cat > "$tmp/splash.swift" <<'SWIFT'
import AppKit
let args = CommandLine.arguments
let side = 2732, mark = 720
let space = CGColorSpaceCreateDeviceRGB()
let ctx = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
ctx.setFillColor(CGColor(red: 9 / 255, green: 10 / 255, blue: 10 / 255, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: side, height: side))
let image = NSImage(contentsOfFile: args[1])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
ctx.draw(image, in: CGRect(x: (side - mark) / 2, y: (side - mark) / 2, width: mark, height: mark))
let png = NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: args[2]))
SWIFT
swift "$tmp/splash.swift" "$art/splash-icon.png" "$tmp/assets/splash.png"
cp "$tmp/assets/splash.png" "$tmp/assets/splash-dark.png"
npx --yes @capacitor/assets generate --ios --android --assetPath "$tmp/assets" --iconBackgroundColor '#090a0a' --iconBackgroundColorDark '#090a0a' --splashBackgroundColor '#090a0a' --splashBackgroundColorDark '#090a0a'
rm -rf "$tmp"
