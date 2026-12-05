// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;
import {Test} from "forge-std/Test.sol";
import {ENSDeployment, IENSRegistrar, IENSRegistry, IENSToken} from "../src/ENSDeployment.sol";
import {RenewalExecutor} from "../src/RenewalExecutor.sol";

interface IForkRegistrar is IENSRegistrar {
    function makeCommitment(string calldata, address, bytes32, address, address, uint64, bytes32)
        external
        pure
        returns (bytes32);
    function commit(bytes32) external;
    function register(string calldata, address, bytes32, address, address, uint64, address, bytes32)
        external
        returns (uint256);
    function MIN_COMMITMENT_AGE() external view returns (uint64);
    function getRegisterPrice(string calldata, uint64, address) external view returns (uint256, uint256);
    function rentPriceOracle() external view returns (address);
}

interface IForkToken is IENSToken {
    function mint(address, uint256) external;
}

interface IForkOracle {
    function isPaymentToken(address) external view returns (bool);
}

/// @notice Real official deployed bytecode on a local fork; never claims to be a live transaction.
contract ENSForkTest is Test {
    function testOfficialENSv2RegistrationAndExecutorRenewalOnFork() public {
        string memory rpc = vm.envOr("SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc, vm.envOr("SEPOLIA_FORK_BLOCK", uint256(12268539)));
        assertEq(block.chainid, 11155111);
        IForkRegistrar registrar = IForkRegistrar(ENSDeployment.REGISTRAR);
        IENSRegistry registry = IENSRegistry(ENSDeployment.REGISTRY);
        IForkToken token = IForkToken(ENSDeployment.TOKEN);
        assertEq(registrar.ETH_REGISTRY(), address(registry));
        assertTrue(IForkOracle(registrar.rentPriceOracle()).isPaymentToken(address(token)));
        string memory label = "guardian-fork-only-20261204";
        address user = address(0xA11CE);
        bytes32 secret = keccak256("local-fork-only");
        uint64 year = 365 days;
        token.mint(user, 1000e6);
        vm.startPrank(user);
        registrar.commit(registrar.makeCommitment(label, user, secret, address(0), address(0), year, bytes32(0)));
        vm.warp(block.timestamp + registrar.MIN_COMMITMENT_AGE() + 1);
        (uint256 base, uint256 premium) = registrar.getRegisterPrice(label, year, address(token));
        token.approve(address(registrar), base + premium);
        registrar.register(label, user, secret, address(0), address(0), year, address(token), bytes32(0));
        vm.stopPrank();
        assertEq(registry.findOwner(label), user);
        address reactive = address(0x123);
        RenewalExecutor executor = new RenewalExecutor(user, reactive, label);
        uint64 beforeExpiry = executor.currentExpiry();
        uint256 quote = registrar.getRenewPrice(label, year, address(token));
        vm.startPrank(user);
        token.approve(address(executor), 100e6);
        executor.deposit(100e6);
        executor.configure(30 days, year, quote + 1, uint64(block.timestamp + 120));
        vm.stopPrank();
        vm.warp(block.timestamp + 120);
        uint256 version = executor.version();
        vm.prank(ENSDeployment.PROXY);
        executor.execute(reactive, version, uint64(block.timestamp));
        assertEq(executor.currentExpiry(), beforeExpiry + year);
        assertEq(executor.totalSpent(), quote);
        assertEq(token.allowance(address(executor), address(registrar)), 0);
        vm.prank(ENSDeployment.PROXY);
        executor.execute(reactive, version, uint64(block.timestamp));
        assertEq(executor.renewalCount(), 1);
    }
}
