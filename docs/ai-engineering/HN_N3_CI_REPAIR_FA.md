# HN-N3 CI repair investigation (main 9b9a377, run 51954218985)

## CI structure (.github/workflows/ci.yml from main, SHA 9c95c665)
- node-checks: Node 22, steps: standalone list (34 files incl. core-host-backup/n3b/stretch),
  quota verify, subscription list (19 files), benchmarks, gateway-core step
  (core/tests/host + panel-contract + panel-i18n).
- Six #142 test files (errors-fa, reliability, vpn-integration, wan-integration,
  product-state, startup) are NOT in ci.yml. Neither are persistent-ledger,
  vpn-runtime-host, core-host-persistent, core-host-vpn-bridge (10 unwired total,
  confirmed by directory listings of product/{gateway,gateway/core,gateway/core/tests,
  subscription,d5h,quota} on main).
- python-checks baseline includes tests/test_all_tests_wired_in_ci.py, which fails on
  any product/**/*.test.cjs not referenced in ci.yml.

## Reproduction (local Node v24.22.1 vs CI 22; failures are version-independent logic)
Tree: mainfull/repo + hn-n3/repo + hn-n3-integration/{push,wire,wire-push} +
hn-n3-persistent/{push,final-push}, then missing/stale files fetched from main via
get_file_contents. All merged-module files verified byte-identical to main (SAME).

1. Gateway-core step: 40 tests, 2 fail:
   - host.test.cjs:31 deepStrictEqual expected {error:'UNEXPECTED_FIELD',field}
     but core-host reply() enrichment (errors-fa) now adds code/messageFa/retryable.
   - panel-contract.test.cjs:44 missing Persian translations in panel.js errors map:
     INVALID_PERSISTENT_STATE, LEDGER_UNAVAILABLE, PERSISTENT_LEDGER_UNAVAILABLE,
     TOO_MANY_REQUESTS (TOO_MANY_REQUESTS existed only in a second map at panel.js:194,
     contract test extracts the first `const errors={...}` map).
2. python3 -B -m unittest tests/test_all_tests_wired_in_ci.py -> FAILED, exactly the
   10 unwired files listed above. (In the Actions python job the hygiene step runs
   before baseline tests, so this failure surfaces once HN-N1 hygiene is fixed.)
3. The 10 unwired suites themselves pass: 125/125.
4. Standalone list passes 201/201 excluding lab/openwrt-policy-panel/compile.test.cjs
   (local tree lacks reports/d5h/.../SHA256SUMS.csv + 28 lab files it hashes;
   pre-existing, unrelated to PR144/145/146). Subscription+verify: 56 pass, 1 skipped.
   Initial local failures in adapter/bonding/bridge were stale local copies, resolved
   by fetching current main sources (mock.cjs, bonding-contract.cjs, manager.cjs,
   muse-contract.cjs, etc.) — not CI failures.

## Root cause
PR144/145/146 merged new error codes + errors-fa enrichment + 10 new test files
without (a) updating panel.js translations / host.test expectation, and
(b) wiring the new tests into ci.yml. No env/timezone/path/node-version factor.

## Fixes in fix/ (mirror repo paths)
- product/gateway/core/panel.js: added 4 Persian translations to first errors map.
- product/gateway/errors-fa.cjs: catalog entries INVALID_PERSISTENT_STATE (422,false),
  LEDGER_UNAVAILABLE (503,true), PERSISTENT_LEDGER_UNAVAILABLE (409,false) so API
  messageFa is no longer null for these codes.
- product/gateway/core/tests/host.test.cjs: expected body now exact enriched shape
  {error,field,code,messageFa,retryable:false} (stronger, not weaker).

## Verification after fix
- node --test core/tests/host+panel-contract+panel-i18n: 17/17 pass.
- node --test 10 unwired + core-host-backup/n3b/stretch: 148/148 pass.
- Standalone (minus compile): 201/201. Subscription+verify: 56 pass/1 skip.
- Proposed ci.yml patch applied locally only: wired test OK (2 tests).

## Proposed ci.yml diff for owner (workflow edit not done here)
In standalone Node list, after product/gateway/wifi-cellular.test.cjs \ add:
            product/gateway/errors-fa.test.cjs \
            product/gateway/persistent-ledger.test.cjs \
            product/gateway/product-state.test.cjs \
            product/gateway/reliability.test.cjs \
            product/gateway/startup.test.cjs \
            product/gateway/vpn-integration.test.cjs \
            product/gateway/vpn-runtime-host.test.cjs \
            product/gateway/wan-integration.test.cjs \
After product/gateway/core/core-host-stretch.test.cjs \ add:
            product/gateway/core/core-host-persistent.test.cjs \
            product/gateway/core/core-host-vpn-bridge.test.cjs \
