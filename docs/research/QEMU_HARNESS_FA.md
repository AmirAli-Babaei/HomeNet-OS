# مشخصات هارنس آزمایشگاهی QEMU برای HomeNet OS — فقط D5H و X28

> **برچسب وضعیت: `LAB_ONLY`**
> **دامنه سخت‌افزاری هدف: فقط GreenPacket D5H-EA62 و ZLT X28**
> **این سند مشخصات آزمایشگاه مجازی است، نه اثبات کار روی سخت‌افزار واقعی.**
> هیچ نتیجه‌ای از این هارنس نباید به‌عنوان اعتبارسنجی فریمور، مودم سلولی،
> درایور، بوت‌لودر، رادیو، SIM، آنتن یا WAN واقعی D5H/X28 گزارش شود.

| فیلد | مقدار |
|---|---|
| نام سند | `QEMU_HARNESS_FA.md` |
| پروژه | HomeNet OS |
| نوع سند | مشخصات هارنس آزمایشگاهی (Lab Harness Specification) |
| زبان | فارسی، با اصطلاحات و دستورهای فنی به انگلیسی |
| وضعیت | `LAB_ONLY` — پیش‌نویس پژوهشی |
| هدف‌های سخت‌افزاری آینده | فقط D5H و X28 |
| خروجی مورد انتظار | توپولوژی‌های تکرارپذیر، impairment کنترل‌شده، تست و شواهد |
| خارج از دامنه | فلش‌کردن، فریمور نهایی، ادعای bonding واقعی، تست رادیویی |

---

## ۱. هدف

هارنس QEMU باید محیطی ارزان، امن، تکرارپذیر و قابل خودکارسازی فراهم کند تا
منطق HomeNet OS پیش از تماس با سخت‌افزار واقعی D5H/X28 آزموده شود:

1. مسیریابی چند-WAN و انتخاب مسیر.
2. failover هنگام قطع، تأخیر، loss یا خرابی یک uplink مجازی.
3. load-balancing در سطح flow، نه الزاماً تقسیم یک flow واحد.
4. سیاست QoS، quota، اولویت و محدودسازی نرخ.
5. رفتار DNS، DHCP، NAT، firewall و policy routing در شرایط خطا.
6. تحمل پروتکل‌های VPN و تونل در برابر impairment، بدون ادعای کارایی واقعی.
7. ثبت لاگ، متریک، pcap و شواهد قابل بازتولید برای هر اجرا.
8. بازگشت سریع به وضعیت پاک با snapshot یا overlay تازه.

هارنس جایگزین تست روی D5H/X28 نیست. QEMU فقط رفتار نرم‌افزار مهمان،
پشته شبکه Linux و منطق کنترل را در توپولوژی مصنوعی نشان می‌دهد.

## ۲. اصول غیرقابل مذاکره

### ۲.۱ برچسب LAB_ONLY

- هر گزارش، لاگ، نمودار و نتیجه باید برچسب `LAB_ONLY` داشته باشد.
- نام فایل خروجی بهتر است شامل `lab-only`، تاریخ، توپولوژی و seed باشد.
- نتیجه نباید با عباراتی مانند «روی D5H تأیید شد» منتشر شود.
- اگر تصویری از داشبورد گرفته می‌شود، روی آن یا کنار آن `LAB_ONLY` بیاید.
- متریک QEMU نباید به‌عنوان throughput واقعی مودم D5H یا X28 تفسیر شود.

### ۲.۲ فقط D5H و X28

- پروفایل‌های هدف آینده فقط `d5h` و `x28` هستند.
- دستگاه‌های دیگر فقط مرجع پژوهشی‌اند و نباید به پروفایل هدف تبدیل شوند.
- نام پروفایل آزمایشگاهی نباید وانمود کند که سخت‌افزار واقعی شبیه‌سازی شده است؛
  برای نمونه `lab-d5h-profile` یعنی محدودیت‌های فرضی منتسب به مسیر D5H،
  نه مدل دقیق GreenPacket D5H-EA62.
- به همین ترتیب `lab-x28-profile` مدل دقیق ZLT X28 نیست.

### ۲.۳ جداسازی از شبکه واقعی

- توپولوژی پیش‌فرض نباید به LAN خانه یا اینترنت واقعی bridge شود.
- bridge به کارت شبکه فیزیکی فقط با تصمیم صریح، در شبکه جدا و برای مدت کوتاه مجاز است.
- impairment هرگز روی اینترفیس اصلی میزبان یا مسیر مدیریت اعمال نمی‌شود.
- هر اسکریپت باید قبل از تغییر شبکه، نام اینترفیس‌های آزمایشگاه را چاپ کند.
- اسکریپت باید در صورت مشاهده اینترفیس ناشناخته یا مسیر پیش‌فرض واقعی متوقف شود.
- پاک‌سازی باید حتی پس از خطا یا Ctrl+C اجرا شود؛ استفاده از `trap` الزامی است.

### ۲.۴ تکرارپذیری

هر اجرا باید این موارد را ثبت کند:

- نسخه QEMU و کرنل میزبان.
- معماری مهمان و نوع ماشین QEMU.
- هش SHA-256 تصویر پایه و overlay.
- دستور کامل QEMU، بدون secret.
- توپولوژی، آدرس‌دهی و MACهای ثابت.
- پروفایل impairment، جهت اعمال و seed.
- نسخه ابزارها: `tc`، `iperf3`، `tcpdump`، `mtr` و اسکریپت تست.
- زمان شروع و پایان با timezone مشخص.
- خروجی خام، نه فقط خلاصه دستی.

## ۳. منابع و برچسب‌های ارجاع

برچسب‌های زیر در سراسر سند استفاده می‌شوند. URLها عیناً از نتایج جستجو آمده‌اند.

| برچسب | موضوع | URL |
|---|---|---|
| `[S1]` | شبکه QEMU، TAP و bridge | https://wiki.gentoo.org/wiki/QEMU/Networking |
| `[S2]` | TAP، virtio و vhost | https://www.systutorials.com/qemukvm-network-mechanisms/ |
| `[S3]` | راهنمای رسمی `tc-netem` | https://man.archlinux.org/man/tc-netem.8.txt |
| `[S4]` | impairment با NetEm | https://loadtest.app/netem/ |
| `[S5]` | استفاده از NetEm برای شبیه‌سازی شبکه | https://srtlab.github.io/srt-cookbook/how-to-articles/using-netem-to-emulate-networks.html |
| `[S6]` | تصویر دیسک و snapshot در QEMU | https://roolebo.gitlab.io/qemu/system/images.html |
| `[S7]` | save/rollback و overlay در QEMU | https://microsoft.github.io/quicksand/under-the-hood/05-save-and-rollback.html |
| `[S8]` | عیب‌یابی با ping، mtr، ss و tcpdump | https://blog.minivps.cloud/en/linux-vps/diagnose-vps-network-mtr-tcpdump/ |
| `[S9]` | iPerf3، MTR، tcpdump و cURL | https://deprogit.com/core-command-line-network-tools-for-administrators |
| `[S10]` | اثبات محل loss و روش اندازه‌گیری | https://hackernoon.com/your-vds-is-not-dropping-packets-until-you-can-prove-where |

