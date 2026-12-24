# HomeNet OS — Phase 6B

**PARTIAL — Gateway عملیاتی در آزمایشگاه ایزوله**. اجرای واقعی Linux در VM پایدار Debian 13.8 روی QEMU 11.1 WHPX انجام شد. رابط‌های سه WAN مجازی‌اند. مجوز LAB_ONLY حفظ شد.

## نتیجه عملی

- سرویس systemd خودکار، Type=notify، Watchdog و Restart=on-failure؛ بوت‌های مستقل و خاموشی تمیز تأیید شدند. خرابی لینک مجازی و بازیابی خودکار با بسته واقعی، تغییر ترتیب و وزن WAN، مسیر اجباری دستگاه و سرویس، و rollback پس از خطای تزریق‌شده موفق بودند. در یک نمونه ۲۰ جریان مستقل به نسبت 8/8/4 میان سه WAN توزیع شدند. نشست‌های قبلی با conntrack mark باقی می‌مانند؛ تغییر سیاست اجباری لزوماً نشست موجود را باطل نمی‌کند.
- backend محلی احراز هویت‌شده، کنترل تغییر تنظیمات با revision و رد ورودی نامعتبر. در مرورگر واقعی Edge، پنل اصلی WAN1 را قطع کرد، مسیر به WAN2 رسید، فایل پشتیبان تنظیمات دریافت و تنظیم قبلی بازگردانده شد. API فقط روی 127.0.0.1 و با توکن موقت کار می‌کند؛ چندکاربره و RBAC کامل پیاده نشده است.
- QoS با HTB و fq_codel؛ دانلود نمونه 5.023 Mbps به 0.480 Mbps با سقف 512 kbit/s و آپلود به 0.480 Mbps رسید. سقف گروه 768 kbit/s در یک جریان 0.699 Mbps ثبت شد. آزمون همزمان چند عضو گروه، اولویت صدا/بازی، اندازه‌گیری Bufferbloat و policing آپلود IPv6 هنوز تکمیل نشده‌اند. سقف دانلود IPv6 در کد وجود دارد ولی اندازه‌گیری مستقل انجام نشد.
- سهمیه روزانه متصل به nftables، سهمیه ماهانه و بازه زمانی UTC با کنترل مثبت/منفی واقعی موفق شدند. پس از reboot نسخه تنظیم 60 و مجموع ارسال 398178 و دریافت 11300682 بایت حفظ شدند. حسابداری در خاموشی تمیز تأیید شده؛ امکان از دست رفتن بازه کوتاه حسابداری در قطع ناگهانی و رقابت بسته با تغییر quota باقی است. سهمیه فعلی مشترک آزمایشگاه است.
- WireGuard واقعی 1.0.20210914-3؛ Handshake، 188 بایت دریافت و 228 بایت ارسال رمزنگاری‌شده، UDP زیرین با tcpdump و پاسخ سر ترافیک LAN تأیید شد. در آزمون قطع تونل، Kill Switch، DNS و IPv6 leak block موفق بودند. این تونل آزمایشی موقت است؛ مدیریت و اعمال تونل پایدار برای هر دستگاه/سرویس باقی است.
- Xray 26.10.21 از انتشار رسمی نصب و hash آن تأیید شد. تست تنظیمات server/client و اتصال SOCKS موفق شدند و HTTP مستقیم به endpoint داخلی شاهد مثبت داشت. ولی هیچ payload از مسیر VLESS/XHTTP/REALITY، VLESS/XHTTP/TLS و VLESS/RAW/TLS دریافت نشد؛ هر سه پس از SOCKS-ready با timeout شکست خوردند. لاگ‌های علامت‌گذاری‌شده پذیرش و پردازش outbound را ثبت کردند. علت دقیق شبکه/حمل داده فراتر از این مرز هنوز اثبات نشده است. بررسی trace بسته و مسیر پاسخ مشترک گام بعدی است.
- DNS، NAT، IPv4/IPv6 و default deny پایه از Phase 6A حفظ شده‌اند؛ ۲۳ آزمون قبلی شواهد مستقل خود را دارند. مدیریت کامل Firewall/DNS، مدیریت کاربران و دستگاه‌ها، اولویت سرویس کاربردی کامل و health/loss چندنمونه‌ای و failback hysteresis هنوز ناقص هستند. Health فعلی با ping همتای مجازی و RTT آن سنجیده می‌شود.

## Bonding

MPTCP هسته Linux گزینه منتخب برای آزمایش بعدی با endpoint سازگار و چند subflow است. OpenMPTCProuter گزینه مرجع برای لایه تونل/همتای مشترک است. آزمون دوطرفه واقعی انجام نشده و توزیع وزن فعلی per-flow است.
- https://docs.kernel.org/networking/mptcp.html
- https://www.openmptcprouter.com/about
- https://xtls.github.io/en/config/transports/tls.html
- https://github.com/XTLS/Xray-core/releases/tag/v26.10.21
- https://packages.debian.org/trixie/amd64/wireguard-tools/download

