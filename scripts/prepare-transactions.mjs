import {ContractFactory,JsonRpcProvider,parseEther,formatEther} from 'ethers';
import {readFile,writeFile} from 'node:fs/promises';
import config from '../config/networks.json' with {type:'json'};
const artifacts=JSON.parse(await readFile('public/artifacts.json','utf8'));
const provider=new JsonRpcProvider(config.lasna.rpc,5318007,{staticNetwork:true,batchMaxCount:1});
try{
 const factory=new ContractFactory(artifacts.RenewalReactive.abi,artifacts.RenewalReactive.bytecode);
 const request=await factory.getDeployTransaction({value:parseEther('0.5')});
 const gas=await provider.estimateGas({...request,from:config.wallet});
 const fee=await provider.getFeeData();const price=fee.gasPrice;
 const balance=await provider.getBalance(config.wallet);
 const output={preparedAt:new Date().toISOString(),status:'unsigned-not-broadcast',purpose:'Deploy RenewalReactive, fund with 0.5 Lasna test REACT',transaction:{from:config.wallet,to:null,chainId:5318007,data:request.data,value:'0x'+request.value.toString(16)},estimate:{gas:String(gas),gasPriceWei:String(price),approximateDeploymentGasREACT:formatEther(gas*price),initialContractFundingREACT:'0.5',walletBalanceREACT:formatEther(balance),approximateTotalREACT:formatEther(gas*price+request.value)},notes:['Prepared from actual Paris build bytecode. Not signed and not a deployed address.','The wallet must calculate fresh fees and nonce at signing time. The UI prepares this same deployment.','Deploy the Sepolia executor only after the real Lasna deployment address exists, then bind the recipient.']};
 await writeFile('evidence/unsigned-lasna-deployment.json',JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify({status:output.status,estimate:output.estimate},null,2));
}finally{provider.destroy();}
