# ENS Renewal Guardian

An ENS renewal assistant for **Reactive Omni Buildathon — Set It and Forget It**. One user deposits a renewal-token budget and sets an early renewal window, extension duration and per-renewal token cap. Reactive Omni schedules an authenticated callback; the destination contract rechecks real ENS state and pays the **official ENSv2 Sepolia registrar**.

**Live automatic renewal verified on 5 December 2026.** Reactive automatically renewed official ENSv2 Sepolia `jy26.eth` by 365 days for 160.000009 MockUSDC, leaving 89.999991 MockUSDC. The one-shot early demo was consumed and the normal expiry-based rule resumed. A 12-minute follow-up window recorded no additional renewal or payment; a delivered live duplicate is not claimed. See [full transaction evidence](docs/LIVE_EVIDENCE.md) and `evidence/verified-live.json`.

The English MetaMask app runs locally. Source, tests, deployment addresses and reproducible receipt verification are included. A 2:18 silent English evidence walkthrough was delivered separately. It reviews the real receipts and is explicitly not a website screen recording. Final competition submission remains an owner action.

## Networks and verified dependencies

| Component | Network / address |
| --- | --- |
| ENS chain | Ethereum Sepolia, 11155111 |
| Reactive chain | Lasna, 5318007 |
| Official ETHRegistrar | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| Official ETHRegistry | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| Official free-mint MockUSDC | `0x240b0316df57887dbbe58b586508b19e633a14aa` |
| Sepolia callback proxy | `0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4` |
| Lasna SYSTEM | `0x8888888888888888888888888888888888888888` |
| Project Reactive (Lasna) | `0x132B424CE855660dFf9F7cE9e73632147b337B4C` |
| Project executor (Sepolia) | `0xEbc4584F94DBD5056c405a78Df9bA567572a583D` |

