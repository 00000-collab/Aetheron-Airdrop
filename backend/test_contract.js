const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');
const RPC_URL = 'https://sepolia.infura.io/v3/d4ab54710daa4ba988292a792aecf673';
const CONTRACT_ADDRESS = '0x12D2d7084dBb0f769F71692ab8E4e4D3a0Cd7ef6';
(async () => {
  try {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const code = await provider.getCode(CONTRACT_ADDRESS);
    console.log('Bytecode length:', code.length);
    const abiPath = path.resolve(__dirname, '..', '..', 'hardhat', 'y', 'ignition', 'deployments', 'chain-11155111', 'artifacts', 'MytokenModule#Mytoken.json');
    console.log('ABI path:', abiPath);
    const artifact = JSON.parse(fs.readFileSync(abiPath, 'utf8'));
    const contract = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, provider);
    const name = await contract.name();
    console.log('name:', name);
    const symbol = await contract.symbol();
    console.log('symbol:', symbol);
    const decimals = await contract.decimals();
    console.log('decimals:', decimals.toString());
    const totalSupply = await contract.totalSupply();
    console.log('totalSupply:', totalSupply.toString());
    const maxSupply = await contract.maxSupply();
    console.log('maxSupply:', maxSupply.toString());
    // Check optional functions
    try { const paused = await contract.paused(); console.log('paused:', paused); } catch(e){ console.error('paused error', e.message); }
    try { const owner = await contract.owner(); console.log('owner:', owner); } catch(e){ console.error('owner error', e.message); }
  } catch (err) {
    console.error('Error:', err);
  }
})();