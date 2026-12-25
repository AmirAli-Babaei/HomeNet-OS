# هاب یکپارچهٔ تمام تحقیقات HomeNet OS (مرجع واحد برای همهٔ ایجنت‌ها)

> **هدف این سند:** همهٔ تحقیقات پروژه (۷۶+ سند در `docs/research/` و `docs/knowledge-base/research/` به‌همراه بک‌لاگ و ممیزی امنیتی) در یک صفحهٔ واحد با لینک‌های مستقیم گردآوری شده‌اند تا **همهٔ ایجنت‌ها (Claude Code / Amor، Muse AI، Antigravity، Codex و ایجنت‌های بعدی)** بدون جستجوی پراکنده، دقیقاً به جدیدترین دانش پروژه دسترسی داشته باشند.
>
> **قواعد پایه (`CONFIRMED`):** فقط **GreenPacket D5H-EA62** و **ZLT X28** هدف پروژه هستند ([SCOPE_FA.md](../SCOPE_FA.md)). حالت پیش‌فرض **`LAB_ONLY`** است ([AGENTS.md](../../AGENTS.md)).

---

## ۱. راهنمای سریع شروع برای هر ایجنت (چه چیزی را اول بخوانید؟)

| نقش / کار | اسنادی که حتماً اول بخوانید |
|---|---|
| **همهٔ ایجنت‌ها (نقطهٔ ورود)** | [MASTER_COMPOSITION_MATRIX_2026_FA.md](MASTER_COMPOSITION_MATRIX_2026_FA.md) · [IMPLEMENTATION_BACKLOG_FA.md](../knowledge-base/IMPLEMENTATION_BACKLOG_FA.md) · [AUDIT_2026-12-26_FA.md](../../reports/security/AUDIT_2026-12-26_FA.md) |
| **هستهٔ شبکه / کرنل 4.19 / OpenWrt (Track A)** | [KERNEL419_LIMITS_FA.md](KERNEL419_LIMITS_FA.md) · [D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md](D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md) · [FAILOVER_ALGORITHMS_FA.md](FAILOVER_ALGORITHMS_FA.md) · [STORAGE_FLASH_LOG_FA.md](../knowledge-base/research/STORAGE_FLASH_LOG_FA.md) |
| **اشتراک / VPN / پنل / API / تست و CI (Track C)** | [MASTER_COMPOSITION_MATRIX_2026_FA.md](MASTER_COMPOSITION_MATRIX_2026_FA.md) · [SINGBOX_XRAY_FA.md](../knowledge-base/research/SINGBOX_XRAY_FA.md) · [SPLIT_ROUTING_LISTS_FA.md](SPLIT_ROUTING_LISTS_FA.md) · [PANEL_UX_SPEC_FA.md](PANEL_UX_SPEC_FA.md) · [IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md](IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md) |
| **تحقیق و R&D (Track B / Muse AI)** | [RD_ROUND10_INDEX_FA.md](RD_ROUND10_INDEX_FA.md) · [RD_ROUND9_INDEX_FA.md](RD_ROUND9_INDEX_FA.md) · [RD_ROUND8_INDEX_FA.md](RD_ROUND8_INDEX_FA.md) · [RD_ROUND7_SUMMARY_FA.md](RD_ROUND7_SUMMARY_FA.md) · [21_OPEN_QUESTIONS.md](../knowledge-base/21_OPEN_QUESTIONS.md) |
| **امنیت، مجوز و رهاسازی** | [THREAT_MODEL_FA.md](THREAT_MODEL_FA.md) · [SUPPLY_CHAIN_SBOM_FA.md](SUPPLY_CHAIN_SBOM_FA.md) · [LICENSING_COMMERCIAL_FA.md](../knowledge-base/research/LICENSING_COMMERCIAL_FA.md) · [UPDATE_OTA_DESIGN_FA.md](UPDATE_OTA_DESIGN_FA.md) |

---

## ۲. تحقیقات جدید و تلفیقی (`docs/research/` — ۳۲ سند)

