'use strict';
// Lock ownership is explicit. An old or unrecognized lock is never removed automatically.
const fs=require('node:fs'),crypto=require('node:crypto');

function acquire(filename){
  let fd;
  try{fd=fs.openSync(filename,'wx');}
  catch(e){
    if(e.code!=='EEXIST')throw e;
    let detail='unrecognized';
    try{
      const owner=JSON.parse(fs.readFileSync(filename,'utf8'));
      if(Number.isInteger(owner.pid)&&owner.pid>0){
        try{process.kill(owner.pid,0);detail=`pid ${owner.pid} exists`;}
        catch(error){detail=error.code==='ESRCH'?`pid ${owner.pid} absent; inspect stale lock`:`pid ${owner.pid} status unavailable`;}
      }
    }catch{}
    throw Error('SHARED_VM_LOCK_HELD: '+detail);
  }
  const token=crypto.randomUUID();
  try{fs.writeFileSync(fd,JSON.stringify({owner:'HN-N1',pid:process.pid,token,started:new Date().toISOString()}));}
  catch(e){fs.closeSync(fd);fs.unlinkSync(filename);throw e;}
  return ()=>{
    fs.closeSync(fd);
    try{if(JSON.parse(fs.readFileSync(filename,'utf8')).token===token)fs.unlinkSync(filename);}
    catch(e){if(e.code!=='ENOENT')throw e;}
  };
}
module.exports={acquire};
