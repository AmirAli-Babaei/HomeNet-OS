# محدودیت‌ها و قابلیت‌های کرنل 4.19 برای HomeNet OS

> **وضعیت:** `LAB_ONLY` — سند پژوهشی، بدون هیچ ادعای آماده‌بودن برای محصول یا فلش‌کردن روی دستگاه واقعی.
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28. هیچ دستگاه دیگری هدف نیست؛ محصولات دیگر فقط مرجع پژوهشی‌اند.
> **فرض پایه:** کرنل vendor برابر `4.19.205` است. `[TASK-ASSUMPTION]`
> **تاریخ شواهد وب:** 2026-12-26
> **قاعده طلایی این سند:** «در upstream 4.19 وجود دارد» ≠ «در کرنل vendor روی D5H/X28 فعال است». هر قابلیت تا وقتی روی دستگاه probe نشود، برای HomeNet OS «ناموجود فرض» می‌شود.

## برچسب‌های شواهد (Evidence Labels)

| برچسب | معنا |
|---|---|
| `[VERIFIED-UPSTREAM]` | با منبع وبِ ذکرشده در همین سند تأیید شده؛ فقط درباره upstream است، نه vendor. |
| `[INFERENCE]` | نتیجه‌گیری مهندسی از شواهد upstream؛ باید در آزمایشگاه ثابت شود. |
| `[PROBE-REQUIRED]` | بدون خواندن config/ماژول‌های کرنل vendor روی خود دستگاه قابل تصمیم‌گیری نیست. |
| `[UNKNOWN-VENDOR]` | درباره vendor (پچ‌ها، ماژول‌های اختصاصی، offload) هیچ شاهد مستقیمی در این پژوهش به دست نیامد. |
| `[TASK-ASSUMPTION]` | از صورت وظیفه آمده و در این پژوهش مستقل تأیید نشده است. |

---

## ۱) خلاصه اجرایی — تصمیم‌های فوری برای HomeNet OS

1. **CAKE در 4.19 هست** — دقیقاً همین نسخه، اولین نسخه mainline آن است. پس SQM با CAKE از نظر upstream ممکن است، اما فقط اگر `CONFIG_NET_SCH_CAKE` در vendor فعال و `tc` فضای کاربری سازگار موجود باشد. `[VERIFIED-UPSTREAM]` + `[PROBE-REQUIRED]`
2. **firewall4 (fw4) اوپن‌ویرت به‌صورت آماده روی 4.19 کار نمی‌کند**: fw4 یک جدول `inet fw4` با زنجیره‌های NAT می‌سازد، ولی NAT در خانواده `inet` تازه در کرنل 5.2 آمده است. نتیجه: یا generator شبیه fw3 (iptables) یا nftables با جدول‌های جدا `ip`/`ip6` لازم است. `[VERIFIED-UPSTREAM]` برای هر دو گزاره + `[INFERENCE]` برای نتیجه.
3. **WireGuard در 4.19 نیست** (از 5.6 در mainline). راه‌ها: ماژول out-of-tree از `wireguard-linux-compat` (نیازمند سورس/هدر دقیق کرنل vendor و امضای ماژول) یا پیاده‌سازی userspace مثل `wireguard-go`/`boringtun` روی TUN. `[VERIFIED-UPSTREAM]`
4. **MPTCP در 4.19 نیست** (از 5.6). «True bonding» در سطح TCP با کرنل vendor ممکن نیست؛ باید با policy routing + تونل/VPN aggregation در userspace یا سرور واسط شبیه‌سازی شود. `[VERIFIED-UPSTREAM]` + `[INFERENCE]`
5. **io_uring در 4.19 نیست** (از 5.1). تمام سرویس‌های HomeNet باید روی `epoll`/`poll` طراحی شوند و کتابخانه‌هایی که io_uring را فرض می‌گیرند کنار گذاشته شوند. `[VERIFIED-UPSTREAM]`
6. **kTLS در 4.19 نیمه‌کاره است**: فقط TLS 1.2 با AES-GCM-128، هر دو جهت TX/RX (RX از 4.17). TLS 1.3 در kTLS از 5.1 (TX) و 6.0 (RX) است؛ پس برای داشبورد/سرویس‌ها TLS باید در userspace (OpenSSL/mbedTLS) بماند. `[VERIFIED-UPSTREAM]`
7. **eBPF در 4.19 وجود دارد ولی مدرن نیست**: بدون BTF/CO-RE (BTF از 5.2)، بدون bounded loops (از 5.3)، سقف verifier پایین‌تر (افزایش به 1M دستور از 5.2). ابزارهای مدرن Cilium/Tetragon/Falco عملاً روی این کرنل قابل اتکا نیستند؛ eBPF فقط برای برنامه‌های کوچک و کامپایل‌شده با هدر دقیق vendor. `[VERIFIED-UPSTREAM]`
8. **nftables در 4.19 قابل استفاده است اما قدیمی**: tproxy statement در همین نسخه اضافه شده؛ اما `secmark` (4.20)، `ipsec/xfrm` (5.0)، NAT در `inet` (5.2)، `synproxy` و conntrack در bridge (5.3)، `meta time/hour/day` (5.4)، stateful expression روی set element (5.7) و ingress در `inet` (5.10) را ندارد. `[VERIFIED-UPSTREAM]`
9. **xtables/ipset/TPROXY کلاسیک بهترین شانس عملی‌اند**: TPROXY با iptables از قدیم هست و نسخه nft آن از 4.18/4.19 آمده؛ ipset و xt_set بالغ‌اند. اما همه به config vendor وابسته‌اند. `[VERIFIED-UPSTREAM]` + `[PROBE-REQUIRED]`
10. **NAT offload سخت‌افزاری vendor ناشناخته است** `[UNKNOWN-VENDOR]`: flowtable نرم‌افزاری از 4.16 هست، ولی hardware offload در flowtable به کرنل ≥5.3 و درایور سازگار نیاز دارد. اگر vendor مسیر fast-path اختصاصی دارد، احتمالاً بیرون از netfilter استاندارد است و با قانون‌های ما دور زده یا خراب می‌شود — باید probe شود. `[VERIFIED-UPSTREAM]` + `[PROBE-REQUIRED]`

---

## ۲) ماتریس قابلیت (Capability Matrix)

