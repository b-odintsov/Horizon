import os, pathlib, tempfile, subprocess, json, sqlite3, fcntl
here=pathlib.Path(__file__).resolve().parent
assert here.name=='test' and here.parent.name=='migrate'
build=here.parents[1]/'build'
with tempfile.TemporaryDirectory(dir=build) as path:
    base=pathlib.Path(path)
    src=base/'Документы'/'Горизонт'/'Данные.json'
    src.parent.mkdir(parents=True)
    dest=base/'Application Support'/'Горизонт'
    def year():
        return dict(goals=[dict(id='g',area='a',notes='',title='TEST-PRIVATE',actual=[0,1.005,0,2],plan=[1,2,3,4],unit='шт.',demo=True)],focus=['','','','','Тест'],review=['']*5,logs=[],tasks=[],extra=[{},None,'тест',1.001,True,False,1798899999999])
    model=dict(version=1,areas=[dict(id='a',name='Тест',color='#cccccc',icon='Home')],year=2026,layout='grid',theme='dark',years={'2026':year(),'2027':year()})
    src.write_text(json.dumps(model,ensure_ascii=False,indent=2))
    def run(*args,code=0):
        proc=subprocess.run([build/'transfer',*args],capture_output=True,text=True)
        print(proc.returncode,(proc.stdout+proc.stderr).strip())
        assert 'TEST-PRIVATE' not in proc.stdout+proc.stderr
        assert proc.returncode==code
    run(src,code=64)
    run(src,dest)
    ordered=lambda: {p:(p.read_bytes(),p.stat().st_mtime_ns,p.stat().st_ino) for p in dest.rglob('*') if p.is_file()}
    archive=dest/'Исходный план.gorizont'
    db=dest/'Горизонт.sqlite'
    assert db.is_file() and archive.is_file()
    assert len(list((dest/'Архивы').glob('*.gorizont')))==3
    for p in [dest,*list(dest.rglob('*'))]:
        assert (p.stat().st_mode & 0o777)==(0o700 if p.is_dir() else 0o600)
    with sqlite3.connect(f'file:{db}?mode=ro',uri=True) as conn:
        assert conn.execute('pragma integrity_check').fetchall()==[('ok',)]
        content=json.loads(conn.execute('select preferences from workspace').fetchone()[0])
        content['years']={str(y):json.loads(data) for y,data in conn.execute('select year,document from annual_plans')}
        assert content==model
        assert conn.execute('select count(*) from history').fetchone()==(0,)
    old=ordered()
    run(src,dest)
    assert ordered()==old
    locked=os.open(src.parent,os.O_RDONLY)
    fcntl.flock(locked,fcntl.LOCK_EX|fcntl.LOCK_NB)
    run(src,dest,code=1)
    os.close(locked)
    model['years']['2026']['goals'][0]['title']='Новый проект'
    src.write_text(json.dumps(model))
    run(src,dest,code=1)
    assert ordered()==old
    dst2=base/'other';dst2.mkdir(mode=0o700)
    seed=dst2/('Исходный план.gorizont')
    seed.write_bytes(b'old')
    run(src,dst2,code=1)
    assert seed.read_bytes()==b'old'
    src.write_text('{}')
    run(src,dest,code=1)
    assert ordered()==old
    print('Migration roundtrip, permissions, CLI guard, locked directory and conflict checks passed')
