# D5H-EA62 first hardware audit — proposed, NOT APPROVED

Prepared 2026-12-12. Owner and operator: to be named in written approval. Scope: one owner-identified GreenPacket D5H-EA62, exact revision and firmware to be recorded when available. Reported target 192.168.0.1 is not verified. No actions in this plan are authorized by its existence. No test has been executed.

## Gate and execution controls

Before any device communication: owner explicitly applies the project-state change, returns physical access, completes and approves a written recovery checklist and this specific plan, names the operator and target and time window, and records the limited permission in writing. The proposed patch is a draft and neither approval nor a change of state. AGENTS.md requires both a state change and approval; PROJECT_STATE.md also calls for written approval, a recovery checklist and separate test plan when access returns. If these conditions are incomplete or inconsistent, stop. The approved state must actually permit this scope; leaving LAB_ONLY unchanged by itself does not grant access. No autonomous, unattended operation.

Only the owner-confirmed single IP is in scope. No subnet discovery, external scans or DNS lookups; verify target and local interface through owner confirmation and local interface data. Stop if target identity is uncertain, traffic goes elsewhere, unexpected prompts/actions appear, session expires, credentials appear in output, service degrades, or a request has uncertain side effects. User logs in personally if required; never ask for or record a password. Do not circumvent TLS warnings or authentication. Approval of a page does not authorize submission of its forms or execution of scripts.

Test classification: **passive GET** is a reviewed resource/status read with understood semantics; network traffic still occurs. **Diagnostic GET** can start ping, scan or throughput testing and is excluded. **Potentially stateful GET** includes unknown action, export, reboot, token rotation, or session/logout behavior and is excluded until separately reviewed and approved. **POST/PUT/PATCH** and DELETE are excluded even when a UI uses them for login or read-like requests; existing authenticated session only. Destructive actions are excluded. Browser page load may trigger such requests: inspect offline source/previously redacted metadata first where available; if behavior cannot be assessed, stop rather than navigate. A fresh authentication request, polling or automatic page request is not implicitly approved. Do not use page buttons that cause actions. Unknown endpoints are not automatically allowed.

All rows list intended evidence, not asserted device capabilities. Low/medium/high are prospective, not proof of safety. Approval column: **A** = state change + owner approval of this plan and named test; **O** = authorized offline evidence and existing lab policy; **X** = excluded from first audit, new written scope and appropriate gates required. Rollback: **stop** = terminate observation and retain no device change; it cannot undo logs or session effects. **N/A** = no operation is approved. Every approved test is supervised.

## SAFE PASSIVE DISCOVERY

| Test ID | Operation | Target | Method | Read/Write | Risk | Expected result | Side effects | Authorization | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| P01 | Read local interface name, addresses and route; owner confirms relevant interface and target | Local PC | Local OS metadata | Local read | Low | Redacted interface identity | Local access logs | O; A before using data to contact device | Stop |
| P02 | Open one TCP connection to confirmed target, port 80, one attempt, 3 s timeout; record outcome | Confirmed device only | TCP connect | Active probe | Low | Reachable/timeout/refused | Logs; connection load | A | Stop |
| P03 | Connect once to port 80; request only reviewed static root resource | Confirmed device only | HTTP GET | Reviewed read | Medium | HTTP status and header names, no sensitive values | Logs, session/cookies, possible unreviewed server behavior | A; skip if semantics unknown | Stop |
| P04 | Connect once to port 443; inspect handshake and certificate metadata only; no bypass or persistence | Confirmed device only | TLS | Active probe | Medium | Availability and validation outcome | Logs, handshake load | A | Stop |
| P05 | One TCP connect per approved port: 22, 23, 80, 443, 2222, 8022; 3 s timeout, no banner, no auth, no retries | Confirmed device only | TCP connect | Active probe | Medium | Per-port result with source interface/time | Logs, IDS alerts, service load | A; exact port list | Stop |
| P06 | Inspect already-authorized firmware copy metadata and SHA-256 before/after; no extraction | Local file copy | Local file | Read | Low | Source, size, hash and model provenance | Local storage access | O | Stop; preserve original |

## AUTHENTICATED READ-ONLY TESTS

Prior to each request, review available source for request method, full path, side effects and any automatic requests. Unreviewed requests are excluded. For observed responses record only allowlisted, redacted field names, types and structure; no raw HAR, headers, cookies, tokens, private keys or certificates. Store proprietary assets only in a private access-controlled location, outside Git, subject to owner rights and redaction review. Asset downloads may themselves create logs or session effects.

