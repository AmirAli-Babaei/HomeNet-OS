'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {args,parseSum,ok,guest}=require('./lab.cjs'),{seed}=require('./media.cjs');
const n='1234a',log=['START','ISOLATION','COUNTER_OK','NETNS_OK','ISOLATION_AFTER','PROBE_OK','EXIT 0'].map(x=>'HN '+n+' '+x).join('\r\n');
test('checksum and filename',()=>{
 a.equal(parseSum('a'.repeat(64)+' *live.iso\n','live.iso'),'a'.repeat(64));
 a.throws(()=>parseSum('a'.repeat(64)+' *other.iso','live.iso'));
 a.throws(()=>parseSum('<html>Error','live.iso'));
});
test('network absent, no shared directory, two read-only drives',()=>{
 const p=args('C:\\A,B C\\x.iso','TEST',n);
 a.equal(p[p.indexOf('-nic')+1],'none');
 a.equal(p.filter(x=>x.endsWith('readonly=on')).length,2);
 a.ok(p.includes('-no-user-config')&&p.includes('-nodefaults'));
 a.ok(p.join(' ').includes('A,,B C'));
 a.ok(!p.some(x=>/^-netdev|^-virtfs|^-fsdev|^-device|^-chardev/.test(x)));
});
test('autostart medium',()=>{
 const text=guest(n);a.ok(!text.includes('__NONCE__'));a.ok(!text.includes('TASK_BEGIN'));
 const b=seed(text), r=65*512;
 a.equal(b.toString('ascii',r,r+11),'AUTORUN    ');
 a.equal(b.readUInt16LE(r+26),2);a.equal(b.readUInt16LE(510),0xaa55);
 a.equal(b.toString('utf8',97*512,97*512+b.readUInt32LE(r+28)),text);
 a.equal(b.readUInt16LE(512+2*(Math.ceil(Buffer.byteLength(text)/1024)+1)),65535);
 a.throws(()=>seed('a'.repeat(1048577)));
});
test('exit code, no stale log and no incomplete success',()=>{
 a.ok(ok(0,log,n,false));a.ok(!ok(0,log,n,true));a.ok(!ok(1,log,n,false));
 a.ok(!ok(0,log,n+'bad',false));a.ok(!ok(0,'',n,false));
 for(const s of log.split('\r\n'))a.ok(!ok(0,log.replace(s,''),n,false));
});
test('task separation',()=>{
 const s=guest(n,'#!/bin/bash\necho hello\n');
 a.ok(s.includes('TASK_BEGIN')&&s.indexOf('TASK_BEGIN')>s.indexOf('PROBE_OK'));
 a.ok(!s.includes('echo hello'));
 a.ok(ok(0,log.replace('HN '+n+' EXIT','HN '+n+' TASK_BEGIN\nHN '+n+' TASK_END\nHN '+n+' EXIT'),n,true));
});
const {shutdown}=require('./lab.cjs');
test('matching nft names and unchanged hook, precheck before commit and readback',()=>{
 const s=guest(n);
 a.doesNotMatch(s,/\bfwd\b/);
 a.match(s,/add chain inet hncheck hn_forward \{ type filter hook forward priority 0; policy drop; \}/);
 a.match(s,/add rule inet hncheck hn_forward iifname "labA" counter drop/);
 const steps=['nft --check --file','nft --file','nft list chain inet hncheck hn_forward','COUNTER_OK','ip netns add','ip -n hnprobe','NETNS_OK','ISOLATION_AFTER','PROBE_OK'];
 let i=-1;
 for(const step of steps){const j=s.indexOf(step);a.ok(j>i,step);i=j}
});
test('clean shutdown, ANSI unmount failure and missing power-off are distinct',()=>{
 const power='[ 176.19] reboot: Power down\r\n';
 const failed='[\x1b[31mFAILED\x1b[0m] Failed unmounting \x1b[0;1;39m/run/archiso/bootmnt\x1b[0m.\r\r\n';
 a.deepEqual(shutdown(failed+power),{powerDown:true,bootmntFailure:true,unitFailures:1});
 a.deepEqual(shutdown(power),{powerDown:true,bootmntFailure:false,unitFailures:0});
 a.equal(shutdown(failed).powerDown,false);
 a.equal(shutdown('').powerDown,false);
});
test('QEMU exit zero never rescues guest failure, duplicate or reordered markers',()=>{
 const failure=['START','ISOLATION','EXIT 1'].map(m=>'HN '+n+' '+m).join('\n');
 a.ok(!ok(0,failure,n,false)); a.ok(!ok(0,log+'\nHN '+n+' EXIT 0',n,false));
 a.ok(!ok(0,log.replace('COUNTER_OK','TEMP').replace('NETNS_OK','COUNTER_OK').replace('TEMP','NETNS_OK'),n,false));
});
test('read-only media, copytoram, HTB adjustment and no installer',()=>{
 const p=args('live.iso','RESCUE1303',n);
 a.match(p.at(-1),/\bcopytoram\b/);a.equal(p[p.indexOf('-m')+1],'4096');
 a.match(guest(n),/htb default 10 r2q 100/);
 a.doesNotMatch(require('node:fs').readFileSync(__dirname+'/lab.cjs','utf8'),/\bfetch\(/);
});
