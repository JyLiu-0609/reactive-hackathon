import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLabel,checkRule,publicProgress,sepoliaFeePolicy} from '../src/domain.mjs';
test('name is explicit normalized ASCII and never a different Unicode name',()=>{
 assert.equal(normalizeLabel(' jy26.eth '),'jy26');
 for(const name of ['JY26.eth','jy26.eth.eth','-jy26','ji\u200b26','ⓙy26','ab']) assert.throws(()=>normalizeLabel(name));
});
test('early demo uses a separate absolute time without changing expiry',()=>{
 assert.deepEqual(checkRule({beforeDays:30,durationDays:365,maxPrice:200,demoMinutes:3},1000),{before:2592000,duration:31536000,demoAt:1180});
 assert.equal(checkRule({beforeDays:30,durationDays:365,maxPrice:200,demoMinutes:''},1000).demoAt,0);
});
test('rules reject immediate repeat cycles and invalid caps',()=>{
 for(const r of [{beforeDays:365,durationDays:30,maxPrice:200,demoMinutes:''},{beforeDays:30,durationDays:365,maxPrice:0,demoMinutes:''},{beforeDays:30,durationDays:365,maxPrice:200,demoMinutes:1}])assert.throws(()=>checkRule(r,1000));
});
test('public progress excludes unrevealed registration salts and unknown fields',()=>{
 const p=publicProgress({label:'jy26',commitment:{secret:'NEVER_EXPORT'},privateKey:'NEVER_EXPORT',records:[{kind:'Test',chain:'sepolia',hash:'0xabc',secret:'NEVER_EXPORT'}]});
 assert.equal(JSON.stringify(p).includes('NEVER_EXPORT'),false);assert.equal(p.status,'unverified-wallet-progress');assert.equal(p.records[0].hash,'0xabc');
});
test('Sepolia deployment fees follow the actual base fee without a wallet tip default',()=>{
 const quiet=sepoliaFeePolicy(25638n,2n);
 assert.equal(quiet.maxPriorityFeePerGas,1000000n);
 assert.equal(quiet.maxFeePerGas,1051276n);
 assert.equal(sepoliaFeePolicy(1000000000n,2000000000n).maxFeePerGas,4000000000n);
 assert.throws(()=>sepoliaFeePolicy(-1n,2n));
});
