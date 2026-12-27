import Foundation
import Darwin
import SQLite3
import zlib

/// The caller uses the main queue. A directory lock serializes archive publication with
/// other instances. A revision check inside BEGIN IMMEDIATE rejects stale editors.
final class SQLiteStore {
    let url: URL
    let archives: URL
    private(set) var backupWarning: String?
    private let directory: URL
    private var revision: String?
    private var loaded = false
    private var failedFile: Identity?
    private var failedLoad = false
    private var lastArchive: (period:String,revision:String)?
    private let clock: () -> Date
    private typealias Object = [String:Any]
    private static let maxBytes = 128 * 1024 * 1024
    private static let magic = Data("GORIZONT/1\n".utf8)
    private static let applicationID = 0x474F525A
    private static let corrupt = Problem("База «Горизонта» повреждена или несовместима. Выберите резервную копию для восстановления.")
    private static let conflict = Problem("Данные изменились вне этого окна. Сохраните свою копию и заново откройте «Горизонт».")
    private static let badFile = Problem("Копия повреждена или создана в несовместимой версии приложения.")

    private struct Problem: LocalizedError {
        let errorDescription: String?
        init(_ text:String) {errorDescription=text}
    }
    private struct Identity: Equatable {
        let dev: dev_t
        let inode: ino_t
        let bytes: off_t
        let seconds: Int
        let nano: Int
    }
    private struct Plan {
        let revision: String
        let stamp: Int64
        let text: String
        let values: Object
    }
    private struct Entry {
        let id:String
        let kind:String
        let at:Int64
        var info:Object { ["id":id,"kind":kind,"at":at] }
    }

    init(directory:URL, now:@escaping ()->Date = Date.init) {
        let root = directory.standardizedFileURL.resolvingSymlinksInPath()
        self.directory=root
        self.url = root.appendingPathComponent("Горизонт.sqlite",isDirectory:false)
        self.archives = root.appendingPathComponent("Архивы",isDirectory:true)
        self.clock=now
    }

    // MARK: - Public operations
    func load() throws -> String? {
        loaded = false
        failedLoad = false
        return try locked {
            let current = try identity(url)
            if current == nil {
                if revision != nil || backupFolderExists() || (try? identity(originalURL)) != nil {
                    failedLoad=true; failedFile=nil
                    throw Problem("Основная база отсутствует. Выберите резервную копию, чтобы вернуть свои записи.")
                }
                loaded = true
                return nil
            }
            do {
                let db = try Connection(url, writable:true)
                try db.check()
                let p = try read(db)
                revision = p.revision
                loaded = true
                archiveWithoutRollback(p)
                return p.text
            } catch {
                // A failed read must never fall back to a sample plan.
                failedFile=current;failedLoad=true
                throw error
            }
        }
    }

    func save(_ text:String) throws {
        let object = try Self.parse(text)
        let now = Int64(clock().timeIntervalSince1970*1000)
        try locked {
            guard loaded else { throw Problem("Сначала откройте существующую базу данных.") }
            let p:Plan
            if revision == nil {
                guard try identity(url) == nil else {throw Self.conflict}
                p = try install(object, stamp:now, replacing:nil)
            } else {
                guard try identity(url) != nil else {throw Self.conflict}
                let db = try Connection(url,writable:true)
                p = try db.transaction {
                    let old = try read(db)
                    guard old.revision == revision else {throw Self.conflict}
                    if NSDictionary(dictionary:old.values).isEqual(to:object) {return old}
                    let changed = try Self.meaningful(old.values) != Self.meaningful(object)
                    if changed {
                        // This insertion and the new current state commit together.
                        try db.run("INSERT INTO history(since_ms,archive) VALUES(?,?)",
                                   [.int(old.stamp),.blob(try Self.pack(old.text))])
                    }
                    return try write(object,stamp:changed ? now : old.stamp,into:db)
                }
            }
            revision=p.revision
            archiveWithoutRollback(p)
        }
    }

