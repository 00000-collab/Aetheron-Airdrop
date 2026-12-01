// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title AirdropDistributor
 * @notice Distributes SHT tokens to eligible Tap-to-Earn users using EIP-712 signatures
 *         issued by a dedicated backend signer.
 */
contract AirdropDistributor is EIP712, ReentrancyGuard, Pausable, Ownable2Step {
    using SafeERC20 for IERC20;

    bytes32 public constant CLAIM_TYPEHASH =
        keccak256("Claim(address user,uint256 amount,uint256 nonce,uint256 deadline)");

    IERC20 public immutable token;
    address public signer;
    uint256 public perWalletCap;
    uint256 public globalCap;
    uint256 public totalClaimed;
    uint256 public windowStart;
    uint256 public windowEnd;

    mapping(address => uint256) public nonces;
    mapping(address => uint256) public claimedBy;

    event Claimed(address indexed user, uint256 amount, uint256 nonce);
    event SignerUpdated(address indexed oldSigner, address indexed newSigner);
    event WindowUpdated(uint256 start, uint256 end);
    event CapsUpdated(uint256 perWalletCap, uint256 globalCap);
    event UnclaimedWithdrawn(address indexed to, uint256 amount);

    error ZeroAddress();
    error InvalidAmount();
    error InvalidWindow();
    error OutsideClaimWindow();
    error SignatureExpired();
    error InvalidNonce();
    error InvalidSignature();
    error PerWalletCapExceeded();
    error GlobalCapExceeded();
    error WindowNotEnded();

    constructor(
        address tokenAddress,
        address initialSigner,
        address initialOwner,
        uint256 _perWalletCap,
        uint256 _globalCap,
        uint256 _windowStart,
        uint256 _windowEnd
    ) EIP712("SHT Airdrop Distributor", "1") Ownable(initialOwner) {
        if (tokenAddress == address(0) || initialSigner == address(0)) revert ZeroAddress();
        if (_windowEnd <= _windowStart) revert InvalidWindow();
        token = IERC20(tokenAddress);
        signer = initialSigner;
        perWalletCap = _perWalletCap;
        globalCap = _globalCap;
        windowStart = _windowStart;
        windowEnd = _windowEnd;
    }

    /**
     * @notice Claim SHT tokens with an EIP-712 signature from `signer`.
     *         Bound to (msg.sender, amount, nonce, deadline, chainId, address(this)).
     */
    function claim(
        uint256 amount,
        uint256 nonce,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant whenNotPaused {
        if (amount == 0) revert InvalidAmount();
        if (block.timestamp < windowStart || block.timestamp > windowEnd) revert OutsideClaimWindow();
        if (block.timestamp > deadline) revert SignatureExpired();
        if (nonce != nonces[msg.sender]) revert InvalidNonce();
        if (claimedBy[msg.sender] + amount > perWalletCap) revert PerWalletCapExceeded();
        if (totalClaimed + amount > globalCap) revert GlobalCapExceeded();

        bytes32 structHash = keccak256(
            abi.encode(CLAIM_TYPEHASH, msg.sender, amount, nonce, deadline)
        );
        bytes32 digest = _hashTypedDataV4(structHash);
        address recovered = ECDSA.recover(digest, signature);
        if (recovered != signer) revert InvalidSignature();

        nonces[msg.sender] = nonce + 1;
        claimedBy[msg.sender] += amount;
        totalClaimed += amount;

        token.safeTransfer(msg.sender, amount);
        emit Claimed(msg.sender, amount, nonce);
    }

    function setSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert ZeroAddress();
        address old = signer;
        signer = newSigner;
        emit SignerUpdated(old, newSigner);
    }

    function setWindow(uint256 start, uint256 end) external onlyOwner {
        if (end <= start) revert InvalidWindow();
        windowStart = start;
        windowEnd = end;
        emit WindowUpdated(start, end);
    }

    function setCaps(uint256 _perWalletCap, uint256 _globalCap) external onlyOwner {
        perWalletCap = _perWalletCap;
        globalCap = _globalCap;
        emit CapsUpdated(_perWalletCap, _globalCap);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice Withdraw remaining unclaimed SHT after windowEnd. Owner only.
     */
    function withdrawUnclaimed(address to) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (block.timestamp <= windowEnd) revert WindowNotEnded();
        uint256 bal = token.balanceOf(address(this));
        if (bal == 0) revert InvalidAmount();
        token.safeTransfer(to, bal);
        emit UnclaimedWithdrawn(to, bal);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
