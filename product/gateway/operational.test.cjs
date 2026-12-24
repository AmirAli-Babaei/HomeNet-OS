'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {authorized}=require('./operational-host.cjs');

test('local bearer authorization requires the exact session token',()=>{
  const token='synthetic-session-token';
  for(const authorization of [undefined,'Bearer wrong','Basic '+token,'Bearer '+token+' ','Bearer '+token.toUpperCase()]){
    assert.equal(authorized({headers:{authorization}},token),false);
  }
  assert.equal(authorized({headers:{authorization:'Bearer '+token}},token),true);
});