    func previous() throws -> String {
        try locked {
            let db = try Connection(url)
            if let blob = try db.query("SELECT archive FROM history ORDER BY id DESC LIMIT 1", [], { $0.blob(0) }).first {
                return try Self.unpack(blob)
            }
            throw Problem("История пока пуста. Версия появится после первого изменения плана.")
        }
    }

    private var originalURL:URL {directory.appendingPathComponent("Исходный план.gorizont")}

    func snapshots() throws -> String {
        try locked {
            var entries = try archiveList()
            if let file=try? identity(originalURL) {
                entries.append(Entry(id:"original",kind:"original",at:Int64(file.seconds)*1000+Int64(file.nano/1000000)))
            }
            // Keep independent disk copies accessible on a missing/damaged main DB.
            if let db = try? Connection(url),
               let history = try? db.query("SELECT id,since_ms FROM history ORDER BY id DESC", [], {
                   Entry(id:"history-\($0.int(0))",kind:"history",at:$0.int(1))
               }) {
                entries.append(contentsOf:history)
            }
            entries.sort { $0.at > $1.at }
            return String(decoding:try JSONSerialization.data(withJSONObject:entries.map(\.info)),as:UTF8.self)
        }
    }

    func snapshot(_ id:String) throws -> String {
        try locked {
            if id=="original" {return try Self.unpack(copyBytes(originalURL))}
            if id.hasPrefix("history-"), let index=Int64(id.dropFirst("history-".count)),index>0 {
                let db = try Connection(url)
                if let blob = try db.query("SELECT archive FROM history WHERE id=?", [.int(index)], { $0.blob(0) }).first {
                    return try Self.unpack(blob)
                }
            } else if try archiveList().contains(where:{$0.id==id}) {
                let safeURL=archives.appendingPathComponent(id+".gorizont",isDirectory:false)
                return try Self.unpack(copyBytes(safeURL))
            }
            throw Problem("Такая версия не найдена. Обновите список копий.")
        }
    }

    /// This path is only for a user-confirmed restore after load() failed. A healthy
    /// database should be restored using save(), which preserves its history.
    func recover(_ text:String) throws {
        let values = try Self.parse(text)
        try locked {
            guard failedLoad,!loaded,try identity(url)==failedFile else {throw Self.conflict}
            let new=try install(values,stamp:Int64(clock().timeIntervalSince1970*1000),replacing:failedFile)
            revision=new.revision
            failedLoad=false
            failedFile=nil
            loaded=true
            archiveWithoutRollback(new)
        }
    }

    /// Call on wake or a local-calendar timer. Reads the committed state, not the editor.
    func maintain() throws {
        do {
            try locked {
                guard loaded, revision != nil else {return}
                let db=try Connection(url)
                try publish(read(db))
                backupWarning=nil
            }
        } catch {
            backupWarning=error.localizedDescription
            throw error
        }
    }

    // MARK: - Portable, compressed, length-checked .gorizont backups
    // zlib verifies the Adler-32 trailer. Bound the output before allocating a buffer.
    static func pack(_ text:String) throws -> Data {
        _ = try parse(text)
        let raw=Data(text.utf8)
        var size=compressBound(uLong(raw.count))
        var bytes=Data(count:Int(size))
        let status=bytes.withUnsafeMutableBytes { dest in
            raw.withUnsafeBytes { source in
                compress2(dest.bindMemory(to:UInt8.self).baseAddress, &size,
                          source.bindMemory(to:UInt8.self).baseAddress, uLong(raw.count), Z_BEST_SPEED)
            }
        }
        guard status==Z_OK else {throw Problem("Не удалось упаковать копию плана.")}
        var data=magic
        var length=UInt32(raw.count).bigEndian
        withUnsafeBytes(of:&length){data.append(contentsOf:$0)}
        data.append(bytes.prefix(Int(size)))
        return data
    }

