// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

contract NumberSender {
    event NumberSent(uint256 number);

    function sendNumber(uint256 number) external {
        emit NumberSent(number);
    }
}
