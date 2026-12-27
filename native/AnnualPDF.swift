import AppKit
import CoreGraphics

// Use a vector PDF context so that text, numbers and charts remain searchable and sharp.
final class AnnualPDF {
    struct Line: Decodable {
        let title: String
        let value: String
        let note: String?
        let pct: Double?
    }
    struct Section: Decodable { let title: String; let lines: [Line] }
    struct Model: Decodable {
        let year: Int
        let date: String
        let pct: Int
        let status: String
        let sections: [Section]
    }
    static func generate(_ input: String, to url: URL) throws {
        let model = try JSONDecoder().decode(Model.self, from: Data(input.utf8))
        let data = NSMutableData()
        var size = CGRect(x:0,y:0,width:595,height:842)
        let meta = [kCGPDFContextTitle:"Горизонт · Итоги \(model.year) года",kCGPDFContextCreator:"Горизонт"] as CFDictionary
        guard let output=CGDataConsumer(data:data), let context=CGContext(consumer:output,mediaBox:&size,meta) else {
            throw CocoaError(.fileWriteUnknown)
        }
        let doc = AnnualPDF(context,model)
        doc.draw()
        context.closePDF()
        try (data as Data).write(to:url,options:.atomic)
    }
    private let context:CGContext
    private let report:Model
    private var page=0, y:CGFloat=0
    private let edge: CGFloat=36, width:CGFloat=523, bottom:CGFloat=787
    private let dark=NSColor(srgbRed:0.11,green:0.18,blue:0.15,alpha:1)
    private let green=NSColor(srgbRed:0.11,green:0.39,blue:0.30,alpha:1)
    private let soft=NSColor(srgbRed:0.91,green:0.95,blue:0.92,alpha:1)
    private let gray=NSColor(srgbRed:0.33,green:0.40,blue:0.37,alpha:1)
    private let rule=NSColor(srgbRed:0.87,green:0.91,blue:0.88,alpha:1)
    private init(_ c:CGContext,_ m:Model) {context=c;report=m}
    @discardableResult
    private func text(_ s:String,_ x:CGFloat,_ top:CGFloat,_ w:CGFloat,_ size:CGFloat=11,_ weight:NSFont.Weight = .regular,_ color:NSColor?=nil,_ align:NSTextAlignment = .left,_ paint:Bool=true)->CGFloat {
        let paragraph=NSMutableParagraphStyle()
        paragraph.alignment=align
        paragraph.lineSpacing=2.2
        paragraph.lineBreakMode = .byWordWrapping
        let attr=NSAttributedString(string:s,attributes:[.font:NSFont.systemFont(ofSize:size,weight:weight),.foregroundColor:color ?? dark,.paragraphStyle:paragraph])
        let flags:NSString.DrawingOptions=[.usesLineFragmentOrigin,.usesFontLeading]
        let box=attr.boundingRect(with:NSSize(width:w,height:100000),options:flags)
        let height=ceil(box.height)+1
        if paint {attr.draw(with:NSRect(x:x,y:top,width:w,height:height+1),options:flags)}
        return height
    }
    private func rect(_ x:CGFloat,_ top:CGFloat,_ w:CGFloat,_ h:CGFloat,_ c:NSColor,_ r:CGFloat=0){
        c.setFill()
        NSBezierPath(roundedRect:NSRect(x:x,y:top,width:w,height:h),xRadius:r,yRadius:r).fill()
    }
    private func begin(){
        if page>0{end()}
        page+=1
        context.beginPDFPage(nil)
        NSGraphicsContext.saveGraphicsState()
        context.saveGState()
        context.translateBy(x:0,y:842)
        context.scaleBy(x:1,y:-1)
        NSGraphicsContext.current=NSGraphicsContext(cgContext:context,flipped:true)
        rect(0,0,595,842,.white)
        text("ГОРИЗОНТ    /    \(report.year)",edge,26,300,10,.bold,green)
        text("Годовой отчёт     ·     "+report.date,310,26,249,10,.medium,gray,.right)
        rect(edge,47,width,0.65,rule)
        y=63
    }
    private func end(){
        rect(edge,800,width,0.6,rule)
        text("Итоги года",edge,809,300,9,.medium,gray)
        text(String(page),490,809,69,9,.semibold,gray,.right)
        context.restoreGState()
        NSGraphicsContext.restoreGraphicsState()
        context.endPDFPage()
    }
    private func title(_ name:String) {
        if y>bottom-68 {begin()}
        y+=4
        text(name,edge,y,width,16,.bold,green)
        y+=28
    }
    private func draw(){
        begin()
        let box=NSRect(x:edge,y:y,width:width,height:104)
        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(roundedRect:box,xRadius:10,yRadius:10).addClip()
        rect(edge,y,width,104,soft)
        if let img=Bundle.main.url(forResource:"hero",withExtension:"webp").flatMap({NSImage(contentsOf:$0)}){
            img.draw(in:box,from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,hints:nil)
        }
        text("Итоги \(report.year) года",edge+17,y+14,175,16,.bold,dark)
        text("\(report.pct)%",edge+17,y+36,154,27,.bold,green)
        text(report.status,edge+17,y+73,153,10,.medium,dark)
        NSGraphicsContext.restoreGraphicsState()
        y+=121
        for section in report.sections where !section.lines.isEmpty {
            for (index,row) in section.lines.enumerated() {
                let left:CGFloat=row.value.isEmpty ? width : 314
                let h1=text(row.title,0,0,left,11,.semibold,dark,.left,false)
                let h2=text(row.value,0,0,195,11,.semibold,green,.right,false)
                let height=max(h1,h2)
                let h=height+(row.pct == nil ? 0:11)
                let minimum = h + ((row.note ?? "").isEmpty ? 16 : 36)
                if index == 0 {
                    if y+32+minimum>bottom {begin()}
                    title(section.title)
                } else if y+minimum>bottom {begin();title(section.title+" · продолжение")}
                text(row.title,edge,y+3,left,11,.semibold)
                text(row.value,364,y+3,195,11,.semibold,green,.right)
                y+=height+3
                if let p=row.pct {
                    rect(edge,y+4,width,4,soft,2)
                    if p>0 {rect(edge,y+4,width*min(100,CGFloat(p))/100,4,green,2)}
                    y+=11
                }
                if let note=row.note,!note.isEmpty {
                    y+=4
                    var remaining=note[...]
                    while !remaining.isEmpty {
                        if bottom-y<29 {begin();title(section.title+" · продолжение")}
                        let part=remaining.prefix(3400)
                        var chosen=part
                        let available=bottom-y-6
                        if text(String(part),0,0,width,10.5,.regular,gray,.left,false)>available {
                            var lo=1, hi=part.count
                            while lo<hi {
                                let m=(hi+lo+1)/2
                                if text(String(part.prefix(m)),0,0,width,10.5,.regular,gray,.left,false)<=available {lo=m}
                                else {hi=m-1}
                            }
                            chosen=part.prefix(lo)
                        }
                        if chosen.count<remaining.count,let cut=chosen.lastIndex(where:{ $0.isWhitespace }),cut>chosen.startIndex {
                            let test=chosen[..<cut]
                            if test.count>chosen.count/2 {chosen=test}
                        }
                        y+=text(String(chosen),edge,y,width,10.5,.regular,gray)
                        remaining=remaining.dropFirst(chosen.count)
                        while remaining.first==" " || remaining.first=="\n" {remaining=remaining.dropFirst()}
                    }
                }
                y+=6
                rect(edge,y,width,0.45,rule)
                y+=5
            }
            y+=8
        }
        end()
    }
}
