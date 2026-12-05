import {readFile,writeFile} from 'node:fs/promises';
import {Contract,JsonRpcProvider,Interface} from 'ethers';
import c from '../config/networks.json' with {type:'json'};
const progress=JSON.parse(await readFile('evidence/wallet-progress.json'));
const bindRecord=progress.records.find(x=>x.chain==='lasna'&&x.kind==='Bind testnet contracts'&&x.blockNumber>=Number(progress.reactiveBlock));
const a=JSON.parse(await readFile('public/artifacts.json'));
const sepolia=new JsonRpcProvider('http://127.0.0.1:4173/rpc/sepolia',11155111,{staticNetwork:true,batchMaxCount:1});
const lasna=new JsonRpcProvider('http://127.0.0.1:4173/rpc/lasna',5318007,{staticNetwork:true,batchMaxCount:1});
const e=new Contract(progress.executor,a.RenewalExecutor.abi,sepolia),r=new Contract(progress.reactive,a.RenewalReactive.abi,lasna);
const reactABI=a.RenewalReactive.abi.find(x=>x.name==='react');
const triggerInterface=new Interface([{type:'function',name:'trigger',inputs:[{name:'recipient',type:'address'},...reactABI.inputs],outputs:[],stateMutability:'nonpayable'}]);
const records=[...progress.records];
async function raw(method,params){const response=await fetch(c.lasna.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(30000)});const data=await response.json();if(data.error)throw Error(JSON.stringify(data.error));return data.result;}
const dump=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
try{
 for(const [contract,chain,start] of [[e,'sepolia',progress.executorBlock],[r,'lasna',bindRecord?.blockNumber??progress.reactiveBlock]]){
  // Public RPC pools can have slightly different heads; collect settled receipts.
  const latest=(await (chain==='sepolia'?sepolia:lasna).getBlockNumber())-2;
  for(let from=Number(start);from<=latest;from+=1000){
   for(const log of await contract.queryFilter('*',from,Math.min(from+999,latest))){
    if(!log.fragment)continue;
    const key=`${log.transactionHash}:${log.index}`;
    const existing=records.find(x=>x.key===key);
    const record={key,hash:log.transactionHash,chain,blockNumber:log.blockNumber,kind:log.fragment.name};
    if(log.fragment.name==='Execution')Object.assign(record,{outcome:Number(log.args.outcome),version:String(log.args.version),before:String(log.args.oldExpiry),after:String(log.args.newExpiry),paid:String(log.args.paid)});
    if(log.fragment.name==='CallbackRequested')Object.assign(record,{version:String(log.args.version),requestedAt:String(log.args.requestedAt)});
    if(existing)Object.assign(existing,record);else records.push(record);
   }
  }
 }
 const requests=records.filter(x=>x.chain==='lasna'&&x.kind==='CallbackRequested');
 const origins=[];
 for(const request of requests){
  try{
   const transaction=await raw('eth_getTransactionByHash',[request.hash]);
   const calls=[];
   if(transaction.input.slice(0,10)===triggerInterface.getFunction('trigger').selector){
    const decoded=triggerInterface.parseTransaction({data:transaction.input});
    if(decoded.args[0].toLowerCase()!==progress.reactive.toLowerCase())throw Error('SYSTEM trigger recipient mismatch');
    calls.push(decoded.args[1]);
   }else{
    const trace=await raw('debug_traceTransaction',[request.hash,{tracer:'callTracer'}]);
    function visit(call){if(call.to?.toLowerCase()===progress.reactive.toLowerCase()&&call.input){try{const decoded=r.interface.parseTransaction({data:call.input});if(decoded?.name==='react')calls.push(decoded.args[0]);}catch{}}for(const child of call.calls||[])visit(child);}visit(trace);
    await writeFile(`evidence/reactive-trace-${request.blockNumber}.json`,dump(trace)+'\n');
   }
   for(const log of calls){
    const txHash='0x'+BigInt(log.txHash).toString(16).padStart(64,'0');
    const origin={reactiveTransaction:request.hash,originChainId:String(log.chainId),originContract:log.contractAddress,topic0:'0x'+BigInt(log.topic0).toString(16).padStart(64,'0'),blockNumber:String(log.blockNumber),transactionHash:txHash,logIndex:String(log.logIndex)};
    const receipt=await raw('eth_getTransactionReceipt',[txHash]);
    origin.receiptStatus=receipt?.status;
    origin.actualLogMatched=Boolean(receipt?.logs?.some(l=>l.address.toLowerCase()===origin.originContract.toLowerCase()&&l.topics[0]?.toLowerCase()===origin.topic0.toLowerCase()&&BigInt(l.logIndex)===BigInt(origin.logIndex)));
    origins.push(origin);
   }
  }catch(error){origins.push({reactiveTransaction:request.hash,traceError:error.message});}
 }
 const result={...progress,status:'collected-live-receipts-awaiting-independent-verifier',records,origins,collectedAt:new Date().toISOString()};
 await writeFile('evidence/collected-live.json',dump(result)+'\n');
 console.log(dump({recordCount:records.length,callbackRequests:requests,executions:records.filter(x=>x.kind==='Execution'),origins}));
}finally{sepolia.destroy();lasna.destroy();}
