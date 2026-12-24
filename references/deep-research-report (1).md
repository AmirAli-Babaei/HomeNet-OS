# HomeNet OS — Deep Research and Codex Handoff

تحقیق از صفر و با بازبینی مجدد منابع انجام شد و سند مستقل Codex آماده است:

**[دانلود `HomeNet_OS_Deep_Research_and_Codex_Handoff.md`](sandbox:/mnt/data/HomeNet_OS_Deep_Research_and_Codex_Handoff.md)**

## مهم‌ترین اصلاحات و یافته‌های تحقیق جدید

وضعیت X28 از چیزی که در تحقیقات قبلی داشتیم جلوتر رفته است. پروژه اصلی `mralinp/zlt-x28-openwrt` اکنون **نسخه پایدار v1.4.0 با commit `6a0e08a` در ۲۶ نوامبر ۲۰۲۶** دارد. معماری آن OpenWrt 23.05.5 userspace روی kernel اختصاصی 4.19.205 سازنده است و image نهایی با kernel و binaryهای vendor که از backup خود دستگاه تأمین می‌شوند assembly می‌شود. پروژه روی X28 و X28 Pro بوت شده، ولی بیشتر تست‌ها روی X28 انجام شده‌اند. citeturn562457view0turn782501search1

تست‌های پروژه X28 شامل backup کامل NAND، بررسی recovery، cellular، Wi-Fi، PassWall2/TPROXY، WireGuard، OpenVPN، SMS، A/B update و package feed اختصاصی است. در تست‌های ثبت‌شده WireGuard حدود 715/330 Mbps، OpenVPN حدود 100 Mbps و PassWall2 در یک سناریو حدود 206/40 Mbps اندازه‌گیری شده‌اند؛ این اعداد benchmark همان دستگاه و شرایط هستند و در سند به‌عنوان تضمین عملکرد HomeNet OS استفاده نشده‌اند. citeturn782501search2

پروژه مستقل `openwrt-mt6890` برای D-Link DWR-2000M A3 نیز تا **v3.2.3 / commit `93c2e46` در ۳۰ نوامبر ۲۰۲۶** پیش رفته است. اهمیتش برای ما در روش مهندسی است: همان استراتژی modern OpenWrt userspace + vendor 4.19.205 kernel را مستقل از پروژه X28 پیاده کرده و capabilityهای واقعی kernel را به‌جای نصب کورکورانه `kmod-*` استخراج می‌کند. citeturn562457view1

برای **D5H-EA62** همچنان هیچ مدرک عمومی معتبری پیدا نشد که OpenWrt یا recovery کامل آن را روی همان مدل تأیید کند. GreenPacket رسماً T750، Wi-Fi 6، 5G/4G/wired broadband و قابلیت‌های dual-channel را برای D5H اعلام می‌کند و MediaTek نیز تأیید می‌کند T750 شامل MT6890 با چهار Cortex-A55 تا 2GHz و شتاب‌دهنده شبکه است. اما RAM، flash، boot chain، partition map، kernel، switch/PHY، recovery و calibration layout دقیق D5H در سند عمداً **UNKNOWN** باقی مانده‌اند. citeturn279612search0turn279612search1turn279612search2

همچنین دوباره GreenPacket-Jailbreak بررسی شد. خود پروژه صراحتاً D5H را **تست‌شده نمی‌داند** و فقط احتمال سازگاری به‌دلیل codebase مشترک OEM را مطرح می‌کند. بنابراین در HomeNet OS از آن به‌عنوان سرنخ مهندسی استفاده می‌کنیم، نه مسیر نصب یا recovery اثبات‌شده. citeturn598612search0turn598612search1

WRTPro نیز مجدداً مستقیماً از صفحه رسمی بررسی شد. این محصول برای D5H-EA62 قابلیت‌هایی مانند APN، band/cell lock، SMS و USSD را اعلام می‌کند و در سطح عمومی subscription، kill switch، کنترل IPv6، per-device policy، DNS امن، ad blocking و monitoring دارد. اما قابلیت «دو اینترنت» در صفحه فعلی هنوز **در حال توسعه** توصیف شده است. این پروژه برای ما benchmark محصول و UX است، نه منبع implementation. citeturn402003view0

## تصمیم معماری که در سند برای Codex تثبیت شده

هدف همچنان **Full Custom Firmware** است، ولی Full Custom الزاماً به معنی تعویض kernel نیست. برای X28 شواهد فعلی به‌شدت به نفع **HomeNet OS userspace + vendor kernel/backend** هستند. برای D5H ابتدا feasibility مستقل انجام می‌شود و تا زمانی که recovery واقعی روی exact revision اثبات نشده، هیچ image روی سخت‌افزار نوشته نخواهد شد.

سند همچنین یک قانون مهم برای Codex تعریف می‌کند: هر claim باید یکی از وضعیت‌های `VERIFIED-EXACT`، `PROJECT-DOCUMENTED`، `RELATED-MODEL`، `PLAUSIBLE-UNVERIFIED`، `UNKNOWN` یا `UNSUPPORTED` داشته باشد. این باعث می‌شود Codex نتواند مثلاً مشخصات X28 را به D5H تعمیم بدهد یا Superadmin را معادل root/recovery فرض کند.

## محتوای سند

داخل فایل، معماری سه‌گانه Overlay / OpenWrt userspace + vendor kernel / full kernel replacement، ساختار shared core + target adapters، reverse engineering غیرمخرب، kernel ABI و `CONFIG_MODVERSIONS`، fw3/fw4، nftables/iptables، modem backend، MIPC/CCCI/AT/QMI/MBIM، Ethernet/WAN mapping، mwan3/PBR، sticky flows، health checking، failover hysteresis، Xray/VLESS/Reality، PassWall2، sing-box، subscription security و SSRF protection، WireGuard/OpenVPN، Wi-Fi/Guest/IoT، DNS/DHCP/firewall، SQM/QoS/offload، monitoring، SMS، thermal testing، UI فارسی/انگلیسی، reproducible builds، SBOM، licensing، CI، QEMU limitations، namespace/netem lab، threat model، recovery gates، risk register، acceptance criteria، ساختار repository، `AGENTS.md` و ADR template آمده است.

یک **برنامه اجرایی دقیق دو هفته اول Codex** هم در ابتدای سند گذاشته شده است تا Agent به‌جای دوباره برنامه‌ریزی‌کردن پروژه، مستقیم وارد source audit، ساخت lab سه-WAN، طراحی schema/API، target abstraction و تست‌ها شود.

نسخه فعلی سند حدود **۵۳۰۰ کلمه** و ۴۱KB است و عمداً از پر کردن جاهای خالی با حدس خودداری شده؛ مخصوصاً در مورد D5H. این برای شروع مهندسی پروژه بسیار ارزشمندتر از یک سند طولانی‌تر ولی پر از مشخصات ساختگی است.