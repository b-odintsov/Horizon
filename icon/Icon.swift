import Foundation
import CoreGraphics
import ImageIO

// Vector master in 1024 pt space. The logo uses the planner's native 44 pt SVG coordinates.
let space = CGColorSpace(name: CGColorSpace.sRGB)!
func rgb(_ v: Int, alpha: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: space, components: [
        CGFloat((v >> 16) & 255) / 255, CGFloat((v >> 8) & 255) / 255,
        CGFloat(v & 255) / 255, alpha
    ])!
}
func squircle() -> CGPath {
    let path = CGMutablePath()
    path.move(to: CGPoint(x: -120, y: -412))
    for k in 0..<4 {
        let t = CGAffineTransform(rotationAngle: CGFloat(k) * .pi / 2)
        func p(_ x: CGFloat,_ y: CGFloat) -> CGPoint { CGPoint(x:x,y:y).applying(t) }
        path.addLine(to:p(120,-412))
        path.addCurve(to:p(333,-375), control1:p(233,-412), control2:p(281,-409))
        path.addCurve(to:p(375,-333), control1:p(350,-364), control2:p(364,-350))
        path.addCurve(to:p(412,-120), control1:p(409,-281), control2:p(412,-233))
    }
    path.closeSubpath()
    return path
}
func render(_ size: Int) -> CGImage {
    let c = CGContext(data:nil,width:size,height:size,bitsPerComponent:8,bytesPerRow:0,space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    let unit = CGFloat(size)/1024
    c.scaleBy(x:unit,y:unit)
    c.translateBy(x:512,y:512)
    let square = squircle()
    c.saveGState()
    c.setShadow(offset: CGSize(width:0,height:-13*unit), blur:19*unit, color:rgb(0x1B2F28,alpha:0.21))
    c.addPath(square)
    c.setFillColor(rgb(0xFBFAF4))
    c.fillPath()
    c.restoreGState()
    c.saveGState()
    c.addPath(square)
    c.clip()
    let bg = CGGradient(colorsSpace:space,colors:[rgb(0xFFFFFE),rgb(0xFCFAF2),rgb(0xF5F2E6)] as CFArray, locations:[0,0.64,1])!
    c.drawLinearGradient(bg, start:CGPoint(x:0,y:412), end:CGPoint(x:0,y:-412),options:[])
    c.addPath(square)
    c.setStrokeColor(rgb(0xFFFFFF,alpha:0.86))
    c.setLineWidth(10)
    c.strokePath()
    c.addPath(square)
    c.setStrokeColor(rgb(0x827760,alpha:0.2))
    c.setLineWidth(2)
    c.strokePath()
    c.restoreGState()
    c.saveGState()
    let scale: CGFloat = size <= 32 ? 16.65 : 15.65
    c.scaleBy(x:scale,y:-scale)
    c.translateBy(x:-22,y:-23.1)
    c.addEllipse(in: CGRect(x:1.5,y:1.5,width:41,height:41))
    c.clip()
    c.setFillColor(rgb(0xF5B456))
    c.fillEllipse(in: CGRect(x:6.7,y:3.7,width:30.6,height:30.6))
    func layer(_ color: Int, _ x:CGFloat, _ y:CGFloat, _ cx:CGFloat, _ cy:CGFloat, _ ex:CGFloat, _ ey:CGFloat, _ tail: [(CGFloat,CGFloat)]){
        c.beginPath()
        c.move(to:CGPoint(x:x,y:y))
        c.addQuadCurve(to:CGPoint(x:ex,y:ey),control:CGPoint(x:cx,y:cy))
        for (u,v) in tail { c.addLine(to:CGPoint(x:u,y:v)) }
        c.closePath()
        c.setFillColor(rgb(color))
        c.fillPath()
    }
    layer(0xFFFFFF, -1,16, 12,11, 36,31, [(8,49),(-1,49)])
    layer(0x65A284, -1,18, 12,13, 36,33, [(8,49),(-1,49)])
    layer(0xFFFFFF, 0,39, 13,17, 45,15, [(45,46),(0,46)])
    layer(0x246453, 0,41, 14,19, 45,17, [(45,46),(0,46)])
    layer(0xFFFFFF, 10,44, 27,28, 45,27, [(45,46),(0,46)])
    layer(0x164C40, 11,45, 28,30, 45,29, [(45,46),(0,46)])
    c.restoreGState()
    return c.makeImage()!
}
let dir = URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Gorizont.iconset")
try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
let master = render(2048)
for base in [16,32,128,256,512] {
    for multiplier in [1,2] {
        let n = base * multiplier
        let tiny = n <= 32
        let ctx = CGContext(data:nil,width:n,height:n,bitsPerComponent:8,bytesPerRow:0,space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.interpolationQuality = .high
        ctx.draw(tiny ? render(n) : master, in:CGRect(x:0,y:0,width:n,height:n))
        let fileName = "icon_\(base)x\(base)" + (multiplier == 2 ? "@2x" : "") + ".png"
        let sink = CGImageDestinationCreateWithURL(dir.appendingPathComponent(fileName) as CFURL,"public.png" as CFString,1,nil)!
        CGImageDestinationAddImage(sink,ctx.makeImage()!,nil)
        precondition(CGImageDestinationFinalize(sink))
    }
}
