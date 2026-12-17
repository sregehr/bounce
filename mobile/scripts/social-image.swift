// Draws the picture that link previews show when WAVFWD is shared: the hero photo with the
// logo and a line of text on its empty left side, at the 1200x630 that social sites expect.
// Run from mobile/: swift scripts/social-image.swift (macOS). Writes public/social.jpg.
import AppKit

let width = 1200, height = 630
let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
func image(_ path: String) -> CGImage { NSImage(contentsOfFile: path)!.cgImage(forProposedRect: nil, context: nil, hints: nil)! }

// The photo fills the height; what does not fit is cut from its empty left edge.
let hero = image("assets/wavfwd/hero.jpg")
let heroWidth = CGFloat(hero.width) * CGFloat(height) / CGFloat(hero.height)
ctx.interpolationQuality = .high
ctx.draw(hero, in: CGRect(x: CGFloat(width) - heroWidth, y: 0, width: heroWidth, height: CGFloat(height)))

let left: CGFloat = 64
let logo = image("assets/wavfwd/logo.png")
let logoWidth: CGFloat = 400, logoHeight = logoWidth * CGFloat(logo.height) / CGFloat(logo.width)
ctx.draw(logo, in: CGRect(x: left, y: 330, width: logoWidth, height: logoHeight))

let style = NSMutableParagraphStyle()
style.lineSpacing = 6
let line = NSAttributedString(string: "Capture your gear, record takes, compare masters and remix.", attributes: [
  .font: NSFont.systemFont(ofSize: 30, weight: .medium),
  .foregroundColor: NSColor(red: 0.70, green: 0.72, blue: 0.71, alpha: 1),
  .paragraphStyle: style,
])
NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
line.draw(with: CGRect(x: left, y: 170, width: 420, height: 130), options: [.usesLineFragmentOrigin])

let jpg = NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .jpeg, properties: [.compressionFactor: 0.86])!
try! jpg.write(to: URL(fileURLWithPath: "public/social.jpg"))