| Test ID | Operation | Target | Method | Read/Write | Risk | Expected result | Side effects | Authorization | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| R01 | Inspect existing authenticated session and network request metadata without displaying secrets | Owner browser | Browser observation | Read/session | Medium | Version/role if visible, request methods and paths | Polling, session expiry, logs | A; only after automatic traffic assessed | Stop; no logout |
| R02 | Collect reviewed static HTML, JS, CSS and JSON assets; hash exact bytes locally | Device assets | Reviewed GET | Read | Medium | Asset manifest, SHA-256, source/time | Logs; proprietary/sensitive content | A per asset class; no unreviewed GET | Stop; quarantine private copies |
| R03 | Extract routes, components, menu and visibility conditions from collected assets | Private local asset copies | Offline static parsing | Local read | Low | Route/evidence map, line or byte location, unknown visibility | Sensitive strings may appear in output | O | Delete derived private output if needed |
| R04 | Inventory API paths/methods from assets and observed metadata; deduplicate, classify unknowns | Private local copies | Offline static parsing | Local read | Low | Candidate catalog and evidence locations | False attribution, sensitive strings | O | Delete derived private output if needed |
| R05 | Read individually reviewed status/device-information resource and record schema | Approved endpoint | Existing session, reviewed GET | Read | Medium | Redacted schema, version and observation time | Logs, session refresh, hidden side effects | A per endpoint | Stop |
| R06 | Read reviewed LTE/5G/SA/NSA, PLMN, band, cell and signal status resources, if present | Approved endpoints | Reviewed GET | Read | Medium | Available field names/types and redacted metrics | Logs, identifiers/location exposure | A per endpoint | Stop |
| R07 | Read reviewed APN, Wi-Fi, LAN, WAN, routing, firewall, DHCP and DNS status resources, if present | Approved endpoints | Reviewed GET | Read | Medium | Redacted structure and capability evidence | Credentials/topology leakage, logs | A per endpoint | Stop |
| R08 | Read reviewed management/service/firmware-version status, if present; observe SSH/Telnet/HTTP/HTTPS/remote management fields | Approved endpoints | Reviewed GET | Read | Medium | Redacted status and discrepancy evidence | Logs, sensitive configuration | A per endpoint; no SSH/Telnet login | Stop |
| R09 | Inspect backup/restore and upgrade controls as static source or already-visible text only | Local assets / existing page | Offline read or supervised observation | Read | Medium | Presence of controls, no proof of function | Page may auto-request; backup contains secrets | O offline; A only for reviewed page traffic | Stop; no backup/export/restore |
| R10 | Examine approved firmware image copy using static signatures; extract only unprivileged in disposable isolated VM/container | Local verified copy | Offline parsing | Local read and isolated temporary writes | Medium | Header, filesystem/service evidence with provenance and hashes | Untrusted parser input, secrets, disk use | O; no network or device passthrough | Destroy disposable environment; preserve and re-hash originals |

Evidence obtained from frontend code is OBSERVED in source but maps to the project's REPORTED or INFERRED claim scale as appropriate; it does not prove a backend or hardware capability. CONFIRMED requires direct evidence on the identified exact revision. Record timestamp/timezone, model/revision, firmware version, test ID, method, source, precise asset/path and line or byte location, tool version, result, confidence and limitations. IPs, topology, PLMN, radio/cell identifiers and subscriber data may be sensitive; publish only owner-approved redacted summaries. Never store Authorization, cookies, session IDs, passwords, private keys or certificates. Never upload firmware, backups, proprietary assets or raw captures to external services. Do not execute extracted firmware, init scripts, vendor tools or third-party scripts. Hash verified copies before/after and leave original firmware untouched.

## ACTIVE DIAGNOSTIC TESTS — excluded from first audit

| Test ID | Operation | Target | Method | Read/Write | Risk | Expected result | Side effects | Authorization | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| D01 | Ping/traceroute/DNS lookup, speed test, iperf or cell/network scan triggered via UI or API | Device/network | Diagnostic GET or action | Potentially stateful | High | Diagnostic output | Generated traffic, service disruption, external contact | X | N/A; stopping cannot undo traffic |
| D02 | Unknown GET, automated polling or dynamic page load with unreviewed requests | Device | HTTP/browser | Unknown | High | Unknown | May trigger mutation or diagnostics | X | N/A |

## CONFIGURATION CHANGES — excluded from first audit

| Test ID | Operation | Target | Method | Read/Write | Risk | Expected result | Side effects | Authorization | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| C01 | Change APN, PLMN, band/cell lock, Wi-Fi, routing, firewall, DHCP, DNS or management settings | Device | POST/PUT/PATCH/DELETE or stateful GET | Write | High | None in first audit | Loss of access/connectivity | X; separate written plan | N/A; recovery not established |
| C02 | Export backup, restore configuration, change account/session settings | Device | UI/API | Sensitive read or write | High | None in first audit | Secret exposure, session or config changes | X; separate written plan | N/A; restore unproven |

## DESTRUCTIVE OPERATIONS — excluded from first audit

| Test ID | Operation | Target | Method | Read/Write | Risk | Expected result | Side effects | Authorization | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| X01 | Reset, reboot, flash, erase, repartition, unlock, patch or bootloader/recovery operations | Device | UI/API/service tools | Write/destructive | High | None in first audit | Outage, data loss or brick | X; independently evidenced recovery gate and separate explicit approval | N/A; recovery unproven |

## Closure and recovery checklist

Before audit owner records device identification, known working access, physical access, power stability, contact/stop authority, whether vendor-supported recovery is known, and an incident plan. Unknown recovery remains explicit; no reset, restore, reboot or flash is a contingency in this plan. If access or connectivity is affected, stop and notify owner; do not improvise. Log observations and failures with redaction, compare against intended scope and preserve no secrets. A hardware test result cannot establish broader model compatibility, and QEMU cannot prove it.
