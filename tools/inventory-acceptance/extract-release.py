import sys,tarfile,os
from pathlib import Path
root=Path('work/realtime-release').resolve();seen=set();links=[]
if root.exists()and any(root.iterdir()):raise Exception('Refusing nonempty release extraction directory')
with tarfile.open(fileobj=sys.stdin.buffer,mode='r|')as t:
 for m in t:
  name=m.name.removeprefix('./')
  if not name.startswith('app/')or '..'in Path(name).parts:continue
  target=root/name
  # Only app release; no OS paths, no symlink traversal during extraction.
  if m.isdir():target.mkdir(parents=True,exist_ok=True)
  elif m.isfile():
   target.parent.mkdir(parents=True,exist_ok=True)
   with target.open('wb')as out:
    source=t.extractfile(m)
    while True:
     data=source.read(1024*1024)
     if not data:break
     out.write(data)
   target.chmod(m.mode&0o777);seen.add(target)
  elif m.issym()or m.islnk():links.append((target,m))
for target,m in links:
 if target.exists():continue
 destination=(target.parent/m.linkname if m.issym()else root/m.linkname).resolve()
 if not destination.is_relative_to(root):raise Exception('Release link escapes root')
 target.parent.mkdir(parents=True,exist_ok=True);target.symlink_to(m.linkname if m.issym()else destination)
print('Extracted app release only: '+str(len(seen))+' regular files',file=sys.stderr)