نکته: منابع بالا روش عمومی QEMU/Linux را پشتیبانی می‌کنند؛ هیچ‌کدام مشخصات
داخلی D5H یا X28 را اثبات نمی‌کنند.

## ۴. واژگان

| اصطلاح | معنا در این سند |
|---|---|
| Host | رایانه‌ای که QEMU روی آن اجرا می‌شود |
| Guest | ماشین مجازی HomeNet OS یا گره تست |
| DUT | Device Under Test؛ در اینجا فقط نمونه مجازی HomeNet OS |
| WAN-A | uplink مجازی اول، با پروفایل فرضی منتسب به D5H |
| WAN-B | uplink مجازی دوم، با پروفایل فرضی منتسب به X28 |
| LAN | شبکه مشتریان مجازی پشت DUT |
| Impairment | تأخیر، jitter، loss، duplicate، corrupt، reorder یا rate limit مصنوعی |
| Harness | اسکریپت‌ها و قراردادهای ساخت، اجرا، اندازه‌گیری و پاک‌سازی |
| Seed | عدد ثابت برای بازتولید رویدادهای تصادفی NetEm |
| Evidence bundle | بسته شواهد شامل config، لاگ، pcap، متریک و نتیجه تست |

## ۵. معماری کلی هارنس

```text
                         +----------------------+
                         |   Test Controller    |
                         |  scripts + reports   |
                         +----+------------+----+
                              |            |
                         QMP / SSH     tc/netem
                              |            |
+-------------+      +--------v---+   +----v---------+
| LAN client  +------+   DUT VM   +---+ WAN-A VM/net |
|  client1    | LAN  | HomeNet OS |   | lab-d5h-prof |
+-------------+      +-----+------+   +--------------+
                           |
                           |          +--------------+
                           +----------+ WAN-B VM/net |
                                      | lab-x28-prof |
                                      +--------------+
```

اجزای اصلی:

1. **Controller روی میزبان:** ساخت bridge/TAP، اجرای QEMU، اعمال impairment،
   جمع‌آوری شواهد و پاک‌سازی.
2. **DUT VM:** نمونه HomeNet OS یا Linux آزمایشی حامل منطق مورد تست.
3. **LAN client VM یا namespace:** تولید ترافیک کاربر، DNS و DHCP.
4. **WAN endpointها:** گره‌های مقصد برای iperf3، HTTP، DNS و VPN آزمایشی.
5. **Impairment pointها:** روی TAP یا veth هر WAN، در جهت مشخص.
6. **Evidence collector:** ذخیره config، لاگ، pcap محدود و خروجی JSON.

## ۶. انتخاب فناوری شبکه QEMU

### ۶.۱ حالت user / SLIRP

- برای smoke test ساده و بدون نیاز به TAP مناسب است.
- مهمان معمولاً در شبکه داخلی QEMU قرار می‌گیرد و دسترسی ورودی با `hostfwd` است.
- برای تست دقیق multi-WAN، broadcast، DHCP، ARP، policy routing و impairment
  دوطرفه انتخاب اصلی نیست.
- نتیجه SLIRP نباید مبنای قضاوت درباره رفتار bridge یا WAN شود.
- کاربرد مجاز: بوت، SSH مدیریتی محدود، بررسی سرویس و تست واحد شبکه‌ای ساده.

### ۶.۲ حالت TAP

- TAP یک اینترفیس Ethernet مجازی در میزبان می‌سازد و فریم مهمان را به پشته
  شبکه میزبان می‌رساند `[S1][S2]`.
- برای هر اینترفیس مهمان یک TAP جدا لازم است.
- MAC باید ثابت و یکتا باشد تا DHCP، ARP و لاگ‌ها قابل مقایسه شوند.
- نام TAP باید معنادار باشد؛ نمونه: `tap-hn-lan0`، `tap-hn-wana`، `tap-hn-wanb`.
- ساخت TAP نیازمند مجوز مناسب است؛ هارنس نباید بی‌صدا مجوزها را گسترش دهد.
- `script=no,downscript=no` ترجیح داده می‌شود تا کنترل bridge دست controller بماند.

### ۶.۳ Linux bridge

- bridge نقش سوئیچ مجازی هر بخش شبکه را دارد `[S1]`.
- برای هر دامنه broadcast یک bridge جدا ساخته شود:
  - `br-hn-lan`
  - `br-hn-wana`
  - `br-hn-wanb`
  - در صورت نیاز `br-hn-mgmt`
- bridgeهای WAN نباید به هم متصل شوند، مگر در توپولوژی خاص و مستند.
- STP در آزمایشگاه کوچک معمولاً خاموش است، اما وضعیت آن باید ثبت شود.
- هیچ bridge آزمایشگاهی نباید عضو LAN واقعی شود.
- آدرس IP روی bridge فقط وقتی لازم است که میزبان endpoint تست باشد.

### ۶.۴ virtio-net و vhost

- `virtio-net-pci` برای مهمان Linux انتخاب پیش‌فرض است `[S2]`.
- مدل e1000 یا rtl8139 فقط برای تست سازگاری درایور مهمان استفاده شود.
- `vhost=on` می‌تواند سربار QEMU را کم کند، اما متغیر آزمایشی است `[S2]`.
- در تست مقایسه‌ای، وضعیت vhost باید ثابت و در گزارش ثبت شود.
- برای impairment دقیق، ابتدا baseline با و بدون vhost اندازه‌گیری شود.
- تفاوت performance در QEMU به سخت‌افزار D5H/X28 تعمیم داده نمی‌شود.

### ۶.۵ مدیریت و کنسول

- کنسول سریال باید در فایل لاگ ذخیره شود.
- QMP روی socket محلی با مجوز محدود ترجیح داده می‌شود.
- شبکه مدیریت از LAN و WAN جدا باشد.
- SSH فقط روی management یا LAN آزمایشگاهی فعال شود.
- secret، کلید خصوصی و token نباید در دستور QEMU یا گزارش بیاید.

## ۷. توپولوژی‌ها

### ۷.۱ قرارداد نام‌گذاری و آدرس‌دهی

آدرس‌های زیر نمونه آزمایشگاهی‌اند و نباید با شبکه واقعی کاربر تداخل داشته باشند.
پیش از اجرا، controller باید تداخل route و subnet را بررسی کند.

| بخش | Bridge | Subnet نمونه | نقش |
|---|---|---|---|
| Management | `br-hn-mgmt` | `172.31.250.0/24` | SSH، QMP جانبی، جمع‌آوری لاگ |
| LAN | `br-hn-lan` | `192.168.250.0/24` | کلاینت‌های پشت DUT |
| WAN-A | `br-hn-wana` | `198.51.100.0/30` یا `/24` | uplink فرضی D5H |
| WAN-B | `br-hn-wanb` | `203.0.113.0/30` یا `/24` | uplink فرضی X28 |
| Server | `br-hn-srv` | `192.0.2.0/24` | endpointهای مقصد جدا از WAN |

