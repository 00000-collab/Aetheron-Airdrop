import { useEffect, useState } from 'react';
import { ethers } from 'ethers';
import contractAbi from '../abi/Mytoken.json';

// Deployed contract address (Sepolia)
const CONTRACT_ADDRESS = '0x12D2d7084dBb0f769F71692ab8E4e4D3a0Cd7ef6';
const SEPOLIA_CHAIN_ID = 11155111;

/**
 * Hook to provide contract instances.
 * Returns:
 *   - provider: ethers Provider (read‑only)
 *   - signer: ethers Signer (if wallet connected)
 *   - contract: contract connected with signer (if connected)
 *   - contractRead: contract with provider (read‑only)
 *   - decimals: token decimals (fetched once)
 *   - hasFunction(name): boolean – checks ABI for function
 *   - error: any error messages
 */
export default function useContract() {
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [contract, setContract] = useState(null);
  const [contractRead, setContractRead] = useState(null);
  const [decimals, setDecimals] = useState(null);
  const [error, setError] = useState(null);

  // Initialise provider, read‑only contract, and signer‑connected contract
  useEffect(() => {
    const init = async () => {
      if (!window.ethereum) {
        setError('MetaMask not installed');
        return;
      }
      try {
        const prov = new ethers.BrowserProvider(window.ethereum);
        setProvider(prov);
        // read‑only contract
        const readOnly = new ethers.Contract(CONTRACT_ADDRESS, contractAbi, prov);
        setContractRead(readOnly);
        // fetch decimals for amount conversion
        try {
          const dec = await readOnly.decimals();
          setDecimals(dec);
        } catch (e) {
          console.error('Failed to fetch decimals', e);
        }
        // signer‑connected contract (will prompt MetaMask when needed)
        const signerObj = await prov.getSigner();
        setSigner(signerObj);
        const signed = new ethers.Contract(CONTRACT_ADDRESS, contractAbi, signerObj);
        setContract(signed);
      } catch (e) {
        console.error('Provider init error', e);
        setError('Failed to initialise provider');
      }
    };
    init();
  }, []);

  // No‑op connectSigner kept for compatibility
  const connectSigner = async (account) => {
    return;
  };

  const hasFunction = (funcName) => {
    try {
      contractRead?.interface?.getFunction(funcName);
      return true;
    } catch (_) {
      return false;
    }
  };

  return { provider, signer, contract, contractRead, decimals, error, connectSigner, hasFunction };
}
