import {JsonRpcProvider,Contract,formatEther,formatUnits,keccak256} from 'ethers';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import config from '../config/networks.json' with {type:'json'};
const abi=async n=>JSON.parse(await readFile(`abi/${n}.json`,'utf8'));
async function retry(fn){let error;for(let i=0;i<4;i++){try{return await fn();}catch(e){error=e;}}throw error;}
const sepolia=new JsonRpcProvider(process.env.SEPOLIA_RPC_URL||config.sepolia.rpc,11155111,{staticNetwork:true,batchMaxCount:1});
const lasna=new JsonRpcProvider(config.lasna.rpc,5318007,{staticNetwork:true,batchMaxCount:1});
const block=await retry(()=>sepolia.getBlock('latest'));const options={blockTag:block.number};
const registrar=new Contract(config.sepolia.registrar,await abi('ETHRegistrar'),sepolia);
const registry=new Contract(config.sepolia.registry,await abi('ETHRegistry'),sepolia);
const token=new Contract(config.sepolia.token,await abi('MockUSDC'),sepolia);
const owner=await retry(()=>registry.findOwner(config.label,options));
const id=await retry(()=>registry.findTokenId(config.label,options));
const oracleAddress=await retry(()=>registrar.rentPriceOracle(options));
const oracle=new Contract(oracleAddress,['function isPaymentToken(address) view returns(bool)'],sepolia);
const data={observedAt:new Date().toISOString(),snapshot:config.snapshot,blockNumber:block.number,blockHash:block.hash,blockTimestamp:block.timestamp,label:config.label,owner,expiry:String(await retry(()=>registry.getExpiry(id,options))),tokenId:String(id),available:await retry(()=>registrar.isAvailable(config.label,options)),registry:await retry(()=>registrar.ETH_REGISTRY(options)),oracle:oracleAddress,tokenSupported:await retry(()=>oracle.isPaymentToken(config.sepolia.token,options)),decimals:Number(await retry(()=>token.decimals(options))),wallet:config.wallet,balances:{sepoliaETH:formatEther(await retry(()=>sepolia.getBalance(config.wallet,block.number))),lasnaREACT:formatEther(await retry(()=>lasna.getBalance(config.wallet))),mockUSDC:formatUnits(await retry(()=>token.balanceOf(config.wallet,options)),6)},commitmentAge:{minimum:String(await retry(()=>registrar.MIN_COMMITMENT_AGE(options))),maximum:String(await retry(()=>registrar.MAX_COMMITMENT_AGE(options)))},codeHashes:{},liveTransactions:[]};
for(const name of ['registrar','registry','token','callbackProxy'])data.codeHashes[name]=keccak256(await retry(()=>sepolia.getCode(config.sepolia[name],block.number)));
if(data.available){const q=await retry(()=>registrar.getRegisterPrice(config.label,31536000,config.sepolia.token,options));data.registerOneYearMockUSDC=formatUnits(q[0]+q[1],6);}
else data.renewOneYearMockUSDC=formatUnits(await retry(()=>registrar.getRenewPrice(config.label,31536000,config.sepolia.token,options)),6);
await mkdir('evidence',{recursive:true});await writeFile('evidence/preflight.json',JSON.stringify(data,null,2)+'\n');console.log(JSON.stringify(data,null,2));
sepolia.destroy();lasna.destroy();
