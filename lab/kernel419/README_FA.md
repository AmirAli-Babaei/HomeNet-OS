# آزمایشگاه هستهٔ 4.19

آخرین نتیجه‌ها: [REPORT_2026-12-25_FA.md](REPORT_2026-12-25_FA.md)

یک ماشین مجازی QEMU با شبیه‌سازی نرم‌افزاری، داخل کانتینر Docker بدون دسترسی ویژه و با `--network none`. هستهٔ مهمان Debian 4.19 است: هم‌سری هستهٔ D5H و X28، ولی همان هستهٔ سازنده نیست و معماری آن x86 است.

```
docker build -f lab/kernel419/Dockerfile -t homenet-kernel419-lab .
docker run --rm --network none --memory 1000m --cpus 2 -v "$PWD:/src:ro" homenet-kernel419-lab k419 "python3 -u qualify419.py"
docker run --rm --network none --memory 1000m --cpus 2 -v "$PWD:/src:ro" homenet-kernel419-lab knew "python3 -u qualify.py"
```

دستور دوم آزمون‌های هستهٔ اصلی را با nftables اجرا می‌کند تا پسرفت دیده شود. نام آزمون را می‌توان به انتهای دستور اضافه کرد؛ نام ناشناخته خطاست.

کد خروج فقط وقتی صفر است که دستور مهمان موفق باشد و هیچ آزمونی رد نشده باشد. سقف زمان 1200 ثانیه است و با `HN_TIMEOUT` (در `docker run` با `-e HN_TIMEOUT=1200`) تغییر می‌کند. اسکریپت `lab.sh` همین دستورها را اجرا می‌کند. پس از تغییر `run.sh`، `guest-init.sh` یا `build-image.sh` باید image دوباره ساخته شود؛ فایل‌های Python در هر اجرا از مخزن خوانده می‌شوند.

موفقیت در این آزمایشگاه سازگاری با مودم را اثبات نمی‌کند.

## آزمون‌های دیگر

```
sh lab/kernel419/lab.sh stress-k419 5 1        # تغییر و خرابی تصادفی، دقیقه و seed
sh lab/kernel419/lab.sh long-k419 30 1         # دانلود بی‌پایان در تونل و مستقیم، با خرابی و تغییر QoS
sh lab/kernel419/lab.sh latency-k419 8 40 htb  # هر پاسخ کند یا گم‌شده کجا مانده است
sh lab/kernel419/lab.sh multipath              # جمع سرعت سه خط بدون MPTCP
python scripts/acceptance_matrix.py --collect LOG NAME   # نتیجهٔ یک لاگ را مدرک می‌کند
python scripts/acceptance_matrix.py            # آیا همهٔ شرط‌های RC برای همین کد برقرار است؟
```

برای اجرای طولانی `HN_TIMEOUT` را از زمان آزمون به‌علاوهٔ ده دقیقه بیشتر بگذارید. هنگام آزمون تأخیر، میزبان نباید کار سنگین دیگری داشته باشد: QEMU نرم‌افزاری است و هر توقف میزبان برای مهمان شبیه تأخیر شبکه است.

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

## هزینهٔ هسته

`lab.sh cost-k419` و `cost-knew`، اندازه‌گیری 2026-12-25 در QEMU نرم‌افزاری روی x86. حافظه (PSS) به مودم نزدیک‌تر است؛ زمان و سرعت فقط برای مقایسهٔ حالت‌ها با هم‌اند.

| حالت | حافظه 4.19 / 6.12 | قانون 4.19 / 6.12 | زمان اعمال 4.19 / 6.12 |
|---|---|---|---|
| بدون دستگاه | 27 / 27 MB | 166 / 47 | 0.3 / 0.2 ثانیه |
| 10 دستگاه | 27 / 27 MB | 484 / 206 | 1.2 / 0.6 ثانیه |
| 100 دستگاه | 28 / 27 MB | 2734 / 1376 | 6.0 / 1.3 ثانیه |
| 10 دستگاه و یک تونل Xray | 53 / 53 MB | 506 / 214 | 1.3 / 1.8 ثانیه |

هر تونل Xray حدود 25 MB می‌گیرد. حافظهٔ وضعیت روی دیسک با 100 دستگاه 76 KB است.

سرعت عبور (`cost-* speed`، دانلود/آپلود، Mbit/s) از آدرسی که خودش محدودیت ندارد:

| حالت | 4.19 | 6.12 |
|---|---|---|
| بدون دستگاه | 278 / 247 | 117 / 93 |
| 100 دستگاه با شمارش مصرف | 274 / 257 | 110 / 88 |
| 10 دستگاه با سقف سرعت | 112 / 202 | 72 / 53 |
| 100 دستگاه با سقف سرعت | 104 / 146 | 58 / 51 |

- تعداد دستگاه تقریباً اثری ندارد. روشن بودن حتی یک سقف سرعت همهٔ ترافیک LAN را از IFB رد می‌کند و سرعت را حدود نصف می‌کند؛ روی مودم باید اندازه‌گیری شود.
- دو هسته را از روی این جدول نباید با هم مقایسه کرد: تنظیمات ساخت و سربار شبیه‌سازی آن‌ها فرق دارد.
