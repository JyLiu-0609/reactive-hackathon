// Read-only acceptance observation. Never signs, broadcasts or triggers a renewal.
import {readFile,writeFile} from 'node:fs/promises';
import {Contract,JsonRpcProvider,formatUnits,formatEther} from 'ethers';
import c from '../config/networks.json' with {type:'json'};
const progress=JSON.parse(await readFile('evidence/wallet-progress.json'));
const a=JSON.parse(await readFile('public/artifacts.json'));
const sepolia=new JsonRpcProvider('http://127.0.0.1:4173/rpc/sepolia',11155111,{staticNetwork:true,batchMaxCount:1});
const lasna=new JsonRpcProvider('http://127.0.0.1:4173/rpc/lasna',5318007,{staticNetwork:true,batchMaxCount:1});
const e=new Contract(progress.executor,a.RenewalExecutor.abi,sepolia),r=new Contract(progress.reactive,a.RenewalReactive.abi,lasna);
const token=new Contract(c.sepolia.token,JSON.parse(await readFile('abi/MockUSDC.json')),sepolia);
const payer=['function debt(address) view returns(uint256)'];
const samples=[];const started=Date.now();let last='';let baselineRenewalCount=null;
try{
 while(Date.now()-started<25*60*1000){
  try{
   const [count,spent,expiry,version,demo,requests,rversion,notBefore,budget,gas,debt,callbackDebt,block]=await Promise.all([
    e.renewalCount(),e.totalSpent(),e.currentExpiry(),e.version(),e.demoAt(),r.requestCount(),r.version(),r.notBefore(),token.balanceOf(progress.executor),lasna.getBalance(progress.reactive),new Contract(c.lasna.system,payer,lasna).debt(progress.reactive),new Contract(c.sepolia.callbackProxy,payer,sepolia).debt(progress.executor),sepolia.getBlock('latest')]);
   const entry={at:new Date().toISOString(),sepoliaBlock:block.number,sepoliaTimestamp:block.timestamp,renewalCount:String(count),spentMockUSDC:formatUnits(spent,6),expiry:String(expiry),executorVersion:String(version),demoAt:String(demo),requests:String(requests),reactiveVersion:String(rversion),reactiveNotBefore:String(notBefore),budgetMockUSDC:formatUnits(budget,6),lasnaREACT:formatEther(gas),lasnaDebt:String(debt),callbackDebt:String(callbackDebt)};
   if(count>0n){
    if(baselineRenewalCount===null)baselineRenewalCount=count;
    if(count!==baselineRenewalCount)throw Error('Unexpected additional successful renewal during observation');
    const logs=await e.queryFilter(e.filters.Execution(),Number(progress.executorBlock),block.number);
    const success=logs.find(l=>l.args.outcome===0n);
    if(success){const b=await sepolia.getBlock(success.blockNumber);entry.successHash=success.transactionHash;entry.successBlock=success.blockNumber;entry.secondsSinceSuccess=block.timestamp-b.timestamp;}
   }
   samples.push(entry);await writeFile('evidence/live-observation.json',JSON.stringify({startedAt:new Date(started).toISOString(),status:entry.secondsSinceSuccess>=720?'follow-up-window-complete':'observing',samples},null,2)+'\n');
   const key=JSON.stringify([entry.renewalCount,entry.spentMockUSDC,entry.requests,entry.reactiveVersion,entry.lasnaDebt,entry.callbackDebt]);
   if(key!==last){console.log(JSON.stringify(entry));last=key;}
   if(entry.secondsSinceSuccess>=720){console.log('OBSERVATION_COMPLETE '+JSON.stringify(entry));break;}
  }catch(error){console.log('READ_ERROR '+error.message);}
  await new Promise(resolve=>setTimeout(resolve,20000));
 }
}finally{sepolia.destroy();lasna.destroy();}
