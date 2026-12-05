// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;
import {Test} from "forge-std/Test.sol";
import {ENSDeployment, IENSRegistrar} from "../src/ENSDeployment.sol";
import {RenewalExecutor} from "../src/RenewalExecutor.sol";
import {RenewalReactive} from "../src/RenewalReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {IReactive} from "@reactive/src/interfaces/IReactive.sol";

// Test doubles only. Production contracts always use the official addresses.
contract TokenDouble {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address a, uint256 n) external {
        balanceOf[a] += n;
    }

    function approve(address a, uint256 n) external returns (bool) {
        allowance[msg.sender][a] = n;
        return true;
    }

    function transfer(address a, uint256 n) external returns (bool) {
        balanceOf[msg.sender] -= n;
        balanceOf[a] += n;
        return true;
    }

    function transferFrom(address f, address t, uint256 n) external returns (bool) {
        allowance[f][msg.sender] -= n;
        balanceOf[f] -= n;
        balanceOf[t] += n;
        return true;
    }
}

contract RegistryDouble {
    address public user;
    uint64 public expiry;
    uint256 public id;

    function set(address u, uint64 e, uint256 i) external {
        user = u;
        expiry = e;
        id = i;
    }

    function findOwner(string calldata) external view returns (address) {
        return user;
    }

    function findTokenId(string calldata) external view returns (uint256) {
        return id;
    }

    function getExpiry(uint256 i) external view returns (uint64) {
        require(i == id, "stale token ID");
        return expiry;
    }

    function extend(uint64 d) external {
        expiry += d;
    }
}

contract RegistrarDouble {
    uint256 public quote;
    bool public renewable;
    bool public wrongExtension;
    bool public failRenew;

    function set(uint256 q, bool r, bool w, bool f) external {
        quote = q;
        renewable = r;
        wrongExtension = w;
        failRenew = f;
    }

    function ETH_REGISTRY() external pure returns (address) {
        return ENSDeployment.REGISTRY;
    }

    function MIN_RENEW_DURATION() external pure returns (uint64) {
        return 1;
    }

    function isRenewable(string calldata) external view returns (bool) {
        return renewable;
    }

    function getRenewPrice(string calldata, uint64, address) external view returns (uint256) {
        return quote;
    }

    function renew(IENSRegistrar.RenewData calldata rd, address token) external {
        require(!failRenew, "registrar failed");
        RegistryDouble(ENSDeployment.REGISTRY).extend(wrongExtension ? 1 : rd.duration);
        TokenDouble(token).transferFrom(msg.sender, address(0xBEEF), quote);
    }
}

contract SystemDouble {
    uint256 public subscriptions;
    uint256 public callbacks;
    bytes public payload;
    uint256 public chain;
    address public recipient;
    uint64 public gasLimit;

    function subscribe(uint256, address, uint256, uint256, uint256, uint256) external {
        subscriptions++;
    }

    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external {
        subscriptions--;
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 calldata c) external {
        callbacks++;
        payload = c.payload;
        chain = c.chainId;
        recipient = c.recipient;
        gasLimit = c.gasLimit;
    }

    function debt(address) external pure returns (uint256) {
        return 0;
    }
    receive() external payable {}
}

