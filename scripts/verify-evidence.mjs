// Read-only verification. Local/fork traces cannot satisfy these live-chain checks.
import {JsonRpcProvider,Contract,Interface,formatUnits} from 'ethers';
import {readFile,writeFile} from 'node:fs/promises';
import config from '../config/networks.json' with {type:'json'};
const input=process.argv[2];if(!input)throw Error('Usage: node scripts/verify-evidence.mjs path/to/exported-evidence.json');
const evidence=JSON.parse(await readFile(input,'utf8'));
if(!evidence.reactive||!evidence.executor)throw Error('No live deployed addresses provided');
const providers={sepolia:new JsonRpcProvider(config.sepolia.rpc,11155111,{staticNetwork:true,batchMaxCount:1}),lasna:new JsonRpcProvider(config.lasna.rpc,5318007,{staticNetwork:true,batchMaxCount:1})};
const artifacts=JSON.parse(await readFile('public/artifacts.json','utf8'));
const ens=new Interface(JSON.parse(await readFile('abi/ETHRegistrar.json','utf8')));
const erc20=new Interface(JSON.parse(await readFile('abi/MockUSDC.json','utf8')));
const executor=new Contract(evidence.executor,artifacts.RenewalExecutor.abi,providers.sepolia);
const reactive=new Contract(evidence.reactive,artifacts.RenewalReactive.abi,providers.lasna);
const reactABI=artifacts.RenewalReactive.abi.find(x=>x.name==='react');
const triggerInterface=new Interface([{type:'function',name:'trigger',inputs:[{name:'recipient',type:'address'},...reactABI.inputs],outputs:[],stateMutability:'nonpayable'}]);
const equal=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
function requireValue(v,message){if(!v)throw Error(message);}
async function retry(f){let error;for(let i=0;i<4;i++){try{return await f();}catch(e){error=e;}}throw error;}
function events(receipt,address,iface,name){return receipt.logs.filter(l=>equal(l.address,address)).map(l=>{try{return iface.parseLog(l);}catch{return null;}}).filter(l=>l&&l.name===name);}
try{
 requireValue((await providers.sepolia.getNetwork()).chainId===11155111n,'Wrong ENS chain');
 requireValue((await providers.lasna.getNetwork()).chainId===5318007n,'Wrong Reactive chain');
 requireValue(await providers.sepolia.getCode(evidence.executor)!=='0x','Executor code missing');
 requireValue(await providers.lasna.getCode(evidence.reactive)!=='0x','Reactive code missing');
 requireValue(equal(await executor._CALLBACK_SENDER(),evidence.reactive),'Unauthorized Reactive address');
 requireValue(equal(await executor._SERVICE_PROVIDER(),config.sepolia.callbackProxy),'Wrong callback proxy');
 requireValue(equal(await reactive.executor(),evidence.executor),'Recipient not bound');
 requireValue(equal(await executor.owner(),evidence.account),'Wrong executor owner');
 requireValue(await executor.label()===evidence.label,'Wrong fixed label');
 const hashes={sepolia:new Set(),lasna:new Set()};for(const r of evidence.records||[])if(hashes[r.chain])hashes[r.chain].add(r.hash);
 const receipts={sepolia:[],lasna:[]};for(const chain of ['sepolia','lasna'])for(const hash of hashes[chain]){const receipt=await retry(()=>providers[chain].getTransactionReceipt(hash));requireValue(receipt,`Missing receipt: ${hash}`);if(receipt.status===1)receipts[chain].push(receipt);}
 const successful=[];
 for(const receipt of receipts.sepolia){
  for(const execution of events(receipt,evidence.executor,executor.interface,'Execution')){
   if(execution.args.outcome!==0n)continue;
   const renewal=events(receipt,config.sepolia.registrar,ens,'NameRenewed').find(e=>e.args.label===evidence.label);
   requireValue(renewal,'Callback did not emit official ENS NameRenewed');
   requireValue(equal(renewal.args.paymentToken,config.sepolia.token),'Wrong ENS payment token');
   requireValue(renewal.args.newExpiry===execution.args.newExpiry,'ENS expiry differs from executor result');
   requireValue(execution.args.newExpiry-execution.args.oldExpiry===renewal.args.duration,'Wrong actual extension');
   requireValue(renewal.args.amount===execution.args.paid,'Payment amount differs');
   const transfers=events(receipt,config.sepolia.token,erc20,'Transfer').filter(e=>equal(e.args.from,evidence.executor));
   requireValue(transfers.reduce((n,e)=>n+e.args[2],0n)===execution.args.paid,'Token transfer does not match spending');
   const request=receipts.lasna.flatMap(r=>events(r,evidence.reactive,reactive.interface,'CallbackRequested').map(e=>({receipt:r,event:e}))).find(({event})=>event.args.version===execution.args.version);
   requireValue(request,'No matching live Reactive callback request');
   const origin=receipts.sepolia.find(r=>events(r,evidence.executor,executor.interface,'RuleUpdated').some(e=>e.args.version===execution.args.version&&e.args.active));
   requireValue(origin,'No matching live Sepolia rule event');
   const tx=await retry(()=>providers.sepolia.getTransaction(receipt.hash));
   requireValue(equal(tx.to,config.sepolia.callbackProxy),'Callback transaction was not delivered through official proxy');
   const reactiveTx=await retry(()=>providers.lasna.getTransaction(request.receipt.hash));
   requireValue(equal(reactiveTx.to,config.lasna.system),'Reactive transaction does not target new SYSTEM');
   const trigger=triggerInterface.parseTransaction({data:reactiveTx.data});
   requireValue(trigger&&equal(trigger.args[0],evidence.reactive),'SYSTEM trigger recipient mismatch');
   const originLog=trigger.args[1];
   requireValue(originLog.chainId===5318007n&&equal(originLog.contractAddress,'0x0000000000000000000000000000000000fffFfF'),'Trigger does not originate from Lasna Cron');
   const cronTopic='0x'+originLog.topic0.toString(16).padStart(64,'0');
   requireValue(['0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70','0xd214e1d84db704ed42d37f538ea9bf71e44ba28bc1cc088b2f5deca654677a56'].includes(cronTopic),'Unexpected Cron topic');
   const cronHash='0x'+originLog.txHash.toString(16).padStart(64,'0');
   const cronReceipt=await retry(()=>providers.lasna.getTransactionReceipt(cronHash));
   requireValue(cronReceipt?.status===1&&cronReceipt.logs.some(l=>equal(l.address,originLog.contractAddress)&&l.topics[0]===cronTopic&&BigInt(l.index)===originLog.logIndex),'Cron origin receipt/log not verified');
   successful.push({version:String(execution.args.version),originRuleTransaction:origin.hash,cronOriginTransaction:cronHash,cronOriginBlock:String(originLog.blockNumber),reactiveTransaction:request.receipt.hash,reactiveSystemInput:reactiveTx.data,callbackTransaction:receipt.hash,oldExpiry:String(execution.args.oldExpiry),newExpiry:String(execution.args.newExpiry),duration:String(renewal.args.duration),paidMockUSDC:formatUnits(execution.args.paid,6),callbackBlock:receipt.blockNumber});
  }
 }
 requireValue(successful.length>0,'No verified live automatic ENS renewal found');
 requireValue(new Set(successful.map(e=>e.version)).size===successful.length,'Duplicate successful payments for the same rule version');
 const count=await executor.renewalCount();const spent=await executor.totalSpent();
 requireValue(BigInt(successful.length)===count,'Export omits successful renewals; refresh and export again');
 const last=successful.reduce((a,b)=>a.callbackBlock>b.callbackBlock?a:b);
 const callbackBlock=await providers.sepolia.getBlock(last.callbackBlock);const latest=await providers.sepolia.getBlock('latest');
 const observationSeconds=latest.timestamp-callbackBlock.timestamp;
 const result={verifiedAt:new Date().toISOString(),status:observationSeconds>=720?'live-loop-verified':'live-loop-verified-awaiting-follow-up-window',account:evidence.account,label:evidence.label,reactive:evidence.reactive,executor:evidence.executor,successful,renewalCount:String(count),totalSpent:String(spent),currentExpiry:String(await executor.currentExpiry()),secondsSinceLatestRenewal:observationSeconds,duplicateSuccessfulRuleVersions:false,liveDuplicateReplayObserved:receipts.sepolia.some(r=>events(r,evidence.executor,executor.interface,'Execution').some(e=>e.args.outcome===2n)),notes:['Full-loop hashes and ENS effects were checked against actual receipts.','Absence of a second payment during an observation window is not proof that a duplicate callback was delivered.','Inspect the stored SYSTEM transaction input/trace to identify the precise Cron origin log. Unit tests independently cover replay rejection.']};
 await writeFile('evidence/verified-live.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}finally{providers.sepolia.destroy();providers.lasna.destroy();}