## اجرا و شواهد

از ریشه پروژه `node product/gateway/operational-host.cjs --serve` اجرا شود، URL محلی چاپ‌شده را باز کنید، کلید موقت همان کنسول را در قسمت Gateway وارد کنید. Ctrl+C درخواست خاموشی مهمان را ارسال می‌کند. نصب مجدد لازم نیست. برای بازتولید، `node lab/gateway-qemu/deploy6b.cjs` بسته‌های محلی و هش‌شده را به دیسک اختصاصی منتقل می‌کند. `node product/gateway/operational-host.cjs --test` آزمون‌های شبکه را اجرا می‌کند و در وضعیت فعلی به دلیل سه شکست Xray کد ۱ برمی‌گرداند. `--restart-test` با NODE_PATH حاوی Playwright، اجرای UI و بازیابی داده را بررسی می‌کند.

- [تست شبکه نهایی](TEST-test-1797891072872.json) — ۲۲ PASS، ۳ FAIL.
- [تست restart و پنل](TEST-restart-test-1797891125336.json) — ۵ PASS.
- [لاگ شبکه](operational-1797890978519.serial.log)، [لاگ restart](operational-1797891099268.serial.log) — HN6B_CLEANUP و Power down واقعی.
- [تست‌های نرم‌افزاری](software-tests.txt)، [تست legacy](legacy-device-tests.txt)، [تست جدید auth](operational-unit.txt) — ۲۱۲ Node PASS. Python: ۱۴ PASS در چهار اجرای محفوظ در این پوشه. آزمون‌های تاریخی مرورگر و suiteهای guest قبلی در این فاز مجدداً اجرا نشده‌اند.
- [سورس سرویس](../../../product/gateway/operational.py)، [backend](../../../product/gateway/operational-host.cjs)، [UI اصلی](../../../product/index.html)، [VPN](../../../product/gateway/vpn_lab.py)، [deployment](../../../lab/gateway-qemu/deploy6b.cjs).

Snapshot آفلاین `phase6b-operational-1797891125336` ایجاد و qemu-img check بدون خطا پایان یافت. دو snapshot Phase6A حفظ شدند. بازیابی از snapshot فقط با VM خاموش و تأیید مالک برای برگشت داده‌های جدید لازم است.

بازبینی مستقل انجام شد. مسیر انتشار کلید آزمایشی Xray جدا شد، فیلتر IPv6 دانلود و `-no-user-config` اضافه شدند. QEMU در همه اجرای عملیاتی `-nic none` داشت؛ مسیر کنترل تنها serial روی loopback بود؛ هیچ modem، firmware یا تنظیمات شبکه Windows تغییر نکرد. درگاه serial به اعتماد محلی میزبان متکی است؛ تفاضل مستقل تنظیمات شبکه Windows ثبت نشده است.

## هش پیاده‌سازی و شواهد منتخب

- `product/gateway/gateway.py` — `552765aa872e430823f835140e75d459ad6217b6f87ed5abc42fe7e0e5749dc4`
- `product/gateway/operational.py` — `ca1a37170dc7dcc6dbff28481de2510cd3c99c2b14995467c5543abaf767aa4f`
- `product/gateway/vpn_lab.py` — `a468aaefb67af9013a0da9d2b736176905a2f2f03af2427b77e686497955fc30`
- `product/gateway/operational-host.cjs` — `d3de3faab18194d04c0bf5d92a65e992865a6ba2127f662d07a62cb1cd31ca3e`
- `product/gateway/operational-ui.js` — `c0edac0aad90c33ed0ab572abca02cd8afe18474ef910423a6dcdfc9dbac06bb`
- `product/gateway/operational.test.cjs` — `74ba43b6e3c00c7c4e5bb79818aa48b3ef2cee827e9851ae33057145bc4ecaf3`
- `product/index.html` — `3c0913e4d20384f6e76e2a69e9112e0067fe225638de1454efc93e0c3c256b14`
- `product/d5h/monitor-server.cjs` — `d45f787bd7e398b505f8fdd7e55c63f938e159a66d712aed2a51d6c40dd65020`
- `product/browser.cjs` — `6ced75d4fa622cca9a805d8f681d0ff5afa858fa1146c5674b8a42c2ea4791f9`
- `lab/gateway-qemu/deploy6b.cjs` — `0ac6256adceba2ddc1047e15efaed24692f94d85c8ee514dd9dfd2854b323e44`
- `lab/gateway-qemu/hn-operational.service` — `7363c542fe6921a6ebd73d98eac10d48802c81c964cb217a9d3f9d4fa6c33e2e`
- `reports/gateway/phase6b/TEST-test-1797891072872.json` — `0c6dd19dab0d05fa4acd311ff0b2bc2f1201ca8d1c88aaeaad40073524486636`
- `reports/gateway/phase6b/TEST-restart-test-1797891125336.json` — `d7eaa543e2e5b4888ed576354a0d48605a642e20cfe5232ee31468a0b742931d`

