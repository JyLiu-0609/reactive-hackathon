// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {ENSDeployment, IENSToken, IENSRegistry, IENSRegistrar} from "./ENSDeployment.sol";

/// @notice Single-owner, single-name, official ENSv2 Sepolia renewal vault.
/// @dev Token budget never pays native callback fees. No NFT approvals required.
contract RenewalExecutor is AbstractCallback {
    error NotOwner();
    error InvalidConfiguration();
    error WrongChain();
    error TokenOperationFailed();
    error Reentered();
    error UnexpectedENSResult();

    address public immutable owner;
    string public label;
    uint256 public version;
    bool public paused = true;
    uint64 public renewBefore;
    uint64 public duration;
    uint64 public demoAt;
    uint256 public maxPrice;
    uint256 public totalSpent;
    uint256 public renewalCount;
    uint64 public lastExpiry;
    uint256 private entered;
    uint64 public constant CALLBACK_TTL = 5 minutes;
    IENSToken public constant paymentToken = IENSToken(ENSDeployment.TOKEN);
    IENSRegistry public constant registry = IENSRegistry(ENSDeployment.REGISTRY);
    IENSRegistrar public constant registrar = IENSRegistrar(ENSDeployment.REGISTRAR);

    enum Outcome {
        Renewed,
        Paused,
        StaleVersion,
        ExpiredCallback,
        OwnerChanged,
        NotRenewable,
        TooEarly,
        QuoteTooHigh,
        InsufficientBudget
    }
    event RuleUpdated(uint256 indexed version, uint64 notBefore, bool active);
    event Execution(uint256 indexed version, Outcome outcome, uint64 oldExpiry, uint64 newExpiry, uint256 paid);
    event Deposited(uint256 amount);
    event Withdrawn(uint256 amount);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }
    modifier nonReentrant() {
        if (entered != 0) revert Reentered();
        entered = 1;
        _;
        entered = 0;
    }

    constructor(address owner_, address reactive_, string memory label_)
        payable
        AbstractCallback(IPayable(payable(ENSDeployment.PROXY)), reactive_)
    {
        if (block.chainid != ENSDeployment.SEPOLIA) revert WrongChain();
        if (owner_ == address(0) || reactive_ == address(0) || !_validLabel(bytes(label_))) {
            revert InvalidConfiguration();
        }
        if (registrar.ETH_REGISTRY() != address(registry)) revert InvalidConfiguration();
        owner = owner_;
        label = label_;
    }

    /// @param demoAt_ Zero for normal automation; otherwise a one-shot, explicitly early demo.
    function configure(uint64 before_, uint64 duration_, uint256 maxPrice_, uint64 demoAt_) external onlyOwner {
        if (
            duration_ < registrar.MIN_RENEW_DURATION() || duration_ <= before_ || maxPrice_ == 0
                || (demoAt_ != 0 && demoAt_ < block.timestamp + 60)
        ) revert InvalidConfiguration();
        if (registry.findOwner(label) != owner) revert InvalidConfiguration();
        renewBefore = before_;
        duration = duration_;
        maxPrice = maxPrice_;
        demoAt = demoAt_;
        paused = false;
        _publish();
    }

    function pause() external onlyOwner {
        paused = true;
        _publish();
    }

    function resume() external onlyOwner {
        if (duration == 0 || registry.findOwner(label) != owner) revert InvalidConfiguration();
        paused = false;
        _publish();
    }

    function deposit(uint256 amount) external onlyOwner nonReentrant {
        if (!paymentToken.transferFrom(owner, address(this), amount)) revert TokenOperationFailed();
        emit Deposited(amount);
    }

    /// @notice Owner may recover all unused tokens, even while paused or after ownership changes.
    function withdraw(uint256 amount) external onlyOwner nonReentrant {
        if (!paymentToken.transfer(owner, amount)) revert TokenOperationFailed();
        emit Withdrawn(amount);
    }

    function withdrawGas(uint256 amount) external onlyOwner nonReentrant {
        _coverDebt();
        _pay(payable(owner), amount);
    }

    function coverDebt() external {
        _coverDebt();
    }

    function currentExpiry() public view returns (uint64) {
        // IDs are mutable in ENSv2: always resolve the current ID.
        return registry.getExpiry(registry.findTokenId(label));
    }

    function nextCheckAt() public view returns (uint64) {
        if (demoAt != 0) return demoAt;
        uint64 expiry = currentExpiry();
        return expiry > renewBefore ? expiry - renewBefore : 0;
    }

    /// @notice First argument is injected with the Reactive contract address by the proxy.
    function execute(address reactive_, uint256 version_, uint64 requestedAt_)
        external
        onlyServiceProvider
        onlyCallbackSender(reactive_)
        nonReentrant
    {
        if (paused) {
            _skip(version_, Outcome.Paused, 0);
            return;
        }
        if (version_ != version) {
            _skip(version_, Outcome.StaleVersion, 0);
            return;
        }
        if (requestedAt_ > block.timestamp || block.timestamp - requestedAt_ > CALLBACK_TTL) {
            _skip(version_, Outcome.ExpiredCallback, 0);
            return;
        }
        if (registry.findOwner(label) != owner) {
            _skip(version_, Outcome.OwnerChanged, 0);
            return;
        }
        if (!registrar.isRenewable(label)) {
            _skip(version_, Outcome.NotRenewable, 0);
            return;
        }
        uint64 oldExpiry = currentExpiry();
        if (block.timestamp < nextCheckAt()) {
            _skip(version_, Outcome.TooEarly, oldExpiry);
            _publish(); // external manual renewal may have moved the real due date.
            return;
        }
        uint256 quote = registrar.getRenewPrice(label, duration, address(paymentToken));
        if (quote > maxPrice) {
            _skip(version_, Outcome.QuoteTooHigh, oldExpiry);
            return;
        }
        uint256 balance = paymentToken.balanceOf(address(this));
        if (quote > balance) {
            _skip(version_, Outcome.InsufficientBudget, oldExpiry);
            return;
        }

        // Exact, temporary allowance; registrar cannot spend the rest of the vault.
        if (!paymentToken.approve(address(registrar), quote)) revert TokenOperationFailed();
        registrar.renew(IENSRegistrar.RenewData(label, duration, bytes32(0)), address(paymentToken));
        if (!paymentToken.approve(address(registrar), 0)) revert TokenOperationFailed();
        uint64 newExpiry = currentExpiry();
        uint256 paid = balance - paymentToken.balanceOf(address(this));
        if (newExpiry != oldExpiry + duration || paid > quote || registry.findOwner(label) != owner) {
            revert UnexpectedENSResult(); // reverts ENS renewal and token payment atomically.
        }
        totalSpent += paid;
        renewalCount++;
        lastExpiry = newExpiry;
        demoAt = 0; // early demonstration is consumed exactly once.
        emit Execution(version_, Outcome.Renewed, oldExpiry, newExpiry, paid);
        _publish(); // increments version, invalidates duplicate and queued callbacks.
    }

    function _publish() internal {
        version++;
        emit RuleUpdated(version, paused ? 0 : nextCheckAt(), !paused);
    }

    function _skip(uint256 v, Outcome outcome, uint64 expiry) internal {
        emit Execution(v, outcome, expiry, expiry, 0);
    }

    function _validLabel(bytes memory s) internal pure returns (bool) {
        // v1 deliberately supports only plain normalized ASCII labels, never Unicode lookalikes.
        if (s.length < 3 || s.length > 63 || s[0] == 0x2d || s[s.length - 1] == 0x2d) return false;
        for (uint256 i; i < s.length; i++) {
            bytes1 c = s[i];
            if (!((c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c == 0x2d)) return false;
        }
        return true;
    }
}
