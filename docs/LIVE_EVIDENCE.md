# Verified live automatic renewal — 5 December 2026

The current deployment automatically extended the official ENSv2 Sepolia name `jy26.eth` by **31,536,000 seconds (365 days)**. No owner wallet signature was used for the automatic callback.

| Item | Verified value |
| --- | --- |
| Name owner | `0xc35Cd4449579899dBa8C37aC1082E4DDdc50C2Ba` |
| Reactive, Lasna 5318007 | `0x132B424CE855660dFf9F7cE9e73632147b337B4C` |
| Executor, Sepolia 11155111 | `0xEbc4584F94DBD5056c405a78Df9bA567572a583D` |
| Actual previous expiry (UTC) | `2027-12-05T10:05:24.000Z` |
| Actual new expiry (UTC) | `2028-12-04T10:05:24.000Z` |
| Payment | 160.000009 official MockUSDC |
| Budget deposited / remaining | 250 / 89.999991 MockUSDC |
| Renewal count / rule version after success | 1 / 2 |
| Early demo flag after success | 0 (consumed) |

## Full loop

- [Sepolia configuration / RuleUpdated](https://sepolia.etherscan.io/tx/0xcccf74418fb78621bf89fb5505dfd63f0f06e9ae1b6a1854b4b9e8eda6f4cacd)
- [Lasna Cron100 origin](https://lasna.reactscan.net/tx/0xe38cc6133f3a8e78d6d091c7fc1e6f530181e735d1476ffb4853802cb196fb1a)
- [Lasna SYSTEM trigger / CallbackRequested](https://lasna.reactscan.net/tx/0x9d3559588ee78816861128362ad6e9cd08e3da4d68276152bc03f9ae701c6d51)
- [Sepolia callback and official ENS NameRenewed](https://sepolia.etherscan.io/tx/0x05aa37596e37be7e3c403f869cbf2375824b41ba2b224590db8b32dfec756c82)

The Reactive transaction's actual `trigger(address,LogRecord)` input was decoded. Its source log identifies the Lasna Cron emitter and the specific origin transaction/log. The source receipt was fetched independently and matched. The callback targets the official Sepolia proxy. Its receipt contains the executor's success event, the official ENS registrar's NameRenewed event, and the exact MockUSDC transfer from the vault. Historical registry reads at the block before and the callback block confirm the expiry increase. The owner remained unchanged.

`evidence/verified-live.json` is the machine-readable receipt check; `evidence/verified-ens-expiry.json` separately records historical state. `evidence/live-observation.json` records follow-up samples. Re-run `node scripts/verify-evidence.mjs evidence/collected-live.json` to check live receipts again.

## Replay evidence boundary

The successful execution invalidated rule version 1, moved the normal schedule forward, and consumed the one-shot demo. The 720-second follow-up window completed with 29 successful post-renewal samples: count remained 1, spend remained 160.000009 MockUSDC, and budget remained 89.999991 MockUSDC. Unit tests separately verify rejection of duplicate versions. No deliberately delivered duplicate live callback is claimed unless the evidence records one.

## Demonstration and funding

This was an intentionally early renewal. The real name did not expire within minutes. Callback ETH and Lasna execution REACT are separate from the MockUSDC renewal cap. The remaining approximately 90 MockUSDC is below another 365-day renewal at the observed price; continued operation requires budget and native fee maintenance.
