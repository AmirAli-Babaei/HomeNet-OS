'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict');
// Read the fixed boot files only. No filesystem mount and no paths from the ISO are used for writes.
function bootFiles(file) {
 const fd=fs.openSync(file,'r');
 try {
  function read(sector,n) {
   assert(n>0 && n<=512*1024*1024);
   const b=Buffer.alloc(n);
   assert.equal(fs.readSync(fd,b,0,n,sector*2048),n,'Short ISO read');return b;
  }
  let p;
  for(let i=16;i<48;i++){
   const h=read(i,2048);
   if(h[0]===1 && h.toString('ascii',1,6)==='CD001'){p=h;break;}
  }
  assert(p && p.readUInt16LE(128)===2048,'Expected ISO9660');
  const label=p.toString('ascii',40,72).trim();
  assert(/^[A-Za-z0-9_-]+$/.test(label),'Unexpected volume label');
  function parse(b){
   const len=b[32];
   let name=b.toString('latin1',33,33+len).replace(/;\d+$/,'').replace(/\.$/,'');
   for(let j=33+len+(len%2===0?1:0); j+4<=b.length && b[j+2]>=4; j+=b[j+2]){
    if(b.toString('ascii',j,j+2)==='NM' && b[j+4]===0) name=b.toString('utf8',j+5,j+b[j+2]);
   }
   return {name:name.toLowerCase(),dir:!!(b[25]&2),lba:b.readUInt32LE(2),n:b.readUInt32LE(10)};
  }
  function find(parent,want) {
   assert(parent.dir && parent.n<=8*1024*1024);
   const buf=read(parent.lba,parent.n),entries=[];
   for(let i=0;i<buf.length;){
    const len=buf[i];
    if(len===0){i+=2048-i%2048;continue;}
    assert(len>=34 && i+len<=buf.length);
    const e=parse(buf.subarray(i,i+len));i+=len;
    if(e.name===want) entries.push(e);
   }
   assert(entries.length===1,'Missing or ambiguous ISO member '+want);
   return entries[0];
  }
  let dir=parse(p.subarray(156,190));
  for(const name of ['sysresccd','boot','x86_64'])dir=find(dir,name);
  const bytes=name=>{const e=find(dir,name);assert(!e.dir);return read(e.lba,e.n)};
  return {label,kernel:bytes('vmlinuz'),initrd:bytes('sysresccd.img')};
 } finally {fs.closeSync(fd)}
}
// 8 MiB FAT16, no partition table, one short-name file "autorun", no host share.
function seed(script) {
 const s=Buffer.from(script), b=Buffer.alloc(16384*512);
 assert(s.length>0 && s.length<=1024*1024);
 const u16=(i,v)=>b.writeUInt16LE(v,i);
 b.set([0xeb,0x3c,0x90]);b.write('MSDOS5.0',3);u16(11,512);b[13]=2;u16(14,1);b[16]=2;
 u16(17,512);u16(19,16384);b[21]=0xf8;u16(22,32);u16(24,32);u16(26,64);
 b[36]=128;b[38]=41;b.writeUInt32LE(0x484e3442,39);b.write('HOMENET4B  FAT16   ',43);u16(510,0xaa55);
 const count=Math.ceil(s.length/1024);
 for(const offset of [512,33*512]){
  u16(offset,0xfff8);u16(offset+2,65535);
  for(let i=0;i<count;i++)u16(offset+4+i*2,i===count-1?65535:i+3);
 }
 const r=65*512;
 b.write('AUTORUN    ',r);b[r+11]=32;b[r+12]=8;u16(r+24,0x5821);u16(r+26,2);
 b.writeUInt32LE(s.length,r+28);b.set(s,97*512);
 return b;
}
module.exports={bootFiles,seed};