contract RenewalTest is Test {
    RenewalExecutor e;
    TokenDouble t;
    RegistryDouble registry;
    RegistrarDouble registrar;
    address user = address(0x1234);
    address reactive = address(0x5678);
    uint64 oldExpiry;

    function setUp() public {
        vm.chainId(11155111);
        vm.warp(1_800_000_000);
        vm.etch(ENSDeployment.TOKEN, address(new TokenDouble()).code);
        vm.etch(ENSDeployment.REGISTRY, address(new RegistryDouble()).code);
        vm.etch(ENSDeployment.REGISTRAR, address(new RegistrarDouble()).code);
        vm.etch(ENSDeployment.PROXY, address(new SystemDouble()).code);
        t = TokenDouble(ENSDeployment.TOKEN);
        registry = RegistryDouble(ENSDeployment.REGISTRY);
        registrar = RegistrarDouble(ENSDeployment.REGISTRAR);
        oldExpiry = uint64(block.timestamp + 365 days);
        registry.set(user, oldExpiry, 12);
        registrar.set(10e6, true, false, false);
        e = new RenewalExecutor(user, reactive, "jy26");
        t.mint(user, 100e6);
        vm.startPrank(user);
        t.approve(address(e), 100e6);
        e.deposit(100e6);
        e.configure(30 days, 365 days, 20e6, uint64(block.timestamp + 120));
        vm.stopPrank();
        vm.warp(block.timestamp + 120);
    }

    function execute(uint256 v, uint64 at) internal {
        vm.prank(ENSDeployment.PROXY);
        e.execute(reactive, v, at);
    }

    function fire() internal {
        execute(e.version(), uint64(block.timestamp));
    }

    function testRenewalChangesExpiryAndPaysExactlyOnce() public {
        uint256 v = e.version();
        fire();
        assertEq(e.currentExpiry(), oldExpiry + 365 days);
        assertEq(t.balanceOf(address(e)), 90e6);
        assertEq(t.allowance(address(e), ENSDeployment.REGISTRAR), 0);
        assertEq(e.totalSpent(), 10e6);
        assertEq(e.renewalCount(), 1);
        assertEq(e.demoAt(), 0);
        execute(v, uint64(block.timestamp));
        assertEq(e.renewalCount(), 1);
        assertEq(t.balanceOf(address(e)), 90e6);
    }

    function testFreshVersionStillCannotRenewBeforeWindow() public {
        fire();
        fire();
        assertEq(e.renewalCount(), 1);
    }

    function testPausedNeverSpends() public {
        vm.prank(user);
        e.pause();
        fire();
        assertEq(e.renewalCount(), 0);
    }

    function testPauseResumeInvalidatesQueuedCallback() public {
        uint256 v = e.version();
        vm.startPrank(user);
        e.pause();
        e.resume();
        vm.stopPrank();
        execute(v, uint64(block.timestamp));
        assertEq(e.renewalCount(), 0);
    }

    function testInsufficientBudget() public {
        vm.prank(user);
        e.withdraw(95e6);
        fire();
        assertEq(t.balanceOf(address(e)), 5e6);
        assertEq(e.renewalCount(), 0);
    }

    function testQuoteOverLimit() public {
        registrar.set(21e6, true, false, false);
        fire();
        assertEq(t.balanceOf(address(e)), 100e6);
    }

    function testOwnershipChange() public {
        registry.set(address(0x999), oldExpiry, 13);
        fire();
        assertEq(e.renewalCount(), 0);
    }

    function testNotRenewable() public {
        registrar.set(10e6, false, false, false);
        fire();
        assertEq(e.renewalCount(), 0);
    }

    function testExpiredCallback() public {
        execute(e.version(), uint64(block.timestamp - 301));
        assertEq(e.renewalCount(), 0);
    }

    function testFutureCallback() public {
        execute(e.version(), uint64(block.timestamp + 1));
        assertEq(e.renewalCount(), 0);
    }

    function testForgedDirectCallback() public {
        uint256 v = e.version();
        vm.expectRevert();
        e.execute(reactive, v, uint64(block.timestamp));
    }

    function testWrongInjectedReactiveAddress() public {
        uint256 v = e.version();
        vm.prank(ENSDeployment.PROXY);
        vm.expectRevert();
        e.execute(address(0xBAD), v, uint64(block.timestamp));
    }

    function testOnlyOwnerControlsFundsAndRules() public {
        vm.expectRevert(RenewalExecutor.NotOwner.selector);
        e.withdraw(1);
        vm.expectRevert(RenewalExecutor.NotOwner.selector);
        e.pause();
        vm.expectRevert(RenewalExecutor.NotOwner.selector);
        e.configure(1, 2, 1, 0);
        vm.expectRevert(RenewalExecutor.NotOwner.selector);
        e.deposit(1);
        vm.expectRevert(RenewalExecutor.NotOwner.selector);
        e.withdrawGas(0);
    }

    function testWithdrawWorksPausedAfterOwnershipChange() public {
        registry.set(address(0x999), oldExpiry, 13);
        vm.startPrank(user);
        e.pause();
        e.withdraw(100e6);
        vm.stopPrank();
        assertEq(t.balanceOf(user), 100e6);
    }

    function testTokenIdChangesAreResolvedAtExecution() public {
        registry.set(user, oldExpiry, 99);
        fire();
        assertEq(e.renewalCount(), 1);
    }

    function testExternalRenewalMovesDueDate() public {
        vm.prank(user);
        e.configure(30 days, 365 days, 20e6, 0);
        registry.set(user, uint64(block.timestamp + 730 days), 55);
        fire();
        assertEq(e.renewalCount(), 0);
    }

    function testNormalDueWindowRenews() public {
        vm.prank(user);
        e.configure(30 days, 365 days, 20e6, 0);
        vm.warp(oldExpiry - 30 days);
        fire();
        assertEq(e.renewalCount(), 1);
    }

    function testWrongENSResultRollsBackFundsAndExpiry() public {
        registrar.set(10e6, true, true, false);
        uint256 v = e.version();
        vm.expectRevert(RenewalExecutor.UnexpectedENSResult.selector);
        execute(v, uint64(block.timestamp));
        assertEq(e.currentExpiry(), oldExpiry);
        assertEq(t.balanceOf(address(e)), 100e6);
        assertEq(t.allowance(address(e), ENSDeployment.REGISTRAR), 0);
    }

    function testRegistrarRevertRollsBackAllowance() public {
        registrar.set(10e6, true, false, true);
        uint256 v = e.version();
        vm.expectRevert();
        execute(v, uint64(block.timestamp));
        assertEq(t.allowance(address(e), ENSDeployment.REGISTRAR), 0);
    }

    function testInvalidRulesRejected() public {
        vm.startPrank(user);
        vm.expectRevert();
        e.configure(30 days, 1 days, 10e6, 0);
        vm.expectRevert();
        e.configure(30 days, 365 days, 0, 0);
        vm.expectRevert();
        e.configure(30 days, 365 days, 10e6, 1);
        vm.stopPrank();
    }

    function testWrongChainRejected() public {
        vm.chainId(1);
        vm.expectRevert();
        new RenewalExecutor(user, reactive, "jy26");
    }

    function testUnnormalizedLabelRejected() public {
        vm.expectRevert();
        new RenewalExecutor(user, reactive, "JY26");
    }

    function testFuzzNeverExceedsPriceLimit(uint96 q) public {
        registrar.set(q, true, false, false);
        fire();
        if (q > 20e6) {
            assertEq(e.totalSpent(), 0);
            assertEq(e.renewalCount(), 0);
        } else {
            assertLe(e.totalSpent(), 20e6);
            assertEq(e.renewalCount(), 1);
        }
    }
}