- **[MASTER_COMPOSITION_MATRIX_2026_FA.md](MASTER_COMPOSITION_MATRIX_2026_FA.md)** — ماتریس جامع ترکیب ۳۰+ پروژه (OpenWrt، PassWall، Xray، sing-box، `mwan3-nft`/`mwan4`، MikroTik PCC، OPNsense، `cake-autorate`/`unRAVEL`، Asuswrt-Merlin، VyOS، `modemdata`/`modemband` و هشدارهای مجوز)
- **مشخصات فنی اجرایی (Architecture Specs):** [OPENWRT_FEED_IMAGEBUILDER_SPEC_FA.md](OPENWRT_FEED_IMAGEBUILDER_SPEC_FA.md) · [SPLIT_DNS_CONFIG_SPEC_FA.md](SPLIT_DNS_CONFIG_SPEC_FA.md) · [MT6890_PREFLIGHT_DECISION_MATRIX_FA.md](MT6890_PREFLIGHT_DECISION_MATRIX_FA.md) · [MULTIWAN_BONDING_MTU_SPEC_FA.md](MULTIWAN_BONDING_MTU_SPEC_FA.md) · [QA_PACKET_LAB_MATRIX_C1_C7_FA.md](QA_PACKET_LAB_MATRIX_C1_C7_FA.md)
- **دورهای R&D جدید:** [RD_ROUND7_SUMMARY_FA.md](RD_ROUND7_SUMMARY_FA.md) · [RD_ROUND8_INDEX_FA.md](RD_ROUND8_INDEX_FA.md) · [RD_ROUND9_INDEX_FA.md](RD_ROUND9_INDEX_FA.md) · [RD_ROUND10_INDEX_FA.md](RD_ROUND10_INDEX_FA.md)
- **سخت‌افزار، کرنل 4.19 و بازیابی:** [KERNEL419_LIMITS_FA.md](KERNEL419_LIMITS_FA.md) · [D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md](D5H_X28_RECOVERY_AND_BOOTCHAIN_RESEARCH_FA.md) · [CELLULAR_AT_COMMANDS_FA.md](CELLULAR_AT_COMMANDS_FA.md) · [WIFI6_MT7915_FA.md](WIFI6_MT7915_FA.md) · [HARDWARE_PROBE_PLAN_FA.md](HARDWARE_PROBE_PLAN_FA.md) · [GATE_RECONCILIATION_FA.md](GATE_RECONCILIATION_FA.md)
- **شبکه، Failover، Bonding و DNS:** [FAILOVER_ALGORITHMS_FA.md](FAILOVER_ALGORITHMS_FA.md) · [IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md](IRAN_ISP_IPV6_DNS_FAILURE_MODES_FA.md) · [SPLIT_ROUTING_LISTS_FA.md](SPLIT_ROUTING_LISTS_FA.md) · [MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md](MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md) · [USERSPACE_BONDING_VPS_FA.md](USERSPACE_BONDING_VPS_FA.md) · [USERSPACE_STACK_FA.md](USERSPACE_STACK_FA.md)
- **امنیت، آپدیت، محصول و UX:** [THREAT_MODEL_FA.md](THREAT_MODEL_FA.md) · [SUPPLY_CHAIN_SBOM_FA.md](SUPPLY_CHAIN_SBOM_FA.md) · [UPDATE_OTA_DESIGN_FA.md](UPDATE_OTA_DESIGN_FA.md) · [TELEMETRY_PRIVACY_FA.md](TELEMETRY_PRIVACY_FA.md) · [PANEL_UX_SPEC_FA.md](PANEL_UX_SPEC_FA.md)
- **برنامه‌ریزی و عملیات:** [ROADMAP_MVP_FA.md](ROADMAP_MVP_FA.md) · [DOCS_CONSOLIDATION_FA.md](DOCS_CONSOLIDATION_FA.md) · [SUPPORT_OPERATIONS_FA.md](SUPPORT_OPERATIONS_FA.md) · [PRICING_BUSINESS_FA.md](PRICING_BUSINESS_FA.md)

---

## ۳. پایگاه دانش تحقیقاتی قبلی (`docs/knowledge-base/research/` — ۵۰ سند)