بازه‌های `192.0.2.0/24`، `198.51.100.0/24` و `203.0.113.0/24`
بازه‌های مستندسازی TEST-NET هستند و برای آزمایشگاه مناسب‌اند، مشروط بر اینکه
route واقعی با آن‌ها تداخل نداشته باشد.

MAC نمونه:

| گره | اینترفیس | MAC |
|---|---|---|
| DUT | LAN | `52:54:00:48:4e:01` |
| DUT | WAN-A | `52:54:00:48:4e:02` |
| DUT | WAN-B | `52:54:00:48:4e:03` |
| DUT | Management | `52:54:00:48:4e:04` |
| Client1 | LAN | `52:54:00:48:4e:11` |
| WAN-A peer | WAN-A | `52:54:00:48:4e:21` |
| WAN-B peer | WAN-B | `52:54:00:48:4e:22` |

### ۷.۲ توپولوژی T0: Smoke تک‌گرهی

```text
Host --hostfwd--> DUT VM
```

- هدف: بوت، کنسول، سرویس پایه و SSH.
- شبکه: QEMU user networking.
- impairment: ندارد.
- معیار عبور: بوت کامل، لاگ بدون panic، سرویس مورد انتظار فعال.
- محدودیت: هیچ نتیجه multi-WAN از T0 معتبر نیست.

### ۷.۳ توپولوژی T1: یک LAN و یک WAN

```text
Client1 --- br-hn-lan --- DUT --- br-hn-wana --- WAN-A peer/server
```

- هدف: NAT، DHCP، DNS، firewall و route پیش‌فرض.
- WAN-A پروفایل فرضی D5H دارد.
- impairment فقط روی مسیر WAN-A.
- تست‌ها: DHCP lease، DNS، ping، HTTP، iperf3 و قطع WAN.

### ۷.۴ توپولوژی T2: دو WAN و یک LAN — توپولوژی مرجع

```text
                         +--- br-hn-wana --- WAN-A peer ---+
Client1 --- br-hn-lan ---+             DUT                +--- server net
Client2 --- br-hn-lan ---+--- br-hn-wanb --- WAN-B peer ---+
```

- هدف: failover، policy routing، load-balancing و انتخاب uplink.
- WAN-A نماینده آزمایشگاهی مسیر D5H است.
- WAN-B نماینده آزمایشگاهی مسیر X28 است.
- هر WAN gateway، subnet، MAC و impairment مستقل دارد.
- server باید از هر دو مسیر قابل دسترس باشد، اما route برگشت کنترل شود.
- اگر هر دو WAN به یک server VM می‌رسند، policy routing سمت server الزامی است
  تا پاسخ از مسیر اشتباه برنگردد و نتیجه گمراه‌کننده نشود.
- نسخه ساده‌تر: دو server جدا با IP جدا برای هر WAN.

### ۷.۵ توپولوژی T3: دو WAN با endpoint مشترک و policy routing

- هدف: بررسی asymmetric routing و conntrack.
- server روی هر دو شبکه WAN آدرس دارد.
- جدول route سمت server بر اساس source address انتخاب می‌شود.
- تست باید مسیر رفت و برگشت را با tcpdump در هر دو WAN اثبات کند.
- این توپولوژی برای ادعای bonding کافی نیست؛ فقط رفتار flow و NAT را نشان می‌دهد.

### ۷.۶ توپولوژی T4: LAN چندکلاینته و QoS

```text
Client bulk ----+
Client voice ---+--- br-hn-lan --- DUT --- WAN-A/WAN-B --- servers
Client IoT -----+
```

- کلاینت‌ها کلاس ترافیکی متفاوت دارند: bulk، interactive، DNS و مدیریتی.
- هدف: اولویت، fair queueing، quota و جلوگیری از starvation.
- impairment و rate limit باید هم‌زمان با ترافیک رقابتی اعمال شود.
- نتیجه QoS در QEMU فقط منطق صف‌بندی نرم‌افزار را نشان می‌دهد.

### ۷.۷ توپولوژی T5: VPN روی دو WAN

- یک VPN endpoint آزمایشگاهی پشت WAN-A و WAN-B قرار می‌گیرد.
- هدف: reconnect، roaming، MTU، keepalive و policy انتخاب مسیر.
- کلیدها فقط کلید آزمایشی یک‌بارمصرف‌اند.
- هیچ credential واقعی کاربر وارد آزمایشگاه نمی‌شود.
- تست باید قطع یک WAN و تغییر IP مبدأ را پوشش دهد.

### ۷.۸ توپولوژی T6: خرابی‌های لایه ۲ و آدرس‌دهی

- DHCP server روی WAN خاموش/روشن می‌شود.
- آدرس gateway تغییر می‌کند.
- lease منقضی می‌شود.
- ARP پاسخ نمی‌دهد یا پاسخ متناقض می‌دهد.
- MTU دو WAN متفاوت تنظیم می‌شود.
- IPv6 router advertisement در صورت پشتیبانی مهمان آزموده می‌شود.
- هدف، کشف وابستگی‌های پنهان به آدرس ثابت است.

### ۷.۹ توپولوژی ممنوع به‌عنوان پیش‌فرض

- bridge مستقیم به LAN خانه.
- استفاده از اینترنت واقعی به‌عنوان WAN-A یا WAN-B در تست خودکار.
- اعمال NetEm روی Wi-Fi یا Ethernet اصلی میزبان.
- اتصال هر دو WAN به یک bridge بدون دلیل و بدون ثبت.
- استفاده از credential، SIM یا حساب واقعی.
- نتیجه‌گیری درباره رادیو یا آنتن D5H/X28 از QEMU.

## ۸. پروفایل‌های فرضی D5H و X28 در آزمایشگاه

پروفایل‌ها فقط سناریوی بار و impairment هستند، نه مشخصات قطعی سخت‌افزار.

| پروفایل | کاربرد | rate نمونه | delay نمونه | loss نمونه | توضیح |
|---|---|---:|---:|---:|---|
| `lab-d5h-clean` | baseline مسیر اول | 100 Mbit/s | 5 ms | 0% | بدون ادعای سرعت واقعی D5H |
| `lab-d5h-cellular` | مسیر سلولی فرضی | 30/10 Mbit/s | 45 ms ±15 | 0.3% | نامتقارن و نوسانی |
| `lab-d5h-degraded` | افت شدید | 5/2 Mbit/s | 180 ms ±60 | 3% | تست failover |
| `lab-x28-clean` | baseline مسیر دوم | 100 Mbit/s | 5 ms | 0% | بدون ادعای سرعت واقعی X28 |
| `lab-x28-cellular` | مسیر سلولی فرضی | 50/15 Mbit/s | 35 ms ±10 | 0.2% | مسیر ترجیحی نمونه |
| `lab-x28-degraded` | افت شدید | 8/3 Mbit/s | 150 ms ±50 | 2% | تست بازگشت به WAN-A |
| `lab-both-bad` | هر دو مسیر بد | 2/1 Mbit/s | 300 ms ±100 | 8% | رفتار graceful degradation |

قواعد پروفایل:

1. هر عدد باید با برچسب `assumption` در فایل config ثبت شود.
2. اگر بعداً اندازه‌گیری واقعی D5H/X28 انجام شد، پروفایل جدید نسخه‌بندی شود.
3. پروفایل قدیمی برای بازتولید تست‌های قبلی حذف نشود.
4. تفاوت D5H و X28 در آزمایشگاه نباید به تفاوت واقعی سخت‌افزار تعبیر شود.
5. rate نامتقارن نیازمند impairment در هر دو جهت یا qdisc جدا برای هر جهت است.

## ۹. Impairment با tc و NetEm

### ۹.۱ مبنا

NetEm یک qdisc در Linux است که روی بسته‌های خروجی از اینترفیس، تأخیر، loss،
duplication، corruption، reordering و rate اعمال می‌کند `[S3][S4][S5]`.

نکات حیاتی:

- NetEm ذاتاً egress است؛ برای اثر دوطرفه باید هر دو جهت طراحی شود.
- اعمال روی TAP میزبان با اعمال داخل مهمان یکسان نیست؛ محل اعمال ثبت شود.
- برای شبیه‌سازی uplink، نقطه ترجیحی TAP یا veth سمت WAN است.
- برای ingress می‌توان از IFB و redirect استفاده کرد، اما پیچیدگی و خطر خطا بیشتر است.
- `tc qdisc change/replace` مجموعه گزینه‌ها را جایگزین می‌کند؛ گزینه حذف‌شده
  نباید فرض شود که باقی می‌ماند `[S4]`.
- seed برای بازتولید loss/corruption استفاده شود `[S3][S4]`.
- reorder به delay نیاز دارد تا اثر قابل مشاهده ایجاد شود `[S3][S5]`.
- محدودیت timer کرنل می‌تواند دقت delay/rate را تحت تأثیر قرار دهد `[S3]`.

### ۹.۲ ماتریس impairment

| شناسه | نوع | مقدار نمونه | هدف |
|---|---|---|---|
| `IMP-00` | پاک | بدون NetEm | baseline |
| `IMP-01` | delay ثابت | `delay 50ms` | RTT و timeout |
| `IMP-02` | jitter | `delay 80ms 20ms distribution normal` | بافر و انتخاب مسیر |
| `IMP-03` | loss کم | `loss 0.5%` | retransmission |
| `IMP-04` | loss همبسته | `loss 2% 25%` | burst loss |
| `IMP-05` | duplicate | `duplicate 1%` | تحمل بسته تکراری |
| `IMP-06` | corrupt | `corrupt 0.2%` | checksum و drop |
| `IMP-07` | reorder | `delay 20ms reorder 10% 50%` | TCP و تونل |
| `IMP-08` | rate | `rate 10mbit` | صف و QoS |
| `IMP-09` | ترکیبی ملایم | delay+jitter+loss کم | سناریوی سلولی فرضی |
| `IMP-10` | ترکیبی شدید | delay زیاد+loss+rate کم | failover و degradation |
| `IMP-11` | قطع کامل | link down یا drop 100% | failover قطعی |
| `IMP-12` | flap | قطع/وصل دوره‌ای | hysteresis و flap damping |
| `IMP-13` | blackhole جزئی | ICMP سالم، TCP خراب یا برعکس | health-check گمراه‌کننده |
| `IMP-14` | DNS خراب | تأخیر/loss فقط برای DNS | تفکیک خرابی DNS از WAN |
| `IMP-15` | MTU نامناسب | MTU کوچک‌تر و PMTU خراب | fragmentation و تونل |

### ۹.۳ نمونه دستورها

نمونه‌ها فقط روی اینترفیس آزمایشگاهی اجرا می‌شوند. نام اینترفیس باید از config بیاید.

```bash
# baseline check
tc -s qdisc show dev "$WAN_A_TAP"

# delay + jitter + loss, reproducible seed where supported
tc qdisc replace dev "$WAN_A_TAP" root netem \
  limit 10000 delay 80ms 20ms distribution normal \
  loss 0.5% 25% seed 4201

# duplicate + corrupt + reorder
tc qdisc replace dev "$WAN_B_TAP" root netem \
  limit 10000 delay 20ms duplicate 1% corrupt 0.2% \
  reorder 10% 50% seed 4202

# rate limit
tc qdisc replace dev "$WAN_A_TAP" root netem \
  limit 10000 rate 10mbit delay 30ms 5ms

# remove impairment
tc qdisc del dev "$WAN_A_TAP" root
tc qdisc del dev "$WAN_B_TAP" root
```

هشدار:

- قبل از `del` باید وجود qdisc و مالکیت آزمایشگاهی بررسی شود.
- حذف qdisc پیش‌فرض سیستم روی اینترفیس واقعی ممنوع است.
- اگر دستور روی اینترفیس اشتباه اجرا شود، controller باید فوراً متوقف شود.
- خروجی `tc -s qdisc show` قبل، حین و بعد از تست ذخیره شود.

### ۹.۴ جهت اعمال

برای هر WAN چهار حالت تعریف شود:

| حالت | محل اعمال | تفسیر |
|---|---|---|
| `egress-dut` | خروجی DUT به WAN | uplink از دید DUT |
| `ingress-dut` | مسیر برگشت به DUT | downlink از دید DUT |
| `both` | هر دو جهت | RTT و loss دوطرفه |
| `peer-egress` | خروجی WAN peer | شبیه‌سازی سمت اپراتور فرضی |

گزارش بدون ذکر جهت impairment ناقص است. برای نمونه delay یک‌طرفه ۵۰ میلی‌ثانیه
با RTT تقریبی ۵۰ میلی‌ثانیه یکی نیست؛ اگر هر دو جهت ۵۰ میلی‌ثانیه باشند،
افزایش RTT حدود ۱۰۰ میلی‌ثانیه است، به‌علاوه سربار پردازش.

### ۹.۵ قطع و flap

روش‌های قطع مجاز در آزمایشگاه:

1. `ip link set dev "$TAP" down` روی TAP آزمایشگاهی.
2. حذف موقت عضو bridge.
3. `tc ... loss 100%` برای blackhole بدون link-down.
4. توقف WAN peer VM یا namespace.
5. firewall drop هدفمند روی bridge آزمایشگاهی.

هر روش معنای متفاوتی دارد:

- link-down ممکن است بلافاصله توسط مهمان دیده شود.
- loss 100% لینک را up نگه می‌دارد و health-check را مجبور به تشخیص می‌کند.
- توقف peer، ARP و DHCP را هم تحت تأثیر قرار می‌دهد.
- flap باید دوره، duty cycle و تعداد چرخه مشخص داشته باشد.

نمونه flap:

```text
down 5s -> up 10s -> down 5s -> up 10s -> down 20s -> up stable
```

معیار مهم، جلوگیری از جابه‌جایی بی‌پایان مسیر و ثبت زمان همگرایی است.

## ۱۰. تصویر، snapshot و بازگشت به وضعیت پاک

### ۱۰.۱ تصویر پایه

- تصویر پایه read-only نگه داشته شود.
- برای هر اجرا overlay qcow2 تازه ساخته شود.
- هش تصویر پایه در evidence bundle ثبت شود.
- تغییر تصویر پایه نیازمند نسخه جدید است.
- داده کاربر واقعی داخل تصویر آزمایشگاهی قرار نگیرد.