| قابلیت | وضعیت در upstream 4.19 | شاهد (URL) | Probe روی vendor |
|---|---|---|---|
| nftables پایه (جدول `ip`/`ip6`، chain، set/map، counter، limit/meter، dynset، ct state) | ✅ هست؛ meter از 4.5، dynset از ابتدا | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | `CONFIG_NF_TABLES`، `nft --version`، ساخت جدول آزمایشی در netns |
| nftables: `tproxy` statement | ✅ تازه در 4.19 اضافه شد | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 و https://kernelnewbies.org/Linux_4.19 | `CONFIG_NFT_TPROXY` + `CONFIG_NFT_SOCKET` |
| nftables: NAT در خانواده `inet` | ❌ از 5.2 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | تست `nft add table inet t; nft add chain inet t c '{ type nat hook postrouting priority 100; }'` — انتظار خطا |
| nftables: `secmark` | ❌ از 4.20 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | — |
| nftables: `ipsec`/`xfrm` expression | ❌ از 5.0 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | سیاست VPN با `ip xfrm policy` یا mark |
| nftables: `synproxy`، conntrack در bridge، `th` | ❌ از 5.3 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | جایگزین: `xt_SYNPROXY` در iptables اگر فعال باشد |
| nftables: `meta time/hour/day` | ❌ از 5.4 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | زمان‌بندی در userspace + اعمال rule |
| nftables: stateful expr روی set element (counter per-element) | ❌ از 5.7 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | counter جدا یا ipset با counters |
| nftables: ingress hook در `inet` / netdev egress | ❌ از 5.10 / 5.7 | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | جدول `netdev` اگر فعال باشد |
| nftables flowtable نرم‌افزاری (software fast-path) | ✅ از 4.16 | https://www.kernel.org/doc/html/v5.12/networking/nf_flowtable.html | `CONFIG_NF_FLOW_TABLE`، `CONFIG_NFT_FLOW_OFFLOAD` |
| flowtable hardware offload (`flags offload`) | ❌ نیازمند ≥5.3 + درایور | https://nftables.hexdocs.pm/advanced_features.html | روی vendor انتظار شکست؛ fast-path اختصاصی vendor جداگانه probe شود |
| xtables / iptables legacy (mangle, nat, filter, raw) | ✅ بالغ | https://docs.kernel.org/6.1/networking/tproxy.html (نمونه xt) | `CONFIG_IP_NF_IPTABLES`، `CONFIG_IP6_NF_IPTABLES`، `iptables --version` (legacy یا nft؟) |
| ipset + `xt_set` (hash:ip/net/ip,port و…) | ✅ بالغ | https://manpages.ubuntu.com/manpages/trusty/man8/ipset.8.html | `CONFIG_IP_SET*`، `CONFIG_NETFILTER_XT_SET`، `ipset list` |
| TPROXY با iptables (`xt_TPROXY` + `xt_socket`) | ✅ قدیمی و بالغ | https://docs.kernel.org/6.1/networking/tproxy.html | `CONFIG_NETFILTER_XT_TARGET_TPROXY`، `CONFIG_NETFILTER_XT_MATCH_SOCKET` |
| TPROXY با nftables | ✅ از 4.18/4.19 (مستندات کرنل: «از 4.18»؛ wiki nftables آن را زیر 4.19 فهرست می‌کند) | https://docs.kernel.org/6.1/networking/tproxy.html و https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | هر دو منبع ثبت شد؛ روی vendor تست عملی لازم است |
| CAKE (`sch_cake`) | ✅ **دقیقاً از 4.19** (اکتبر 2018)؛ با `NET_SCH_CAKE` | https://kernelnewbies.org/Linux_4.19 و https://www.phoronix.com/news/CAKE-Qdisc-Linux-4.19 | `CONFIG_NET_SCH_CAKE`، `tc qdisc add dev lo root cake` در محیط آزمایشی، نسخه `tc` |
| CAKE: اصلاحات و قابلیت‌های بعدی (مثل backportهای 5.1 در OpenWrt، `autorate-ingress` در نسخه‌های خیلی جدیدتر) | ⚠️ در 4.19 خام نیست | https://git.openwrt.org/project/ubus.git;git://git.openwrt.org/project/ubox.git?p=openwrt/staging/rmilecki.git;a=rss;f=target/linux/generic/backport-4.19/391-v5.1-sch_cake-Correctly-update-parent-qlen-when-splitting.patch | تست `tc qdisc replace … cake bandwidth … diffserv4 nat wash` و مشاهده خطاهای آپشن |
| fq_codel + HTB + IFB (SQM کلاسیک) | ✅ از قبل از 4.19 | https://kernelnewbies.org/Linux_4.19 (زمینه CAKE به‌عنوان جایگزین همین ترکیب) | `CONFIG_NET_SCH_FQ_CODEL/HTB/IFB`، `CONFIG_IFB` |
| WireGuard درون‌کرنلی | ❌ از 5.6 mainline؛ قبلش out-of-tree برای 3.10–5.5 | https://kernel.googlesource.com/pub/scm/linux/kernel/git/zx2c4/wireguard-linux-compat/+/42b2b9172f279ced743087971f6fc4d07b717788 و https://en.wikipedia.org/wiki/WireGuard | `lsmod \| grep wireguard`، امکان ساخت ماژول با هدر vendor |
| MPTCP | ❌ از 5.6 (RFC 8684 v1) | https://www.netdevconf.org/0x14/session.html?talk-using-upstream-MPTCP-in-linux-systems و https://www.phoronix.com/news/Linux-5.6-Starts-Multipath-TCP | `sysctl net.mptcp.enabled` — انتظار نبودن |
| eBPF پایه + XDP + tc-BPF | ✅ هست (XDP از 4.8) | https://cloudparts.dev/technologies/ebpf/ | `CONFIG_BPF_SYSCALL`، `CONFIG_XDP_SOCKETS`، پشتیبانی درایور از XDP |
| eBPF: BTF/CO-RE | ❌ BTF از 5.2، رایج از 5.4–5.8 | https://dkorunic.net/pdf/Korunic_eBPF2.pdf | `ls /sys/kernel/btf/vmlinux` — انتظار نبودن |
| eBPF: bounded loops / سقف 1M دستور verifier | ❌ از 5.3 / 5.2 | https://cloudparts.dev/technologies/ebpf/ و https://www.kbytechnologies.com/lexicon/ebpf-extended-berkeley-packet-filter-3 | فقط برنامه کوچک، بدون حلقه |
| namespaces (net, mount, pid, user, uts, ipc, cgroup) | ✅ همه پیش از 4.19 (user از 3.8، cgroup از 4.6) | https://daidong.github.io/mos-book/part3-isolation-containers/ch06-namespaces-cgroups/index.html | `CONFIG_*_NS`، `unshare -n true`، `ip netns add` |
| cgroups v1 | ✅ | https://www.linuxlab.io/en/p/linux/kb/cgroups-v2-deep | `mount \| grep cgroup` |
| cgroups v2 (unified) | ⚠️ از 4.5 هست ولی در 4.19 نابالغ؛ PSI از 4.20 نیست | https://www.linuxlab.io/en/p/linux/kb/cgroups-v2-deep | `CONFIG_CGROUP_*`، امکان mount `cgroup2`؛ روی vendor محتملاً فقط v1 |
| kTLS | ⚠️ TLS 1.2 AES-GCM-128 TX (4.13) + RX (4.17)؛ TLS 1.3 نیست (TX از 5.1، RX از 6.0)؛ ChaCha20-Poly1305 از 5.11 | https://www.f5.com/company/blog/nginx/improving-nginx-performance-with-kernel-tls و https://deepwiki.com/secure-for-ai/goktls/5.2-linux-kernel-integration | `CONFIG_TLS`، `ls /sys/module/tls` |
| io_uring | ❌ از 5.1 | https://en.wikipedia.org/wiki/Io_uring و https://lwn.net/Articles/810414/ | طراحی روی epoll |
| OpenWrt firewall4 (fw4) آماده | ❌ عملاً نیازمند ≥5.2 (NAT در `inet`)؛ fw4 از OpenWrt 22.03 پیش‌فرض و روی کرنل 5.10 عرضه شد | https://forum.openwrt.org/t/openwrt-22-03-0-first-stable-release/136252 و https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | روی 4.19 اجرا نکنید؛ generator جدا لازم است |
| NAT/masquerade کلاسیک (iptables یا nft `ip`/`ip6`) | ✅ | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 (از 4.18 با NAT iptables ناسازگار نیست) | `CONFIG_NF_NAT`، `CONFIG_NFT_MASQ`، `CONFIG_IP_NF_TARGET_MASQUERADE` |
| NAT hardware offload اختصاصی vendor | ❓ نامشخص | — (شاهدی یافت نشد) `[UNKNOWN-VENDOR]` | `lsmod`، `dmesg`، شمارنده‌های conntrack زیر بار، تست دورزدن قانون‌ها |
| RPS/RFS/XPS نرم‌افزاری | ✅ از 2.6.35/2.6.38؛ نیازمند `CONFIG_RPS` | https://docs.kernel.org/networking/scaling.html | `/sys/class/net/*/queues/rx-*/rps_cpus` |
| RSS سخت‌افزاری (multi-queue NIC) | ⚠️ وابسته به سخت‌افزار/درایور، نه نسخه کرنل | https://docs.kernel.org/networking/scaling.html | `ethtool -l <dev>`، تعداد صف‌ها در `/sys/class/net/<dev>/queues/` |
| policy routing (ip rule / چند جدول) | ✅ قدیمی | https://docs.kernel.org/6.1/networking/tproxy.html (پیش‌نیاز TPROXY) | `CONFIG_IP_MULTIPLE_TABLES`، `CONFIG_IPV6_MULTIPLE_TABLES` |
| TUN/TAP | ✅ قدیمی | — (پیش‌نیاز userspace VPN) `[INFERENCE]` | `CONFIG_TUN`، `/dev/net/tun` |
| XFRM/IPsec درون‌کرنلی | ✅ قدیمی (ولی nft expression آن از 5.0) | https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 | `CONFIG_XFRM_USER`، `CONFIG_INET_ESP` |