The [official ENS deployment page](https://docs.ens.domains/learn/deployments/) linked commit `07e55a056f5b6a9c90119f501bdd05714e67dddd`, which is pinned in `config/networks.json` and the saved ABIs. This deployment's renewal method is **`renew((string,uint64,bytes32),address)`**, not the different signature in current repository `main`. Never substitute a legacy ENS controller or another token called USDC. See [source verification](docs/SOURCES.md).

At block 12,268,539 on 4 December 2026, `jy26.eth` was available, had no owner, and expiry was zero. One-year registration was 160.000009 official MockUSDC. The test wallet had 1,000 of that token, ~0.02996 Sepolia ETH and 2.1 Lasna REACT. These observations are saved in `evidence/preflight.json` and may change. The token has a permissionless `mint(address,uint256)` method; the page calls that exact official address. Minting costs Sepolia gas, even though the tokens are free.

## Architecture

```mermaid
sequenceDiagram
    participant User as Owner + MetaMask
    participant E as Sepolia executor
    participant R as Lasna Reactive contract
    participant S as Reactive SYSTEM / Cron
    participant P as Sepolia callback proxy
    participant ENS as Official ENSv2
    User->>E: Deposit MockUSDC and configure rule
    E-->>R: RuleUpdated(version, notBefore, active)
    S->>R: react(Cron log), onlySystem
    R->>S: requestCallbackV_1_0
    S->>P: Deliver callback
    P->>E: execute(injected Reactive address, version, requestedAt)
    E->>ENS: Read owner, current token ID, expiry, renewability, quote
    E->>ENS: Exact approval and official renew
    ENS-->>E: Real expiry extended
    E-->>R: New rule version and future eligibility time
```

The Reactive contract never reads Sepolia storage directly. It learns a schedule from events; the Sepolia executor is authoritative for eligibility and payment. A successful renewal changes the version and consumes any one-shot demo, so repeated old callbacks cannot pay twice. A normal renewal moves the next window into the future because extension duration must be longer than the advance window.

`react()` uses `onlySystem`. All subscriptions and callbacks use the new `SYSTEM`. The old `0x…fffFfF` address appears only as the official Cron event source. Callback payloads reserve the first address argument for identity injection, and the destination validates both proxy caller and Reactive sender. No ReactVM, old `vm` modifier or `emit Callback` is used in project code.

## Run locally

Requirements: Foundry, Node.js 22.12+ (or compatible current LTS), npm and MetaMask. Use a dedicated test wallet. No private key, seed phrase or account file is requested by the application.

```sh
cd contracts
forge build
forge test -vv
cd ..
npm ci
npm test
npm run build
npm start
```

Open **http://127.0.0.1:4173** in the browser where MetaMask is installed. `npm run dev` serves the same app with live reload. Both use a local, allowlisted, read/simulation-only RPC proxy; it refuses transaction broadcast methods. `npm start` serves the production build and that same RPC proxy. Serving `dist/` with an ordinary static file server alone will not provide `/rpc/*`.

Production contracts compile with Solidity **0.8.29**, optimizer 200, via-IR, and **Paris** bytecode to avoid newer opcodes on Lasna. The official Sepolia ENS contracts themselves use newer opcodes, so the real-deployment fork test uses a **Cancun** test runtime:

```sh
cd contracts
SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com \
  forge test --evm-version cancun --no-storage-caching --match-contract ENSForkTest -vv
forge build
cd ..
npm run build
```

The fork is pinned by default to observed block 12,268,539; set `SEPOLIA_FORK_BLOCK` if intentionally changing the fixture. Rebuild default production artifacts after a fork run. The artifact exporter refuses to export a non-Paris build. The fork test skips explicitly without `SEPOLIA_RPC_URL`; skipping is not a pass. It creates only local fork state and broadcasts nothing.

## Wallet-assisted deployment and real acceptance

The English page prepares all required transactions. The user reviews them in MetaMask; there is no command-by-command file creation or raw-key signing.

1. Connect the test wallet and read its actual balances. The mint button is optional if the wallet already holds the verified token.
2. For `jy26.eth`, commit registration, wait at least 60 seconds, then click Reveal & register. A quoted, exact token approval precedes registration. Commitment validity is checked on-chain (currently 60–86,400 seconds).
3. Run **one-day live renewal**. The page quotes the official registrar, signs approval/renewal, compares actual before/after expiry, and records the real receipt. Deployment stays gated until this dependency check succeeds.
4. Deploy `RenewalReactive` on Lasna, funding it with 0.5 test REACT plus deployment gas. No destination address is required yet.
5. Deploy `RenewalExecutor(owner, reactive, "jy26")` on Sepolia, funding callback gas with 0.003 test ETH plus deployment gas. The authorized sender and proxy are immutable.
6. Bind the executor once on Lasna. This subscribes to its Sepolia rule events. **Bind before configuring**, because past configuration events are not assumed to be replayed.
7. Deposit e.g. 250 MockUSDC. Example rule: renew 30 days early, extend 365 days, pay at most 200 MockUSDC per renewal.
8. For the video, choose a three-minute one-shot **early demo**. The UI separately displays actual ENS expiry and scheduled check time; it never claims that the name expires in three minutes. Close the page if desired. Cron100 triggers approximately every few minutes, not at an exact guaranteed second.
9. Refresh to see the Lasna callback-request transaction and the Sepolia callback/ENS renewal transaction. Confirm actual expiry grew by 31,536,000 seconds. Observe the count and payment balance for at least 12 minutes, covering the ten-minute retry interval and an additional Cron tick. A delivered duplicate, if present, must not pay again; do not claim live replay evidence when only the follow-up observation and unit tests exist.
10. Export public transaction evidence. The export excludes the unrevealed registration salt. Verify receipts with `node scripts/verify-evidence.mjs /path/to/ens-guardian-evidence.json`. It refuses null/missing live deployments and checks official ENS renewal events, transfers, callback delivery, rule version correlation and renewal count. The verifier decodes the real SYSTEM trigger input and verifies its exact Cron origin receipt/log. Preserve results in `evidence/verified-live.json` and complete `evidence/deployments.json`.

The page persists addresses and history in this browser's local storage and writes a sanitized, unverified public copy to `evidence/wallet-progress.json`. The registration salt is excluded from that copy. Do not clear browser storage during setup. After a rejected/reverted deployment, inspect the saved hash before attempting recovery. It intentionally blocks silently deploying a second contract over a saved address.

## Budget, controls and fees

There are **three separate funding pools**: official MockUSDC for ENS payments, Sepolia ETH for callbacks, and Lasna REACT for event execution. The MockUSDC cap is **not an absolute cap on all checks and network costs**. Skipped callbacks and Cron checks can consume native fees. Outstanding provider debt blocks execution even if some native balance remains. Top-up buttons fund each chain independently and settle its provider debt.

Pause the Sepolia executor to block queued callbacks immediately; its rule event also stops Lasna Cron. An owner-only Lasna Stop Cron button is available if event synchronization is delayed. Stop Cron alone does not cancel in-flight callbacks. The owner can withdraw unused MockUSDC at any time, including after the name transfers away. Native fee recovery is exposed through each contract's owner-only `withdrawGas(amount)` method; it settles outstanding debt first. No ENS NFT or operator approvals are granted.

Distant rules use Cron10000 to reduce repeated checks; a near demo uses Cron100. Underfunded or expensive renewals are retried no more than every ten minutes. Pause while resolving a persistent failure. Native fee reserves must be maintained for unattended service.

## Validation and limits

- **37 default contract tests passed** (35 safety/scheduler tests plus the two retained Counter exercise tests); the separately enabled official ENS fork test passed as well.
- **5 frontend tests passed**, production build passed, and dependency audit reported zero known vulnerabilities in the final installed dependency set.
- HTTP page/artifact checks and read-only RPC rejection checks passed. Browser automation was unavailable. The owner exercised the real MetaMask setup/recovery/deployment flows, and live cross-chain delivery is independently verified; no automated visual acceptance is claimed.
- Fork tests prove interface/payment integration using official deployed bytecode in local state. They are not real testnet transactions. No deployment hash, video or automated live renewal has been fabricated.
- One owner, one normalized ASCII `.eth` label, one pinned ENSv2 deployment, one payment token. No swaps, bridges, yield, borrowing, mainnet or AI model runtime. This release is not audited and depends on protocol availability and timely funding.

Open `http://127.0.0.1:4173/?view=verified` for a read-only view of the real successful deployment. This view reads the current contracts, disables signing and shows the independently verified historical renewal. The standard wallet app remains at `/`.

See [video delivery and recording limits](docs/VIDEO.md), [security and recovery](docs/SECURITY.md), [test report](docs/TEST_RESULTS.md), [video script](docs/DEMO_SCRIPT.md) and [submission draft](docs/SUBMISSION.md). The [organizer's final checklist](https://blog.reactive.network/reactive-omni-buildathon-last-push-before-the-finish-line/) closes submissions at **2026-12-05 20:00 UTC / 2026-12-06 04:00 Taipei**. Only the owner may accept the competition terms and submit the final form.

## Live dependency milestone — 4 December 2026

`jy26.eth` was registered by `0xc35Cd4449579899dBa8C37aC1082E4DDdc50C2Ba`. [Registration receipt](https://sepolia.etherscan.io/tx/0x7bac80b182ad7ea899d65c147369ba0c11e2f36dcc0343aba27fb60e306110eb). The [manual one-day renewal](https://sepolia.etherscan.io/tx/0x4b4b6b29ef6c8b3d7b821856dd437f13a5965931b5c1df7c3fe9f22ac99afe5b) paid 0.438357 official MockUSDC and extended real expiry from 2027-12-04 10:05:24 UTC to 2027-12-05 10:05:24 UTC (86,400 seconds). The official NameRenewed event, receipt status, sender and historical registry state were independently checked through RPC. These are live dependency transactions, not an automatic Reactive renewal.

Setup uses separate approval and action transactions. An approval popup is followed by a second registration, renewal or deposit popup after confirmation. Refreshes never request signatures. Automatic Reactive execution will not ask the user's MetaMask to sign.

## Live integration correction

The initial Cron filter expected one topic from a non-indexed documentation example. The live event indexes its block number and has two topics. The corrected implementation and captured-live-log regression use LOG2. The initial deployment was paused and its unused funds recovered; only the current addresses above are the accepted deployment. See [correction evidence](docs/CRON_CORRECTION.md).

Sepolia deployment fee caps use the live base fee and RPC tip suggestion, with a small tip floor and a 15% gas-limit buffer. The page checks funding plus maximum estimated fee before requesting a wallet signature.

## Original learning notes

# Reactive Hackathon

My first Web3 hackathon project.

## Tech Stack
- Solidity
- Foundry
- Reactive Network

## Learning Progress
- [x] Install Foundry
- [ ] Set up MetaMask
- [ ] Get testnet tokens
- [ ] Deploy my first smart contract
