# آزمایشگاه هستهٔ 4.19

یک ماشین مجازی QEMU با شبیه‌سازی نرم‌افزاری، داخل کانتینر Docker بدون دسترسی ویژه و با `--network none`. هستهٔ مهمان Debian 4.19 است: هم‌سری هستهٔ D5H و X28، ولی همان هستهٔ سازنده نیست و معماری آن x86 است.

```
docker build -f lab/kernel419/Dockerfile -t homenet-kernel419-lab .
docker run --rm --network none --memory 1000m --cpus 2 -v "$PWD:/src:ro" homenet-kernel419-lab k419 "python3 -u qualify419.py"
docker run --rm --network none --memory 1000m --cpus 2 -v "$PWD:/src:ro" homenet-kernel419-lab knew "python3 -u qualify.py"
```

دستور دوم آزمون‌های هستهٔ اصلی را با nftables اجرا می‌کند تا پسرفت دیده شود. نام آزمون را می‌توان به انتهای دستور اضافه کرد؛ نام ناشناخته خطاست.

کد خروج فقط وقتی صفر است که دستور مهمان موفق باشد و هیچ آزمونی رد نشده باشد. سقف زمان 1200 ثانیه است و با `HN_TIMEOUT` (در `docker run` با `-e HN_TIMEOUT=1200`) تغییر می‌کند. اسکریپت `lab.sh` همین دستورها را اجرا می‌کند. پس از تغییر `run.sh`، `guest-init.sh` یا `build-image.sh` باید image دوباره ساخته شود؛ فایل‌های Python در هر اجرا از مخزن خوانده می‌شوند.

موفقیت در این آزمایشگاه سازگاری با مودم را اثبات نمی‌کند.

## سازگاری هسته

```
sh lab/kernel419/lab.sh caps-k419        # هر قابلیت را واقعاً امتحان می‌کند
sh lab/kernel419/lab.sh caps-knew
sh lab/kernel419/lab.sh cost-k419        # حافظه، تعداد قانون و زمان هر تغییر
python3 product/gateway/core/hn_compat.py report.txt   # همان داوری روی خروجی hn-preflight.sh
```

اندازه‌گیری 2026-12-25 روی دو هستهٔ Debian آزمایشگاه؛ ستون آخر برای هستهٔ سازنده است و اندازه‌گیری نشده.

| قابلیت | Debian 4.19 | Debian 6.12 | اگر نباشد هسته چه می‌کند | X28 (REPORTED) |
|---|---|---|---|---|
| nftables با `inet`، NAT، tproxy و quota | FALLBACK_AVAILABLE: زنجیرهٔ NAT در `inet` رد شد | SUPPORTED | iptables + ipset (`hn_xtables.py`) | ندارد |
| iptables، ip6tables، ipset، CONNMARK، statistic، addrtype، TCPMSS، NAT، REDIRECT | SUPPORTED | SUPPORTED | راه دیگری روی 4.19 نیست؛ `check` رد می‌کند | UNVERIFIED |
| TPROXY | SUPPORTED | SUPPORTED | بدون آن تونل VLESS خاموش می‌ماند، WireGuard کار می‌کند | UNVERIFIED |
| WireGuard | SUPPORTED (بک‌پورت Debian) | SUPPORTED | REQUIRES_MODULE: ماژول wireguard-linux-compat ساخته‌شده برای همان هسته | UNVERIFIED |
| HTB، FQ-CoDel، IFB، clsact، mirred، u32 | SUPPORTED | SUPPORTED | لازم‌اند | UNVERIFIED |
| flower | SUPPORTED | SUPPORTED | فیلتر u32 | UNVERIFIED |
| CAKE | SUPPORTED | SUPPORTED | HTB با برگ fq_codel | UNVERIFIED |
| namespaces | SUPPORTED | SUPPORTED | اجرا در شبکهٔ خود روتر | ندارد |
| MPTCP | FALLBACK_AVAILABLE | SUPPORTED | هر اتصال روی یک WAN می‌ماند؛ این تقسیم بار است و bonding نیست | ندارد |

برای D5H همهٔ ردیف‌ها UNVERIFIED است چون تنظیمات هستهٔ آن را نداریم. مقدار نامعلوم هیچ‌وقت «موجود» حساب نمی‌شود.
