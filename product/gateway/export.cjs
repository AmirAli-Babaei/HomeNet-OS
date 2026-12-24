'use strict';
const fs=require('node:fs');
const {parse}=require('./evidence.js');
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Usage: node product/gateway/export.cjs <guest.serial.log> <new.json>');
const text=fs.readFileSync(input,'utf8');const rows=text.split(/\r?\n/).filter(l=>l.includes('HN_RESULT '));if(rows.length!==1||!text.includes('HN_CLEANUP EMPTY'))throw Error('Missing gateway completion or cleanup');
const evidence=JSON.parse(rows[0].slice(rows[0].indexOf('HN_RESULT ')+10));parse(evidence);fs.writeFileSync(output,JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