- **ایندکس‌های دورهای ۱ تا ۶:** [RESEARCH_INDEX_FA.md](../knowledge-base/research/RESEARCH_INDEX_FA.md) · [RESEARCH2_INDEX_FA.md](../knowledge-base/research/RESEARCH2_INDEX_FA.md) · [SIMILAR3_INDEX_FA.md](../knowledge-base/research/SIMILAR3_INDEX_FA.md) · [RESEARCH5_INDEX_FA.md](../knowledge-base/research/RESEARCH5_INDEX_FA.md) · [RESEARCH6_INDEX_FA.md](../knowledge-base/research/RESEARCH6_INDEX_FA.md)
- **معماری و فریمورهای مرجع:** [FIRMWARE_BLUEPRINT_FA.md](../knowledge-base/research/FIRMWARE_BLUEPRINT_FA.md) · [FIRMWARES_OS_FA.md](../knowledge-base/research/FIRMWARES_OS_FA.md) · [SIMILAR_PRODUCTS_FA.md](../knowledge-base/research/SIMILAR_PRODUCTS_FA.md) · [OPENWRT_PANELS_FA.md](../knowledge-base/research/OPENWRT_PANELS_FA.md) · [OPENWRT_PASSWALL_FA.md](../knowledge-base/research/OPENWRT_PASSWALL_FA.md) · [GLOBAL_VPN_ROUTERS_FA.md](../knowledge-base/research/GLOBAL_VPN_ROUTERS_FA.md) · [IRAN_PANELS_FA.md](../knowledge-base/research/IRAN_PANELS_FA.md) · [IRAN_ECOSYSTEM_FA.md](../knowledge-base/research/IRAN_ECOSYSTEM_FA.md)
- **D5H / X28 / سخت‌افزار و سلولی:** [D5H_IDENTITY_FA.md](../knowledge-base/research/D5H_IDENTITY_FA.md) · [D5H_X28_FA.md](../knowledge-base/research/D5H_X28_FA.md) · [X28_DWR_DEEP_FA.md](../knowledge-base/research/X28_DWR_DEEP_FA.md) · [MEDIATEK_SILICON_FA.md](../knowledge-base/research/MEDIATEK_SILICON_FA.md) · [IRAN_HARDWARE_FA.md](../knowledge-base/research/IRAN_HARDWARE_FA.md) · [CELLULAR_LAYER_FA.md](../knowledge-base/research/CELLULAR_LAYER_FA.md) · [CELLULAR_MODEM_PROJECTS_FA.md](../knowledge-base/research/CELLULAR_MODEM_PROJECTS_FA.md) · [IRAN_CELLULAR_FA.md](../knowledge-base/research/IRAN_CELLULAR_FA.md) · [BAND_LOCK_UX_FA.md](../knowledge-base/research/BAND_LOCK_UX_FA.md) · [ANTENNA_RF_FA.md](../knowledge-base/research/ANTENNA_RF_FA.md) · [POWER_UPS_FA.md](../knowledge-base/research/POWER_UPS_FA.md) · [STORAGE_FLASH_LOG_FA.md](../knowledge-base/research/STORAGE_FLASH_LOG_FA.md)
- **VPN / پروتکل / Multi-WAN / DNS / IPv6:** [VPN_PROXY_LAYER_FA.md](../knowledge-base/research/VPN_PROXY_LAYER_FA.md) · [SINGBOX_XRAY_FA.md](../knowledge-base/research/SINGBOX_XRAY_FA.md) · [PROTOCOL_FRONTIER_FA.md](../knowledge-base/research/PROTOCOL_FRONTIER_FA.md) · [IRAN_SPLIT_PROTOCOLS_FA.md](../knowledge-base/research/IRAN_SPLIT_PROTOCOLS_FA.md) · [MULTIWAN_LAYER_FA.md](../knowledge-base/research/MULTIWAN_LAYER_FA.md) · [MULTIWAN_DEEP_FA.md](../knowledge-base/research/MULTIWAN_DEEP_FA.md) · [MULTIWAN_PRODUCTS_FA.md](../knowledge-base/research/MULTIWAN_PRODUCTS_FA.md) · [DNS_DEEP_FA.md](../knowledge-base/research/DNS_DEEP_FA.md) · [IPV6_TRANSITION_FA.md](../knowledge-base/research/IPV6_TRANSITION_FA.md) · [TIME_SYNC_NTP_FA.md](../knowledge-base/research/TIME_SYNC_NTP_FA.md)
- **QoS / والدین / مهمان / Wi-Fi / عملکرد:** [QOS_QUOTA_PARENTAL_FA.md](../knowledge-base/research/QOS_QUOTA_PARENTAL_FA.md) · [QOS_PARENTAL_LAYER_FA.md](../knowledge-base/research/QOS_PARENTAL_LAYER_FA.md) · [PARENTAL_DEEP_FA.md](../knowledge-base/research/PARENTAL_DEEP_FA.md) · [CAPTIVE_PORTAL_GUEST_FA.md](../knowledge-base/research/CAPTIVE_PORTAL_GUEST_FA.md) · [GUEST_CAPTIVE_PORTAL_FA.md](../knowledge-base/research/GUEST_CAPTIVE_PORTAL_FA.md) · [WIFI_MESH_LAYER_FA.md](../knowledge-base/research/WIFI_MESH_LAYER_FA.md) · [PERFORMANCE_TUNING_FA.md](../knowledge-base/research/PERFORMANCE_TUNING_FA.md)
- **امنیت / بکاپ / آپدیت / تست / i18n / لایسنس:** [SECURITY_PRIVACY_FA.md](../knowledge-base/research/SECURITY_PRIVACY_FA.md) · [FIREWALL_IDS_FA.md](../knowledge-base/research/FIREWALL_IDS_FA.md) · [BACKUP_MIGRATION_FA.md](../knowledge-base/research/BACKUP_MIGRATION_FA.md) · [UI_UPDATE_SECURITY_FA.md](../knowledge-base/research/UI_UPDATE_SECURITY_FA.md) · [REMOTE_MANAGEMENT_OBSERVABILITY_FA.md](../knowledge-base/research/REMOTE_MANAGEMENT_OBSERVABILITY_FA.md) · [TESTING_QA_FA.md](../knowledge-base/research/TESTING_QA_FA.md) · [ACCESSIBILITY_I18N_FA.md](../knowledge-base/research/ACCESSIBILITY_I18N_FA.md) · [LICENSING_COMMERCIAL_FA.md](../knowledge-base/research/LICENSING_COMMERCIAL_FA.md)