---

## ۳) شرح هر حوزه

### ۳٫۱ nftables در 4.19 — چه داریم، چه نداریم

- nftables از 3.13 در کرنل است و تا 4.19 به بلوغ قابل قبول رسیده: جدول‌های `ip`، `ip6`، `arp`، `bridge`، `netdev` و `inet` (برای filter)، set/map، verdict map، meter، dynset (افزودن دینامیک عنصر از مسیر بسته)، `ct count`/connlimit (از 4.18، با باگ تا 4.19.10 — روی 4.19.205 آن باگ خاص باید رفع شده باشد `[INFERENCE]`) و در خود 4.19: **tproxy statement** و پشتیبانی lightweight tunneling و passive OS fingerprint و ct timeout policy. `[VERIFIED-UPSTREAM]` — منابع: https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13 و https://kernelnewbies.org/Linux_4.19
- **مهم‌ترین کمبود: NAT در خانواده `inet` تا 5.2 نیامده.** یعنی یک جدول یکپارچه IPv4+IPv6 با masquerade/dnat مثل fw4 روی 4.19 ساخته نمی‌شود. راه درست روی 4.19: جدول `inet` فقط برای filter/mangle و جدول‌های جدا `ip nat` و `ip6 nat` برای NAT — یا کلاً iptables. `[VERIFIED-UPSTREAM]` + `[INFERENCE]`
- کمبودهای دیگر که در طراحی HomeNet اثر می‌گذارند: نبود `synproxy` (دفاع SYN flood باید با xt_SYNPROXY یا rate-limit ساده باشد)، نبود `meta time` (قانون زمان‌دار = کار userspace)، نبود counter روی هر عنصر set (آمار per-IP quota سخت‌تر می‌شود؛ ipset با `counters` یا chain جدا)، نبود conntrack در bridge family (فیلتر stateful روی bridge محدود است).
- نسخه ابزار userspace `nft` هم مهم است: `nft` جدید ممکن است سینتکس/آپشن‌هایی تولید کند که کرنل 4.19 نمی‌فهمد و برعکس. باید نسخه `nft` روی دستگاه و سازگاری ruleset تولیدی ما در CI با همان نسخه تست شود. `[INFERENCE]` + `[PROBE-REQUIRED]`
- از 4.18، NAT nftables با NAT iptables ناسازگار نیست؛ پس هم‌زیستی تدریجی (مثلاً NAT با iptables و filter با nft) روی 4.19 ممکن است — ولی برای سادگی و قابل‌پیش‌بینی‌بودن، یک backend واحد ترجیح دارد. `[VERIFIED-UPSTREAM]`

### ۳٫۲ xtables و ipset — مسیر کم‌ریسک‌تر روی vendor قدیمی

