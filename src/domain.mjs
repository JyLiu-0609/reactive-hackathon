export function normalizeLabel(input) {
  const label = input.trim().replace(/\.eth$/, '');
  if (!/^[a-z0-9](?:[a-z0-9-]{1,61})[a-z0-9]$/.test(label)) throw Error('Use 3–63 lowercase ASCII letters, digits, or interior hyphens.');
  return label;
}
export const outcomeNames = ['Renewed','Paused','Stale rule callback ignored','Callback expired','Owner changed','Not renewable','Too early','Quote exceeds cap','Insufficient budget'];
export function sepoliaFeePolicy(baseFee, suggestedPriority) {
  if(baseFee<0n || suggestedPriority<0n)throw Error('Invalid network fee response.');
  // Keep a small tip floor on quiet Sepolia, while following higher live RPC suggestions.
  const priority=suggestedPriority>1000000n?suggestedPriority:1000000n;
  return {type:2,maxPriorityFeePerGas:priority,maxFeePerGas:baseFee*2n+priority};
}
export function publicProgress(state) {
  const output={project:'ENS Renewal Guardian',status:'unverified-wallet-progress',account:state.account||null,label:state.label||'jy26',reactive:state.reactive||null,executor:state.executor||null,reactiveBlock:state.reactiveBlock||null,executorBlock:state.executorBlock||null,exportedAt:new Date().toISOString(),records:[]};
  const fields=['kind','chain','hash','at','before','after','paid','outcome','version','requestedAt','key','blockNumber','status'];
  for(const r of (state.records||[]).slice(0,300))output.records.push(Object.fromEntries(fields.filter(k=>r[k]!==undefined).map(k=>[k,r[k]])));
  if(state.verifiedRenewal)output.verifiedRenewal={hash:state.verifiedRenewal.hash,before:state.verifiedRenewal.before,after:state.verifiedRenewal.after,label:state.verifiedRenewal.label,owner:state.verifiedRenewal.owner};
  if(state.automationBaseline)output.automationBaseline={owner:state.automationBaseline.owner,expiry:state.automationBaseline.expiry,tokenId:state.automationBaseline.tokenId};
  if(state.previousDeployments)output.previousDeployments=state.previousDeployments.map(x=>({reactive:x.reactive,executor:x.executor,reactiveBlock:x.reactiveBlock,executorBlock:x.executorBlock,reason:x.reason,recoveredAt:x.recoveredAt}));
  return output;
}
export function checkRule({beforeDays,durationDays,maxPrice,demoMinutes}, now) {
  const before = Number(beforeDays)*86400, duration = Number(durationDays)*86400;
  if (!Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(duration) || duration <= before) throw Error('The extension must be longer than the renewal window.');
  if (!(Number(maxPrice)>0)) throw Error('The renewal price cap must be greater than zero.');
  if (demoMinutes !== '' && (!Number.isFinite(Number(demoMinutes)) || Number(demoMinutes) < 2)) throw Error('The early demo delay must be at least 2 minutes.');
  return {before,duration,demoAt:demoMinutes === '' ? 0 : now + Math.ceil(Number(demoMinutes)*60)};
}
