// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Capped.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";

/**
 * @title ShahzaibToken (SHT)
 * @notice Capped, burnable, pausable ERC-20 token with 2-step ownership transfer.
 *         Mints 0 tokens at deployment; owner may mint up to 1,000,000 SHT.
 */
contract ShahzaibToken is ERC20, ERC20Burnable, ERC20Pausable, ERC20Capped, Ownable2Step {
    uint256 public constant MAX_CAP = 1_000_000 * 10 ** 18;

    constructor(address initialOwner)
        ERC20("AETHERON TOKEN", "ATH")
        ERC20Capped(MAX_CAP)
        Ownable(initialOwner)
    {}

    /**
     * @notice Mint SHT tokens to `to`, respecting MAX_CAP. Owner only.
     */
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    /**
     * @notice Pause all token transfers, mints, and burns. Owner only.
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause token transfers, mints, and burns. Owner only.
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    function _update(address from, address to, uint256 value)
        internal
        override(ERC20, ERC20Pausable, ERC20Capped)
    {
        super._update(from, to, value);
    }
}