qcow2 از snapshot و overlay پشتیبانی می‌کند و برای بازگشت آزمایشگاهی مناسب است
`[S6][S7]`.

### ۱۰.۲ روش‌های reset

| روش | کاربرد | مزیت | محدودیت |
|---|---|---|---|
| overlay تازه | اجرای تمیز هر تست | ساده و قابل اعتماد | بوت دوباره لازم است |
| `-snapshot` | تست موقت | دیسک پایه تغییر نمی‌کند | snapshotها با خروج QEMU از بین می‌روند `[S6]` |
| `savevm/loadvm` | بازگشت سریع به وضعیت RAM+دیسک | سریع برای سناریوی تعاملی | وابسته به device و firmware `[S6][S7]` |
| external snapshot | نگهداری نقطه مشخص | جداسازی بهتر فایل‌ها | مدیریت زنجیره overlay |
| rebuild image | تغییر بنیادی | تمیزترین وضعیت | کندتر |

قاعده پیش‌فرض CI: overlay تازه برای هر تست مستقل.
قاعده پیش‌فرض اشکال‌زدایی دستی: snapshot نام‌دار، با ثبت زمان و config.

### ۱۰.۳ وضعیت host پس از restore

Snapshot مهمان، وضعیت میزبان را برنمی‌گرداند:

- qdiscهای NetEm میزبان باقی می‌مانند.
- bridge و TAP باقی می‌مانند.
- اتصال‌های TCP بیرونی و conntrack میزبان ممکن است با وضعیت مهمان ناسازگار شوند.
- ساعت مهمان ممکن است بپرد.
- بنابراین پس از `loadvm` باید impairment و routeها دوباره اعمال و بررسی شوند `[S7]`.

## ۱۱. ابزار اندازه‌گیری

### ۱۱.۱ ping و mtr

- ping برای RTT، loss و jitter اولیه استفاده شود.
- mtr برای مشاهده مسیر و loss در hopها استفاده شود `[S8][S9]`.
- loss در hop میانی، اگر به مقصد نرسد، اثبات loss انتها‌به‌انتها نیست `[S8][S10]`.
- در آزمایشگاه، hopها مصنوعی‌اند؛ تفسیر باید با توپولوژی تطبیق داده شود.
- ICMP به‌تنهایی سلامت TCP، DNS یا VPN را اثبات نمی‌کند.

### ۱۱.۲ iperf3

- server فقط روی endpoint آزمایشگاهی اجرا شود.
- تست TCP تک‌جریان، چندجریان و معکوس جدا ثبت شود `[S9][S10]`.
- UDP با نرخ هدف مشخص و افزایش تدریجی اجرا شود؛ flood بدون سقف ممنوع است.
- خروجی JSON ذخیره شود.
- زمان warm-up با `--omit` یا روش معادل از نتیجه جدا شود.
- iperf3 روی مسیر impairmentدار باید هم‌زمان با متریک DUT خوانده شود.

نمونه:

```bash
iperf3 --server --one-off --port 5201
iperf3 --client "$SERVER_IP" --time 20 --omit 3 --json
iperf3 --client "$SERVER_IP" --reverse --time 20 --omit 3 --json
iperf3 --client "$SERVER_IP" --parallel 4 --time 20 --omit 3 --json
iperf3 --client "$SERVER_IP" --udp --bitrate 20M --time 20 --json
```

### ۱۱.۳ tcpdump و pcap

- capture روی هر دو WAN و LAN، با فیلتر محدود انجام شود `[S8][S9]`.
- pcap باید زمان، اینترفیس و فیلتر مشخص داشته باشد.
- حجم pcap محدود شود تا دیسک پر نشود.
- pcap آزمایشگاهی نباید ترافیک واقعی کاربر داشته باشد.
- برای اثبات failover، pcap باید نشان دهد flow از کدام WAN عبور کرده است.
- نبود بسته در capture به‌تنهایی علت را ثابت نمی‌کند؛ لاگ و counter هم لازم است.

### ۱۱.۴ ss، ip و tc

در هر تست این خروجی‌ها ذخیره شوند:

```bash
ip -details address show
ip route show table all
ip rule show
ss -s
ss -tin state established
tc -s qdisc show
tc -s class show dev "$IFACE"
```

`ss` برای retransmission، RTT سوکت و وضعیت اتصال مفید است `[S8][S10]`.
Counterهای `tc` برای اثبات اینکه impairment واقعاً اعمال شده لازم‌اند.

### ۱۱.۵ DNS و HTTP

- DNS با resolver آزمایشگاهی و رکورد ثابت تست شود.
- زمان lookup، connect، TLS و first byte جدا ثبت شود.
- HTTP endpoint محلی باشد؛ اینترنت واقعی معیار تست خودکار نیست.
- خطای DNS نباید خودکار به‌عنوان قطع WAN گزارش شود.
- تست باید cache سرد و گرم را جدا کند.

## ۱۲. قرارداد اسکریپت هارنس

### ۱۲.۱ ساختار پیشنهادی فایل‌ها

```text
lab/qemu/
  README.fa.md
  config/
    topology-t2.env
    profiles.yaml
    impairments.yaml
  scripts/
    preflight.sh
    setup-network.sh
    run-dut.sh
    run-client.sh
    run-wan-peer.sh
    apply-impairment.sh
    clear-impairment.sh
    collect-evidence.sh
    teardown.sh
  tests/
    test_t0_smoke.sh
    test_t2_failover.sh
    test_qos.sh
  artifacts/
    .gitignore
```

این ساختار پیشنهاد است؛ ایجاد آن در این سند انجام نشده و نیازمند task اجرایی جداست.

### ۱۲.۲ ورودی‌ها

هر اجرا حداقل این ورودی‌ها را می‌گیرد:

```yaml
run_id: lab-only-20261226-t2-001
topology: T2
dut_image: images/homenet-lab.qcow2
wan_a_profile: lab-d5h-cellular
wan_b_profile: lab-x28-clean
impairment: IMP-09
seed: 4201
duration_sec: 120
capture_pcap: true
```

### ۱۲.۳ خروجی‌ها

```text
artifacts/<run_id>/
  manifest.json
  config.resolved.yaml
  qemu-command.txt
  host-network-before.txt
  host-network-after.txt
  dut-console.log
  dut-journal.log
  tc-before.txt
  tc-during.txt
  tc-after.txt
  ping.json
  mtr.txt
  iperf3-tcp.json
  iperf3-udp.json
  lan.pcap
  wana.pcap
  wanb.pcap
  result.json
  summary.fa.md
```

### ۱۲.۴ کد خروج و نتیجه

| کد | معنا |
|---:|---|
| 0 | تست عبور کرد |
| 1 | تست محصول/منطق شکست خورد |
| 2 | خطای هارنس یا پیش‌شرط |
| 3 | تداخل شبکه یا وضعیت ناامن؛ اجرا متوقف شد |
| 4 | timeout |
| 5 | پاک‌سازی ناقص؛ نیازمند بررسی دستی |

