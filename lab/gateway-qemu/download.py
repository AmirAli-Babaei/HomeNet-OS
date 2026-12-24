"""Resume official Debian ISO through checked HTTP ranges, with final SHA-256."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
import urllib.request
import shutil

HERE=Path(__file__).resolve().parent
NAME='debian-13.8.0-amd64-netinst.iso'
URL='https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/'+NAME
SIZE=794820608
EXPECTED='3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e'


def get_range(bounds):
    start,end=bounds;file=HERE/f'{NAME}.{start}-{end}.part'
    if file.exists():
        if file.stat().st_size==end-start+1:return file
        raise RuntimeError(f'incomplete range {file.name}')
    req=urllib.request.Request(URL,headers={'Range':f'bytes={start}-{end}'})
    with urllib.request.urlopen(req,timeout=60) as response:
        if response.status!=206 or response.headers.get('Content-Range')!=f'bytes {start}-{end}/{SIZE}':raise RuntimeError('range not honored')
        with file.open('xb') as f:shutil.copyfileobj(response,f,1024*1024)
    if file.stat().st_size!=end-start+1:raise RuntimeError('range length mismatch')
    print('range complete',start,end,flush=True);return file


def main():
    target=HERE/NAME;prefix=HERE/(NAME+'.prefix')
    if target.exists() and target.stat().st_size==SIZE:
        with target.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==EXPECTED
        print('ISO verified');return
    if target.exists():
        if prefix.exists():raise RuntimeError('ambiguous partial ISO')
        target.rename(prefix)
    start=prefix.stat().st_size if prefix.exists() else 0
    assert 0<=start<SIZE
    step=64*1024*1024
    bounds=[(i,min(i+step-1,SIZE-1)) for i in range(start,SIZE,step)]
    with ThreadPoolExecutor(max_workers=4) as pool:segments=list(pool.map(get_range,bounds))
    temp=HERE/(NAME+'.assembled')
    with temp.open('xb') as dst:
        for file in ([prefix] if prefix.exists() else [])+segments:
            with file.open('rb') as src:shutil.copyfileobj(src,dst,1024*1024)
    with temp.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
    if temp.stat().st_size!=SIZE or digest!=EXPECTED:raise RuntimeError('final ISO verification failed')
    temp.rename(target);print('ISO verified',digest)


if __name__=='__main__':main()
