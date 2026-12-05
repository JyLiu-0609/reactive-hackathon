// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

import {AbstractReactive} from "@reactive/src/base/AbstractReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {ENSDeployment} from "./ENSDeployment.sol";

/// @notice Rules travel via Sepolia logs. Only the Sepolia executor reads ENS state.
contract RenewalReactive is AbstractReactive {
    error NotOwner();
    error InvalidConfiguration();
    address public immutable owner;
    address public executor;
    uint256 public version;
    uint64 public notBefore;
    uint64 public lastRequestAt;
    bool public enabled;
    bool public cronSubscribed;
    uint256 public cronTopic;
    uint256 public requestCount;
    address public constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;
    uint256 public constant CRON_TOPIC = 0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70;
    uint256 public constant SLOW_CRON_TOPIC = 0xd214e1d84db704ed42d37f538ea9bf71e44ba28bc1cc088b2f5deca654677a56;
    uint256 public constant RULE_TOPIC = uint256(keccak256("RuleUpdated(uint256,uint64,bool)"));
    uint64 public constant RETRY_INTERVAL = 10 minutes;
    /// @notice Live Lasna Cron events index the block number: LOG2, empty data.
    uint256 public constant CRON_LOG_TOPICS = 2;
    event RecipientBound(address executor);
    event CallbackRequested(uint256 indexed version, uint64 requestedAt, uint256 requestNumber);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() payable {
        if (block.chainid != ENSDeployment.LASNA) revert InvalidConfiguration();
        owner = msg.sender;
    }

    /// @notice Deploy Reactive first, executor second, then bind once. No predicted addresses.
    function bindExecutor(address executor_) external onlyOwner {
        if (executor != address(0) || executor_ == address(0)) revert InvalidConfiguration();
        executor = executor_;
        SYSTEM.subscribe(
            ENSDeployment.SEPOLIA, executor_, RULE_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        emit RecipientBound(executor_);
    }

    /// @notice Stops Cron charges on Lasna too. Sepolia pause independently blocks queued callbacks.
    function stopCron() external onlyOwner {
        enabled = false;
        _cron(false);
    }

    function coverDebt() external {
        _coverDebt();
    }

    function withdrawGas(uint256 amount) external onlyOwner {
        _coverDebt();
        _pay(payable(owner), amount);
    }

    function react(LogRecord calldata log_) external onlySystem {
        if (executor == address(0)) return;
        if (
            log_.chainId == ENSDeployment.SEPOLIA && log_.contractAddress == executor && log_.topic0 == RULE_TOPIC
                && log_.opCode == 2 && log_.data.length == 64
        ) {
            if (log_.topic1 <= version) return; // ignore duplicate and out-of-order rule events.
            (uint64 due, bool active) = abi.decode(log_.data, (uint64, bool));
            version = log_.topic1;
            notBefore = due;
            enabled = active;
            lastRequestAt = 0;
            _cron(active);
        } else if (
            enabled && log_.chainId == block.chainid && log_.contractAddress == CRON_SOURCE && log_.topic0 == cronTopic
                && log_.opCode == CRON_LOG_TOPICS && log_.data.length == 0 && block.timestamp >= notBefore
                && (lastRequestAt == 0 || block.timestamp >= lastRequestAt + RETRY_INTERVAL)
        ) {
            lastRequestAt = uint64(block.timestamp);
            requestCount++;
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: ENSDeployment.SEPOLIA,
                    recipient: executor,
                    gasLimit: 1_000_000,
                    payload: abi.encodeWithSignature(
                        "execute(address,uint256,uint64)", address(0), version, lastRequestAt
                    )
                })
            );
            emit CallbackRequested(version, lastRequestAt, requestCount);
        }
    }

    function _cron(bool active) internal {
        // Use the slowest practical tick for distant real expiries; demos use Cron100.
        uint256 topic = notBefore > block.timestamp + 1 days ? SLOW_CRON_TOPIC : CRON_TOPIC;
        if (active == cronSubscribed && (!active || topic == cronTopic)) return;
        if (cronSubscribed) {
            SYSTEM.unsubscribe(block.chainid, CRON_SOURCE, cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
        cronSubscribed = active;
        cronTopic = topic;
        if (active) {
            SYSTEM.subscribe(block.chainid, CRON_SOURCE, topic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
    }
}