نتیجه `PASS` فقط وقتی ثبت شود که معیارهای از پیش تعریف‌شده برآورده شده باشند.
«دستور بدون خطا اجرا شد» به‌تنهایی PASS نیست.

## ۱۳. وظایف اجرایی (Tasks)

وظایف زیر برای پیاده‌سازی آینده هارنس تعریف می‌شوند. این سند به‌تنهایی آن‌ها را
اجرا نمی‌کند و هیچ تغییری در GitHub ایجاد نمی‌کند.

| شناسه | وظیفه | خروجی | معیار پذیرش |
|---|---|---|---|
| `TASK-QEMU-01` | preflight و بررسی تداخل subnet/route | `preflight.sh` | در تداخل، خروج با کد 3 |
| `TASK-QEMU-02` | ساخت bridge/TAP با نام ثابت | `setup-network.sh` | فقط اینترفیس‌های `hn-*` ساخته شوند |
| `TASK-QEMU-03` | teardown امن و idempotent | `teardown.sh` | اجرای دوم خطای مخرب ندهد |
| `TASK-QEMU-04` | اجرای DUT با MAC و کنسول ثابت | `run-dut.sh` | لاگ کنسول و QMP محلی ثبت شود |
| `TASK-QEMU-05` | اجرای client و WAN peer | اسکریپت‌های گره‌ها | IP و route مطابق config |
| `TASK-QEMU-06` | پروفایل‌های D5H/X28 آزمایشگاهی | `profiles.yaml` | همه اعداد برچسب assumption داشته باشند |
| `TASK-QEMU-07` | اعمال impairment با seed و جهت | `apply-impairment.sh` | خروجی `tc -s` ذخیره شود |
| `TASK-QEMU-08` | پاک‌کردن impairment | `clear-impairment.sh` | فقط qdisc آزمایشگاهی حذف شود |
| `TASK-QEMU-09` | flap و blackhole زمان‌بندی‌شده | سناریوی `IMP-11/12` | زمان‌بندی در manifest ثبت شود |
| `TASK-QEMU-10` | جمع‌آوری evidence bundle | `collect-evidence.sh` | manifest و result کامل باشد |
| `TASK-QEMU-11` | تست خودکار T0 تا T2 | اسکریپت‌های تست | PASS/FAIL قطعی و تکرارپذیر |
| `TASK-QEMU-12` | گزارش فارسی خودکار | `summary.fa.md` | برچسب LAB_ONLY در ابتدای گزارش |
| `TASK-QEMU-13` | محدودسازی حجم pcap و لاگ | سیاست retention | دیسک در اجرای طولانی پر نشود |
| `TASK-QEMU-14` | بررسی نشت به شبکه واقعی | تست ایمنی | هیچ route/bridge واقعی تغییر نکند |
| `TASK-QEMU-15` | مستندسازی اجرای دستی | README فارسی | کاربر تازه بتواند T2 را اجرا و پاک کند |

### ۱۳.۱ ترتیب پیشنهادی انجام وظایف

1. `TASK-QEMU-01` تا `TASK-QEMU-03`: ایمنی و چرخه عمر شبکه.
2. `TASK-QEMU-04` تا `TASK-QEMU-05`: اجرای گره‌ها.
3. `TASK-QEMU-06` تا `TASK-QEMU-09`: پروفایل و impairment.
4. `TASK-QEMU-10` تا `TASK-QEMU-12`: شواهد و گزارش.
5. `TASK-QEMU-13` تا `TASK-QEMU-15`: سخت‌سازی و مستندات.

### ۱۳.۲ تعریف Done برای هر وظیفه

- کد یا config بازبینی شده باشد.
- تست مرتبط اجرا و نتیجه خام ذخیره شده باشد.
- teardown پس از موفقیت و شکست بررسی شده باشد.
- هیچ اینترفیس واقعی میزبان تغییر نکرده باشد.
- محدودیت LAB_ONLY در خروجی ذکر شده باشد.
- اگر وظیفه به سخت‌افزار D5H/X28 نیاز دارد، از هارنس QEMU جدا شود.

## ۱۴. تست‌ها

### ۱۴.۱ تست‌های پایه و ایمنی

| شناسه | تست | توپولوژی | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-001` | preflight بدون تداخل | — | اجرا مجاز و گزارش کامل |
| `TEST-QEMU-002` | preflight با subnet متداخل | — | توقف با کد 3، بدون تغییر شبکه |
| `TEST-QEMU-003` | ساخت و حذف bridge/TAP | T1 | پس از teardown هیچ `hn-*` نماند |
| `TEST-QEMU-004` | teardown دوباره | T1 | idempotent و بدون حذف اینترفیس دیگر |
| `TEST-QEMU-005` | بوت DUT | T0 | کنسول کامل، بدون panic |
| `TEST-QEMU-006` | MAC ثابت پس از reboot | T2 | MACها مطابق جدول |
| `TEST-QEMU-007` | جداسازی LAN از management | T2 | client به management دسترسی ندارد |
| `TEST-QEMU-008` | نبود bridge به LAN واقعی | T2 | عضویت bridge فقط TAPهای آزمایشگاهی |

### ۱۴.۲ تست‌های LAN و WAN منفرد

| شناسه | تست | توپولوژی | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-101` | DHCP روی LAN | T1 | lease، gateway و DNS درست |
| `TEST-QEMU-102` | DNS از client | T1 | پاسخ رکورد ثابت در زمان مجاز |
| `TEST-QEMU-103` | NAT خروجی | T1 | server مبدأ WAN را می‌بیند |
| `TEST-QEMU-104` | firewall ورودی ناخواسته | T1 | اتصال WAN به LAN رد شود |
| `TEST-QEMU-105` | قطع WAN-A | T1 | خطا شفاف گزارش شود، DUT crash نکند |
| `TEST-QEMU-106` | بازگشت WAN-A | T1 | route و DNS بدون reboot برگردد |
| `TEST-QEMU-107` | تغییر gateway WAN | T6 | DUT تغییر را تشخیص دهد |
| `TEST-QEMU-108` | انقضای lease WAN | T6 | تمدید یا failover درست |

### ۱۴.۳ تست‌های دو WAN

