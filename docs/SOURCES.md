# Verified sources — 4 December 2026

## ENS dependency check

- [Official deployments](https://docs.ens.domains/learn/deployments/): Sepolia resolves through ENSv2. Legacy ENSv1 still exists but is no longer the app's deployment.
- [ENSv2 readiness](https://docs.ens.domains/web/ensv2-readiness/): approved stablecoins replace ETH registration payments.
- [Application tutorial](https://docs.ens.domains/ensv2/tutorial-app-developers/): the official MockUSDC can be freely minted. Minting still consumes Sepolia gas.
- The deployments page linked [this exact ETHRegistrar artifact](https://github.com/ensdomains/contracts-v2/blob/07e55a056f5b6a9c90119f501bdd05714e67dddd/contracts/deployments/sepolia/ETHRegistrar.json). All three ABIs under `abi/` come from this commit, rather than the moving `main` branch. At inspection, `main` had different addresses and a different renewal signature. Source excerpts retained in `docs/official/` come from the pinned deployment's metadata and keep their upstream licenses.

| Sepolia dependency | Verified address |
| --- | --- |
| ETHRegistrar | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| ETHRegistry | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| MockUSDC | `0x240b0316df57887dbbe58b586508b19e633a14aa` |
| Current price oracle | `0x8196665d4ca7488b6474a9ec8e7d2719fb42263a` |

At Sepolia block **12,268,539**, `jy26` was available, owner was zero, expiry was zero, token decimals were 6, `isPaymentToken(MockUSDC)` returned true, and registration for 31,536,000 seconds cost 160.000009 MockUSDC. `getRenewPrice` reverted `NameNotRenewable("jy26")` before registration. This is expected, not an ETH balance problem. The wallet held 1,000 MockUSDC, 0.029962792499578315 Sepolia ETH, and 2.1 Lasna REACT; the REACT balance was read from Lasna independently. `evidence/preflight.json` preserves the block/hash, code hashes, and raw observations. These observations can change.

The pinned renewal selector is **`renew((string,uint64,bytes32),address)`**. The tuple is `(label,duration,referrer)`. The contract must re-resolve the mutable token ID with `findTokenId`, then read `getExpiry`.

## Reactive Omni

- [Reactive contracts](https://dev.reactive.network/reactive-contracts): `onlySystem`, `SYSTEM` at `0x8888888888888888888888888888888888888888`, `requestCallbackV_1_0`, and official Cron100/Cron10000 topics.
- [Callback contracts](https://dev.reactive.network/callback-contracts): authenticate proxy and injected Reactive contract address. Deploy Reactive, deploy callback, then set recipient.
- [Economy](https://dev.reactive.network/economy): balances, reserves and debt are different; failed checks/callbacks can cost native execution fees; any outstanding debt blocks delivery.
- [Origins and destinations](https://dev.reactive.network/origins-and-destinations): Sepolia proxy `0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4`; Lasna chain ID 5318007 and RPC `https://lasna-rpc.rnk.dev/`.
- [Official Omni micro demos](https://github.com/Reactive-Network/reactive-smart-contract-demos/tree/omni/src/micro-demos): reviewed `Cron.sol`, `CallbackSender.sol`, and `CallbackRecipient.sol`.
- [Omni base library](https://github.com/Reactive-Network/reactive-lib-omni/tree/3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8): its `src/` is vendored unchanged in `contracts/lib/reactive-lib-omni/`. The deprecated event declaration in the upstream interface is not emitted by this project.
- [RPC evidence methods](https://dev.reactive.network/rnk-rpc-methods): `rnk_getCallBackLogs` and block sequence inspection are supplemental diagnostics. The project does not create or use a ReactVM.

Only the **Cron emitter subscription/filter** uses `0x0000000000000000000000000000000000fffFfF`. All actual system calls use the new `SYSTEM`.

## Buildathon

- [Official final checklist, 2 December](https://blog.reactive.network/reactive-omni-buildathon-last-push-before-the-finish-line/): closes **2026-12-05 20:00 UTC**, equivalent to **2026-12-06 04:00 Asia/Taipei**. Requires public open-source repository, deployed Reactive/Lasna contracts, full-loop transaction hashes, and a video shorter than three minutes.
- [Official launch and track rules](https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/): Set It and Forget It covers personal automation. AI-assisted coding alone does not qualify for the Reactive Meets AI track.
- [DoraHacks event](https://dorahacks.io/hackathon/reactive-omni-buildathon): linked by the organizer. Direct fetching of this page failed in the research tool, so account-specific form fields/terms have not been inspected or accepted. The later official final-checklist article takes precedence over inconsistent third-party deadline listings.
