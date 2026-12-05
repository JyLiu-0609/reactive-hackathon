# Execution and trust model

The owner of one name controls one vault. The supported payment token, ENS registrar, registry, callback proxy and two chain IDs are fixed to the inspected testnet deployment. Construction fails on other chains or if the registrar points at a different registry. The owner address and authorized Reactive sender are immutable; this is not an upgradeable vault.

`react()` accepts calls only from the new Reactive system. It matches chain, emitting contract, topic count, topic, and data length. Sepolia rule events carry a monotonically increasing version and next eligible timestamp; older rule versions cannot overwrite newer ones. This is event replication, not a cross-chain storage read.

The destination callback requires BOTH the official Sepolia callback proxy as `msg.sender` and the Reactive contract address injected in its first `address` parameter. It rejects spending while paused, under an old rule version, or when the callback is over five minutes old or from the future. Successful execution increments the rule version atomically. A duplicate callback under the old version produces no token payment. Retry requests are limited to once per ten minutes; this is independent of the five-minute callback validity window.

At execution time the vault reads the name's current owner, current mutable token ID, real expiry, renewability, a fresh quote, the user's maximum token price, and the vault's available payment balance on Sepolia. It then approves exactly the quote, invokes the pinned official tuple-based renewal, clears the allowance, and verifies the new expiry and token expenditure. Unexpected results revert the whole call, including the ENS state update and token transfer. Reentrancy is blocked on callback and token deposit/withdrawal paths. Only the owner can deposit, withdraw, pause, resume or configure rules. Withdrawal pays only the immutable owner, including after the name transfers away.

No ENS NFT approval, operator approval, private key, seed phrase, bridge, swap, lending, yield position or mainnet transaction is required. Browser ERC20 approvals are set to the exact registration/renewal/deposit amount. Registering can require multiple distinct wallet confirmations. If an operation is cancelled after approval, an unused allowance can remain and can be revoked through the official token contract's `approve(spender,0)`; inspect the recorded spender before signing.

The first release accepts normalized lowercase ASCII labels only, length 3–63. It never silently maps Unicode confusables or uppercase labels to a different name. The deployed name is fixed; changing the UI input cannot change a deployed vault.

## Fee boundaries

The deposited token balance is the total available **renewal payment** budget. `maxPrice` bounds each renewal's MockUSDC payment. Neither includes Sepolia callback gas nor Lasna reactive gas. Cron events consume REACT even when no callback is requested, and failed callbacks can consume Sepolia ETH. Distant expiry rules use Cron10000 (roughly hours); near demonstrations use Cron100 (roughly minutes). Timing is approximate, never an exact-time guarantee.

Both contracts expose owner-only native fee recovery and permissionless `coverDebt`. The page supports independent top-ups followed by debt settlement. The service provider can charge native balances through the official inherited payer interface; it cannot spend MockUSDC through that interface. Keep separate native reserves and observe debt. Stopping Lasna Cron alone does not cancel a callback already in flight: **pause the Sepolia executor first**. Resume/update publishes a new rule version.

## Limitations and recovery

- This is an unaudited testnet hackathon project. ENS pricing/oracle administration, network delivery, official callback infrastructure, RPC availability and protocol migration remain external dependencies.
- Only this pinned ENSv2 Sepolia deployment is supported. Legacy or unmigrated names, other tokens and other chains require a separate verified integration. This vault deliberately refuses renewal when the current V2 registry owner differs from the configured owner.
- Source-chain reorgs and delayed rule events may cause extra fee-bearing checks; destination-side checks protect the token budget. No promise of exactly-once network delivery is made.
- A one-shot demo can deliberately renew an unexpired name early. After success `demoAt` becomes zero, and the normal window is based on the new real expiry. Pausing does not consume a pending demo; resuming after its scheduled time can trigger it at the next eligible tick.
- Fresh requests after insufficient funds/overpriced quotes can occur every ten minutes and cost native fees. Pause until funding/pricing is resolved. After an external manual renewal, a TooEarly callback publishes a refreshed schedule without spending tokens.
- Browser deployment addresses, public transaction history and the unrevealed registration salt live in local browser storage. Do not clear storage during commit/reveal. The salt is not a wallet secret and is intentionally excluded from public evidence exports.
- The local RPC proxy never signs or broadcasts transactions. A separate same-origin endpoint saves only allowlisted public progress to a fixed local evidence file; it strips registration secrets and marks all browser observations unverified. MetaMask handles every user transaction. Only the Reactive network delivers the eventual automatic callback; closing the page does not disable automation.
- The UI shows recent logs with bounded ranges. The CLI evidence verifier uses explicitly supplied transaction hashes and complete receipts, and is the final evidence check.