contract ReactiveTest is Test {
    address constant SYSTEM = 0x8888888888888888888888888888888888888888;
    RenewalReactive r;
    SystemDouble s;
    address executor = address(0x123);

    function setUp() public {
        vm.chainId(5318007);
        vm.warp(1_800_000_000);
        vm.etch(SYSTEM, address(new SystemDouble()).code);
        s = SystemDouble(payable(SYSTEM));
        r = new RenewalReactive();
        r.bindExecutor(executor);
    }

    function rule(uint256 v, uint64 due, bool active) internal {
        IReactive.LogRecord memory l;
        l.chainId = 11155111;
        l.contractAddress = executor;
        l.topic0 = r.RULE_TOPIC();
        l.topic1 = v;
        l.opCode = 2;
        l.data = abi.encode(due, active);
        vm.prank(SYSTEM);
        r.react(l);
    }

    function cron() internal {
        IReactive.LogRecord memory l;
        l.chainId = 5318007;
        l.contractAddress = r.CRON_SOURCE();
        l.topic0 = r.CRON_TOPIC();
        l.opCode = 2;
        vm.prank(SYSTEM);
        r.react(l);
    }

    function testSystemOnlyRejectsForgedLog() public {
        IReactive.LogRecord memory l;
        vm.expectRevert();
        r.react(l);
    }

    /// @dev Captured live Cron100 receipt and normalized SYSTEM trigger at Lasna block 9927500.
    function testCapturedLiveCronLogRequestsCallback() public {
        vm.warp(1796381012);
        rule(1, 1796380920, true);
        IReactive.LogRecord memory l;
        l.chainId = 5318007;
        l.contractAddress = 0x0000000000000000000000000000000000fffFfF;
        l.topic0 = 0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70;
        l.topic1 = 9927500;
        l.data = hex"";
        l.blockNumber = 9927500;
        l.opCode = 2;
        l.blockHash = 0x55494cca9839d965218f6effa96df0a25d20c8830874f27521546d2daa282c03;
        l.txHash = 0x4e5652caf6d40812da8ce7615bc3845740dcadb2ca93b15ab5ddf5aa477a31f1;
        l.logIndex = 2;
        vm.prank(SYSTEM);
        r.react(l);
        assertEq(s.callbacks(), 1);
        assertEq(r.requestCount(), 1);
    }

    function testNonIndexedCronShapeIsIgnored() public {
        rule(1, 0, true);
        IReactive.LogRecord memory l;
        l.chainId = 5318007;
        l.contractAddress = r.CRON_SOURCE();
        l.topic0 = r.CRON_TOPIC();
        l.opCode = 1;
        l.data = abi.encode(uint256(9927500));
        vm.prank(SYSTEM);
        r.react(l);
        assertEq(s.callbacks(), 0);
    }

    function testCronRequestsTypedCallbackWithIdentityPlaceholder() public {
        rule(1, uint64(block.timestamp + 120), true);
        cron();
        assertEq(s.callbacks(), 0);
        vm.warp(block.timestamp + 120);
        cron();
        assertEq(s.callbacks(), 1);
        assertEq(s.chain(), 11155111);
        assertEq(s.recipient(), executor);
        assertEq(s.gasLimit(), 1_000_000);
        assertEq(
            s.payload(),
            abi.encodeWithSignature("execute(address,uint256,uint64)", address(0), 1, uint64(block.timestamp))
        );
        cron();
        assertEq(s.callbacks(), 1);
        vm.warp(block.timestamp + 600);
        cron();
        assertEq(s.callbacks(), 2);
    }

    function testOldAndDuplicateRuleCannotReactivate() public {
        rule(2, 0, false);
        rule(1, 0, true);
        rule(2, 0, true);
        cron();
        assertEq(s.callbacks(), 0);
        assertFalse(r.enabled());
    }

    function testPauseUnsubscribesCron() public {
        rule(1, 0, true);
        assertEq(s.subscriptions(), 2);
        rule(2, 0, false);
        assertEq(s.subscriptions(), 1);
        cron();
        assertEq(s.callbacks(), 0);
    }

    function testOwnerStopCron() public {
        rule(1, 0, true);
        r.stopCron();
        assertFalse(r.cronSubscribed());
        cron();
        assertEq(s.callbacks(), 0);
    }

    function testOwnerCanRecoverNativeExecutionFunding() public {
        address user = address(0x9911);
        vm.deal(user, 1 ether);
        vm.prank(user);
        RenewalReactive local = new RenewalReactive{value: 0.5 ether}();
        vm.prank(user);
        local.withdrawGas(0.5 ether);
        assertEq(user.balance, 1 ether);
        assertEq(address(local).balance, 0);
    }

    function testDistantExpiryUsesSlowCronAndSwitchesForDemo() public {
        rule(1, uint64(block.timestamp + 365 days), true);
        assertEq(r.cronTopic(), r.SLOW_CRON_TOPIC());
        assertEq(s.subscriptions(), 2);
        rule(2, uint64(block.timestamp + 120), true);
        assertEq(r.cronTopic(), r.CRON_TOPIC());
        assertEq(s.subscriptions(), 2);
    }

    function testRecipientCanOnlyBeBoundOnce() public {
        vm.expectRevert();
        r.bindExecutor(address(3));
    }

    function testUnauthorizedStopRejected() public {
        vm.prank(address(9));
        vm.expectRevert();
        r.stopCron();
    }

    function testMismatchedSourceIgnored() public {
        IReactive.LogRecord memory l;
        l.chainId = 1;
        l.contractAddress = executor;
        l.topic0 = r.RULE_TOPIC();
        l.topic1 = 1;
        l.opCode = 2;
        l.data = abi.encode(uint64(0), true);
        vm.prank(SYSTEM);
        r.react(l);
        assertEq(r.version(), 0);
    }
}
