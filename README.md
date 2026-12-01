# Shahzaib Token (SHT) & Airdrop DApp

Full-stack ERC-20 Token DApp + Off-Chain Tap-to-Earn Airdrop portal on **Sepolia Testnet** (`chainId: 11155111`).

- **Token**: `Shahzaib Token` (`SHT`), 18 decimals, capped at `1,000,000 SHT` (`ShahzaibToken.sol`)
- **Distributor**: EIP-712 signature-verified claim contract (`AirdropDistributor.sol`)

> **Deprecated Contract Note**: The earlier `0x12D2d7084dBb0f769F71692ab8E4e4D3a0Cd7ef6` contract ("My Token / MTK") is deprecated and no longer used by this application.

## 1. Environment Setup

1. **Install dependencies**:
   ```powershell
   npm.cmd install
   npm.cmd --prefix hardhat install
   npm.cmd --prefix backend install
   npm.cmd --prefix frontend install
   ```

2. **Fill environment variables** (never commit `.env` files):
   - `hardhat/.env` (from `hardhat/.env.example`): `SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY` (fresh test wallet), `ETHERSCAN_API_KEY`, `DISTRIBUTOR_SIGNER_ADDRESS`
   - `backend/.env` (from `backend/.env.example`): `SEPOLIA_RPC_URL`, `BACKEND_SIGNER_PRIVATE_KEY` (separate key used only to sign claims), `ADMIN_ADDRESS`, `JWT_SECRET`
   - `frontend/.env` (from `frontend/.env.example`): `VITE_API_URL=http://localhost:4000`, `VITE_CHAIN_ID=11155111`

## 2. Sepolia Faucet & MetaMask Setup

- **Network**: Sepolia Testnet
- **RPC URL**: `https://rpc.sepolia.org` (or your Infura URL)
- **Chain ID**: `11155111`
- **Currency Symbol**: `ETH`
- Get free Sepolia test ETH from `https://sepoliafaucet.com` before deploying or claiming.

## 3. Compile, Test & Deploy to Sepolia

```powershell
# Compile & run Hardhat + Chai tests with gas report
cd hardhat
$env:REPORT_GAS="true"
npx.cmd hardhat test

# Deploy ShahzaibToken + AirdropDistributor to Sepolia, verify on Etherscan,
# and write addresses + ABIs to shared/deployments.json
npx.cmd hardhat run scripts/deploy.js --network sepolia
```

## 4. Funding the Distributor (Owner)

1. Connect MetaMask with the owner wallet on `http://localhost:5173/owner`.
2. In **Distributor Admin**, enter the SHT allocation (e.g. `50000`) and click **Fund Distributor**.
3. Confirm the `mint(distributorAddress, amount)` transaction in MetaMask.

## 5. Run the App & Backend Tests

```powershell
# Start Backend (4000) and Frontend (5173) together from root:
npm.cmd run dev

# Run backend API tests:
cd backend
npm.cmd test
```
