'use strict';
const net=require('node:net');
const fs=require('node:fs');
const path=require('node:path');
if(!fs.existsSync(path.join(__dirname,'gateway.running')))throw Error('No recorded gateway run');
const socket=net.createConnection({host:'127.0.0.1',port:45861});let pending='',step=0;
socket.setTimeout(5000,()=>socket.destroy(Error('QMP timeout')));
const send=(execute,id)=>socket.write(JSON.stringify({execute,id})+'\n');
socket.on('data',data=>{pending+=data;let i;while((i=pending.indexOf('\n'))!==-1){const line=pending.slice(0,i);pending=pending.slice(i+1);let msg;try{msg=JSON.parse(line)}catch{continue;}
  if(msg.QMP&&step===0){step=1;send('qmp_capabilities','caps');}
  else if(msg.id==='caps'&&msg.return&&step===1){step=2;send('query-name','name');}
  else if(msg.id==='name'&&step===2){if(msg.return?.name!=='homenet-gateway-6a'){socket.destroy(Error('Unexpected VM identity'));return;}step=3;send('system_powerdown','stop');}
  else if(msg.id==='stop'&&step===3){if(msg.error)socket.destroy(Error('Powerdown rejected'));else{console.log('Guest ACPI powerdown requested');socket.end();}}
}});socket.on('error',e=>{console.error(e.message);process.exitCode=1;});