- کرنل‌های vendor مودم معمولاً دور iptables ساخته شده‌اند؛ احتمال فعال‌بودن `CONFIG_IP_NF_*` و ماژول‌های xt از nftables بیشتر است — اما این فقط احتمال است. `[INFERENCE]` + `[PROBE-REQUIRED]`
- ipset برای HomeNet کلیدی است: blocklist/allowlist بزرگ، مجموعه دامنه‌های resolveشده توسط DNS، quota per-IP با `hash:ip` + counters و timeout برای انقضای خودکار. انواع `hash:ip`، `hash:net`، `hash:ip,port`، `hash:net,port` و bitmapها در 4.19 کامل‌اند. منبع: https://manpages.ubuntu.com/manpages/trusty/man8/ipset.8.html `[VERIFIED-UPSTREAM]`
- نکته: dnsmasq برای پرکردن ipset به بیلد `dnsmasq-full` با پشتیبانی ipset نیاز دارد و برای nftset به پشتیبانی nftset؛ روی vendor هیچ‌کدام تضمین‌شده نیست. `[INFERENCE]` + `[PROBE-REQUIRED]`
- اگر فقط یک backend انتخاب شود: **iptables legacy + ipset** کم‌ریسک‌ترین گزینه روی 4.19 vendor است؛ nftables با جدول‌های جدا گزینه دوم، مشروط به probe موفق همه `CONFIG_NFT_*`های لازم. `[INFERENCE]`

### ۳٫۳ TPROXY — پروکسی شفاف

- TPROXY با iptables (`NETFILTER_XT_TARGET_TPROXY` + `NETFILTER_XT_MATCH_SOCKET`) و سوکت `IP_TRANSPARENT` در برنامه پروکسی، مسیر کلاسیک و بالغ است و به policy routing نیاز دارد. منبع: https://docs.kernel.org/6.1/networking/tproxy.html `[VERIFIED-UPSTREAM]`
- نسخه nftables آن (`NFT_TPROXY` + `NFT_SOCKET`) طبق مستندات کرنل از 4.18 و طبق wiki nftables در فهرست 4.19 آمده؛ هر دو یعنی روی 4.19.205 upstream باید باشد، ولی فعال‌بودنش در vendor جداست. `[VERIFIED-UPSTREAM]` + `[PROBE-REQUIRED]`
- برای HomeNet (هدایت شفاف به VPN/proxy محلی) TPROXY بر REDIRECT برتری دارد چون آدرس مقصد اصلی حفظ می‌شود؛ اما به پشتیبانی برنامه مقصد از `IP_TRANSPARENT` و جدول routing جدا نیاز دارد. اگر TPROXY در vendor نبود، fallbackها: REDIRECT/DNAT (از دست رفتن مقصد اصلی برای UDP مشکل‌ساز است) یا TUN + policy routing. `[INFERENCE]`

### ۳٫۴ CAKE و SQM — خبر خوب، با احتیاط

- **پاسخ مستقیم به سؤال وظیفه: بله، 4.19 CAKE دارد** — CAKE در اکتبر 2018 با همین نسخه mainline شد و با `CONFIG_NET_SCH_CAKE` فعال می‌شود (ماژول `sch_cake`). منابع: https://kernelnewbies.org/Linux_4.19 و https://www.phoronix.com/news/CAKE-Qdisc-Linux-4.19 `[VERIFIED-UPSTREAM]`
- اما CAKE نسخه 4.19، CAKE امروز نیست: OpenWrt حتی روی شاخه 4.19 خودش backportهایی از 5.1 (اصلاح qlen و پشتیبانی fwmark) اعمال می‌کرد؛ یعنی نسخه خام 4.19 باگ/کمبود شناخته‌شده دارد. منبع: https://git.openwrt.org/project/ubus.git;git://git.openwrt.org/project/ubox.git?p=openwrt/staging/rmilecki.git;a=rss;f=target/linux/generic/backport-4.19/391-v5.1-sch_cake-Correctly-update-parent-qlen-when-splitting.patch `[VERIFIED-UPSTREAM]`
- قابلیت‌های جدیدتر CAKE (مثل `autorate-ingress`) در 4.19 نیستند؛ نرخ لینک سلولی متغیر D5H/X28 را باید خودمان در userspace اندازه بگیریم و `bandwidth` را به‌روزرسانی کنیم. `[INFERENCE]`
- پیش‌نیازهای عملی: `tc` با پشتیبانی cake (نسخه iproute2 قدیمی vendor ممکن است cake را نشناسد)، ماژول IFB برای شکل‌دهی ingress، و خاموش‌کردن/هماهنگی با هر QoS اختصاصی vendor. `[PROBE-REQUIRED]`
- fallback مطمئن: `fq_codel` + HTB + IFB (ترکیب کلاسیک SQM) که پیش از 4.19 هم بوده. `[VERIFIED-UPSTREAM]`
- هشدار offload: اگر ترافیک از fast-path vendor عبور کند، از qdisc ما رد نمی‌شود و SQM بی‌اثر می‌شود؛ تست bufferbloat زیر بار واقعی تنها راه اثبات است. `[INFERENCE]` + `[PROBE-REQUIRED]`

### ۳٫۵ WireGuard — out-of-tree یا userspace

- WireGuard در 29 مارس 2020 با کرنل 5.6 mainline شد؛ برای 3.10 تا 5.5 مخزن رسمی `wireguard-linux-compat` ماژول out-of-tree می‌دهد. منابع: https://en.wikipedia.org/wiki/WireGuard و https://kernel.googlesource.com/pub/scm/linux/kernel/git/zx2c4/wireguard-linux-compat/+/42b2b9172f279ced743087971f6fc4d07b717788 `[VERIFIED-UPSTREAM]`
- روی vendor بسته، ساخت ماژول out-of-tree نیازمند سورس یا هدر دقیق همان کرنل، toolchain سازگار، و نبودن قفل امضای ماژول (`CONFIG_MODULE_SIG_FORCE`) است — هر سه نامشخص‌اند. `[UNKNOWN-VENDOR]`
- مسیر واقع‌بینانه HomeNet: **userspace** — `wireguard-go` یا `boringtun` روی TUN؛ هزینه‌اش CPU و throughput کمتر است، به‌خصوص روی SoC مودم. باید در آزمایشگاه با اعداد واقعی سنجیده شود، نه حدس. `[INFERENCE]`
- همین منطق برای OpenVPN (userspace ذاتی) و IPsec (درون‌کرنلی، اگر `CONFIG_XFRM` فعال باشد) صدق می‌کند؛ IPsec ممکن است سریع‌ترین VPN روی این کرنل باشد. `[INFERENCE]` + `[PROBE-REQUIRED]`