---

## ۴. اسناد تلفیقی، بک‌لاگ و گزارش‌های میدانی/امنیتی

- [IMPLEMENTATION_BACKLOG_FA.md](../knowledge-base/IMPLEMENTATION_BACKLOG_FA.md) — بک‌لاگ اولویت‌بندی‌شده (A/B/C/D/E)
- [COMPETITOR_FEATURES_FA.md](../knowledge-base/COMPETITOR_FEATURES_FA.md) — مقایسهٔ قابلیت رقبا
- [00_MASTER_README.md](../knowledge-base/00_MASTER_README.md) — راهنمای ۲۷ سند پایهٔ مهندسی (`00` تا `27`)
- [AUDIT_2026-12-26_FA.md](../../reports/security/AUDIT_2026-12-26_FA.md) — ممیزی امنیتی ۲۰۲۶-۱۲-۲۶ (یافته‌های F1 تا F12)
- [webui-readonly-2026-12-25.md](../../reports/d5h/webui-readonly-2026-12-25.md) — گزارش بازرسی فقط‌خواندنی WebUI D5H-EA62

---

## ۵. نکات مهم نگهداری برای ایجنت‌ها
1. هنگام افزودن هر سند تحقیق جدید در `docs/research/` یا `docs/knowledge-base/research/`، لینک آن را به همین صفحه اضافه کنید تا یک منبع حقیقت واحد باقی بماند.
2. هیچ سند تحقیق قدیمی را بدون تأیید انسانی پاک یا بازنویسی نکنید؛ اگر تعارض جدیدی پیدا شد، هم در سند مربوطه و هم در `docs/knowledge-base/26_CONFLICTS.md` ثبت کنید.
3. ادعاهای وب فقط با برچسب `CONFIRMED` / `STRONGLY_SUPPORTED` / `REPORTED` / `INFERRED` / `UNKNOWN` همراه با URL، تاریخ دسترسی و محدودیت‌ها ثبت شوند.
