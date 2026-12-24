'use strict';
const fs = require('node:fs');
const {fromOpenWrt}=require('./snapshot.js');
if(process.argv.length!==5){
  console.error('Usage: node openwrt.cjs BOARD.json INTERFACES.json CAPTURE_TIME_UTC');
  process.exitCode=2;
} else {
  try {
    function read(file){
      const stat=fs.lstatSync(file);
      if(!stat.isFile() || stat.size>512*1024)throw new Error('Expected a local JSON file up to 512 KiB');
      return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    }
    const data=fromOpenWrt(read(process.argv[2]),read(process.argv[3]),process.argv[4]);
    console.log(JSON.stringify(data,null,2));
  }catch(e){ console.error(e.message);process.exitCode=1; }
}
