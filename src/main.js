import './style.css';
import { BrowserProvider, JsonRpcProvider, Contract, ContractFactory, formatEther, formatUnits, parseEther, parseUnits, ZeroAddress, ZeroHash, hexlify, randomBytes } from 'ethers';
import config from '../config/networks.json';
import registrarABI from '../abi/ETHRegistrar.json';
import registryABI from '../abi/ETHRegistry.json';
import tokenABI from '../abi/MockUSDC.json';
import {normalizeLabel,checkRule,outcomeNames,publicProgress,sepoliaFeePolicy} from './domain.mjs';

const $ = id => document.getElementById(id);
const sepolia = new JsonRpcProvider(location.origin+'/rpc/sepolia',11155111,{staticNetwork:true,batchMaxCount:1});
const lasna = new JsonRpcProvider(location.origin+'/rpc/lasna',5318007,{staticNetwork:true,batchMaxCount:1});
const registrar = new Contract(config.sepolia.registrar,registrarABI,sepolia);
const registry = new Contract(config.sepolia.registry,registryABI,sepolia);
const token = new Contract(config.sepolia.token,tokenABI,sepolia);
const payerABI = ['function debt(address) view returns(uint256)','function reserves(address) view returns(uint256)'];
let artifacts, wallet, account, injected, busy=false;
const readOnlyView=new URLSearchParams(location.search).get('view')==='verified';
const storageKey = 'ens-guardian-v1';
let state;
try { state=JSON.parse(localStorage.getItem(storageKey)||'{}'); } catch { state={}; }
state.records ||= []; state.label ||= config.label;
const save = () => {if(readOnlyView)return;localStorage.setItem(storageKey,JSON.stringify(state));fetch('/api/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(publicProgress(state))}).catch(e=>console.warn('Public evidence persistence unavailable',e));};
const escape = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short = a => a ? `${a.slice(0,6)}…${a.slice(-4)}` : '—';
const date = v => Number(v)>0 ? new Date(Number(v)*1000).toLocaleString('en-GB',{hour12:false}) : 'Not registered';
const txLink = (chain,hash) => `${config[chain].explorer}/tx/${hash}`;
const addrLink = (chain,address) => `${config[chain].explorer}/address/${address}`;
function message(text,error=false) { $('message').textContent=text; $('message').className=`notice${error?' error':''}`; }
function log(kind,chain,hash,extra={}) { state.records.unshift({kind,chain,hash,at:new Date().toISOString(),...extra});save();renderHistory(); }
function renderHistory() {
 $('history').innerHTML=state.records.length ? state.records.map(r=>`<div class="log ${r.outcome===0?'success':''}"><b>${escape(r.kind)}</b><span class="chain-label">${escape(r.chain)}</span><br><a class="hash-link" title="${escape(r.hash)}" href="${escape(txLink(r.chain,r.hash))}" target="_blank" rel="noopener noreferrer">${escape(r.hash.slice(0,18)+'…'+r.hash.slice(-12))}</a>${r.before!==undefined&&BigInt(r.after||0)>0n?`<br><span class="muted">Expiry: ${escape(date(r.before))} → ${escape(date(r.after))}</span>`:''}</div>`).join('') : '<p class="muted">Your setup and automatic renewal transactions will appear here, with links to the explorers.</p>';
}
function applyControlState(){
 document.querySelectorAll('[data-action]').forEach(b=>{b.disabled=busy||(readOnlyView&&!['refresh','export'].includes(b.dataset.action));});
 if(readOnlyView){$('connect').textContent='Read-only view';$('changeLabel').disabled=true;}
}
async function loadVerifiedRun(){
 const response=await fetch('/verified-run.json');if(!response.ok)return;
 const run=await response.json();if(run.status!=='live-loop-verified')return;
 const utcDate=v=>new Date(Number(v)*1000).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 if(readOnlyView){state={label:run.label,account:run.owner,reactive:run.reactive,executor:run.executor,reactiveBlock:run.reactiveBlock,executorBlock:run.executorBlock,bindBlock:run.bindBlock,records:run.records};$('readOnlyNote').hidden=false;}
 $('verifiedRun').hidden=false;
 $('verifiedRun').innerHTML=`<div class="proof-heading"><div><div class="proof-kicker">VERIFIED ON-CHAIN · 5 DECEMBER 2026</div><h2><span class="proof-check">✓</span>${escape(run.label)}.eth was renewed automatically.</h2></div><span class="proof-badge">Official ENSv2 · Sepolia</span></div><div class="proof-metrics"><div><div class="proof-metric-label">Real expiry extended</div><div class="proof-metric-value">365 <small>days</small></div></div><div><div class="proof-metric-label">Actual renewal payment</div><div class="proof-metric-value">${escape(run.paid)}<small>MockUSDC</small></div></div><div><div class="proof-metric-label">New ENS expiry · UTC</div><div class="proof-metric-value">${utcDate(run.newExpiry)}</div></div></div><div class="proof-bottom"><span>One automatic renewal. No additional payment during a ${run.observationSeconds/60}-minute follow-up.</span><a href="${txLink('sepolia',run.callback)}" target="_blank" rel="noopener noreferrer">View the official ENS renewal</a></div><div class="proof-links"><a href="${txLink('sepolia',run.rule)}" target="_blank" rel="noopener noreferrer">Rule event</a><a href="${txLink('lasna',run.cron)}" target="_blank" rel="noopener noreferrer">Cron origin</a><a href="${txLink('lasna',run.request)}" target="_blank" rel="noopener noreferrer">Reactive request</a></div><p class="proof-caption">This was an intentionally early demonstration. The name's real expiry was ${utcDate(run.oldExpiry)}. Native execution fees are separate from the renewal payment.</p>`;
 applyControlState();
}

function execContract(provider=sepolia) { if(!state.executor)throw Error('Deploy the Sepolia executor first.');return new Contract(state.executor,artifacts.RenewalExecutor.abi,provider); }
function reactiveContract(provider=lasna) { if(!state.reactive)throw Error('Deploy the Lasna reactive contract first.');return new Contract(state.reactive,artifacts.RenewalReactive.abi,provider); }
async function compatibleCron(){if(!state.reactive)return true;if(state.reactive.toLowerCase()==='0x2eabd5d8d343e50e0d898b3083a2bde9b36bfc61')return false;return await reactiveContract().CRON_LOG_TOPICS()===2n;}
async function signer(chain) {
 if(readOnlyView)throw Error('This is a read-only view of the verified deployment. Open the normal app to manage your wallet.');
 if(!injected)throw Error('Connect your wallet in a browser with MetaMask installed.');
 const c=config[chain];const id='0x'+c.chainId.toString(16);
 try { if(Number(await injected.request({method:'eth_chainId'}))!==c.chainId)await injected.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]}); }
 catch(e) { if(e.code!==4902)throw e;await injected.request({method:'wallet_addEthereumChain',params:[{chainId:id,chainName:chain==='lasna'?'Reactive Lasna':'Ethereum Sepolia',nativeCurrency:{name:chain==='lasna'?'Test REACT':'Sepolia ETH',symbol:chain==='lasna'?'REACT':'ETH',decimals:18},rpcUrls:[c.rpc],blockExplorerUrls:[c.explorer]}]}); }
 wallet=new BrowserProvider(injected,'any');const s=await wallet.getSigner();
 if((await s.getAddress()).toLowerCase()!==account.toLowerCase())throw Error('Your wallet account changed. Please reconnect.');
 return s;
}
async function confirmed(tx,kind,chain,extra={}) {
 message(`${kind}: waiting for on-chain confirmation…\n${tx.hash}`);
 // Save pending hash immediately, so reload never hides an already submitted transaction.
 log(`${kind} (submitted)`,chain,tx.hash,extra);
 const receipt=await tx.wait();if(receipt.status!==1)throw Error(`${kind} failed: ${tx.hash}`);
 const row=state.records.find(r=>r.hash===tx.hash);Object.assign(row,{kind,blockNumber:receipt.blockNumber,status:1});save();renderHistory();return receipt;
}
async function approveExact(s,spender,amount) {
 const c=token.connect(s);const current=await c.allowance(account,spender);
 if(current!==amount){message(`Wallet confirmation 1 of 2: approve exactly ${formatUnits(amount,6)} MockUSDC for ${spender}. After this confirms, a separate registration, renewal or deposit transaction will follow.`);await confirmed(await c.approve(spender,amount),'Approve exact MockUSDC amount','sepolia');}
}
async function snapshot() {
 const id=await registry.findTokenId(state.label);return {tokenId:String(id),owner:await registry.findOwner(state.label),expiry:String(await registry.getExpiry(id))};
}
async function verifyENS() {
 const actual=await registrar.ETH_REGISTRY();if(actual.toLowerCase()!==config.sepolia.registry)throw Error('The official registrar points to a different registry. Signing has been stopped.');
 const oracle=await registrar.rentPriceOracle();
 const supported=await new Contract(oracle,['function isPaymentToken(address) view returns(bool)'],sepolia).isPaymentToken(config.sepolia.token);
 if(!supported || await token.decimals()!==6n)throw Error('Payment-token support or decimals changed. Signing has been stopped.');
}
async function refresh() {
 const snap=await snapshot();$('name').textContent=state.label+'.eth';$('owner').textContent=snap.owner===ZeroAddress?'Not registered':snap.owner;
 $('expiry').textContent=date(snap.expiry);$('nameStatus').textContent=snap.owner===ZeroAddress?'Ready to register':'Registered on-chain';
 $('reactiveAddress').innerHTML=state.reactive?`<a href="${addrLink('lasna',state.reactive)}" target="_blank" rel="noopener noreferrer">${escape(state.reactive)}</a>`:'Not deployed';
 $('executorAddress').innerHTML=state.executor?`<a href="${addrLink('sepolia',state.executor)}" target="_blank" rel="noopener noreferrer">${escape(state.executor)}</a>`:'Not deployed';
 $('register').textContent=state.commitment?'Reveal & register':'Commit registration';
 if(account) {
  const [eth,react,tokens]=await Promise.all([sepolia.getBalance(account),lasna.getBalance(account),token.balanceOf(account)]);
  $('balances').textContent=`${Number(formatEther(eth)).toFixed(5)} Sepolia ETH · ${Number(formatEther(react)).toFixed(3)} REACT · ${formatUnits(tokens,6)} MockUSDC`;
 }
 if(state.executor) {
  const e=execContract();
  const [paused,budget,count,spent,next,cap,before,duration,demo,gas,ethDebt]=await Promise.all([e.paused(),token.balanceOf(state.executor),e.renewalCount(),e.totalSpent(),e.nextCheckAt(),e.maxPrice(),e.renewBefore(),e.duration(),e.demoAt(),sepolia.getBalance(state.executor),new Contract(config.sepolia.callbackProxy,payerABI,sepolia).debt(state.executor)]);
  $('automationStatus').textContent=paused?'Paused':'Automation enabled';$('budget').textContent=formatUnits(budget,6)+' MockUSDC';
  $('cap').textContent=formatUnits(cap,6)+' MockUSDC / renewal';$('due').textContent=paused?'—':date(next);
  $('ruleSummary').textContent=`${Number(before)/86400} days before expiry · extend by ${Number(duration)/86400} days${demo>0?' · one early demo pending':''}`;
  $('count').textContent=`${count} renewals · ${formatUnits(spent,6)} MockUSDC spent`;
  $('gasFunds').textContent=`Sepolia callbacks: ${Number(formatEther(gas)).toFixed(5)} ETH; debt: ${formatEther(ethDebt)} ETH`;
  const latest=await sepolia.getBlockNumber();const from=Math.max(Number(state.executorBlock||latest-2000),latest-5000);
  const logs=await e.queryFilter(e.filters.Execution(),from,latest);
  for(const item of logs) {
   const key=`${item.transactionHash}:${item.index}`;
   if(!state.records.some(r=>r.key===key))log(outcomeNames[Number(item.args.outcome)]||'Execution record','sepolia',item.transactionHash,{key,before:String(item.args.oldExpiry),after:String(item.args.newExpiry),paid:String(item.args.paid),outcome:Number(item.args.outcome),blockNumber:item.blockNumber});
  }
 }
 if(state.executorBlock&&!$('setupDetails').dataset.initialized){$('setupDetails').open=false;$('setupDetails').dataset.initialized='true';}
 applyControlState();
 if(state.reactive) {
  const compatible=await compatibleCron();$('migrationNotice').hidden=compatible;
  const r=reactiveContract();const [bal,debt,enabled,requests]=await Promise.all([lasna.getBalance(state.reactive),new Contract(config.lasna.system,payerABI,lasna).debt(state.reactive),r.enabled(),r.requestCount()]);
  $('lasnaFunds').textContent=`Lasna: ${Number(formatEther(bal)).toFixed(4)} REACT; debt: ${formatEther(debt)}; ${requests} callback requests; ${enabled?'Cron enabled':'Cron disabled'}`;
  const latest=await lasna.getBlockNumber();const binding=state.records.find(r=>r.chain==='lasna'&&r.kind==='Bind testnet contracts'&&r.blockNumber>=Number(state.reactiveBlock));const from=Math.max(Number(state.bindBlock||binding?.blockNumber||state.reactiveBlock||latest-5000),latest-20000);
  const requestsLogs=await r.queryFilter(r.filters.CallbackRequested(),from,latest);
  for(const item of requestsLogs){const key=`${item.transactionHash}:${item.index}`;if(!state.records.some(rec=>rec.key===key))log('Reactive callback requested','lasna',item.transactionHash,{key,version:String(item.args.version),requestedAt:String(item.args.requestedAt),blockNumber:item.blockNumber});}
 }
 $('lastRead').textContent='Read from testnets · '+new Date().toLocaleTimeString('en-GB');
}
async function connect() {
 injected=window.ethereum?.providers?.find(p=>p.isMetaMask)||window.ethereum;
 if(!injected)throw Error('MetaMask is unavailable in this browser. Open http://127.0.0.1:4173 in Chrome or Edge with MetaMask installed, then connect.');
 const accounts=await injected.request({method:'eth_requestAccounts'});account=accounts[0];
 if(state.account && state.account.toLowerCase()!==account.toLowerCase())throw Error('This browser stores deployments for another account. Switch back, or export your records before clearing site storage.');
 state.account=account;save();$('connect').textContent=short(account);await verifyENS();await refresh();message('Connected. MetaMask will ask you to review and sign each setup transaction. Only Sepolia and Lasna testnets are allowed.');
 if(!injected.__guardianListeners){injected.on?.('accountsChanged',()=>location.reload());injected.__guardianListeners=true;}
}
async function registerName() {
 const s=await signer('sepolia');await verifyENS();
 if(!await registrar.isAvailable(state.label))throw Error('This name is registered. Refresh to see its current owner.');
 if(!state.commitment) {
  const secret=hexlify(randomBytes(32));const duration=31536000n;
  const hash=await registrar.makeCommitment(state.label,account,secret,ZeroAddress,ZeroAddress,duration,ZeroHash);
  state.commitment={secret,hash,account,label:state.label,duration:String(duration)};save();
  await confirmed(await registrar.connect(s).commit(hash),'ENS registration commitment','sepolia');
  message('Commitment confirmed. Wait at least 60 seconds, then click Reveal & register. One year currently costs about 160 MockUSDC; gas is separate.');return;
 }
 const c=state.commitment;
 if(c.account.toLowerCase()!==account.toLowerCase()||c.label!==state.label)throw Error('The saved commitment belongs to a different account or name.');
 const t=await registrar.commitmentAt(c.hash),min=await registrar.MIN_COMMITMENT_AGE(),max=await registrar.MAX_COMMITMENT_AGE();
 const block=await sepolia.getBlock('latest');
 if(t===0n) {await confirmed(await registrar.connect(s).commit(c.hash),'ENS registration commitment','sepolia');message('Commitment confirmed. Click registration again after 60 seconds.');return;}
 if(BigInt(block.timestamp)<t+min)throw Error(`Please wait another ${t+min-BigInt(block.timestamp)} seconds.`);
 if(BigInt(block.timestamp)>=t+max){delete state.commitment;save();throw Error('The commitment expired and was cleared. Submit a new commitment.');}
 const [base,premium]=await registrar.getRegisterPrice(state.label,c.duration,config.sepolia.token);const total=base+premium;
 if(total>parseUnits('200',6))throw Error('Registration costs more than 200 MockUSDC. Signing has been stopped.');
 if(await token.balanceOf(account)<total)throw Error('Not enough official MockUSDC. Use the free test-token mint first.');
 await approveExact(s,config.sepolia.registrar,total);
 message('Next wallet confirmation: register your ENS name. This is separate from the token approval.');
 const receipt=await confirmed(await registrar.connect(s).register(state.label,account,c.secret,ZeroAddress,ZeroAddress,c.duration,config.sepolia.token,ZeroHash),'Official ENS registration','sepolia');
 delete state.commitment;state.registrationHash=receipt.hash;save();await refresh();message('Registration confirmed. Next, run the one-day live renewal to verify the official renewal path.');
}
async function prerequisiteRenewal() {
 if(state.verifiedRenewal?.label===state.label)throw Error('This name already passed the live renewal check. No repeat payment is needed.');
 const s=await signer('sepolia');await verifyENS();const before=await snapshot();
 if(before.owner.toLowerCase()!==account.toLowerCase())throw Error('The connected account does not currently own this name.');
 const duration=86400n;const price=await registrar.getRenewPrice(state.label,duration,config.sepolia.token);
 if(price>parseUnits('2',6))throw Error('The one-day renewal quote exceeds 2 MockUSDC. Signing has been stopped.');
 await approveExact(s,config.sepolia.registrar,price);
 message('Next wallet confirmation: extend your real ENS expiry by one day. This is separate from the token approval.');
 const receipt=await confirmed(await registrar.connect(s)['renew((string,uint64,bytes32),address)']([state.label,duration,ZeroHash],config.sepolia.token),'Manual live ENS renewal check','sepolia');
 const after=await snapshot();if(BigInt(after.expiry)!==BigInt(before.expiry)+duration)throw Error('Expiry did not increase as expected. Further deployment has been stopped.');
 state.verifiedRenewal={hash:receipt.hash,before:before.expiry,after:after.expiry,label:state.label,owner:account};save();
 log('Verified: real ENS expiry extended by one day','sepolia',receipt.hash,{before:before.expiry,after:after.expiry});await refresh();message('Official ENS renewal verified: on-chain expiry increased by 86,400 seconds. You can now deploy the automation.');
}
function requirePrerequisite(){if(!state.verifiedRenewal||state.verifiedRenewal.label!==state.label)throw Error('Complete the one-day live renewal first to verify the official ENS deployment.');}
async function deployReactive() {
 requirePrerequisite();if(state.reactive)throw Error('A Lasna deployment is already saved. Duplicate deployment blocked.');const s=await signer('lasna');
 const a=artifacts.RenewalReactive;const r=await new ContractFactory(a.abi,a.bytecode,s).deploy({value:parseEther('0.5')});
 const tx=r.deploymentTransaction();state.reactive=await r.getAddress();save();
 const receipt=await confirmed(tx,'Deploy Lasna reactive contract','lasna');state.reactiveBlock=receipt.blockNumber;save();await refresh();
}
async function deployExecutor() {
 if(state.executor)throw Error('A Sepolia deployment is already saved. Duplicate deployment blocked.');
 if(!state.reactive || await lasna.getCode(state.reactive)==='0x')throw Error('Complete the Lasna deployment first.');
 const s=await signer('sepolia');await verifyENS();const a=artifacts.RenewalExecutor;
 const factory=new ContractFactory(a.abi,a.bytecode,s);
 const [block,networkFees,balance]=await Promise.all([sepolia.getBlock('latest'),sepolia.getFeeData(),sepolia.getBalance(account)]);
 if(block.baseFeePerGas===null||networkFees.maxPriorityFeePerGas===null)throw Error('Sepolia fee data is unavailable. Retry after the RPC recovers.');
 const fees=sepoliaFeePolicy(block.baseFeePerGas,networkFees.maxPriorityFeePerGas);
 const value=parseEther('0.003');
 const unsigned=await factory.getDeployTransaction(account,state.reactive,state.label,{value,...fees});
 const estimate=await sepolia.estimateGas({...unsigned,from:account});
 const gasLimit=(estimate*115n+99n)/100n;
 if(gasLimit>block.gasLimit)throw Error('Estimated deployment gas exceeds the block limit. Signing has been stopped.');
 const maximumFee=gasLimit*fees.maxFeePerGas;
 if(balance<value+maximumFee)throw Error(`This deployment needs up to ${formatEther(value+maximumFee)} Sepolia ETH including the separate 0.003 ETH callback funding. Your balance is ${formatEther(balance)} ETH.`);
 message(`Review the Sepolia deployment in MetaMask. Callback funding: 0.003 ETH. Maximum estimated deployment fee: ${formatEther(maximumFee)} ETH. The gas limit includes a 15% buffer; unused gas is not charged.`);
 const e=await factory.deploy(account,state.reactive,state.label,{value,...fees,gasLimit});
 state.executor=await e.getAddress();save();const receipt=await confirmed(e.deploymentTransaction(),'Deploy Sepolia renewal executor','sepolia');state.executorBlock=receipt.blockNumber;save();await refresh();
}
async function bind() {
 const s=await signer('lasna');const r=reactiveContract(s);if(!state.executor||await sepolia.getCode(state.executor)==='0x')throw Error('The Sepolia executor has not been deployed successfully.');
 if(await execContract()._CALLBACK_SENDER()!==state.reactive)throw Error('The executor authorizes a different Reactive contract.');
 if(await r.executor()!==ZeroAddress)throw Error('The recipient is already bound and cannot be changed.');
 await confirmed(await r.bindExecutor(state.executor),'Bind testnet contracts','lasna');await refresh();
}
async function deposit() {
 const s=await signer('sepolia');const amount=parseUnits($('depositAmount').value,6);if(amount<=0n)throw Error('The budget amount must be greater than zero.');
 await approveExact(s,state.executor,amount);message('Next wallet confirmation: deposit the approved MockUSDC into your renewal vault. This is separate from token approval.');await confirmed(await execContract(s).deposit(amount),'Deposit renewal budget','sepolia');await refresh();
}
async function configureRule() {
 if(!await compatibleCron())throw Error('This deployment needs the verified Cron fix. Use Recover old deployment first.');
 const s=await signer('sepolia');if((await reactiveContract().executor()).toLowerCase()!==state.executor.toLowerCase())throw Error('Bind the contracts before enabling rules so Reactive can observe the configuration event.');
 const now=(await sepolia.getBlock('latest')).timestamp;
 const rule=checkRule({beforeDays:$('beforeDays').value,durationDays:$('durationDays').value,maxPrice:$('maxPrice').value,demoMinutes:$('demoMinutes').value},now);
 const cap=parseUnits($('maxPrice').value,6);const quote=await registrar.getRenewPrice(state.label,rule.duration,config.sepolia.token);
 if(quote>cap)throw Error(`The current quote of ${formatUnits(quote,6)} MockUSDC exceeds your cap.`);
 if(await token.balanceOf(state.executor)<quote)throw Error('The executor has insufficient token budget. Deposit first.');
 state.automationBaseline=await snapshot();state.baselineCount=String(await execContract().renewalCount());save();
 await confirmed(await execContract(s).configure(rule.before,rule.duration,cap,rule.demoAt),'Enable renewal rule','sepolia');await refresh();
 message(rule.demoAt?'Early demo enabled. The actual ENS expiry remains shown above. You may close this page; Reactive will request a callback on an eligible Cron tick after the scheduled time.':'The renewal rule is enabled.');
}
async function pause(){const s=await signer('sepolia');await confirmed(await execContract(s).pause(),'Pause renewals and block queued callbacks','sepolia');await refresh();message('Sepolia spending is paused. The rule event will stop Lasna Cron. If synchronization is delayed, use Stop Lasna Cron.');}
async function resume(){if(!await compatibleCron())throw Error('Recover the old deployment and redeploy the Cron fix before resuming.');const s=await signer('sepolia');await confirmed(await execContract(s).resume(),'Resume renewal rule','sepolia');await refresh();}
async function recoverLegacy(){
 if(await compatibleCron())throw Error('The current deployment already supports the verified live Cron format.');
 const oldExecutor=state.executor,oldReactive=state.reactive;
 let s=await signer('sepolia');
 if(!await execContract().paused()){message('Recovery 1: pause the old Sepolia executor.');await confirmed(await execContract(s).pause(),'Recovery: pause old executor','sepolia');}
 s=await signer('lasna');
 if(await reactiveContract().enabled()||await reactiveContract().cronSubscribed()){message('Recovery 2: stop the old Lasna Cron subscription.');await confirmed(await reactiveContract(s).stopCron(),'Recovery: stop old Cron','lasna');}
 const pausedVersion=await execContract().version();
 const syncDeadline=Date.now()+120000;
 message('Recovery: waiting for the old pause rule to reach Lasna before returning unused REACT.');
 while(await reactiveContract().version()<pausedVersion && Date.now()<syncDeadline)await new Promise(resolve=>setTimeout(resolve,5000));
 if(await reactiveContract().version()<pausedVersion)throw Error('The old executor is paused and Cron is stopped. Pause synchronization is still pending; wait, then retry recovery to finish returning funds safely.');
 const reactBalance=await lasna.getBalance(oldReactive);const reactDebt=await new Contract(config.lasna.system,payerABI,lasna).debt(oldReactive);
 if(reactBalance>reactDebt){message('Recovery 3: return unused test REACT to your wallet.');await confirmed(await reactiveContract(s).withdrawGas(reactBalance-reactDebt),'Recovery: withdraw unused REACT','lasna');}
 s=await signer('sepolia');const budget=await token.balanceOf(oldExecutor);
 if(budget>0n){message('Recovery 4: return all unused MockUSDC to your wallet.');await confirmed(await execContract(s).withdraw(budget),'Recovery: withdraw unused MockUSDC','sepolia');}
 const ethBalance=await sepolia.getBalance(oldExecutor);const ethDebt=await new Contract(config.sepolia.callbackProxy,payerABI,sepolia).debt(oldExecutor);
 if(ethBalance>ethDebt){message('Recovery 5: return unused callback ETH to your wallet.');await confirmed(await execContract(s).withdrawGas(ethBalance-ethDebt),'Recovery: withdraw unused callback ETH','sepolia');}
 if(await token.balanceOf(oldExecutor)!==0n||!await execContract().paused()||await reactiveContract().cronSubscribed())throw Error('Recovery checks did not complete. Keep this page state and retry recovery.');
 state.previousDeployments||=[];state.previousDeployments.push({reactive:oldReactive,executor:oldExecutor,reactiveBlock:state.reactiveBlock,executorBlock:state.executorBlock,reason:'Cron LOG2 compatibility fix',recoveredAt:new Date().toISOString()});
 delete state.reactive;delete state.executor;delete state.reactiveBlock;delete state.executorBlock;delete state.automationBaseline;save();location.reload();
}
async function withdraw(){const s=await signer('sepolia');const amount=await token.balanceOf(state.executor);await confirmed(await execContract(s).withdraw(amount),'Withdraw all unused MockUSDC','sepolia');await refresh();}
async function stopCron(){const s=await signer('lasna');await confirmed(await reactiveContract(s).stopCron(),'Stop Lasna Cron','lasna');await refresh();}
async function mint(){const s=await signer('sepolia');await verifyENS();await confirmed(await token.connect(s).mint(account,parseUnits('1000',6)),'Mint free official test MockUSDC','sepolia');await refresh();}
async function fund(chain){const s=await signer(chain);const to=chain==='lasna'?state.reactive:state.executor;if(!to)throw Error('Deploy the contract first.');await confirmed(await s.sendTransaction({to,value:parseEther(chain==='lasna'?'0.2':'0.002')}),'Top up test execution fees',chain);const c=chain==='lasna'?reactiveContract(s):execContract(s);await confirmed(await c.coverDebt(),'Settle execution debt',chain);await refresh();}
async function exportEvidence(){await refresh();const exported={project:'ENS Renewal Guardian',networks:config,account:state.account,label:state.label,reactive:state.reactive||null,executor:state.executor||null,verifiedRenewal:state.verifiedRenewal||null,automationBaseline:state.automationBaseline||null,chainSnapshot:await snapshot(),records:state.records,exportedAt:new Date().toISOString(),status:state.records.some(r=>r.outcome===0)?'automatic-renewal-observed':'not-yet-accepted'};const blob=new Blob([JSON.stringify(exported,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='ens-guardian-evidence.json';a.click();URL.revokeObjectURL(a.href);}
const actions={connect,refresh,register:registerName,prerequisite:prerequisiteRenewal,deployReactive,deployExecutor,bind,deposit,configure:configureRule,pause,resume,withdraw,stopCron,recoverLegacy,mint,export:exportEvidence,fundSepolia:()=>fund('sepolia'),fundLasna:()=>fund('lasna')};
document.querySelector('#app').innerHTML=`<main>
 <nav class="app-nav"><div class="brand"><span class="mark"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3 20 6v6c0 4-4 7-8 9-4-2-8-5-8-9V6l8-3Z" stroke="currentColor" stroke-width="1.5"/><path d="m8 12 3 3 5-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>ENS Renewal Guardian<small>Powered by Reactive Omni</small></span></div><div class="nav-links"><a href="#overview">Overview</a><a href="#setup">Setup</a><a href="#evidence">Evidence</a></div><button id="connect" data-action="connect">Connect MetaMask</button></nav>
 <div class="hero"><div><div class="eyebrow">YOUR PERSONAL ON-CHAIN ASSISTANT</div><h1>Your ENS name.<br><span>One less thing to remember.</span></h1><p>Set a budget. Choose your renewal rules. Reactive watches the clock and renews your name through the official ENS registrar.</p><div class="hero-pills"><span>Budget-controlled</span><span>Owner stays in control</span><span>Testnet only</span></div></div><div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="orbit two"></div><div class="eth-token">.eth</div><span class="orbit-label">Renewal protected</span><span class="orbit-label bottom">Ethereum Sepolia + Lasna</span></div></div>
 <section id="verifiedRun" class="proof" hidden></section>
 <div id="readOnlyNote" class="readonly-note" hidden>Read-only view of the verified deployment. Values below are read from the testnets; wallet actions are disabled.</div>
 <div class="notice network-note">Uses only <b>Ethereum Sepolia + Reactive Lasna</b> test assets. The renewal budget caps MockUSDC payments only. Sepolia callback fees and Lasna execution fees are paid separately.</div>
 <div id="message" role="status" aria-live="polite" class="notice">Reading the official ENS testnet…</div>
 <div id="migrationNotice" class="notice error" hidden><b>A verified Cron compatibility fix is ready.</b><p>The old deployment cannot process the live indexed Cron event. Recovery pauses it, stops Cron fees, and returns unused MockUSDC, REACT and callback ETH to your wallet. MetaMask will ask you to sign each recovery transaction. Your ENS name and completed one-day renewal remain valid.</p><button data-action="recoverLegacy">Recover old deployment</button><p class="muted">After recovery, deploy both corrected contracts, bind them, deposit your returned budget and enable a new demo rule. Registration and the manual renewal check are already complete.</p></div>
 <div id="overview" class="grid overview-grid"><div class="card"><div class="status" id="nameStatus">Loading</div><div class="name" id="name">jy26.eth</div>
 <div class="row"><span>Name owner</span><span id="owner">—</span></div><div class="row"><span>Actual ENS expiry</span><span id="expiry">—</span></div><div class="row"><span>Next eligibility check</span><span id="due">Not enabled</span></div><div class="row"><span>Automatic renewals</span><span id="count">Not deployed</span></div>
 <p class="muted" id="lastRead">Waiting for the testnet</p><button class="secondary" data-action="refresh">Refresh on-chain data</button></div>
 <div class="card"><span class="status" id="automationStatus">Not deployed</span><h2 style="margin-top:20px">Your renewal budget</h2><div class="name" style="font-size:28px" id="budget">— MockUSDC</div><div class="row"><span>Per-renewal cap</span><span id="cap">—</span></div><p class="muted" id="ruleSummary">Complete the setup below, then enable automation.</p><div class="actions"><button data-action="pause" class="secondary">Pause</button><button data-action="resume" class="secondary">Resume</button><button data-action="withdraw" class="secondary">Withdraw unused budget</button></div></div>
 <div class="card full flow-card"><h2>How a renewal moves on-chain</h2><div class="flow"><span><b>ETHEREUM SEPOLIA</b> Rule event</span><i>→</i><span><b>REACTIVE LASNA</b> Cron trigger</span><i>→</i><span><b>AUTHENTICATED</b> Callback</span><i>→</i><span><b>OFFICIAL ENS</b> Name renewed</span></div></div>
 </div>
 <section id="setup" class="card setup-card"><details id="setupDetails" open><summary>Set up or manage a deployment</summary><p class="muted setup-note">No wallet private keys are read or stored. Verify registration and a live renewal before deploying the automation.</p>
 <label>ENS name (one fixed name per deployment)<input id="labelInput" value="${escape(state.label)}.eth" class="smallinput"></label><button id="changeLabel" class="secondary" style="margin-top:8px">Use this name</button>
 <div class="step"><span class="stepnum">1</span><div><b>Check your account and test assets</b><p class="muted" id="balances">Connect your wallet to see actual balances.</p><p class="muted">Payment token: <a target="_blank" rel="noopener noreferrer" href="${addrLink('sepolia',config.sepolia.token)}">official MockUSDC</a>, 6 decimals. Free minting still requires Sepolia ETH gas.</p></div><button data-action="mint" class="secondary">Mint free test tokens</button></div>
 <div class="step"><span class="stepnum">2</span><div><b>Register your name</b><p class="muted">Commit → wait at least 60 seconds → click again to register. Registers for one year without resolver records.</p></div><button id="register" data-action="register">Commit registration</button></div>
 <div class="step"><span class="stepnum">3</span><div><b>Verify one live official renewal</b><p class="muted">Extend by one day with a small MockUSDC payment and compare the actual expiry before and after. This dependency check requires your signature.</p></div><button data-action="prerequisite">Run one-day live renewal</button></div>
 <div class="step"><span class="stepnum">4</span><div><b>Deploy Lasna reactive contract</b><p class="muted">Funds the new contract with 0.5 test REACT for execution. Deployment gas is separate.</p></div><button data-action="deployReactive">Deploy to Lasna</button></div>
 <div class="step"><span class="stepnum">5</span><div><b>Deploy Sepolia executor</b><p class="muted">Authorizes the Reactive contract above and funds callbacks with 0.003 Sepolia ETH. Deployment gas is separate.</p></div><button data-action="deployExecutor">Deploy to Sepolia</button></div>
 <div class="step"><span class="stepnum">6</span><div><b>Bind both contracts</b><p class="muted">Subscribes on Lasna to this executor’s rule events. Bind before enabling a rule.</p></div><button data-action="bind">Bind contracts</button></div>
 </details></section>
 <section id="rules" class="grid secondary-grid"><div class="card"><h2>Set your renewal rule</h2><div class="formgrid"><label>Days before expiry<input id="beforeDays" type="number" min="0" value="30"></label><label>Days to extend<input id="durationDays" type="number" min="1" value="365"></label><label>MockUSDC cap per renewal<input id="maxPrice" type="number" min="0.000001" step="0.000001" value="200"></label><label>Demo delay in minutes (blank for normal mode)<input id="demoMinutes" type="number" min="2" value="3" placeholder="Leave blank for normal renewal"></label></div><p class="notice" style="margin-top:18px">Early demo: intentionally renew once after the chosen delay. <b>This does not mean your ENS name expires in a few minutes.</b>After success, normal rules use the new real expiry.</p><button data-action="configure">Enable / update rule</button></div>
 <div class="card"><h2>Fund your budget and execution</h2><label>MockUSDC amount to deposit<input id="depositAmount" type="number" value="250" min="0.000001" step="0.000001"></label><div class="actions"><button data-action="deposit">Approve & deposit budget</button></div><p class="muted" id="gasFunds">Sepolia callback fees: Not deployed</p><p class="muted" id="lasnaFunds">Lasna execution fees: Not deployed</p><div class="actions"><button data-action="fundSepolia" class="secondary">Add 0.002 test ETH</button><button data-action="fundLasna" class="secondary">Add 0.2 test REACT</button><button data-action="stopCron" class="secondary">Stop Lasna Cron</button></div></div></section>
 <section id="evidence" class="card evidence-card"><div class="card-header"><h2>Transactions you can verify</h2><a href="?view=verified">Inspect the verified deployment</a></div><p class="muted">The page can be closed after enabling automation. Refresh to read on-chain results. Checks can incur native network fees even when a renewal is skipped.</p><div id="history" class="logs"></div><div class="actions"><button data-action="export" class="secondary">Export public transaction evidence</button></div></section>
 <section class="card"><details><summary>Deployment addresses and verification</summary><div class="row"><span>Lasna reactive contract</span><span id="reactiveAddress">Not deployed</span></div><div class="row"><span>Sepolia executor</span><span id="executorAddress">Not deployed</span></div><div class="row"><span>Official ENS registrar</span><span><a target="_blank" rel="noopener noreferrer" href="${addrLink('sepolia',config.sepolia.registrar)}">${config.sepolia.registrar}</a></span></div><p class="muted">Official ENSv2 ABI snapshot: ${config.snapshot}. Acceptance requires live automatic execution, a real ENS expiry increase, and evidence that repeated triggers do not charge twice.</p></details></section>
 <footer><span>ENS Renewal Guardian · Reactive Omni Buildathon 2026</span><span>One owner · one name · one official test payment token</span><a href="https://github.com/JyLiu-0609/reactive-hackathon" target="_blank" rel="noopener noreferrer">Source code</a></footer>
</main>`;
document.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',async()=>{
 if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);
 try {await actions[button.dataset.action]();}catch(e){console.error(e);message(e.shortMessage||e.message||String(e),true);}finally{busy=false;applyControlState();}
}));
$('changeLabel').addEventListener('click',async()=>{try{if(readOnlyView)return;if(state.executor||state.commitment)throw Error('This name already has a deployment or registration commitment and cannot be changed here.');state.label=normalizeLabel($('labelInput').value);save();await refresh();}catch(e){message(e.message,true);}});
renderHistory();applyControlState();
try{artifacts=await (await fetch('/artifacts.json')).json();await loadVerifiedRun();renderHistory();await verifyENS();await refresh();message(readOnlyView?'Live testnet reads completed. This read-only view reviews the successful automatic renewal; no wallet confirmation is required.':'Official ENSv2 deployment and payment-token checks passed. Connect MetaMask and follow the setup steps to sign the required transactions.');}catch(e){message('Read incomplete: '+(e.shortMessage||e.message)+'. Use Refresh to retry.',true);}
setInterval(()=>{if(!busy)refresh().catch(e=>{$('lastRead').textContent='Read failed: '+(e.shortMessage||e.message);});},30000);
