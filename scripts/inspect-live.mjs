import {readFile,writeFile} from 'node:fs/promises';
import {Contract,ContractFactory,JsonRpcProvider,formatEther,formatUnits} from 'ethers';
import config from '../config/networks.json' with {type:'json'};
const progress=JSON.parse(await readFile('evidence/wallet-progress.json','utf8'));
const bindRecord=progress.records.find(x=>x.chain==='lasna'&&x.kind==='Bind testnet contracts'&&x.blockNumber>=Number(progress.reactiveBlock));
const reactiveLogStart=bindRecord?.blockNumber??Number(progress.reactiveBlock);
const legacy=progress.reactive?.toLowerCase()==='0x2eabd5d8d343e50e0d898b3083a2bde9b36bfc61';
const artifacts=JSON.parse(await readFile(legacy?'evidence/legacy-artifacts.json':'public/artifacts.json','utf8'));
const base=process.env.LOCAL_RPC_BASE||'http://127.0.0.1:4173/rpc';
const p={sepolia:new JsonRpcProvider(base+'/sepolia',11155111,{staticNetwork:true,batchMaxCount:1}),lasna:new JsonRpcProvider(base+'/lasna',5318007,{staticNetwork:true,batchMaxCount:1})};
async function retry(fn){let error;for(let i=0;i<3;i++){try{return await fn();}catch(e){error=e;}}throw error;}
async function values(c,names){
 const pairs=await Promise.all(names.map(async n=>[n,await retry(()=>c[n]())]));
 return Object.fromEntries(pairs);
}
async function logs(contract,from,latest){const all=[];for(let start=from;start<=latest;start+=1000)all.push(...await retry(()=>contract.queryFilter('*',start,Math.min(start+999,latest))));return all;}
const format=(v)=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?x.toString():x,2);
try{
 const e=new Contract(progress.executor,artifacts.RenewalExecutor.abi,p.sepolia);
 const r=new Contract(progress.reactive,artifacts.RenewalReactive.abi,p.lasna);
 const token=new Contract(config.sepolia.token,JSON.parse(await readFile('abi/MockUSDC.json','utf8')),p.sepolia);
 const registry=new Contract(config.sepolia.registry,JSON.parse(await readFile('abi/ETHRegistry.json','utf8')),p.sepolia);
 const payerABI=['function debt(address) view returns(uint256)'];
 const [executor,reactive,sepoliaBlock,lasnaBlock]=await Promise.all([
  values(e,['owner','label','version','paused','renewBefore','duration','demoAt','maxPrice','totalSpent','renewalCount','currentExpiry','nextCheckAt','_CALLBACK_SENDER','_SERVICE_PROVIDER']),
  values(r,['owner','executor','version','notBefore','lastRequestAt','enabled','cronSubscribed','cronTopic','requestCount']),
  retry(()=>p.sepolia.getBlock('latest')),retry(()=>p.lasna.getBlock('latest'))]);
 const [budget,callbackETH,lasnaREACT,callbackDebt,lasnaDebt,nameOwner,allowance,elogs,rlogs]=await Promise.all([
  retry(()=>token.balanceOf(progress.executor)),retry(()=>p.sepolia.getBalance(progress.executor)),retry(()=>p.lasna.getBalance(progress.reactive)),
  retry(()=>new Contract(config.sepolia.callbackProxy,payerABI,p.sepolia).debt(progress.executor)),retry(()=>new Contract(config.lasna.system,payerABI,p.lasna).debt(progress.reactive)),
  retry(()=>registry.findOwner(progress.label)),retry(()=>token.allowance(progress.executor,config.sepolia.registrar)),
  logs(e,Number(progress.executorBlock),sepoliaBlock.number),logs(r,reactiveLogStart,lasnaBlock.number)]);
 const parsedLogs=(items)=>items.filter(l=>l.fragment).map(l=>({hash:l.transactionHash,blockNumber:l.blockNumber,index:l.index,event:l.fragment.name,args:Object.fromEntries(l.fragment.inputs.map((f,i)=>[f.name,l.args[i]]))}));
 const deployments=[];
 for(const [chain,name,address,args] of [['lasna','RenewalReactive',progress.reactive,[]],['sepolia','RenewalExecutor',progress.executor,[progress.account,progress.reactive,progress.label]]]){
  const record=progress.records.find(x=>x.chain===chain&&x.kind.startsWith('Deploy '));
  if(!record)throw Error('Missing deployment receipt '+chain);
  const [receipt,tx,code]=await Promise.all([retry(()=>p[chain].getTransactionReceipt(record.hash)),retry(()=>p[chain].getTransaction(record.hash)),retry(()=>p[chain].getCode(address))]);
  const expected=await new ContractFactory(artifacts[name].abi,artifacts[name].bytecode).getDeployTransaction(...args);
  if(receipt.status!==1||receipt.contractAddress?.toLowerCase()!==address.toLowerCase()||tx.data!==expected.data||tx.from.toLowerCase()!==progress.account.toLowerCase()||code==='0x')throw Error('Deployment verification failed '+chain);
  deployments.push({chain,address,hash:record.hash,blockNumber:receipt.blockNumber,creationBytecodeMatches:true,initialNativeFunding:formatEther(tx.value)});
 }
 const result={observedAt:new Date().toISOString(),deployments,executorAddress:progress.executor,reactiveAddress:progress.reactive,nameOwner,executor,reactive,funds:{budgetMockUSDC:formatUnits(budget,6),callbackETH:formatEther(callbackETH),lasnaREACT:formatEther(lasnaREACT),callbackDebtWei:String(callbackDebt),lasnaDebtWei:String(lasnaDebt),registrarAllowance:String(allowance)},blocks:{sepolia:{number:sepoliaBlock.number,timestamp:sepoliaBlock.timestamp},lasna:{number:lasnaBlock.number,timestamp:lasnaBlock.timestamp}},executorEvents:parsedLogs(elogs),reactiveEvents:parsedLogs(rlogs)};
 await writeFile('evidence/live-inspection.json',format(result)+'\n');console.log(format(result));
}finally{p.sepolia.destroy();p.lasna.destroy();}
