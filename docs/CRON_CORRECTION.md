# Live Cron compatibility correction — 4 December 2026

The initial live deployment did not request callbacks. The token budget was not spent. Direct inspection established that Lasna Cron100 is LOG2: topic 0 is the Cron100 signature, topic 1 is the indexed block number, and data is empty. The initial filter required LOG1 based on the documentation's non-indexed example. This was an implementation verification gap.

Evidence:
- Origin Cron transaction: `0x4e5652caf6d40812da8ce7615bc3845740dcadb2ca93b15ab5ddf5aa477a31f1`, Lasna block 9,927,500.
- System trigger transaction: `0x6f8ff9608476f34a68ab0730b97683f6c17d8d1cb5e5f7e39786a2f262fdac04`, block 9,927,501.
- The trigger selector `0xcebbda8d` matches `trigger(address,LogRecord)` with the official IReactive struct shape. Decoding the actual payload gives `opCode=2`, `topic1=9927500`, `data=0x`. Raw observations and the decoded record are stored in `evidence/cron-raw-diagnostics.json` and `evidence/captured-live-cron.json`.

The corrected filter requires two topics and empty data. `CRON_LOG_TOPICS()` exposes the verified format marker. The captured live record now requests a typed callback in a regression test; the inaccurate non-indexed shape is rejected. Default contract tests now report 37 passed, 0 failed, 1 explicit skip; the prior independent official ENS fork integration remains a separate local test. Updated frontend tests and production build passed.

The original Reactive and executor contracts are immutable and cannot be patched at their deployed addresses. The executor's authorized Reactive address is also immutable, so replacing only Reactive would fail callback authorization. Both must be redeployed. The page provides owner-signed recovery: pause old executor, stop Cron, wait for pause synchronization, withdraw unused REACT, withdraw unused MockUSDC and callback ETH, preserve previous public addresses, then allow deployment of corrected artifacts. ENS registration and the completed manual one-day renewal are retained.

Do not cite the initial deployment as a successful automatic loop. Deployment manifests and full-loop evidence must be updated after the corrected contracts run on live networks.
