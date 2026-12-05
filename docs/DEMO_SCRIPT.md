# Demo video script — target 2:40, always under 3:00

The live loop succeeded on 5 December 2026 at 13:09:24 UTC. Record a truthful review of this real execution using the app history and explorers; a second renewal is not required. Use real addresses and receipts; do not replace missing steps with mock footage. Prepare registration and the one-day dependency renewal before recording. If the live wait is long, cut between clearly timestamped shots and say that the wait was edited.

**0:00–0:20 — Problem and scope**

“This is ENS Renewal Guardian, a testnet personal automation built for Reactive Omni's Set It and Forget It track. I can keep an ENS name renewed without leaving a browser or server running. This release supports one owner, one official ENSv2 Sepolia name, and one supported test payment token.”

**0:20–0:45 — Actual name and budget**

Show `jy26.eth`, wallet owner, actual expiry, payment token address, budget and per-renewal cap. “This is the official ENSv2 test deployment. Renewal uses its approved MockUSDC. Sepolia gas and Lasna execution fees are separate.”

**0:45–1:05 — Explain the early trigger honestly**

Show the existing configuration transaction and its scheduled demo timestamp. State that the video reviews an already completed on-chain run. “The name does not expire in a few minutes. For this demonstration I explicitly scheduled one early renewal. The actual ENS expiry stays visible here.”

**1:05–1:35 — Automatic chain path**

Show the Sepolia `RuleUpdated` transaction, Lasna Cron origin/system `trigger` transaction and `CallbackRequested` event, then the Sepolia callback receipt. “Reactive listens to the rule event and the network's Cron events. At the scheduled time it requests a typed callback. No user wallet signs the automated renewal. The destination validates the proxy and the injected Reactive contract address.”

**1:35–2:05 — Real effect and payment**

Show the official registrar's `NameRenewed` event in the callback receipt, its registry expiry update and the MockUSDC transfer. Use these verified values: expiry 2027-12-05 10:05:24 UTC → 2028-12-04 10:05:24 UTC, exactly 365 days; payment 160.000009 MockUSDC; remaining budget 89.999991 MockUSDC. “The official ENS expiry increased by exactly the configured duration. The vault rechecked ownership, price and balance on Sepolia.”

**2:05–2:25 — Duplicate protection**

Show the observed follow-up window, renewal count still one and unchanged spent amount. Show the completed 12-minute observation: one renewal and one payment. State that duplicate callback rejection is separately covered by contract tests; no delivered live duplicate callback is claimed. “The successful callback invalidates the prior rule version and consumes the one-shot demo.”

**2:25–2:40 — Controls and finish**

Show pause and withdrawal controls, successful tests and repository link. “I can pause spending and recover unused tokens. This is testnet-only, with no mainnet assets, bridge, swap or AI runtime. The repository documents the verified dependencies and limitations.”
