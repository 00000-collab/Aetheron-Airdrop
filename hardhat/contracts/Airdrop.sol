// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title Airdrop
 * @dev Simple tap‑to‑earn airdrop contract for the existing SHT token.
 *      Users can claim a fixed amount after a lock period.
 *      The contract holds SHT tokens funded separately.
 */
contract Airdrop {
    IERC20 public immutable token;
    uint256 public immutable lockPeriod; // seconds
    uint256 public immutable claimAmount; // token units (including decimals)

    // Tracks the timestamp of the last claim per address
    mapping(address => uint256) public lastClaimedAt;

    event Claimed(address indexed user, uint256 amount, uint256 timestamp);

    constructor(address _token, uint256 _lockPeriod, uint256 _claimAmount) {
        require(_token != address(0), "Token address zero");
        token = IERC20(_token);
        lockPeriod = _lockPeriod;
        claimAmount = _claimAmount;
    }

    /**
     * @dev Claim the airdrop amount if the lock period has passed.
     */
    function claim() external {
        uint256 last = lastClaimedAt[msg.sender];
        require(block.timestamp >= last + lockPeriod, "Lock period not passed");

        // Transfer tokens from this contract to the caller
        require(token.transfer(msg.sender, claimAmount), "Transfer failed");
        lastClaimedAt[msg.sender] = block.timestamp;
        emit Claimed(msg.sender, claimAmount, block.timestamp);
    }
}
