import config from '../config/networks.json' with {type:'json'};
import {mkdir,writeFile} from 'node:fs/promises';
import {publicProgress} from '../src/domain.mjs';
let progressWrites=Promise.resolve();
const allowed=new Set(['eth_chainId','eth_blockNumber','eth_call','eth_getCode','eth_getBalance','eth_getBlockByNumber','eth_getLogs','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_estimateGas','eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas']);
export function rpcMiddleware(req,res,next) {
 if(req.url==='/api/progress'){
  if(req.method!=='POST'||(req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`)){res.writeHead(403);res.end();return;}
  let body='';req.on('data',c=>{body+=c;if(body.length>250000)req.destroy();});
  req.on('end',async()=>{try{
   const clean=publicProgress(JSON.parse(body));
   for(const key of ['account','reactive','executor'])if(clean[key]&&!/^0x[0-9a-fA-F]{40}$/.test(clean[key]))throw Error('Invalid public address');
   if(!/^[a-z0-9-]{3,63}$/.test(clean.label))throw Error('Invalid label');
   progressWrites=progressWrites.catch(()=>{}).then(async()=>{await mkdir('evidence',{recursive:true});await writeFile('evidence/wallet-progress.json',JSON.stringify(clean,null,2)+'\n');});await progressWrites;
   res.writeHead(200,{'Content-Type':'application/json'});res.end('{"saved":true,"verified":false}');
  }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}));}});return;
 }
 const match=/^\/rpc\/(sepolia|lasna)$/.exec((req.url||'').split('?')[0]);if(!match)return next();
 if(req.method!=='POST'){res.writeHead(405);res.end('POST required');return;}
 const origin=req.headers.origin;if(origin && origin!==`http://${req.headers.host}`){res.writeHead(403);res.end('Origin rejected');return;}
 let body='';req.on('data',c=>{body+=c;if(body.length>1_000_000)req.destroy();});
 req.on('end',async()=>{
  let q;try{q=JSON.parse(body);if(!allowed.has(q.method)||Array.isArray(q))throw Error('Only supported read/simulation methods allowed');}
  catch(e){res.writeHead(400);res.end(JSON.stringify({error:{code:-32600,message:e.message}}));return;}
  const urls=match[1]==='sepolia'?[config.sepolia.rpc,'https://sepolia.drpc.org']: [config.lasna.rpc];
  let last;
  for(let i=0;i<4;i++){
   try {
    const reply=await fetch(urls[i%urls.length],{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(15000)});
    if(!reply.ok)throw Error(`RPC HTTP ${reply.status}`);
    const result=await reply.json();if(result.error&&([-32005,-32016,-32603].includes(result.error.code)||/beyond current head|block not found|header not found/i.test(result.error.message||'')))throw Error(result.error.message);
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result));return;
   }catch(e){last=e;}
  }
  res.writeHead(502,{'Content-Type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:q.id,error:{code:-32603,message:`Testnet RPC unavailable: ${last?.message}`}}));
 });
}