### ۳٫۶ MPTCP — غایب

- MPTCP upstream از 5.6 (2020، RFC 8684 نسخه 1) آمده و پیاده‌سازی قدیمی out-of-tree دانشگاهی روی vendor وجود ندارد. منابع: https://www.netdevconf.org/0x14/session.html?talk-using-upstream-MPTCP-in-linux-systems و https://www.phoronix.com/news/Linux-5.6-Starts-Multipath-TCP `[VERIFIED-UPSTREAM]`
- نتیجه برای «true bonding»: روی خود D5H/X28 با کرنل 4.19 ممکن نیست. گزینه‌ها: (الف) failover + load-balancing در سطح flow با policy routing و hash پایدار؛ (ب) تونل aggregation به سرور واسط (مثلاً چند تونل WireGuard/userspace یا پروتکل اختصاصی) که bonding واقعی را در دو سر تونل انجام می‌دهد؛ (ج) bonding لینک‌لایه (`CONFIG_BONDING`) فقط برای لینک‌های محلی هم‌جنس، نه دو WAN سلولی ناهمگون به اینترنت. `[INFERENCE]`
- در مستندات و داشبورد نباید وعده MPTCP داده شود. `[INFERENCE]`

### ۳٫۷ eBPF — هست، ولی به سبک 2018

- eBPF و XDP (از 4.8) و tc-BPF در 4.19 وجود دارند. منبع: https://cloudparts.dev/technologies/ebpf/ `[VERIFIED-UPSTREAM]`
- محدودیت‌های تعیین‌کننده: BTF از 5.2 آمده و در بیلدهای embedded قدیمی معمولاً نیست، پس CO-RE عملاً منتفی است؛ bounded loops از 5.3 است؛ سقف دستور verifier در 5.2 به یک میلیون رسید، یعنی 4.19 سقف پایین‌تری دارد. منابع: https://dkorunic.net/pdf/Korunic_eBPF2.pdf و https://www.kbytechnologies.com/lexicon/ebpf-extended-berkeley-packet-filter-3 `[VERIFIED-UPSTREAM]`
- روی ARM/MIPS مودم، JIT هم ممکن است خاموش باشد (`CONFIG_BPF_JIT`) و برنامه‌ها interpreter شوند. `[PROBE-REQUIRED]`
- حکم HomeNet: eBPF را در مسیر حیاتی نگذارید. حداکثر کاربرد قابل دفاع: برنامه tc/XDP بسیار کوچک، کامپایل‌شده با هدر دقیق vendor، با fallback کامل به netfilter. ابزارهای مدرن observability/security مبتنی بر CO-RE روی این کرنل قابل اتکا نیستند. `[INFERENCE]`

### ۳٫۸ namespaces و cgroups

- همه namespaceهای لازم (net, mount, pid, user, uts, ipc, cgroup) پیش از 4.19 آمده‌اند؛ netns برای جداسازی WANها/VPN و تست امن ruleset بسیار ارزشمند است. منبع: https://daidong.github.io/mos-book/part3-isolation-containers/ch06-namespaces-cgroups/index.html `[VERIFIED-UPSTREAM]`
- cgroups v2 از 4.5 وجود دارد ولی در 4.19 هنوز نابالغ است و PSI (از 4.20) را ندارد؛ روی firmware مودم محتمل‌ترین حالت، cgroup v1 محدود یا هیچ‌کدام است. منبع: https://www.linuxlab.io/en/p/linux/kb/cgroups-v2-deep `[VERIFIED-UPSTREAM]` + `[PROBE-REQUIRED]`
- برای HomeNet کافی است: netns برای ایزولاسیون مسیرها + در صورت وجود، cgroup v1 cpu/memory برای مهار سرویس‌ها؛ وابستگی به cgroup v2 یا systemd ممنوع. `[INFERENCE]`

### ۳٫۹ kTLS و io_uring

- kTLS: TX از 4.13، RX از 4.17، فقط TLS 1.2 و AES-GCM-128 در بازه 4.19؛ AES-GCM-256 و TLS 1.3 TX از 5.1، ChaCha20-Poly1305 از 5.11، TLS 1.3 RX از 6.0. منابع: https://www.f5.com/company/blog/nginx/improving-nginx-performance-with-kernel-tls و https://deepwiki.com/secure-for-ai/goktls/5.2-linux-kernel-integration `[VERIFIED-UPSTREAM]`
- نتیجه: kTLS برای داشبورد مدرن (TLS 1.3) بی‌فایده است؛ TLS در userspace بماند. تنها کاربرد احتمالی kTLS روی 4.19، سرویس داخلی TLS 1.2 با حجم بالا است که در HomeNet اولویت ندارد. `[INFERENCE]`
- io_uring از 5.1 است و در 4.19 اصلاً وجود ندارد؛ معماری I/O همه دیمن‌ها: `epoll` + thread pool محدود. کتابخانه/زبان انتخابی باید این را بدون shim سنگین پشتیبانی کند. منابع: https://en.wikipedia.org/wiki/Io_uring و https://lwn.net/Articles/810414/ `[VERIFIED-UPSTREAM]`

### ۳٫۱۰ firewall4 — چرا روی 4.19 نه

- fw4 از OpenWrt 22.03 پیش‌فرض شد و آن انتشار روی کرنل 5.10 بود؛ fw4 یک جدول `inet fw4` شامل زنجیره‌های filter و NAT و flowtable می‌سازد. منبع: https://forum.openwrt.org/t/openwrt-22-03-0-first-stable-release/136252 `[VERIFIED-UPSTREAM]`
- چون NAT در `inet` از 5.2 است، ruleset تولیدی fw4 روی 4.19 در بخش NAT رد می‌شود. پس «fw4 needs 5.2+» برای استفاده آماده و بدون جراحی درست است. `[VERIFIED-UPSTREAM]` + `[INFERENCE]`
- راه HomeNet: generator اختصاصی سبک با مدل zone شبیه fw4 ولی خروجی سازگار با 4.19 (iptables+ipset یا nft با جدول‌های جدا)، همراه با تست ruleset در netns پیش از اعمال و rollback خودکار. `[INFERENCE]`

### ۳٫۱۱ NAT offload و fast-path vendor — بزرگ‌ترین مجهول

