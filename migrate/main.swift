// Build with: swiftc -swift-version 5 ../native/SQLiteStore.swift main.swift -o migrate
// No paths, field names, values, or Cocoa error contexts are printed by this tool.
import Foundation
import Darwin

struct Failure: Error {
    let message: String
    init(_ text:String){message=text}
}
let fm = FileManager.default
let seedName = "Исходный план.gorizont"
let changed = Failure("Исходный файл изменился во время переноса. Сверьте версии перед продолжением.")
let exists = Failure("Целевой каталог уже содержит другую или неполную базу. Перезапись запрещена.")
let mismatch = Failure("При проверке обнаружено расхождение с исходными данными.")
let unsafe = Failure("Недопустимый тип файла, права доступа или путь.")
let blocked = Failure("Папка занята. Завершите редактирование и повторите попытку.")

func check(_ value:Bool,_ error:Failure) throws { if !value {throw error} }
func info(_ url:URL) throws -> stat? {
    var s=stat()
    if lstat(url.path,&s)==0 {return s}
    if errno==ENOENT {return nil}
    throw unsafe
}
func checkDir(_ url:URL) throws {
    guard let s=try info(url),s.st_mode&S_IFMT==S_IFDIR,
          s.st_uid==getuid(),s.st_mode & 0o777==0o700 else {throw unsafe}
}
func lock(_ url:URL) throws -> Int32 {
    let fd=Darwin.open(url.path,O_RDONLY|O_DIRECTORY|O_CLOEXEC|O_NOFOLLOW)
    guard fd>=0 else {throw unsafe}
    if flock(fd,LOCK_EX|LOCK_NB) != 0 {Darwin.close(fd);throw blocked}
    return fd
}
struct Input {
    let bytes:Data
    let meta:stat
    init(_ path:URL, privateFile:Bool=false) throws {
        let fd=Darwin.open(path.path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK)
        guard fd>=0 else {throw unsafe}
        defer {Darwin.close(fd)}
        var s=stat()
        guard fstat(fd,&s)==0,s.st_mode&S_IFMT==S_IFREG,s.st_nlink==1 else { throw unsafe }
        if privateFile {try check(s.st_uid==getuid() && s.st_mode & 0o777==0o600,unsafe)}
        let data=try FileHandle(fileDescriptor:fd,closeOnDealloc:false).readToEnd() ?? Data()
        guard s.st_size==data.count else {throw changed}
        meta=s;bytes=data
    }
    func verify(_ path:URL) throws {
        guard let second=try? Input(path),meta.st_dev==second.meta.st_dev,meta.st_ino==second.meta.st_ino,
              meta.st_mtimespec.tv_sec==second.meta.st_mtimespec.tv_sec,meta.st_mtimespec.tv_nsec==second.meta.st_mtimespec.tv_nsec,
              meta.st_ctimespec.tv_sec==second.meta.st_ctimespec.tv_sec,meta.st_ctimespec.tv_nsec==second.meta.st_ctimespec.tv_nsec,
              second.bytes==bytes else {throw changed}
    }
}
func canonical(_ text:String) throws -> Data {
    let object=try JSONSerialization.jsonObject(with:Data(text.utf8))
    return try JSONSerialization.data(withJSONObject:object,options:[.sortedKeys,.withoutEscapingSlashes])
}
func writeNew(_ bytes:Data,_ url:URL) throws {
    let fd=Darwin.open(url.path,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,mode_t(0o600))
    guard fd>=0 else {throw exists}
    defer { Darwin.close(fd) }
    let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
    try handle.write(contentsOf:bytes)
    try handle.synchronize()
}
func moveNew(_ from:URL,_ to:URL) throws {
    guard renamex_np(from.path,to.path,UInt32(RENAME_EXCL))==0 else {throw exists}
}
func verifyCopies(_ store:SQLiteStore, _ expected:Data, _ seed:URL, _ original:String) throws {
    try checkDir(store.archives)
    let seedData=try Input(seed,privateFile:true).bytes
    let saved=try SQLiteStore.unpack(seedData)
    try check(Data(saved.utf8)==Data(original.utf8),mismatch)
    let files=try fm.contentsOfDirectory(at:store.archives,includingPropertiesForKeys:nil)
    for prefix in ["daily-","monthly-","yearly-"] {
        let matches=files.filter {$0.lastPathComponent.hasPrefix(prefix) && $0.pathExtension=="gorizont"}
        guard let url=matches.max(by:{$0.lastPathComponent<$1.lastPathComponent}) else {throw mismatch}
        let data=try Input(url,privateFile:true).bytes
        try check(try canonical(SQLiteStore.unpack(data))==expected,mismatch)
    }
}
func verifyDatabase(_ store:SQLiteStore,_ expected:Data) throws {
    guard let saved=try store.load(), store.backupWarning==nil else {throw mismatch}
    try check(try canonical(saved)==expected,mismatch)
}
func migrate(_ source:URL, _ target:URL) throws {
    // The old PlanFile writer takes the same lock. Byte, inode and timestamp
    // comparisons also guard against writers which don't honor advisory locks.
    let oldLock=try lock(source.deletingLastPathComponent())
    defer {Darwin.close(oldLock)}
    let original=try Input(source)
    let text=try SQLiteStore.unpack(original.bytes)
    let expected=try canonical(text)
    if try info(target)==nil {
        try fm.createDirectory(at:target,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    }
    try checkDir(target)
    let newLock=try lock(target)
    defer {Darwin.close(newLock)}
    let dest=SQLiteStore(directory:target)
    let seed=target.appendingPathComponent(seedName)
    for ext in ["-wal","-shm","-journal"] {
        try check(try info(URL(fileURLWithPath:dest.url.path+ext))==nil,exists)
    }
    // Never open an existing target DB for writing. Verify a private, isolated
    // copy instead, because loading through SQLiteStore can refresh archives.
    let temp=target.appendingPathComponent(".staging-"+UUID().uuidString,isDirectory:true)
    try fm.createDirectory(at:temp,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
    defer {try? fm.removeItem(at:temp)}
    let stage=SQLiteStore(directory:temp)
    let stagedSeed=temp.appendingPathComponent(seedName)
    if try info(dest.url) != nil {
        let current=try Input(dest.url,privateFile:true)
        try writeNew(current.bytes,stage.url)
        try verifyDatabase(stage,expected)
        try verifyCopies(dest,expected,seed,text)
        try current.verify(dest.url)
        try original.verify(source)
        print("Проверено повторно. База и четыре копии совпадают с источником. Существующие файлы не менялись.")
        return
    }
    try check(try info(seed)==nil,exists)
    try check(try info(dest.archives)==nil,exists)
    try original.verify(source)
    try check(try stage.load()==nil,exists)
    try writeNew(SQLiteStore.pack(text),stagedSeed)
    try stage.save(text)
    try verifyDatabase(SQLiteStore(directory:temp),expected)
    try verifyCopies(stage,expected,stagedSeed,text)
    let verified=try Input(stage.url,privateFile:true)
    try original.verify(source)
    // Publish only verified files, main database last. Never replace a file.
    try moveNew(stagedSeed,seed)
    try moveNew(stage.archives,dest.archives)
    try moveNew(stage.url,dest.url)
    _=fsync(newLock)
    try check(try Input(dest.url,privateFile:true).bytes==verified.bytes,mismatch)
    try verifyCopies(dest,expected,seed,text)
    try original.verify(source)
    print("Перенос проверен. Все поля совпадают после чтения SQLite и трёх автоархивов. Исходная копия сохранена отдельно.")
}
_ = umask(0o077)
guard CommandLine.arguments.count==3 else {
    fputs("Укажите файл данных и каталог назначения.\n",stderr)
    exit(64)
}
do {
    try migrate(URL(fileURLWithPath:CommandLine.arguments[1]).standardizedFileURL, URL(fileURLWithPath:CommandLine.arguments[2],isDirectory:true).standardizedFileURL)
} catch let e as Failure {
    fputs("Ошибка. \(e.message)\n",stderr)
    exit(1)
} catch {
    fputs("Не удалось выполнить перенос. Проверьте формат данных, доступ и свободное место.\n",stderr)
    exit(1)
}
