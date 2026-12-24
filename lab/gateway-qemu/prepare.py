"""Read official ISO9660 installer files; add an unattended preseed archive."""
import hashlib
from pathlib import Path
import struct
import gzip
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ISO = HERE / 'debian-13.8.0-amd64-netinst.iso'
EXPECTED = '3770c7a54890f7574a68a8b402e553806a81d6bccfb379554caad3a9a857931e'


def sha(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def child(image, record, name):
    extent, size = struct.unpack_from('<I', record, 2)[0], struct.unpack_from('<I', record, 10)[0]
    image.seek(extent * 2048)
    data = image.read(size)
    offset = 0
    while offset < len(data):
        length = data[offset]
        if not length:
            offset = (offset // 2048 + 1) * 2048
            continue
        row = data[offset:offset + length]
        identifier = row[33:33 + row[32]].decode('ascii', 'replace').split(';')[0].rstrip('.')
        if identifier.lower() == name.lower():
            return row
        offset += length
    raise ValueError(f'ISO file missing: {name}')


def extract(image, name):
    image.seek(16 * 2048)
    pvd = image.read(2048)
    assert pvd[1:6] == b'CD001' and pvd[0] == 1
    record = pvd[156:190]
    for part in name.split('/'):
        record = child(image, record, part)
    extent, size = struct.unpack_from('<I', record, 2)[0], struct.unpack_from('<I', record, 10)[0]
    image.seek(extent * 2048)
    return image.read(size)


def cpio(files):
    archive = bytearray()
    for i, (name, data) in enumerate([*files.items(), ('TRAILER!!!', b'')], 1):
        key = name.encode() + b'\0'
        fields = [i, 0o100644, 0, 0, 1, 0, len(data), 0, 0, 0, 0, len(key), 0]
        archive.extend(b'070701' + ''.join(f'{v:08x}' for v in fields).encode() + key)
        archive.extend(b'\0' * (-len(archive) % 4))
        archive.extend(data)
        archive.extend(b'\0' * (-len(archive) % 4))
    return bytes(archive)


def main():
    assert sha(ISO) == EXPECTED, 'Installer checksum mismatch'
    with ISO.open('rb') as image:
        kernel = extract(image, 'install.amd/vmlinuz')
        initrd = extract(image, 'install.amd/initrd.gz')
    files = {'preseed.cfg': (HERE / 'preseed.cfg').read_bytes(),
             'hn-gateway.py': (ROOT / 'product/gateway/gateway.py').read_bytes(),
             'hn-gateway.service': (HERE / 'hn-gateway.service').read_bytes(),
             'hn-policy.json': subprocess.check_output(['node','-e',"console.log(JSON.stringify(require('./product/gateway/core-bridge.cjs').policyPlan()))"],cwd=ROOT)}
    for name, data in [('vmlinuz', kernel), ('initrd-auto.gz', initrd + gzip.compress(cpio(files), mtime=0))]:
        with (HERE / name).open('xb') as f:
            f.write(data)
        print(name, len(data), sha(HERE / name))


if __name__ == '__main__':
    main()