    static func unpack(_ data:Data) throws -> String {
        let raw:Data
        if data.starts(with:magic) {
            let content=data.dropFirst(magic.count)
            guard content.count>4,content.count<Int(compressBound(uLong(maxBytes)))+8 else {throw badFile}
            let size=content.prefix(4).reduce(0) { ($0<<8)+Int($1) }
            guard size>0,size<=maxBytes else {throw badFile}
            var result=Data(count:size)
            var length=uLong(size)
            var inputLength=uLong(content.count-4)
            let status=result.withUnsafeMutableBytes { dest in
                content.dropFirst(4).withUnsafeBytes { source in
                    uncompress2(dest.bindMemory(to:UInt8.self).baseAddress,&length,
                                source.bindMemory(to:UInt8.self).baseAddress,&inputLength)
                }
            }
            guard status==Z_OK,length==size,inputLength==content.count-4 else {throw badFile}
            raw=result
        } else {
            // Previous editions exported plain UTF-8 JSON.
            guard data.count<=maxBytes else {throw badFile}
            raw=data
        }
        guard var text=String(data:raw,encoding:.utf8) else {throw badFile}
        if text.first=="\u{FEFF}" { text.removeFirst() }
        _=try parse(text)
        return text
    }

    private static func parse(_ text:String) throws -> Object {
        guard text.utf8.count<=maxBytes,
              let value=try? JSONSerialization.jsonObject(with:Data(text.utf8)) as? Object,
              let version=value["version"] as? NSNumber, CFGetTypeID(version) != CFBooleanGetTypeID(), version==1,
              let year=value["year"] as? Int,(1900...2200).contains(year),
              let areas=value["areas"] as? [Object],!areas.isEmpty,
              let years=value["years"] as? [String:Object]
        else {throw badFile}
        for (key,y) in years {
            guard let n=Int(key),String(n)==key,(1900...2200).contains(n),
                  y["goals"] is [Object],y["tasks"] is [Object],y["logs"] is [Object],
                  let f=y["focus"] as? [String],(4...5).contains(f.count),
                  let r=y["review"] as? [String],r.count==5 else {throw badFile}
        }
        return value
    }

