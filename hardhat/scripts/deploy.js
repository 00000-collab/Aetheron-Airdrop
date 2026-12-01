const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function verifyContract(address, constructorArguments) {
  if (!process.env.ETHERSCAN_API_KEY) {
    console.log(`Skipping Etherscan verification for ${address} (ETHERSCAN_API_KEY not set).`);
    return;
  }
  try {
    await hre.run("verify:verify", {
      address,
      constructorArguments,
    });
    console.log(`Verified ${address} on Etherscan.`);
  } catch (err) {
    if (String(err.message).toLowerCase().includes("already verified")) {
      console.log(`${address} is already verified on Etherscan.`);
    } else {
      console.warn(`Verification warning for ${address}:`, err.message);
    }
  }
}

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account configured. Set DEPLOYER_PRIVATE_KEY in hardhat/.env");
  }

  const signerAddress = process.env.DISTRIBUTOR_SIGNER_ADDRESS || deployer.address;
  const perWalletCap = hre.ethers.parseEther(process.env.PER_WALLET_CAP || "5000");
  const globalCap = hre.ethers.parseEther(process.env.GLOBAL_CAP || "250000");
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Number(process.env.WINDOW_START || now);
  const windowEnd = Number(process.env.WINDOW_END || now + 30 * 24 * 3600);

  console.log("Deploying with account:", deployer.address);
  console.log("Backend signer address:", signerAddress);

  // 1. Deploy ShahzaibToken
  const Token = await hre.ethers.getContractFactory("ShahzaibToken");
  const token = await Token.deploy(deployer.address);
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log("ShahzaibToken deployed to:", tokenAddress);

  const tokenDeployTx = token.deploymentTransaction();
  if (tokenDeployTx) await tokenDeployTx.wait(2);

  // 2. Deploy AirdropDistributor
  const Distributor = await hre.ethers.getContractFactory("AirdropDistributor");
  const distArgs = [
    tokenAddress,
    signerAddress,
    deployer.address,
    perWalletCap,
    globalCap,
    windowStart,
    windowEnd,
  ];
  const distributor = await Distributor.deploy(...distArgs);
  await distributor.waitForDeployment();
  const distributorAddress = await distributor.getAddress();
  console.log("AirdropDistributor deployed to:", distributorAddress);

  const distDeployTx = distributor.deploymentTransaction();
  if (distDeployTx) await distDeployTx.wait(2);

  // 3. Optional initial mint to distributor
  const initialMint = Number(process.env.INITIAL_DISTRIBUTOR_MINT || "0");
  if (initialMint > 0) {
    const mintAmount = hre.ethers.parseEther(String(initialMint));
    const tx = await token.mint(distributorAddress, mintAmount);
    await tx.wait(1);
    console.log(`Minted ${initialMint} SHT to AirdropDistributor (${distributorAddress})`);
  }

  // 4. Verify on Etherscan
  await verifyContract(tokenAddress, [deployer.address]);
  await verifyContract(distributorAddress, distArgs);

  // 5. Write shared deployments.json for frontend + backend
  const tokenArtifact = await hre.artifacts.readArtifact("ShahzaibToken");
  const distArtifact = await hre.artifacts.readArtifact("AirdropDistributor");
  const network = await hre.ethers.provider.getNetwork();

  const outPath = path.resolve(__dirname, "..", "..", "shared", "deployments.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        chainId: Number(network.chainId),
        network: hre.network.name,
        tokenAddress,
        distributorAddress,
        tokenAbi: tokenArtifact.abi,
        distributorAbi: distArtifact.abi,
      },
      null,
      2
    )
  );
  console.log("Wrote shared deployment config to:", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
