import Foundation
import Darwin
import SQLite3

let fm=FileManager.default
let root=URL(fileURLWithPath:fm.currentDirectoryPath)
precondition(root.lastPathComponent=="sql-tests")
let base=root.appendingPathComponent("Временная \(UUID().uuidString)")
try fm.createDirectory(at:base,withIntermediateDirectories:false)
defer {try? fm.removeItem(at:base)}
let folder=base.appendingPathComponent("Приложение")
func examples(_ note:String, _ year:Int=2026,_ layout:String="grid", _ theme:String="dark")->String {
    let extra=year != 2026 ? ",\"2027\":{\"focus\":[\"\",\"\",\"\",\"\",\"\"],\"review\":[\"\",\"\",\"\",\"\",\"\"],\"tasks\":[],\"logs\":[],\"goals\":[]}" : ""
    return """
    {"version":1,"year":\(year),"layout":"\(layout)","theme":"\(theme)",
      "areas":[{"id":"test","name":"Работа","icon":"House","color":"#CCCCCC"}],"years":{"2026":{
      "focus":["","","","","\(note)"],"review":["","","","",""],"logs":[],"tasks":[],
      "goals":[{"id":"goal","title":"Моя цель","area":"test","actual":[0.000023,0,20,0],"plan":[100,23,50,5],"unit":"км","notes":"","demo":false}],
      "unknown":{"date":1798712345123,"complex":[1,true,false,"Знание","«Привет» ✨",0.000061,3.14159265358979,442340403948,1.01512400389873]},
      "habits":[{"id":"t","schedule":[1,2,3,4],"label":"Книги"}],"strategy":["Фокус","Восток"]}\(extra)}}
    """
}
var count=0
func check(_ value:Bool,_ what:String) {
    count+=1
    if !value {print("FAILED:",what);exit(99)}
}
func match(_ one:String,_ two:String) throws -> Bool {
    let a=try JSONSerialization.jsonObject(with:Data(one.utf8)) as! NSDictionary
    let b=try JSONSerialization.jsonObject(with:Data(two.utf8)) as! NSDictionary
    if !a.isEqual(b){print("Different:",one,two);return false}
    return true
}
func rejection(_ name:String,_ block:()throws->Void) {
    do { try block();check(false,name+" not rejected") }
    catch {
        check(true,name)
        if error.localizedDescription.range(of:"[А-Яа-я]",options:.regularExpression)==nil {print("Nonlocal error",name,error)}
    }
}
func list(_ store:SQLiteStore,_ kind:String="") throws -> [[String:Any]] {
    let all=try JSONSerialization.jsonObject(with:Data(store.snapshots().utf8)) as! [[String:Any]]
    if kind.isEmpty {return all}
    return all.filter {$0["kind"] as! String == kind}
}
func rawSQL(_ url:URL,_ sql:String) {
    var p:OpaquePointer?=nil
    precondition(sqlite3_open(url.path,&p)==SQLITE_OK)
    defer {sqlite3_close(p)}
    precondition(sqlite3_exec(p,sql,nil,nil,nil)==SQLITE_OK)
}
func protection(_ url:URL) throws -> Int { try fm.attributesOfItem(atPath:url.path)[.posixPermissions] as! Int }
func sqlTests() throws {
    let calendar=Calendar(identifier:.gregorian)
    var now=calendar.date(from:DateComponents(year:2025,month:12,day:19,hour:15))!
    func store(_ d:URL = folder)->SQLiteStore { SQLiteStore(directory:d,now:{now}) }
    let a=store(),b=store()
    let x=examples("Лес 🌲"),y=examples("Море 🌞",2027,"list","auto"),z=examples("Океан")
    let bytes=try SQLiteStore.pack(x)
    try check(SQLiteStore.unpack(bytes)==x,"unpack")
    try check(SQLiteStore.unpack(Data(x.utf8))==x,"legacy")
    try check(SQLiteStore.unpack(Data("\u{FEFF}".utf8)+Data(x.utf8))==x,"legacy BOM")
    for bad in [bytes.dropLast(10),Data(),Data("{}".utf8),bytes+Data([4]),Data("GORIZONT/1\n".utf8)+Data([255,255,255,255,0,0])] {
        rejection("invalid archive") {_ = try SQLiteStore.unpack(bad)}
    }
    try check(a.load()==nil,"clean DB")
    try check(b.load()==nil,"other clean DB")
    try a.save(x)
    check(a.backupWarning==nil,"initial warning")
    try check(protection(a.url)==0o600,"db perms")
    try check(protection(folder)==0o700,"directory perms")
    try check(list(a).count==3,"initial archives")
    for f in try fm.contentsOfDirectory(at:a.archives,includingPropertiesForKeys:nil){
        try check(protection(f)==0o600,"archive permissions")
        try check(match(SQLiteStore.unpack(Data(contentsOf:f)),x),"archive automatic")
    }
    rejection("stale 1") {try b.save(y)}
    try check(match(b.load()!,x),"read state")
    rejection("empty history"){ _=try a.previous() }
    let changedView=examples("Лес 🌲",2027,"list","auto")
    try a.save(changedView)
    try check(list(a,"history").count==0,"no history on preference/year")
    try a.save(changedView)
    try check(list(a,"history").count==0,"no history on unchanged")
    now.addTimeInterval(60)
    try a.save(y)
    try check(list(a,"history").count==1,"history inserted")
    try check(match(a.previous(),changedView),"restore state")
    try check(match(a.snapshot("daily-2025-12-19"),y),"daily update")
    try check(match(a.snapshot("history-1"),changedView),"old style")
    now.addTimeInterval(60)
    try a.save(z)
    try check(match(a.previous(),y),"second restore")
    try check(list(a,"history").count==2,"history count")
    rejection("stale 2") {try b.save(x)}
    try check(match(b.load()!,z),"load new state")
    for id in ["../","../Горизонт.sqlite","daily-2025-12-19/../../x","history---","history-0","history-1200"] {
        rejection("id \(id)") {_=try a.snapshot(id)}
    }
    rejection("save invalid") { try a.save("not valid json") }
    try check(match(store().load()!,z),"unchanged after invalid")
    let before=try list(a,"history").count
    rawSQL(a.url,"CREATE TRIGGER reject_update BEFORE INSERT ON workspace BEGIN SELECT raise(ABORT,'aborted'); END;")
    rejection("transaction failure"){try a.save(x)}
    rawSQL(a.url,"DROP TRIGGER reject_update;")
    try check(list(a,"history").count==before,"history rollback")
    try check(match(store().load()!,z),"state rollback")
    let start=now
    for _ in 1...41 {
        now=calendar.date(byAdding:.day,value:1,to:now)!
        try a.maintain()
    }
    try check(list(a,"daily").count==30,"rolling days")
    try check(list(a,"monthly").count==2,"months")
    try check(list(a,"yearly").count==2,"cross year")
    for m in 1...15 {
        now=calendar.date(byAdding:.month,value:m+1,to:start)!
        try a.maintain()
    }
    try check(list(a,"daily").count==1,"month prorate")
    try check(list(a,"monthly").count==12,"rolling month")
    try check(list(a,"yearly").count==3,"multi year retained")
    try check(match(a.snapshot("yearly-2025"),z),"retained yearly data")
    try check(list(a,"history").count==before,"no history on maintenance")
    rawSQL(a.url,"UPDATE annual_plans SET document=replace(document,'Океан','Ветер');")
    let c=store()
    rejection("integrity") {_=try c.load()}
    rejection("cannot commit on damaged DB"){try c.save(x)}
    rejection("stale damaged"){try a.save(x)}
    try check(match(c.snapshot("yearly-2025"),z),"escape corruption")
    try c.recover(z)
    try check(match(store().load()!,z),"recovered state")
    try check(fm.contentsOfDirectory(atPath:folder.path).contains(where:{$0.hasPrefix("Старая база")}),"preserve old file")
    rejection("no recover after repair"){try c.recover(z)}
    try Data("bad db".utf8).write(to:a.url)
    let d=store()
    rejection("broken SQLite"){_=try d.load()}
    try check(list(d).count>1,"enumerate when corrupt")
    try check(match(d.snapshot("yearly-2025"),z),"recovery accessible")
    try d.recover(x)
    try check(match(store().load()!,x),"recover failed DB")
    try fm.removeItem(at:d.url)
    rejection("don't recreate after delete"){try d.save(z)}
    let e=store()
    rejection("warn when files exist"){_=try e.load()}
    try e.recover(z)
    try check(match(store().load()!,z),"recover deleted")
    let f=store(base.appendingPathComponent("Отдельно"))
    _=try f.load();try f.save(x)
    try fm.removeItem(at:f.archives)
    try Data("чужой файл".utf8).write(to:f.archives)
    try f.save(y)
    check(f.backupWarning != nil,"backup warning")
    try check(match(store(f.url.deletingLastPathComponent()).load()!,y),"save despite archive failure")
    try check(String(contentsOf:f.archives, encoding:.utf8)=="чужой файл","no damage to invalid folder")
    try fm.removeItem(at:f.archives)
    try f.maintain()
    check(f.backupWarning==nil,"repaired archive warning")
    let g=store(base.appendingPathComponent("Ссылки"))
    _=try g.load()
    try fm.createSymbolicLink(at:g.url,withDestinationURL:f.url)
    rejection("symlink load"){_=try g.load()}
    rejection("symlink overwrite"){try g.save(z)}
    try check(match(store(f.url.deletingLastPathComponent()).load()!,y),"symlink target preserved")
    print("ALL TESTS PASSED:",count)
}
do { try sqlTests() }catch {print("Caught",error);exit(1)}