- flowtable نرم‌افزاری netfilter از 4.16 هست و NAT را هم در fast-path نگه می‌دارد؛ اما hardware offload آن به کرنل ≥5.3 و درایور TC-offload نیاز دارد. منابع: https://www.kernel.org/doc/html/v5.12/networking/nf_flowtable.html و https://nftables.hexdocs.pm/advanced_features.html `[VERIFIED-UPSTREAM]`
- اگر D5H/X28 شتاب‌دهنده اختصاصی (PPE/NAT engine) داشته باشند، روی کرنل 4.19 تقریباً حتماً بیرون از چارچوب استاندارد flowtable است و با ماژول/hook اختصاصی vendor کار می‌کند. `[INFERENCE]` و وضعیت واقعی `[UNKNOWN-VENDOR]`
- خطرها: دورزدن قانون‌های firewall/QoS/quota ما، شمارنده‌های صفر، خرابی TPROXY/VPN policy، و رفتار متفاوت IPv6. تا وقتی probe نشده، فرض طراحی باید «offload یا نیست یا باید خاموش شود» باشد و خاموش‌کردنش ممکن است throughput را به سقف CPU برساند — هر دو باید اندازه‌گیری شوند. `[INFERENCE]` + `[PROBE-REQUIRED]`

### ۳٫۱۲ RPS/RSS/XPS — پخش بار روی CPUها

- RSS سخت‌افزاری به multi-queue بودن NIC/درایور بستگی دارد؛ RPS نرم‌افزاری (از 2.6.35، با `CONFIG_RPS`) همان کار را در نرم‌افزار می‌کند و با `/sys/class/net/<dev>/queues/rx-<n>/rps_cpus` تنظیم می‌شود؛ RFS و XPS هم در همین بازه قدیمی‌اند. منبع: https://docs.kernel.org/networking/scaling.html `[VERIFIED-UPSTREAM]`
- روی مودم سلولی، گلوگاه معمولاً یک صف و یک CPU است (درایور سلولی/USB/RNDIS/QMI)؛ RPS می‌تواند پردازش پروتکل را پخش کند ولی ترتیب بسته و locality را باید با تست سنجید. IRQ affinity هم باید probe شود. `[INFERENCE]` + `[PROBE-REQUIRED]`

---

## ۴) چک‌لیست probe در config کرنل vendor

روش گرفتن config، به ترتیب اولویت: `zcat /proc/config.gz` ← `/boot/config-$(uname -r)` ← استخراج از ایمیج کرنل با `scripts/extract-ikconfig` ← حدس از روی `lsmod` و `/proc/kallsyms` و رفتار عملی. اگر هیچ‌کدام نبود، هر ردیف زیر باید با تست رفتاری ثابت شود. `[INFERENCE]`

### ۴٫۱ پایه و معماری

- [ ] `CONFIG_SMP`، تعداد CPU و معماری (`uname -a`، `/proc/cpuinfo`)
- [ ] `CONFIG_MODULES`، `CONFIG_MODULE_SIG`، `CONFIG_MODULE_SIG_FORCE` (امکان لود ماژول خودمان)
- [ ] `CONFIG_IKCONFIG` / `CONFIG_IKCONFIG_PROC` (وجود `/proc/config.gz`)
- [ ] `CONFIG_NET_NS`، `CONFIG_USER_NS`، `CONFIG_PID_NS`، `CONFIG_UTS_NS`، `CONFIG_IPC_NS`، `CONFIG_CGROUP_NS`
- [ ] `CONFIG_CGROUPS` و کنترلرها: `CONFIG_CGROUP_CPUACCT`، `CONFIG_MEMCG`، `CONFIG_CGROUP_PIDS`، `CONFIG_CPUSETS`
- [ ] `CONFIG_BPF`، `CONFIG_BPF_SYSCALL`، `CONFIG_BPF_JIT`، `CONFIG_XDP_SOCKETS`
- [ ] `CONFIG_TLS` (kTLS)
- [ ] `CONFIG_TUN` و وجود `/dev/net/tun`
- [ ] `CONFIG_BRIDGE`، `CONFIG_VLAN_8021Q`، `CONFIG_BONDING`، `CONFIG_MACVLAN`، `CONFIG_VETH`
- [ ] `CONFIG_IP_MULTIPLE_TABLES`، `CONFIG_IPV6_MULTIPLE_TABLES`، `CONFIG_IP_ADVANCED_ROUTER`
- [ ] `CONFIG_RPS`، `CONFIG_XPS`، `CONFIG_NET_FLOW_LIMIT`
- [ ] `CONFIG_CRYPTO_AES`، `CONFIG_CRYPTO_CHACHA20`، `CONFIG_CRYPTO_POLY1305`، `CONFIG_CRYPTO_CURVE25519` و شتاب‌دهنده سخت‌افزاری رمزنگاری اگر هست

### ۴٫۲ netfilter / nftables / xtables / ipset

- [ ] `CONFIG_NETFILTER`، `CONFIG_NF_CONNTRACK`، `CONFIG_NF_NAT`، `CONFIG_NF_TABLES`
- [ ] ماژول‌های nft: `CONFIG_NFT_CT`، `CONFIG_NFT_COUNTER`، `CONFIG_NFT_LIMIT`، `CONFIG_NFT_MASQ`، `CONFIG_NFT_REDIR`، `CONFIG_NFT_NAT`، `CONFIG_NFT_TPROXY`، `CONFIG_NFT_SOCKET`، `CONFIG_NFT_FLOW_OFFLOAD`، `CONFIG_NF_FLOW_TABLE`، `CONFIG_NFT_HASH`، `CONFIG_NFT_FIB`، `CONFIG_NFT_QUEUE`، `CONFIG_NFT_LOG`، `CONFIG_NFT_REJECT`، `CONFIG_NFT_COMPAT`
- [ ] خانواده‌ها: `CONFIG_NF_TABLES_INET`، `CONFIG_NF_TABLES_IPV4`، `CONFIG_NF_TABLES_IPV6`، `CONFIG_NF_TABLES_BRIDGE`، `CONFIG_NF_TABLES_NETDEV`، `CONFIG_NF_TABLES_ARP`
- [ ] iptables: `CONFIG_IP_NF_IPTABLES`، `CONFIG_IP_NF_FILTER`، `CONFIG_IP_NF_MANGLE`، `CONFIG_IP_NF_RAW`، `CONFIG_IP_NF_NAT`، `CONFIG_IP_NF_TARGET_MASQUERADE`، `CONFIG_IP_NF_TARGET_REDIRECT` و معادل‌های `CONFIG_IP6_NF_*`
- [ ] xt: `CONFIG_NETFILTER_XT_MATCH_STATE`، `..._MATCH_CONNLIMIT`، `..._MATCH_LIMIT`، `..._MATCH_MARK`، `..._MATCH_SOCKET`، `..._MATCH_TIME`، `..._MATCH_DSCP`، `CONFIG_NETFILTER_XT_TARGET_MARK`، `..._TARGET_TPROXY`، `..._TARGET_SYNPROXY`، `..._TARGET_DSCP`، `..._TARGET_CT`، `CONFIG_NETFILTER_XT_SET`
- [ ] ipset: `CONFIG_IP_SET` و انواع: `CONFIG_IP_SET_HASH_IP`، `CONFIG_IP_SET_HASH_NET`، `CONFIG_IP_SET_HASH_IPPORT`، `CONFIG_IP_SET_HASH_NETPORT`، `CONFIG_IP_SET_BITMAP_IP`، `CONFIG_IP_SET_BITMAP_PORT`، `CONFIG_IP_SET_LIST_SET`
- [ ] helperهای conntrack: `CONFIG_NF_CONNTRACK_FTP`، `..._SIP`، `..._PPTP` و وضعیت `nf_conntrack_helper` (امنیت)
- [ ] `CONFIG_NF_LOG_IPV4/IPV6` و مکانیزم لاگ (NFLOG/ULOG) برای مشاهده‌پذیری

