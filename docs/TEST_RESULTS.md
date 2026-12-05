# Validation results — 4 December 2026

| Check | Observed result | What it proves |
| --- | --- | --- |
| Default `forge test -vv` | 37 passed, 0 failed, 1 explicitly skipped | 23 executor safety tests, 12 scheduler/recovery tests, 2 retained exercise tests |
| Official Sepolia fork, block 12,268,539, Cancun runtime | 1 passed, 0 failed, 0 skipped | Real deployed ENS code accepts mint/commit/register/exact approval/tuple renew; expiry increases; duplicate callback pays zero |
| Node frontend tests | 5 passed, 0 failed | ASCII name identity, separate demo time, rule/cap validation, secret-free public progress export |
| Production Vite build | Passed | English app and compiled deployment artifacts bundle successfully |
| Final dependency installation audit | 0 vulnerabilities | Current advisory check of the installed lockfile; not a security audit |
| HTTP page and artifacts | 200 | Local server serves application and deployment artifacts |
| Local RPC read | Returned Sepolia block number | Read-only local transport reaches the testnet |
| RPC broadcast request | Rejected with HTTP 400 | Local server does not broadcast or sign user transactions |
| Null live manifest verification | Rejected: `No live deployed addresses provided` | Verifier does not turn missing wallet actions into success |
| Browser automation / recording | Infrastructure unavailable | CUA initialization timed out. Chromium startup was denied by macOS sandbox (`bootstrap_check_in ... Permission denied (1100)`). No browser visual, MetaMask interaction or screen-recording acceptance claimed |
| Real deployment and automatic renewal | Verified live loop on 5 December | Full origin-to-official-ENS renewal receipts and historical state matched |

Default test command used the downloaded official Solidity 0.8.29 native compiler via `--use`, because Foundry's default compiler-install directory was outside the tool's writable scope. Production configuration remains the portable version pin `solc_version = "0.8.29"`. A non-fatal signature-cache write warning appeared after tests; assertions and compilation completed successfully.

The first fork attempt used the production Paris test runtime and reverted when executing newer official ENS bytecode. The runtime was corrected to Cancun. A subsequent RPC request for a moving latest block failed with `block not found`; pinning the observed, confirmed fixture block resolved it. The final fork run passed; production artifacts were rebuilt as Paris afterwards and checked by the exporter.

The bundled Codex Node executable could not load Vite's native Rolldown module because of macOS Team ID library validation. Running the same build with a separate official Node.js v24.12.0 runtime succeeded. This did not require changing global Node, disabling platform security or weakening certificate checks.

Meaningful cases include: real and demo due windows; insufficient token balance; quote above cap; transfer of name ownership; mutable token IDs; non-renewable names; direct forged callbacks; wrong injected Reactive address; stale versions; future/expired callbacks; pause/resume invalidation; unauthorized budget access; exact approval clearing; registrar failure and wrong expiry rollback; duplicate/out-of-order rule events; correct typed callback payload identity slot; system-only reaction; ten-minute retry rate; pause unsubscription; and slow/fast Cron selection. A price fuzz test runs 256 generated inputs.

The live official `jy26.eth` registration and manual one-day renewal have now been independently verified in `evidence/verified-manual-renewal.json`. Current deployment addresses, Reactive-to-callback transactions and the automatic real expiry change are independently verified. The 12-minute follow-up payment observation completed without an additional payment. A 2:18 silent evidence walkthrough MP4 was produced separately. Website screen recording was unavailable, and final owner submission remains pending. The local fork used `guardian-fork-only-20261204` exclusively inside fork state; this is neither a replacement project name nor a claimed on-chain registration.

The corrected Cron LOG2 implementation now has a verified live automatic loop. Its exact origin, Reactive and callback hashes are in `docs/LIVE_EVIDENCE.md`. Frontend tests also verify fee caps derived from the actual Sepolia base fee. Full-loop receipt verification passed again after the 720-second follow-up window completed.

The refreshed English UI has an explicit read-only verified-deployment view. Signing is blocked in that view and public proof data comes from independently verified receipts. Frontend tests (5/5) and the production build passed after the visual changes. Desktop/mobile visual acceptance remains unverified because browser infrastructure was unavailable.