    private static func encoded(_ value:Any) throws -> String {
        let data=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys,.withoutEscapingSlashes])
        return String(decoding:data,as:UTF8.self)
    }

    // Exclude view preferences and years created just by browsing an empty page.
    private static func meaningful(_ plan:Object) throws -> String {
        var trimmed=plan
        for key in ["year","layout","theme"] { trimmed.removeValue(forKey:key) }
        func empty(_ item:Any)->Bool {
            if let s=item as? String {return s.isEmpty}
            if let m=item as? Object {return m.values.allSatisfy(empty)}
            if let a=item as? [Any] {return a.allSatisfy(empty)}
            return item is NSNull
        }
        if let years=trimmed["years"] as? [String:Object] {
            trimmed["years"]=years.filter { !empty($0.value) }
        }
        return try encoded(trimmed)
    }

    // MARK: - Schema, current state and history
    private func read(_ db:Connection) throws -> Plan {
        let root = try db.query("SELECT revision,changed_ms,preferences,checksum FROM workspace WHERE id=1",[],{
            ($0.string(0),$0.int(1),$0.string(2),$0.int(3))
        })
        guard let (rev,stamp,prefs,checksum)=root.first,!rev.isEmpty,
              var state=try? JSONSerialization.jsonObject(with:Data(prefs.utf8)) as? Object else {throw Self.corrupt}
        let entries = try db.query("SELECT year,document FROM annual_plans ORDER BY year",[],{($0.int(0),$0.string(1))})
        var years=[String:Object]()
        for (year,doc) in entries {
            guard let row=try? JSONSerialization.jsonObject(with:Data(doc.utf8)) as? Object else {throw Self.corrupt}
            years[String(year)]=row
        }
        guard checksum == Self.checksum(prefs,entries) else {throw Self.corrupt}
        state["years"]=years
        let text=try Self.encoded(state)
        let full=try Self.parse(text)
        return Plan(revision:rev,stamp:stamp,text:text,values:full)
    }

    private static func checksum(_ prefs:String, _ rows:[(Int64,String)]) -> Int64 {
        // Check the bytes as written, independent of JSON formatting in a later OS.
        var crc:uLong=0
        func add(_ s:String) {
            let bytes=Data(s.utf8)
            crc=bytes.withUnsafeBytes { crc32(crc,$0.bindMemory(to:UInt8.self).baseAddress,uInt(bytes.count)) }
        }
        add(prefs)
        for (key,doc) in rows {add("\n\(key)\n");add(doc)}
        return Int64(crc)
    }

    private func write(_ value:Object, stamp:Int64, into db:Connection) throws -> Plan {
        let revision=UUID().uuidString
        var prefs=value
        guard let years=prefs.removeValue(forKey:"years") as? [String:Object] else {throw Self.badFile}
        let meta=try Self.encoded(prefs)
        let rows:[(Int64,String)]=try years.keys.sorted().map{ (Int64($0)!,try Self.encoded(years[$0]!)) }
        let crc=Self.checksum(meta,rows)
        try db.run("INSERT OR REPLACE INTO workspace(id,revision,changed_ms,preferences,checksum) VALUES(1,?,?,?,?)",
                   [.text(revision),.int(stamp),.text(meta),.int(crc)])
        let existing=try db.query("SELECT year FROM annual_plans",[],{$0.int(0)})
        for key in existing where years[String(key)] == nil {try db.run("DELETE FROM annual_plans WHERE year=?",[.int(key)])}
        for (year,doc) in rows {
            try db.run("""
                INSERT INTO annual_plans(year,document) VALUES(?,?)
                ON CONFLICT(year) DO UPDATE SET document=excluded.document WHERE document<>excluded.document
                """,[.int(year),.text(doc)])
        }
        return Plan(revision:revision,stamp:stamp,text:try Self.encoded(value),values:value)
    }

    private func install(_ plan:Object, stamp:Int64,replacing old:Identity?) throws -> Plan {
        let tmp = directory.appendingPathComponent(".initial-\(UUID().uuidString).sqlite")
        let fd = Darwin.open(tmp.path,O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC | O_NOFOLLOW,mode_t(0o600))
        guard fd>=0 else {throw Problem("Не удалось создать файл базы данных. Проверьте доступ и свободное место.")}
        Darwin.close(fd)
        defer {unlink(tmp.path)}
        let state:Plan
        do {
            let db=try Connection(tmp,writable:true)
            state=try db.transaction {
                try db.run("PRAGMA application_id=\(Self.applicationID)")
                try db.run("PRAGMA user_version=1")
                try db.run("""
                    CREATE TABLE workspace(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL,
                    changed_ms INTEGER NOT NULL, preferences TEXT NOT NULL, checksum INTEGER NOT NULL)
                    """)
                try db.run("CREATE TABLE annual_plans(year INTEGER PRIMARY KEY CHECK(year BETWEEN 1900 AND 2200),document TEXT NOT NULL)")
                try db.run("CREATE TABLE history(id INTEGER PRIMARY KEY AUTOINCREMENT,since_ms INTEGER NOT NULL,archive BLOB NOT NULL)")
                return try write(plan,stamp:stamp,into:db)
            }
            try db.check()
            let checked=try read(db)
            guard checked.revision==state.revision,checked.text==state.text else {throw Self.corrupt}
        }
        guard try identity(url)==old else {throw Self.conflict}
        // Never allow a pre-existing SQLite journal to be replayed onto a new DB.
        let journals=["-journal","-wal","-shm"].map {URL(fileURLWithPath:url.path+$0)}
        guard try journals.allSatisfy({try identity($0)==nil}) else {
            throw Problem("В папке остался журнал SQLite. Закройте другие окна приложения и сохраните папку целиком перед восстановлением.")
        }
        if old != nil {
            let displaced=directory.appendingPathComponent("Старая база \(UUID().uuidString).sqlite")
            guard link(url.path,displaced.path)==0, Darwin.rename(tmp.path,url.path)==0 else {
                throw Problem("Не удалось сохранить прежнюю базу при восстановлении.")
            }
        } else {
            guard renamex_np(tmp.path,url.path,UInt32(RENAME_EXCL))==0 else {throw Self.conflict}
        }
        syncDir(directory)
        return state
    }

    // MARK: - Independent, calendar-based archives
    private func archiveWithoutRollback(_ state:Plan) {
        do {try publish(state);backupWarning=nil}
        catch {backupWarning="План записан в SQLite, но не удалось обновить архивы. "+error.localizedDescription}
    }

    private func publish(_ state:Plan) throws {
        let now=clock()
        var calendar=Calendar(identifier:.gregorian)
        calendar.timeZone=TimeZone.current
        func periods(_ date:Date)->(day:String,month:String,year:String) {
            let c=calendar.dateComponents([.year,.month,.day],from:date)
            let year=String(format:"%04d",c.year!)
            let month=year+String(format:"-%02d",c.month!)
            return (month+String(format:"-%02d",c.day!),month,year)
        }
        let current=periods(now)
        try ensureFolder(archives)
        let names=["daily-"+current.day,"monthly-"+current.month,"yearly-"+current.year]
        let payload=try Self.pack(state.text)
        for id in names {
            let file=archives.appendingPathComponent(id+".gorizont",isDirectory:false)
            if try identity(file) != nil, try copyBytes(file)==payload {continue}
            // Write a verified replacement, never truncate a prior archive in place.
            let temp=archives.appendingPathComponent(".\(UUID().uuidString).tmp",isDirectory:false)
            let fd=Darwin.open(temp.path,O_WRONLY | O_CLOEXEC | O_CREAT | O_EXCL | O_NOFOLLOW,mode_t(0o600))
            guard fd>=0 else {throw Problem("Не удалось создать копию. Проверьте доступ к папке «Архивы».")}
            defer { Darwin.close(fd);unlink(temp.path) }
            let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
            try handle.write(contentsOf:payload)
            try handle.synchronize()
            guard try copyBytes(temp)==payload,Darwin.rename(temp.path,file.path)==0 else {
                throw Problem("Не удалось проверить и записать копию. Проверьте свободное место.")
            }
        }
        syncDir(archives)
        // Keep today + 29 preceding calendar days, this + 11 previous calendar months.
        // Never prune yearly archives, files in the future or unrelated user files.
        if lastArchive?.period != current.day {
            let day=periods(calendar.date(byAdding:.day,value:-29,to:now)!).day
            let month=periods(calendar.date(byAdding:.month,value:-11,to:now)!).month
            for entry in try archiveList() {
                let expired = (entry.kind=="daily" && entry.id<"daily-"+day)
                    || (entry.kind=="monthly" && entry.id<"monthly-"+month)
                if !expired {continue}
                let file=archives.appendingPathComponent(entry.id+".gorizont")
                guard let contents=try? copyBytes(file),contents.starts(with:Self.magic),
                      (try? Self.unpack(contents)) != nil else {continue}
                if unlink(file.path) != 0 && errno != ENOENT {throw Problem("Не удалось удалить устаревшие копии.")}
            }
        }
        lastArchive=(current.day,state.revision)
    }

    private func backupFolderExists() -> Bool {
        guard let list=try? archiveList() else {return true}
        return !list.isEmpty
    }
    private func archiveList() throws -> [Entry] {
        var info=stat()
        guard lstat(archives.path,&info)==0 else {
            if errno==ENOENT {return []}
            throw Problem("Не удалось открыть список резервных копий.")
        }
        guard (info.st_mode & S_IFMT)==S_IFDIR else {throw Problem("Архивы должны храниться в отдельной папке.")}
        let matcher=try NSRegularExpression(pattern:"^(daily-[0-9]{4}-[0-9]{2}-[0-9]{2}|monthly-[0-9]{4}-[0-9]{2}|yearly-[0-9]{4})[.]gorizont$")
        let list=try FileManager.default.contentsOfDirectory(atPath:archives.path)
        var entries=[Entry]()
        for name in list {
            let range = NSRange(name.startIndex...,in:name)
            guard matcher.firstMatch(in:name,range:range)?.range==range,
                  let file=try? identity(archives.appendingPathComponent(name)) else {continue}
            let id=String(name.dropLast(".gorizont".count))
            let kind=String(id.prefix { $0 != "-" })
            entries.append(Entry(id:id,kind:kind,at:Int64(file.seconds)*1000+Int64(file.nano/1000000)))
        }
        return entries
    }
    private func copyBytes(_ url:URL) throws -> Data {
        let fd=Darwin.open(url.path,O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        guard fd>=0 else {throw Problem("Не удалось прочитать резервную копию.")}
        defer {Darwin.close(fd)}
        var s=stat()
        guard fstat(fd,&s)==0,(s.st_mode & S_IFMT)==S_IFREG,s.st_size<=Int(compressBound(uLong(Self.maxBytes)))+128 else {throw Self.badFile}
        return try FileHandle(fileDescriptor:fd,closeOnDealloc:false).readToEnd() ?? Data()
    }

    // MARK: - File coordination
    private func ensureFolder(_ url:URL) throws {
        var info=stat()
        if lstat(url.path,&info) != 0 && errno==ENOENT {
            try FileManager.default.createDirectory(at:url, withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        }
        guard lstat(url.path,&info)==0,(info.st_mode & S_IFMT)==S_IFDIR else {
            throw Problem("Не удалось открыть папку «\(url.lastPathComponent)».")
        }
    }
    private func locked<T>(_ f:() throws -> T) throws -> T {
        try ensureFolder(directory)
        let fd=Darwin.open(directory.path,O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
        guard fd>=0 else {throw Problem("Не удалось открыть папку данных «Горизонта».")}
        defer {Darwin.close(fd)}
        guard flock(fd,LOCK_EX|LOCK_NB)==0 else {
            throw Problem("Папка данных занята. Повторите попытку через несколько секунд.")
        }
        return try f()
    }
    private func syncDir(_ folder:URL){
        let fd=Darwin.open(folder.path,O_DIRECTORY | O_NOFOLLOW | O_RDONLY | O_CLOEXEC)
        if fd>=0 { _=fsync(fd);Darwin.close(fd) }
    }
    private func identity(_ path:URL) throws -> Identity? {
        var info=stat()
        guard lstat(path.path,&info)==0 else {
            if errno==ENOENT {return nil}
            throw Problem("Проверьте доступ к «\(path.lastPathComponent)».")
        }
        guard (info.st_mode & S_IFMT)==S_IFREG,info.st_nlink==1 else {
            throw Problem("«\(path.lastPathComponent)» должен быть обычным файлом без ссылок.")
        }
        return Identity(dev:info.st_dev,inode:info.st_ino,bytes:info.st_size,seconds:info.st_mtimespec.tv_sec,nano:info.st_mtimespec.tv_nsec)
    }

    // MARK: - SQLite operations
    private final class Connection {
        enum Value {
            case int(Int64), text(String), blob(Data)
        }
        struct Row {
            let stmt:OpaquePointer
            func int(_ n:Int32)->Int64 { sqlite3_column_int64(stmt,n) }
            func string(_ n:Int32)->String {
                guard let p=sqlite3_column_text(stmt,n) else {return ""}
                return String(decoding:UnsafeBufferPointer(start:p,count:Int(sqlite3_column_bytes(stmt,n))),as:UTF8.self)
            }
            func blob(_ n:Int32)->Data {
                guard let p=sqlite3_column_blob(stmt,n) else {return Data()}
                return Data(bytes:p,count:Int(sqlite3_column_bytes(stmt,n)))
            }
        }
        private let db:OpaquePointer
        private static let copy=unsafeBitCast(-1,to:sqlite3_destructor_type.self)
        init(_ file:URL,writable:Bool=false) throws {
            var handle:OpaquePointer?
            let access=writable ? SQLITE_OPEN_READWRITE:SQLITE_OPEN_READONLY
            let flags=access | SQLITE_OPEN_NOFOLLOW | SQLITE_OPEN_FULLMUTEX
            let result=sqlite3_open_v2(file.path,&handle,flags,nil)
            guard result==SQLITE_OK,let opened=handle else {
                if let p=handle {sqlite3_close(p)}
                throw Problem("Не удалось открыть базу «Горизонта». Проверьте доступ к папке данных.")
            }
            db=opened
            sqlite3_busy_timeout(db,1200)
            try run("PRAGMA trusted_schema=OFF")
            if writable {
                try run("PRAGMA synchronous=FULL")
                try run("PRAGMA fullfsync=ON")
            }
        }
        deinit {sqlite3_close_v2(db)}
        private func issue()->Problem {
            switch sqlite3_errcode(db) {
            case SQLITE_BUSY, SQLITE_LOCKED: return Problem("База данных занята. Повторите попытку.")
            case SQLITE_FULL: return Problem("На диске недостаточно места для записи плана.")
            case SQLITE_IOERR, SQLITE_PERM, SQLITE_CANTOPEN, SQLITE_READONLY: return Problem("Проверьте доступ к папке данных и свободное место на диске.")
            default: return SQLiteStore.corrupt
            }
        }
        func check() throws {
            guard try query("PRAGMA application_id",[],{$0.int(0)}).first==Int64(SQLiteStore.applicationID),
                  try query("PRAGMA user_version",[],{$0.int(0)}).first==1,
                  try query("PRAGMA quick_check",[],{$0.string(0)})==["ok"] else {throw SQLiteStore.corrupt}
        }
        func transaction<T>(_ block:()throws->T) throws ->T {
            try run("BEGIN IMMEDIATE")
            do {let result=try block(); try run("COMMIT");return result}
            catch {try? run("ROLLBACK");throw error}
        }
        func run(_ sql:String,_ values:[Value]=[]) throws {
            _=try query(sql,values,{_ in true})
        }
        func query<T>(_ sql:String, _ values:[Value], _ transform:(Row)->T) throws -> [T] {
            var pointer:OpaquePointer?
            guard sqlite3_prepare_v2(db,sql,-1,&pointer,nil)==SQLITE_OK,let stmt=pointer else {throw issue()}
            defer {sqlite3_finalize(stmt)}
            for (i,value) in values.enumerated() {
                let slot=Int32(i+1)
                let result:Int32
                switch value {
                case let .int(n): result=sqlite3_bind_int64(stmt,slot,n)
                case let .text(str): result=sqlite3_bind_text(stmt,slot,str,-1,Self.copy)
                case let .blob(data):
                    result=data.withUnsafeBytes { sqlite3_bind_blob(stmt,slot,$0.baseAddress,Int32($0.count),Self.copy) }
                }
                guard result==SQLITE_OK else {throw issue()}
            }
            var output=[T]()
            while true {
                switch sqlite3_step(stmt) {
                case SQLITE_ROW: output.append(transform(Row(stmt:stmt)))
                case SQLITE_DONE:return output
                default:throw issue()
                }
            }
        }
    }
}