### ۴٫۳ QoS / SQM

- [ ] `CONFIG_NET_SCHED`، `CONFIG_NET_SCH_CAKE`، `CONFIG_NET_SCH_FQ_CODEL`، `CONFIG_NET_SCH_HTB`، `CONFIG_NET_SCH_TBF`، `CONFIG_NET_SCH_INGRESS`، `CONFIG_IFB`
- [ ] classifierها: `CONFIG_NET_CLS_FW`، `CONFIG_NET_CLS_U32`، `CONFIG_NET_CLS_BPF`، `CONFIG_NET_ACT_MIRRED`، `CONFIG_NET_ACT_SKBEDIT`
- [ ] نسخه `tc` و `ip` (iproute2) و پشتیبانی cake در آن

### ۴٫۴ VPN و تونل

- [ ] نبود WireGuard درون‌کرنلی تأیید شود (`CONFIG_WIREGUARD` در 4.19 upstream وجود ندارد؛ اگر بود یعنی backport vendor)
- [ ] `CONFIG_XFRM`، `CONFIG_XFRM_USER`، `CONFIG_INET_ESP`، `CONFIG_INET6_ESP`، `CONFIG_CRYPTO_SHA256` و بقیه الگوریتم‌های IPsec
- [ ] `CONFIG_PPP`، `CONFIG_PPPOE`، `CONFIG_L2TP` (اگر لازم شد)
- [ ] `CONFIG_NET_IPGRE`، `CONFIG_NET_IPIP`، `CONFIG_IPV6_SIT` (تونل‌های ساده برای aggregation)

### ۴٫۵ درایور و مسیر داده سلولی/WAN/LAN

- [ ] نام و درایور اینترفیس‌های سلولی (QMI/MBIM/RNDIS/ECM/PPP) و LAN/Wi-Fi؛ تعداد صف‌ها و IRQها
- [ ] ماژول‌های ناشناس vendor در `lsmod` که به NAT/offload/QoS مربوط‌اند `[UNKNOWN-VENDOR]`
- [ ] `ethtool -k/-l/-S` روی هر اینترفیس (offloadها: TSO/GSO/GRO، checksum، multi-queue)
- [ ] سقف conntrack: `/proc/sys/net/netfilter/nf_conntrack_max` و تایم‌اوت‌ها

### ۴٫۶ دستورهای probe فقط-خواندنی (پیشنهادی، در آزمایشگاه)

```sh
uname -a; cat /proc/cpuinfo; lsmod; mount | grep -E 'cgroup|debugfs'
zcat /proc/config.gz 2>/dev/null | grep -E 'CONFIG_(NF_|NFT_|IP_SET|NET_SCH_|BPF|TLS|TUN|NET_NS|CGROUP|RPS|XPS)' 
nft --version; iptables --version; ipset version; tc -V; ip -V
ls /sys/class/net/; for d in /sys/class/net/*; do echo "$d $(ls $d/queues)"; done
cat /proc/sys/net/netfilter/nf_conntrack_max 2>/dev/null; ls /sys/kernel/btf 2>/dev/null
dmesg | grep -iE 'offload|nat|ppe|fastpath|wireguard|cake' | head -50
```

> این دستورها فقط خواندنی‌اند؛ اعمال ruleset یا qdisc آزمایشی فقط در netns جدا یا دستگاه آزمایشگاهی با راه برگشت انجام شود. `LAB_ONLY`

---

## ۵) راه‌حل‌های جایگزین در userspace (Workarounds)

| کمبود کرنل | جایگزین userspace / طراحی | هزینه و ریسک |
|---|---|---|
| WireGuard نیست | `wireguard-go`/`boringtun` روی TUN، یا OpenVPN، یا IPsec درون‌کرنلی اگر فعال بود | CPU و throughput؛ باید benchmark شود |
| MPTCP نیست | flow-based load balancing با policy routing + hash پایدار؛ bonding واقعی فقط با تونل aggregation به سرور واسط | بدون سرور واسط، یک flow از یک WAN می‌رود |
| io_uring نیست | `epoll` + thread pool؛ انتخاب زبان/کتابخانه سازگار | طراحی از ابتدا، نه وصله بعدی |
| kTLS فقط TLS 1.2 | TLS 1.3 کامل در userspace (OpenSSL/mbedTLS) | CPU رمزنگاری روی SoC؛ سنجش لازم |
| fw4 روی 4.19 نمی‌شود | generator اختصاصی zone-based با خروجی iptables+ipset یا nft جدا (`ip`/`ip6`/`inet` filter) + تست در netns + rollback | نگهداری خودمان؛ تست ruleset حیاتی است |
| NAT در `inet` نیست | جدول‌های NAT جدا برای v4/v6 یا iptables | تکرار قانون؛ generator باید هر دو را از یک مدل بسازد |
| `meta time` نیست | زمان‌بند userspace که rule را در ساعت مقرر اعمال/حذف می‌کند | ساعت دستگاه و reboot باید مدیریت شود |
| counter per-set-element نیست | ipset با `counters`، یا chain/counter جدا per-client، یا خواندن conntrack accounting | quota دقیق سخت‌تر؛ طراحی accounting از اول |
| `synproxy` nft نیست | `xt_SYNPROXY` اگر بود، وگرنه rate-limit + connlimit | دفاع ضعیف‌تر در برابر SYN flood |
| CAKE اگر در vendor نبود/ناقص بود | fq_codel + HTB + IFB؛ یا CAKE فقط روی egress و ingress با IFB | تنظیم بیشتر؛ نتیجه نزدیک ولی نه یکسان |
| نرخ متغیر سلولی و نبود autorate | اندازه‌گیری نرخ در userspace (از آمار مودم/throughput) و به‌روزرسانی دوره‌ای `bandwidth` کیک | نوسان؛ hysteresis لازم است |
| eBPF مدرن نیست | netfilter + ipset + آمار conntrack؛ eBPF فقط کوچک و اختیاری | مشاهده‌پذیری کمتر، ولی قابل اتکا |
| cgroup v2 نابالغ/نبود | cgroup v1 اگر بود؛ وگرنه `ulimit`/nice/ionice و watchdog خودمان | مهار منابع ضعیف‌تر |
| hardware NAT offload نامشخص | فرض خاموش/دورزننده؛ اندازه‌گیری throughput با و بدون قانون‌های ما؛ اگر لازم شد خاموش‌کردن offload vendor (اگر کلیدی داشت) | ممکن است سقف سرعت CPU شود |