| شناسه | تست | impairment | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-201` | هر دو WAN سالم | `IMP-00` | سیاست انتخاب مسیر مطابق config |
| `TEST-QEMU-202` | قطع کامل WAN-A | `IMP-11` روی A | ترافیک جدید به WAN-B برود |
| `TEST-QEMU-203` | قطع کامل WAN-B | `IMP-11` روی B | ترافیک جدید به WAN-A برود |
| `TEST-QEMU-204` | blackhole WAN-A | loss 100% | health-check قطع را تشخیص دهد |
| `TEST-QEMU-205` | delay زیاد WAN-A | `IMP-01` | طبق سیاست، مسیر بهتر انتخاب شود |
| `TEST-QEMU-206` | loss زیاد WAN-B | `IMP-04` | جابه‌جایی بدون flap بی‌پایان |
| `TEST-QEMU-207` | flap WAN-A | `IMP-12` | hysteresis و سقف جابه‌جایی رعایت شود |
| `TEST-QEMU-208` | بازگشت WAN ترجیحی | قطع سپس وصل | failback طبق سیاست و با تأخیر امن |
| `TEST-QEMU-209` | هر دو WAN بد | `IMP-10` هر دو | degradation کنترل‌شده، بدون crash |
| `TEST-QEMU-210` | هر دو WAN قطع | `IMP-11` هر دو | خطای روشن به client و لاگ کافی |
| `TEST-QEMU-211` | flow موجود هنگام failover | قطع A حین TCP | رفتار flow ثبت شود؛ قطع آن پنهان نشود |
| `TEST-QEMU-212` | flowهای متعدد load-balance | `IMP-00` | توزیع flow طبق الگوریتم اعلام‌شده |
| `TEST-QEMU-213` | چسبندگی flow | `IMP-09` | یک flow بی‌دلیل بین WANها نپرد |
| `TEST-QEMU-214` | asymmetric routing | T3 | مسیر رفت/برگشت با pcap اثبات شود |
| `TEST-QEMU-215` | DNS روی WAN خراب | `IMP-14` | DNS fallback یا خطای دقیق |
| `TEST-QEMU-216` | ICMP سالم ولی TCP خراب | `IMP-13` | health-check فقط به ICMP وابسته نباشد |

### ۱۴.۴ تست‌های impairment

| شناسه | تست | روش | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-301` | delay قابل اندازه‌گیری | ping قبل/حین/بعد | افزایش RTT نزدیک مقدار مورد انتظار |
| `TEST-QEMU-302` | jitter | ping و UDP | پراکندگی RTT ثبت و قابل تکرار |
| `TEST-QEMU-303` | loss تصادفی با seed | ping/iperf3 UDP | loss نزدیک درصد هدف در نمونه کافی |
| `TEST-QEMU-304` | duplicate | tcpdump | بسته تکراری دیده و برنامه تحمل کند |
| `TEST-QEMU-305` | corrupt | tcpdump و counter | بسته خراب drop شود، crash رخ ندهد |
| `TEST-QEMU-306` | reorder | TCP و UDP | retransmission/رفتار برنامه ثبت شود |
| `TEST-QEMU-307` | rate limit | iperf3 | throughput از سقف به‌طور معنادار عبور نکند |
| `TEST-QEMU-308` | impairment دوطرفه | هر دو جهت | RTT و loss هر جهت جدا گزارش شود |
| `TEST-QEMU-309` | حذف impairment | `tc qdisc del` | baseline برگردد |
| `TEST-QEMU-310` | seed یکسان | دو اجرای مستقل | الگوی رویدادها تا حد ابزار تکرارپذیر |

### ۱۴.۵ تست‌های QoS، quota و اولویت

| شناسه | تست | سناریو | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-401` | bulk در برابر interactive | T4 + rate limit | interactive starve نشود |
| `TEST-QEMU-402` | اولویت DNS | bulk + DNS | DNS در سقف زمانی بماند |
| `TEST-QEMU-403` | quota کلاینت | مصرف بیش از سهم | محدودیت طبق سیاست اعمال شود |
| `TEST-QEMU-404` | quota WAN | نزدیک سقف فرضی | هشدار یا جابه‌جایی مسیر طبق config |
| `TEST-QEMU-405` | صف پر و bufferbloat | rate کم + bulk | latency زیر بار اندازه‌گیری و گزارش شود |
| `TEST-QEMU-406` | عدالت بین کلاینت‌ها | دو bulk هم‌زمان | سهم‌ها طبق سیاست، بدون گرسنگی کامل |

### ۱۴.۶ تست‌های VPN و MTU

| شناسه | تست | سناریو | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-501` | برقراری VPN | T5 سالم | تونل و route درست |
| `TEST-QEMU-502` | قطع WAN حامل VPN | `IMP-11` | reconnect یا roaming طبق طراحی |
| `TEST-QEMU-503` | jitter روی VPN | `IMP-02` | keepalive بی‌دلیل تونل را نکشد |
| `TEST-QEMU-504` | loss روی VPN | `IMP-04` | رفتار و زمان بازیابی ثبت شود |
| `TEST-QEMU-505` | MTU کوچک | `IMP-15` | fragmentation/PMTU رفتار مستند داشته باشد |
| `TEST-QEMU-506` | DNS داخل/خارج VPN | T5 | سیاست DNS نشت ناخواسته نداشته باشد |

### ۱۴.۷ تست‌های پایداری و بازیابی

| شناسه | تست | سناریو | معیار عبور |
|---|---|---|---|
| `TEST-QEMU-601` | اجرای طولانی | T2، حداقل ۲ ساعت | نشت حافظه/فایل یا crash دیده نشود |
| `TEST-QEMU-602` | reboot DUT حین impairment | T2 + `IMP-09` | پس از بوت سیاست درست بازیابی شود |
| `TEST-QEMU-603` | snapshot و restore | overlay/snapshot | config و impairment میزبان دوباره بررسی شود |
| `TEST-QEMU-604` | پرشدن دیسک لاگ | retention فعال | هارنس کنترل‌شده متوقف یا rotate کند |
| `TEST-QEMU-605` | توقف ناگهانی controller | kill در میانه | teardown قابل اجرا و وضعیت قابل بازیابی |
| `TEST-QEMU-606` | ساعت و timezone | تغییر کنترل‌شده ساعت مهمان | لاگ‌ها قابل مرتب‌سازی بمانند |

## ۱۵. معیارهای اندازه‌گیری و آستانه‌ها

آستانه‌ها باید پیش از اجرا در config ثبت شوند، نه بعد از دیدن نتیجه.

| متریک | روش | نمونه آستانه آزمایشگاهی |
|---|---|---|
| زمان تشخیص قطع | رویداد impairment تا تغییر route | ثبت شود؛ هدف اولیه کمتر از ۱۰ ثانیه |
| زمان failover ترافیک جدید | قطع تا اولین flow موفق روی WAN دیگر | ثبت شود؛ هدف اولیه کمتر از ۱۵ ثانیه |
| تعداد جابه‌جایی مسیر در flap | شمارش تغییر uplink | سقف از پیش تعیین‌شده |
| loss انتها‌به‌انتها | ping/UDP با نمونه کافی | نزدیک impairment هدف |
| RTT میانه و p95 | ping/mtr | جدا برای هر WAN و جهت |
| throughput TCP | iperf3 JSON | مقایسه با baseline همان اجرا |
| jitter UDP | iperf3 UDP | ثبت median/p95 در صورت امکان |
| retransmission | `ss -tin` و iperf3 | افزایش آن نسبت به baseline گزارش شود |
| زمان DNS | resolver محلی | median و p95، cache سرد/گرم جدا |
| مصرف CPU/RAM مهمان | متریک داخل DUT | فقط برای مقایسه آزمایشگاهی |

هشدار آماری:

- نمونه کوچک ping برای اثبات loss یک‌درصدی کافی نیست.
- میانگین بدون p95 و max می‌تواند jitter را پنهان کند.
- یک اجرای موفق، پایداری را ثابت نمی‌کند.
- baseline باید در همان روز، روی همان میزبان و با همان image گرفته شود.
- بار پس‌زمینه میزبان باید ثبت یا کنترل شود.
- نتیجه iperf3 بدون ذکر تعداد stream، جهت، مدت و impairment ناقص است `[S9][S10]`.

