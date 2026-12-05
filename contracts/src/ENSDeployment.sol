// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

/// @notice Official ENS docs deployment snapshot 07e55a056f5b6a9c90119f501bdd05714e67dddd.
library ENSDeployment {
    uint256 internal constant SEPOLIA = 11155111;
    uint256 internal constant LASNA = 5318007;
    address internal constant REGISTRAR = 0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3;
    address internal constant REGISTRY = 0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4;
    address internal constant TOKEN = 0x240b0316Df57887DBBE58b586508b19e633a14aa;
    address internal constant PROXY = 0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4;
}

interface IENSToken {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

interface IENSRegistry {
    function findTokenId(string calldata label) external view returns (uint256);
    function findOwner(string calldata label) external view returns (address);
    function getExpiry(uint256 tokenId) external view returns (uint64);
}

interface IENSRegistrar {
    struct RenewData {
        string label;
        uint64 duration;
        bytes32 referrer;
    }
    function ETH_REGISTRY() external view returns (address);
    function MIN_RENEW_DURATION() external view returns (uint64);
    function isRenewable(string calldata label) external view returns (bool);
    function getRenewPrice(string calldata label, uint64 duration, address token) external view returns (uint256);
    function renew(RenewData calldata data, address paymentToken) external;
}
