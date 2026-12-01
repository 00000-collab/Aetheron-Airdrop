const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const RPC_URL = process.env.SEPOLIA_RPC_URL || 'https://sepolia.infura.io/v3/d4ab54710daa4ba988292a792aecf673';
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || '0x12D2d7084dBb0f769F71692ab8E4e4D3a0Cd7ef6';
(async () => {
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const abiPath = path.resolve(__dirname, '..', '..', 'hardhat', 'y', 'ignition', 'deployments', 'chain-11155111', 'artifacts', 'MytokenModule#Mytoken.json');
  const artifact = JSON.parse(fs.readFileSync(abiPath, 'utf8'));
  const contract = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, provider);
  const calls = [
    {name: 'name', fn: () => contract.name()},
    {name: 'symbol', fn: () => contract.symbol()},
    {name: 'decimals', fn: () => contract.decimals()},
    {name: 'totalSupply', fn: () => contract.totalSupply()},
    {name: 'maxSupply', fn: () => contract.maxSupply()},
    {name: 'paused', fn: () => contract.paused()},
    {name: 'owner', fn: () => contract.owner()},
  ];
  for (const c of calls) {
    try {
      const val = await c.fn();
      console.log(c.name, ':', typeof val === 'bigint' ? val.toString() : val);
    } catch (e) {
      console.error(c.name, 'error:', e.message);
    }
  }
})();