---

## ۶) نتیجه‌گیری برای معماری HomeNet OS روی 4.19.205

1. **Backend فایروال:** اول probe؛ پیش‌فرض طراحی iptables legacy + ipset، و nftables (جدول‌های جدا) فقط اگر همه `CONFIG_NFT_*` لازم ثابت شوند. fw4 آماده ممنوع.
2. **SQM:** CAKE روی کاغذ هست و باید اولین گزینه آزمایش باشد، با fallback آماده fq_codel+HTB+IFB و تست bufferbloat واقعی روی هر دو WAN.
3. **VPN:** userspace WireGuard یا IPsec؛ هیچ وعده‌ای بر مبنای ماژول کرنلی داده نشود تا probe ساخت ماژول موفق شود.
4. **Multi-WAN:** failover و load-balancing در سطح flow قطعی است؛ bonding واقعی فقط با سرور واسط و تونل aggregation — در UI و مستندات دقیقاً همین‌طور گفته شود.
5. **سرویس‌ها:** epoll، TLS 1.3 userspace، بدون وابستگی به io_uring/kTLS/eBPF مدرن/cgroup v2.
6. **بزرگ‌ترین ریسک ناشناخته:** fast-path/NAT offload اختصاصی vendor و config واقعی کرنل. تا probe روی هر دو دستگاه (D5H-EA62 و X28 جداگانه — config آن‌ها ممکن است فرق کند) انجام نشود، همه اعداد throughput و ادعاهای QoS/quota در حد فرضیه‌اند. `[UNKNOWN-VENDOR]` + `[PROBE-REQUIRED]`

---

## ۷) منابع (همه در 2026-12-26 بررسی شدند)

1. Linux 4.19 — KernelNewbies: https://kernelnewbies.org/Linux_4.19
2. CAKE در Linux 4.19 — Phoronix: https://www.phoronix.com/news/CAKE-Qdisc-Linux-4.19
3. فهرست به‌روزرسانی‌های nftables بر حسب نسخه کرنل: https://wiki.nftables.org/wiki-nftables/index.php/List_of_updates_since_Linux_kernel_3.13
4. مستندات TPROXY کرنل: https://docs.kernel.org/6.1/networking/tproxy.html
5. مستندات flowtable کرنل: https://www.kernel.org/doc/html/v5.12/networking/nf_flowtable.html
6. hardware offload در flowtable و نیاز کرنل ≥5.3: https://nftables.hexdocs.pm/advanced_features.html
7. WireGuard و mainline در 5.6: https://en.wikipedia.org/wiki/WireGuard
8. ماژول out-of-tree وایرگارد برای 3.10–5.5: https://kernel.googlesource.com/pub/scm/linux/kernel/git/zx2c4/wireguard-linux-compat/+/42b2b9172f279ced743087971f6fc4d07b717788
9. MPTCP upstream از 5.6: https://www.netdevconf.org/0x14/session.html?talk-using-upstream-MPTCP-in-linux-systems
10. MPTCP و Linux 5.6 — Phoronix: https://www.phoronix.com/news/Linux-5.6-Starts-Multipath-TCP
11. io_uring از 5.1: https://en.wikipedia.org/wiki/Io_uring و https://lwn.net/Articles/810414/
12. kTLS و نسخه‌ها — F5/NGINX: https://www.f5.com/company/blog/nginx/improving-nginx-performance-with-kernel-tls
13. ماتریس نسخه‌های kTLS: https://deepwiki.com/secure-for-ai/goktls/5.2-linux-kernel-integration
14. محدودیت‌های eBPF و BTF از 5.2: https://dkorunic.net/pdf/Korunic_eBPF2.pdf
15. خط زمانی eBPF (XDP، سقف verifier، bounded loops): https://cloudparts.dev/technologies/ebpf/
16. سقف دستور verifier: https://www.kbytechnologies.com/lexicon/ebpf-extended-berkeley-packet-filter-3
17. cgroups v2 از 4.5 و PSI از 4.20: https://www.linuxlab.io/en/p/linux/kb/cgroups-v2-deep
18. namespaces و cgroups: https://daidong.github.io/mos-book/part3-isolation-containers/ch06-namespaces-cgroups/index.html
19. OpenWrt 22.03 و firewall4 روی کرنل 5.10: https://forum.openwrt.org/t/openwrt-22-03-0-first-stable-release/136252
20. ipset — manpage: https://manpages.ubuntu.com/manpages/trusty/man8/ipset.8.html
21. RPS/RSS/RFS/XPS — مستندات کرنل: https://docs.kernel.org/networking/scaling.html
22. backport اصلاح CAKE از 5.1 روی شاخه 4.19 اوپن‌ویرت: https://git.openwrt.org/project/ubus.git;git://git.openwrt.org/project/ubox.git?p=openwrt/staging/rmilecki.git;a=rss;f=target/linux/generic/backport-4.19/391-v5.1-sch_cake-Correctly-update-parent-qlen-when-splitting.patch

> یادآوری: این سند فقط پژوهش upstream است. هیچ ادعایی درباره فعال‌بودن قابلیتی روی D5H-EA62 یا X28 نمی‌کند؛ آن بخش فقط با probe روی دستگاه آزمایشگاهی ثابت می‌شود. `LAB_ONLY`
