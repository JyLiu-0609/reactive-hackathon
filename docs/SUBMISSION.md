# Submission material — draft, not submitted

**Project name:** ENS Renewal Guardian

**Track:** Set It and Forget It

**Tagline:** Budgeted ENS renewals, triggered by Reactive Omni and verified on the ENS chain.

**Short description**

ENS Renewal Guardian is a personal testnet automation that renews one official ENSv2 Sepolia name using a prepaid MockUSDC budget. The user sets a renewal window, extension duration and per-renewal token cap. Reactive Omni observes configuration events and network Cron ticks, then requests an authenticated Sepolia callback. The destination rechecks the real ENS owner, current token ID, expiry, renewability, fresh quote and available balance before paying the official registrar. Pause, token withdrawal, temporary exact approvals and rule-version replay protection keep the user in control. Native execution fees are tracked separately on Sepolia and Lasna.

**How Reactive is essential**

The automated trigger and cross-chain callback originate from Reactive, rather than a polling backend or a browser timer. The local page prepares user-signed setup transactions and reads status; it does not execute renewals on a schedule. After configuration, Reactive can continue while the page is closed. The project uses Omni `onlySystem`, `SYSTEM` and `requestCallbackV_1_0` and verifies both callback proxy and injected sender.

**Why this track**

This solves a recurring personal task with bounded renewal spending. AI helped implement the software; no AI model runs in the automation, so it is not entered in Reactive Meets AI.

**Repository:** https://github.com/JyLiu-0609/reactive-hackathon

**Source:** the implementation, tests, official ABI snapshot and verified live evidence are included in this public repository.

**Technology:** Solidity 0.8.29 / Foundry; Reactive Omni Lasna 5318007; Ethereum Sepolia 11155111; official ENSv2; ethers; Vite; MetaMask. Paris-compatible production bytecode; Cancun runtime for tests against official Sepolia ENS bytecode.

**Current evidence status:** The corrected deployment completed a real automatic official ENS renewal on 5 December. Cron origin, SYSTEM request, callback, payment and historical expiry were independently verified. The 12-minute follow-up payment observation completed without an additional payment. A 2:18 English evidence walkthrough was produced as a separate MP4. It is a silent review of the real receipts, not a website screen recording. Uploading the video and final owner submission remain pending.

## Fields to fill only with verified live results

| Field | Value |
| --- | --- |
| Lasna Reactive address | `0x132B424CE855660dFf9F7cE9e73632147b337B4C` |
| Sepolia executor address | `0xEbc4584F94DBD5056c405a78Df9bA567572a583D` |
| Origin `RuleUpdated` tx | `0xcccf74418fb78621bf89fb5505dfd63f0f06e9ae1b6a1854b4b9e8eda6f4cacd` |
| Cron origin tx/log | `0xe38cc6133f3a8e78d6d091c7fc1e6f530181e735d1476ffb4853802cb196fb1a`, log 2 |
| Lasna reactive callback-request tx | `0x9d3559588ee78816861128362ad6e9cd08e3da4d68276152bc03f9ae701c6d51` |
| Sepolia callback + official ENS renewal tx | `0x05aa37596e37be7e3c403f869cbf2375824b41ba2b224590db8b32dfec756c82` |
| Before / after expiry | `1828001124` → `1859537124`; +31,536,000 seconds |
| Duplicate payment observation | One successful renewal; no additional payment during 720 seconds of follow-up. No delivered live duplicate claimed. |
| Demo URL or local reproduction | Local app at http://127.0.0.1:4173; no hosted deployment claimed |
| Video URL, under 3 minutes | UPLOAD REQUIRED — 2:18 English evidence walkthrough MP4 delivered locally; explicitly not a website screen recording |

## Final owner checklist

- Verify all final fields against `evidence/verified-live.json` and the explorers.
- Confirm the repository contains the new implementation and is public/open-source by submission; local edits are not automatically on GitHub.
- Include all deployed addresses and real transaction hashes, with network labels.
- Include a short video and reproducible setup. State clearly that the demo renews early.
- Read the current DoraHacks entry form, eligibility and terms personally. The assistant has not accepted terms or submitted the form.
- Submit before **5 December 2026, 20:00 UTC / 6 December 2026, 04:00 Taipei**. The organizer's 2 December final checklist is the deadline source.