## ۱۶. قالب گزارش هر اجرا

```markdown
# گزارش اجرای LAB_ONLY

- Run ID:
- تاریخ و timezone:
- توپولوژی:
- پروفایل WAN-A (فرضی D5H):
- پروفایل WAN-B (فرضی X28):
- Impairment و جهت:
- Seed:
- تصویر DUT و SHA-256:
- نسخه QEMU:
- نتیجه کلی: PASS / FAIL / HARNESS_ERROR

## چه چیزی آزموده شد؟
## چه چیزی مشاهده شد؟
## شواهد خام کجاست؟
## چه چیزی ثابت نشد؟
- کار روی سخت‌افزار واقعی D5H/X28 ثابت نشد.
- رادیو، SIM، آنتن و اپراتور واقعی آزموده نشدند.
## پاک‌سازی
- bridge/TAP حذف شد: بله/خیر
- impairment حذف شد: بله/خیر
- شبکه واقعی میزبان دست‌نخورده ماند: بله/خیر
```

## ۱۷. ایمنی و حریم خصوصی

1. هیچ ترافیک واقعی کاربر وارد pcap نشود.
2. هیچ رمز، token، کلید VPN واقعی یا cookie در artifact نباشد.
3. artifactها پیش از اشتراک بررسی شوند.
4. QMP و SSH آزمایشگاهی روی شبکه عمومی expose نشوند.
5. پورت iperf3 فقط روی endpoint آزمایشگاهی و برای مدت تست باز باشد.
6. اسکریپت‌ها ورودی نام اینترفیس را validate کنند.
7. اجرای دستور مخرب شبکه روی نام خالی، `*` یا اینترفیس پیش‌فرض ممنوع باشد.
8. هر اسکریپت باید `--dry-run` یا حالت چاپ دستور داشته باشد.
9. مجوز root فقط برای عملیات مشخص شبکه آزمایشگاهی استفاده شود.
10. پس از تست، فرایندهای QEMU، iperf3 و tcpdump باقی‌مانده بررسی شوند.

## ۱۸. خطاهای رایج و تشخیص

| نشانه | علت محتمل | بررسی |
|---|---|---|
| مهمان IP نمی‌گیرد | TAP عضو bridge نیست یا DHCP خاموش است | `bridge link`، لاگ DHCP، tcpdump |
| ping هست ولی TCP نیست | firewall، MTU یا blackhole جزئی | tcpdump دو سمت، `ss -tin` |
| failover دیده نمی‌شود | health-check یا route تغییر نکرده | route table، لاگ DUT، pcap هر دو WAN |
| پاسخ از WAN اشتباه برمی‌گردد | policy routing سمت server نیست | pcap و route سمت server |
| delay کمتر از انتظار است | impairment فقط یک جهت اعمال شده | `tc -s qdisc show` هر دو سمت |
| loss دیده نمی‌شود | نمونه کوچک یا qdisc روی اینترفیس اشتباه | counter tc و نمونه بزرگ‌تر |
| throughput عجیب بالا است | rate روی مسیر واقعی اعمال نشده | بررسی TAP، bridge و جهت ترافیک |
| پس از restore شبکه خراب است | وضعیت host با snapshot مهمان ناسازگار است | اعمال دوباره impairment و route |
| تست گاهی PASS و گاهی FAIL است | race، بار میزبان یا seed ثبت نشده | تکرار با seed و baseline هم‌زمان |
| DNS خراب ولی ping سالم است | resolver یا سیاست DNS | تست DNS جدا از WAN |

## ۱۹. مرز نتیجه‌گیری

### آنچه هارنس می‌تواند نشان دهد

- منطق انتخاب مسیر و failover در شرایط مصنوعی.
- رفتار NAT، DHCP، DNS، firewall و policy routing مهمان.
- واکنش نرم‌افزار به delay، loss، jitter، reorder و قطع.
- کیفیت لاگ و قابلیت تشخیص خطا.
- رگرسیون نرم‌افزاری در توپولوژی ثابت.

### آنچه هارنس نمی‌تواند نشان دهد

- بوت یا اجرای فریمور روی D5H واقعی.
- بوت یا اجرای فریمور روی X28 واقعی.
- سازگاری درایور مودم، USB، PCIe، GPIO، LED یا دکمه reset.
- کیفیت رادیو، تجمیع باند، SIM، اپراتور یا آنتن.
- مصرف توان و حرارت سخت‌افزار.
- پایداری طولانی‌مدت روی حافظه flash واقعی.
- سرعت واقعی WAN یا bonding واقعی روی دو اتصال سلولی.
- امنیت نهایی محصول.

هر ادعای سخت‌افزاری نیازمند سند و تست جدا روی همان D5H یا X28، با روش بازیابی
و شواهد مستقل است.

## ۲۰. چک‌لیست پذیرش هارنس

- [ ] برچسب `LAB_ONLY` در همه خروجی‌ها هست.
- [ ] فقط پروفایل‌های فرضی D5H و X28 تعریف شده‌اند.
- [ ] توپولوژی T2 بدون اتصال به شبکه واقعی اجرا می‌شود.
- [ ] preflight تداخل subnet را تشخیص می‌دهد.
- [ ] setup و teardown idempotent هستند.
- [ ] impairment جهت، seed و counter دارد.
- [ ] قطع کامل و blackhole از هم تفکیک شده‌اند.
- [ ] failover با pcap هر دو WAN اثبات می‌شود.
- [ ] baseline قبل از impairment ثبت می‌شود.
- [ ] iperf3، ping/mtr، DNS و لاگ DUT در evidence bundle هستند.
- [ ] پس از شکست تست نیز پاک‌سازی انجام می‌شود.
- [ ] گزارش فارسی می‌گوید چه چیزی ثابت نشده است.
- [ ] هیچ secret یا ترافیک واقعی در artifact نیست.
- [ ] تست‌ها شناسه و معیار عبور از پیش تعریف‌شده دارند.
- [ ] نتیجه QEMU به سخت‌افزار D5H/X28 تعمیم داده نمی‌شود.

## ۲۱. جمع‌بندی

هارنس QEMU برای HomeNet OS باید آزمایشگاهی جدا، تکرارپذیر و شواهدمحور باشد.
توپولوژی مرجع، T2 با یک LAN و دو WAN مستقل است: WAN-A با پروفایل فرضی D5H و
WAN-B با پروفایل فرضی X28. TAP و bridge دامنه‌های شبکه را جدا می‌کنند،
virtio-net مسیر مهمان را فراهم می‌کند، و `tc netem` impairment کنترل‌شده
می‌سازد `[S1][S2][S3]`.

ارزش هارنس در کشف زودهنگام خطای منطق، رگرسیون و رفتار failover است؛ نه در
اثبات محصول روی سخت‌افزار. تا وقتی تست مستقل روی D5H و X28 انجام نشده،
همه نتایج این سند و اجراهای آن **`LAB_ONLY`** هستند.
