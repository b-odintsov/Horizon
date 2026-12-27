import AppKit
import UniformTypeIdentifiers
import WebKit

final class Planner: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    #if TESTING
    private let folder = Bundle.main.bundleURL.deletingLastPathComponent().resolvingSymlinksInPath()
    #else
    private let folder = FileManager.default.urls(for:.applicationSupportDirectory, in:.userDomainMask)[0].appendingPathComponent("Горизонт",isDirectory:true)
    #endif
    private lazy var store = SQLiteStore(directory:folder)
    private var backupTimer: Timer?
    private var ready = false
    private let archiveType = UTType(filenameExtension:"gorizont") ?? UTType(exportedAs:"local.gorizont.archive",conformingTo:.data)
    private func maintain() {
        guard ready else {return}
        do {try store.maintain();publishWarning(store.backupWarning ?? "")}
        catch {publishWarning(error.localizedDescription)}
    }
    private func publishWarning(_ text:String){
        web.callAsyncJavaScript("window.onBackupMessage?.(warning)",arguments:["warning":text],in:nil,in:.page,completionHandler:nil)
    }
    func applicationDidBecomeActive(_ notification:Notification) {
        maintain()
        web?.evaluateJavaScript("window.refreshToday?.()")
    }
    @objc private func onWake(){
        maintain()
        web.evaluateJavaScript("window.refreshToday?.()")
    }
    private let page = Bundle.main.url(forResource: "index", withExtension: "html")!
    private var window: NSWindow!
    private var web: WKWebView!
    private var saveFailed = false
    private var sheetOpen = false
    private var failureReason = ""
    private var isQuitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(onWake),name:NSWorkspace.didWakeNotification,object:nil)
        backupTimer = Timer.scheduledTimer(withTimeInterval: 300, repeats:true) { [weak self] _ in
            self?.maintain()
            self?.web.evaluateJavaScript("window.refreshToday?.()")
        }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "planner")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.allowsLinkPreview = false
        web.underPageBackgroundColor = NSColor(srgbRed: 0.98, green: 0.985, blue: 0.977, alpha: 1)
        let bounds = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1400,height:940)
        let size = NSSize(width: min(1390, bounds.width * 0.94), height: min(974, bounds.height * 0.93))
        let rect = NSRect(origin: .zero, size:size)
        window = NSWindow(contentRect:rect,styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
        window.minSize = NSSize(width: 710, height: 525)
        window.delegate = self
        window.title = "Горизонт"
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.isRestorable = false
        window.tabbingMode = .disallowed
        #if TESTING
        window.setContentSize(NSSize(width:1360,height:910))
        startTests()
        #else
        window.setFrameAutosaveName("PlannerWindow")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        #endif
        web.loadFileURL(page, allowingReadAccessTo: page)
    }

    private func buildMenu(){
        let bar = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let m = NSMenu(title: title)
            item.submenu = m
            bar.addItem(item)
            return m
        }
        let app = menu("Горизонт")
        app.addItem(withTitle:"О приложении «Горизонт»", action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"Скрыть «Горизонт»",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(.separator())
        app.addItem(withTitle:"Завершить «Горизонт»",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let file = menu("Файл")
        file.addItem(withTitle:"Показать данные в Finder",action:#selector(showFile),keyEquivalent:"").target = self
        file.addItem(withTitle:"Сохранить копию…",action:#selector(copyPlan),keyEquivalent:"s").target = self
        file.addItem(withTitle:"Экспорт итогов года в PDF…",action:#selector(exportReport),keyEquivalent:"p").target = self
        file.addItem(.separator())
        file.addItem(withTitle:"Закрыть окно",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let edit = menu("Правка")
        for (title,name,shortcut) in [("Отменить","undo:","z"), ("Повторить","redo:","Z"), ("Вырезать","cut:","x"), ("Скопировать","copy:","c"), ("Вставить","paste:","v"), ("Выбрать всё","selectAll:","a")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(name),keyEquivalent:shortcut)
        }
        let view = menu("Вид")
        view.addItem(withTitle:"Увеличить",action:#selector(bigger),keyEquivalent:"=").target = self
        view.addItem(withTitle:"Уменьшить",action:#selector(smaller),keyEquivalent:"-").target = self
        view.addItem(withTitle:"Реальный размер",action:#selector(resetZoom),keyEquivalent:"0").target = self
        let full = view.addItem(withTitle:"На весь экран",action:#selector(NSWindow.toggleFullScreen(_:)),keyEquivalent:"f")
        full.keyEquivalentModifierMask = [.control,.command]
        let win = menu("Окно")
        win.addItem(withTitle:"Свернуть",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        win.addItem(withTitle:"Масштабировать",action:#selector(NSWindow.performZoom(_:)),keyEquivalent:"")
        NSApp.windowsMenu = win
        NSApp.mainMenu = bar
    }
    @objc func bigger(){ web.pageZoom = min(web.pageZoom+0.1,1.8) }
    @objc func smaller(){ web.pageZoom = max(web.pageZoom-0.1,0.65) }
    @objc func resetZoom(){ web.pageZoom = 1 }
    @objc func copyPlan(){ web.evaluateJavaScript("window.exportPlanner?.(); void 0") }
    @objc func exportReport(){ web.evaluateJavaScript("window.exportYear?.(); void 0") }
    @objc func showFile(){
        if FileManager.default.fileExists(atPath:store.url.path) {
            NSWorkspace.shared.activateFileViewerSelecting([store.url])
        } else { NSWorkspace.shared.open(folder) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let trusted = action.targetFrame?.isMainFrame == true && action.request.url?.standardizedFileURL == page.standardizedFileURL
        decisionHandler(trusted ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if !isQuitting { webView.loadFileURL(page,allowingReadAccessTo:page) }
    }
    private func report(_ text: String) {
        let a = NSAlert()
        a.messageText="Горизонт"
        a.informativeText=text
        a.runModal()
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        report("Не удалось открыть интерфейс. " + error.localizedDescription)
    }
    func userContentController(_ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === web, message.frameInfo.request.url?.standardizedFileURL == page.standardizedFileURL,
              let data = message.body as? [String:String], let cmd=data["cmd"] else {
            replyHandler(nil,"Неизвестный источник запроса.");return
        }
        do {
            switch cmd {
            case "load":
                ready=false
                let contents = try store.load()
                ready=true
                replyHandler(contents ?? "",nil)
            case "warning":
                replyHandler(store.backupWarning ?? "",nil)
            case "list":
                replyHandler(try store.snapshots(),nil)
            case "snapshot":
                replyHandler(try store.snapshot(data["text"] ?? ""),nil)
            case "previous":
                replyHandler(try store.previous(),nil)
            case "save", "recover":
                guard let text=data["text"] else { replyHandler(nil,"Нет данных для сохранения.");return }
                if cmd=="recover" && !ready {try store.recover(text); ready=true}
                else {try store.save(text)}
                saveFailed=false
                failureReason=""
                window.isDocumentEdited=false
                replyHandler(store.backupWarning ?? "",nil)
            case "show":
                showFile()
                replyHandler("ok",nil)
            case "import":
                guard !sheetOpen else {replyHandler("",nil);return}
                let panel=NSOpenPanel()
                panel.title="Открыть копию плана"
                panel.allowedContentTypes=[.json,archiveType]
                panel.canChooseDirectories=false
                panel.allowsMultipleSelection=false
                panel.prompt="Выбрать"
                sheetOpen=true
                panel.beginSheetModal(for: window) { response in
                    self.sheetOpen=false
                    guard response == .OK, let url=panel.url else {replyHandler("",nil);return}
                    do {
                        let contents=try SQLiteStore.unpack(Data(contentsOf:url))
                        guard !contents.isEmpty else {replyHandler(nil,"Выбранный файл пуст.");return}
                        replyHandler(contents,nil)
                    } catch { replyHandler(nil,error.localizedDescription) }
                }
            case "export", "pdf":
                guard !sheetOpen, let text=data["text"] else {replyHandler("",nil);return}
                let pdf = cmd=="pdf"
                let year=(try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String:Any])?["year"] as? Int ?? 0
                #if TESTING
                if pdf { try AnnualPDF.generate(text,to:folder.appendingPathComponent("report.pdf"));replyHandler("ok",nil);return }
                #endif
                let panel=NSSavePanel()
                let f=DateFormatter()
                f.dateFormat="yyyy-MM-dd HH.mm.ss"
                panel.nameFieldStringValue=pdf ? "Горизонт — Итоги " + String(year) + ".pdf" : "Горизонт " + f.string(from:Date()) + ".gorizont"
                panel.directoryURL=FileManager.default.urls(for:.documentDirectory,in:.userDomainMask).first
                panel.allowedContentTypes=[pdf ? .pdf : archiveType]
                panel.canCreateDirectories=true
                panel.title=pdf ? "Сохранить итоги года" : "Сохранить копию плана"
                sheetOpen=true
                panel.beginSheetModal(for: window) { response in
                    self.sheetOpen=false
                    guard response == .OK, let url=panel.url else {replyHandler("",nil);return}
                    guard !url.resolvingSymlinksInPath().standardizedFileURL.path.hasPrefix(self.folder.resolvingSymlinksInPath().path+"/") else {
                        replyHandler(nil,"Сохраните копию вне папки с базой данных.");return
                    }
                    do {
                        if pdf {try AnnualPDF.generate(text,to:url)}
                        else {try SQLiteStore.pack(text).write(to:url,options:.atomic)}
                        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
                        replyHandler("ok",nil)
                    } catch { replyHandler(nil,error.localizedDescription) }
                }
            default:
                replyHandler(nil,"Команда недоступна.")
            }
        } catch {
            if cmd == "save" || cmd == "recover" {
                saveFailed=true
                failureReason=error.localizedDescription
                window.isDocumentEdited=true
            }
            replyHandler(nil,error.localizedDescription)
        }
    }

    func windowShouldClose(_ sender:NSWindow) -> Bool {
        NSApp.terminate(self)
        return false
    }
    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {
        if sheetOpen || isQuitting { return .terminateCancel }
        guard let web=web else {return .terminateNow}
        isQuitting=true
        web.callAsyncJavaScript("if (window.flushPlanner) { return await window.flushPlanner() } return true", arguments: [:], in:nil, in:.page) { result in
            var canQuit = !self.saveFailed
            if case .success(let value) = result, let safe=value as? Bool {canQuit = canQuit && safe}
            if !canQuit {
                let alert = NSAlert()
                alert.messageText="Изменения не сохранены в базе данных"
                alert.informativeText=self.failureReason+" Можно вернуться и сохранить копию через меню «Файл»."
                alert.addButton(withTitle:"Вернуться")
                alert.addButton(withTitle:"Выйти без сохранения")
                canQuit=alert.runModal() == .alertSecondButtonReturn
            }
            self.isQuitting=canQuit
            NSApp.reply(toApplicationShouldTerminate: canQuit)
        }
        return .terminateLater
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window?.makeKeyAndOrderFront(nil); return true
    }
}
let app = NSApplication.shared
let delegate = Planner()
#if TESTING
app.setActivationPolicy(.accessory)
#else
app.setActivationPolicy(.regular)
#endif
app.delegate=delegate
app.run()

#if TESTING
extension Planner {
    func startTests() {
        guard folder.lastPathComponent == "fixture" else {exit(90)}
        let phase = CommandLine.arguments.last ?? ""
        DispatchQueue.main.asyncAfter(deadline:.now()+20){ print("WK timeout");exit(7) }
        func run(_ tries: Int) {
            web.evaluateJavaScript("document.readyState === 'complete' && window.plannerReady === true") { response, error in
                if (response as? Bool) != true {
                    if tries>0{
                        DispatchQueue.main.asyncAfter(deadline:.now()+0.1){run(tries-1)}
                    }else{
                        self.web.evaluateJavaScript("document.body.innerText.slice(0,600)") { text, e in
                            print("Not ready:",text ?? "",error as Any,e as Any);exit(8)
                        }
                    }
                    return
                }
                let filename = self.folder.deletingLastPathComponent().appendingPathComponent("qa.js")
                let code=try! String(contentsOf:filename,encoding:.utf8)
                self.web.callAsyncJavaScript(code, arguments:["phase":phase],in:nil,in:.page) { result in
                    switch result {
                    case .success(let value):
                        print("WK OK:",value as Any)
                        if phase == "create" {
                            let plan=(try! self.store.load()) ?? ""
                            guard plan.contains("Проверка из приложения"),plan.contains("Прогулка"),plan.contains("Личный приоритет"),plan.contains("Успех"),plan.contains("Первый шаг") else {print("plan is incomplete");exit(1)}
                        }
                        if phase == "saveAndQuit" {NSApp.terminate(self); return}
                        if phase.hasPrefix("screen") {
                            let config=WKSnapshotConfiguration()
                            config.snapshotWidth=1320
                            self.web.takeSnapshot(with:config){image,error in
                                guard let t=image?.tiffRepresentation,let rep=NSBitmapImageRep(data:t),let png=rep.representation(using:.png,properties:[:]) else { print("Snapshot error:",error as Any);exit(9) }
                                try! png.write(to:self.folder.appendingPathComponent(phase+".png"))
                                exit(0)
                            }
                            return
                        }
                        exit(0)
                    case .failure(let err):
                        print("WK ERROR:",err,(err as NSError).userInfo);exit(1)
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.2){run(120)}
    }
}
#endif
