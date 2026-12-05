import { readFile, mkdir, writeFile } from 'node:fs/promises';
const all = {};
for (const name of ['RenewalReactive','RenewalExecutor']) {
  const a = JSON.parse(await readFile(`contracts/out/${name}.sol/${name}.json`, 'utf8'));
  if (a.bytecode.object.length < 10) throw Error(`${name}: build contracts first`);
  const metadata=typeof a.metadata==='string'?JSON.parse(a.metadata):a.metadata;
  if(metadata.settings.evmVersion!=='paris')throw Error(`${name}: rebuild default Paris artifacts after fork tests; refusing to export incompatible bytecode`);
  all[name] = { abi: a.abi, bytecode: a.bytecode.object };
}
await mkdir('public', { recursive:true });
await writeFile('public/artifacts.json', JSON.stringify(all));
console.log('Exported two real compiled deployment artifacts');

try {
 const verified=JSON.parse(await readFile('evidence/verified-live.json','utf8'));
 const inspect=JSON.parse(await readFile('evidence/live-inspection.json','utf8'));
 if(verified.status==='live-loop-verified'){
  const proof=verified.successful[0];
  const run={status:verified.status,label:verified.label,owner:verified.account,reactive:verified.reactive,executor:verified.executor,reactiveBlock:inspect.deployments.find(x=>x.chain==='lasna').blockNumber,executorBlock:inspect.deployments.find(x=>x.chain==='sepolia').blockNumber,bindBlock:inspect.reactiveEvents.find(x=>x.event==='RecipientBound').blockNumber,oldExpiry:proof.oldExpiry,newExpiry:proof.newExpiry,paid:proof.paidMockUSDC,rule:proof.originRuleTransaction,cron:proof.cronOriginTransaction,request:proof.reactiveTransaction,callback:proof.callbackTransaction,observationSeconds:verified.followUpObservation?.seconds||720,verifiedAt:verified.verifiedAt,remainingBudget:inspect.funds.budgetMockUSDC,records:[{kind:'Official ENS renewed automatically',chain:'sepolia',hash:proof.callbackTransaction,key:proof.callbackTransaction+':'+inspect.executorEvents.find(x=>x.event==='Execution'&&x.hash===proof.callbackTransaction).index,before:proof.oldExpiry,after:proof.newExpiry,paid:verified.totalSpent,outcome:0},{kind:'Reactive callback requested',chain:'lasna',hash:proof.reactiveTransaction,key:proof.reactiveTransaction+':'+inspect.reactiveEvents.find(x=>x.event==='CallbackRequested'&&x.hash===proof.reactiveTransaction).index},{kind:'Cron100 origin event',chain:'lasna',hash:proof.cronOriginTransaction},{kind:'Enable renewal rule',chain:'sepolia',hash:proof.originRuleTransaction}]};
  await writeFile('public/verified-run.json',JSON.stringify(run,null,2)+'\n');
  console.log('Exported the independently verified real testnet run');
 }
}catch(error){if(error.code!=='ENOENT')throw error;}
