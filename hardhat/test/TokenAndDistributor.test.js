const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("ShahzaibToken & AirdropDistributor", function () {
  const MAX_CAP = ethers.parseEther("1000000");
  const PER_WALLET_CAP = ethers.parseEther("500");
  const GLOBAL_CAP = ethers.parseEther("10000");

  async function signClaim({ signer, distributor, user, amount, nonce, deadline }) {
    const net = await ethers.provider.getNetwork();
    const domain = {
      name: "SHT Airdrop Distributor",
      version: "1",
      chainId: net.chainId,
      verifyingContract: await distributor.getAddress(),
    };
    const types = {
      Claim: [
        { name: "user", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    };
    const value = { user, amount, nonce, deadline };
    return signer.signTypedData(domain, types, value);
  }

  describe("ShahzaibToken", function () {
    it("has correct metadata, 0 initial supply, and 1,000,000 SHT cap", async function () {
      const [owner] = await ethers.getSigners();
      const Token = await ethers.getContractFactory("ShahzaibToken");
      const token = await Token.deploy(owner.address);

      expect(await token.name()).to.equal("AETHERON TOKEN");
      expect(await token.symbol()).to.equal("ATH");
      expect(await token.decimals()).to.equal(18);
      expect(await token.totalSupply()).to.equal(0n);
      expect(await token.cap()).to.equal(MAX_CAP);
      expect(await token.owner()).to.equal(owner.address);
    });

    it("allows owner to mint within cap, rejects non-owner and over-cap", async function () {
      const [owner, alice] = await ethers.getSigners();
      const Token = await ethers.getContractFactory("ShahzaibToken");
      const token = await Token.deploy(owner.address);

      await token.mint(alice.address, ethers.parseEther("1000"));
      expect(await token.balanceOf(alice.address)).to.equal(ethers.parseEther("1000"));

      await expect(
        token.connect(alice).mint(alice.address, ethers.parseEther("1"))
      ).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");

      await expect(
        token.mint(alice.address, MAX_CAP)
      ).to.be.revertedWithCustomError(token, "ERC20ExceededCap");
    });

    it("supports burn, pause/unpause, and 2-step ownership transfer", async function () {
      const [owner, alice, bob] = await ethers.getSigners();
      const Token = await ethers.getContractFactory("ShahzaibToken");
      const token = await Token.deploy(owner.address);

      await token.mint(alice.address, ethers.parseEther("100"));
      await token.connect(alice).burn(ethers.parseEther("25"));
      expect(await token.balanceOf(alice.address)).to.equal(ethers.parseEther("75"));

      await token.pause();
      await expect(
        token.connect(alice).transfer(bob.address, ethers.parseEther("10"))
      ).to.be.revertedWithCustomError(token, "EnforcedPause");

      await token.unpause();
      await token.connect(alice).transfer(bob.address, ethers.parseEther("10"));
      expect(await token.balanceOf(bob.address)).to.equal(ethers.parseEther("10"));

      // Ownable2Step
      await token.transferOwnership(alice.address);
      expect(await token.owner()).to.equal(owner.address);
      await token.connect(alice).acceptOwnership();
      expect(await token.owner()).to.equal(alice.address);
    });
  });

  describe("AirdropDistributor", function () {
    async function deployFixture() {
      const [owner, backendSigner, alice, bob, attacker] = await ethers.getSigners();
      const Token = await ethers.getContractFactory("ShahzaibToken");
      const token = await Token.deploy(owner.address);

      const now = await time.latest();
      const windowStart = now - 60;
      const windowEnd = now + 7 * 24 * 3600;

      const Dist = await ethers.getContractFactory("AirdropDistributor");
      const distributor = await Dist.deploy(
        await token.getAddress(),
        backendSigner.address,
        owner.address,
        PER_WALLET_CAP,
        GLOBAL_CAP,
        windowStart,
        windowEnd
      );

      await token.mint(await distributor.getAddress(), GLOBAL_CAP);
      return { token, distributor, owner, backendSigner, alice, bob, attacker, windowStart, windowEnd };
    }

    it("processes a valid EIP-712 claim and prevents replay", async function () {
      const { token, distributor, backendSigner, alice } = await deployFixture();
      const amount = ethers.parseEther("100");
      const deadline = (await time.latest()) + 600;
      const sig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount,
        nonce: 0,
        deadline,
      });

      await expect(distributor.connect(alice).claim(amount, 0, deadline, sig))
        .to.emit(distributor, "Claimed")
        .withArgs(alice.address, amount, 0);

      expect(await token.balanceOf(alice.address)).to.equal(amount);
      expect(await distributor.nonces(alice.address)).to.equal(1n);
      expect(await distributor.claimedBy(alice.address)).to.equal(amount);

      // Replay with same nonce/signature must fail
      await expect(
        distributor.connect(alice).claim(amount, 0, deadline, sig)
      ).to.be.revertedWithCustomError(distributor, "InvalidNonce");
    });

    it("rejects expired signature, wrong signer, and wrong user", async function () {
      const { distributor, backendSigner, alice, bob, attacker } = await deployFixture();
      const amount = ethers.parseEther("50");
      const pastDeadline = (await time.latest()) - 10;

      const expiredSig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount,
        nonce: 0,
        deadline: pastDeadline,
      });
      await expect(
        distributor.connect(alice).claim(amount, 0, pastDeadline, expiredSig)
      ).to.be.revertedWithCustomError(distributor, "SignatureExpired");

      const futureDeadline = (await time.latest()) + 600;
      const wrongSignerSig = await signClaim({
        signer: attacker,
        distributor,
        user: alice.address,
        amount,
        nonce: 0,
        deadline: futureDeadline,
      });
      await expect(
        distributor.connect(alice).claim(amount, 0, futureDeadline, wrongSignerSig)
      ).to.be.revertedWithCustomError(distributor, "InvalidSignature");

      const aliceSig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount,
        nonce: 0,
        deadline: futureDeadline,
      });
      // Bob trying to use Alice's signature fails InvalidSignature
      await expect(
        distributor.connect(bob).claim(amount, 0, futureDeadline, aliceSig)
      ).to.be.revertedWithCustomError(distributor, "InvalidSignature");
    });

    it("enforces per-wallet cap, global cap, double-claim cap, and pause", async function () {
      const { distributor, backendSigner, alice, owner } = await deployFixture();
      const deadline = (await time.latest()) + 600;

      // Over per-wallet cap
      const tooMuch = ethers.parseEther("501");
      const overSig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount: tooMuch,
        nonce: 0,
        deadline,
      });
      await expect(
        distributor.connect(alice).claim(tooMuch, 0, deadline, overSig)
      ).to.be.revertedWithCustomError(distributor, "PerWalletCapExceeded");

      // Valid claim of full cap 500
      const fullSig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount: PER_WALLET_CAP,
        nonce: 0,
        deadline,
      });
      await distributor.connect(alice).claim(PER_WALLET_CAP, 0, deadline, fullSig);

      // Second claim exceeds per-wallet cap
      const secondSig = await signClaim({
        signer: backendSigner,
        distributor,
        user: alice.address,
        amount: ethers.parseEther("1"),
        nonce: 1,
        deadline,
      });
      await expect(
        distributor.connect(alice).claim(ethers.parseEther("1"), 1, deadline, secondSig)
      ).to.be.revertedWithCustomError(distributor, "PerWalletCapExceeded");

      // Global cap check via setCaps
      await distributor.connect(owner).setCaps(ethers.parseEther("1000"), ethers.parseEther("500"));
      await expect(
        distributor.connect(alice).claim(ethers.parseEther("1"), 1, deadline, secondSig)
      ).to.be.revertedWithCustomError(distributor, "GlobalCapExceeded");

      // Pause check
      await distributor.connect(owner).pause();
      await expect(
        distributor.connect(alice).claim(ethers.parseEther("1"), 1, deadline, secondSig)
      ).to.be.revertedWithCustomError(distributor, "EnforcedPause");
    });

    it("supports admin setSigner, setWindow, and withdrawUnclaimed after windowEnd", async function () {
      const { token, distributor, owner, alice, bob, windowEnd } = await deployFixture();

      await expect(distributor.connect(owner).setSigner(alice.address))
        .to.emit(distributor, "SignerUpdated");

      await expect(
        distributor.connect(owner).withdrawUnclaimed(bob.address)
      ).to.be.revertedWithCustomError(distributor, "WindowNotEnded");

      await time.increaseTo(windowEnd + 10);
      await expect(distributor.connect(owner).withdrawUnclaimed(bob.address))
        .to.emit(distributor, "UnclaimedWithdrawn")
        .withArgs(bob.address, GLOBAL_CAP);
      expect(await token.balanceOf(bob.address)).to.equal(GLOBAL_CAP);
    });
  });
});
