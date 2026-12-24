# فهرست ابزارهای فنی HomeNet OS

تاریخ بررسی منابع: 2026-12-06. نسخه، مجوز و وضعیت نگهداری مخزن باید هنگام نصب دوباره بررسی شود.

## Firmware analysis / reverse engineering
| ابزار | لینک | کاربرد | اولویت/محدودیت |
|---|---|---|---|
| Binwalk v3 | https://github.com/ReFirmLabs/binwalk | تشخیص امضا، استخراج اختیاری، entropy | بالا؛ فقط روی کپی در VM |
| unblob | https://github.com/onekey-sec/unblob | استخراج recursive فرمت‌ها | بالا؛ خروجی را اجرا نکن |
| EMBA | https://github.com/e-m-b-a/emba | تحلیل امنیت Firmware، SBOM، emulation و CVE report | بالا؛ VM جدا، Docker/Classic |
| Ghidra | https://github.com/NationalSecurityAgency/ghidra | disassembly/decompilation | بالا؛ معماری CPU باید درست باشد |
| FACT | https://github.com/fkie-cad/FACT_core | تحلیل و مقایسه Firmware | بعداً؛ زیرساخت‌بر |
| FirmAE | https://github.com/pr0v3rbs/FirmAE | emulation و تحلیل پویا برای برخی Linux firmwareها | آزمایشی؛ سازگاری محدود |
| Firmadyne | https://github.com/firmadyne/firmadyne | emulation و تحلیل پویا | مرجع/قدیمی‌تر |
| OFRAK | https://github.com/redballoonsecurity/ofrak | unpack/analyze/modify/repack | تخصصی؛ قابلیت modify خطرناک است |
| MTKClient | https://github.com/bkerler/mtkclient | ابزار سطح پایین MediaTek | فقط مطالعه سورس؛ عملیات ممنوع |
| radare2 | https://github.com/radareorg/radare2 | تحلیل باینری | اختیاری |
| Cutter | https://github.com/rizinorg/cutter | GUI تحلیل باینری | اختیاری |
| vmlinux-to-elf | https://github.com/marin-m/vmlinux-to-elf | بازسازی ELF از kernel خام | تخصصی؛ تضمین‌شده نیست |

### ابزارهای کمکی فایل‌سیستم
- UBI/UBIFS reader: https://github.com/onekey-sec/ubi_reader
- SquashFS tools: https://github.com/plougher/squashfs-tools
- JFFS2 / jefferson: https://github.com/sviehb/jefferson
- Device Tree Compiler: https://git.kernel.org/pub/scm/utils/dtc/dtc.git
- binutils: https://sourceware.org/binutils/
- file: https://github.com/file/file

## Build / OpenWrt
| ابزار | لینک | کاربرد |
|---|---|---|
| OpenWrt source | https://github.com/openwrt/openwrt | سیستم‌عامل و Buildroot |
| LuCI | https://github.com/openwrt/luci | رابط وب |
| Packages | https://github.com/openwrt/packages | بسته‌ها |
| Firmware Utils | https://github.com/openwrt/firmware-utils | ابزارهای Image |
| OpenWrt tests | https://github.com/aparcar/openwrt-tests | تست QEMU/دستگاه با labgrid |
| labgrid | https://github.com/labgrid-project/labgrid | کنترل تجهیزات تست؛ بعداً |
| QEMU | https://www.qemu.org/ | شبیه‌سازی ماشین و NIC |
| U-Boot | https://github.com/u-boot/u-boot | فقط مرجع؛ ابتدا باید معلوم شود دستگاه از آن استفاده می‌کند |

## Network simulation
| ابزار | لینک | کاربرد |
|---|---|---|
| Linux network namespaces | https://man7.org/linux/man-pages/man7/network_namespaces.7.html | جداسازی شبکه |
| tc netem | https://man7.org/linux/man-pages/man8/tc-netem.8.html | delay/loss/jitter/reorder |
| Mininet | http://mininet.org/ | توپولوژی شبکه مجازی |
| containerlab | https://containerlab.dev/ | توپولوژی container-based |
| iperf3 | https://github.com/esnet/iperf | throughput testing |
| Wireshark | https://www.wireshark.org/ | تحلیل packet |
| nftables | https://netfilter.org/projects/nftables/ | Firewall |
| dnsmasq | https://thekelleys.org.uk/dnsmasq/doc.html | DHCP/DNS آزمایشگاهی |

## Security / quality / supply chain
| ابزار | لینک | کاربرد |
|---|---|---|
| Semgrep | https://github.com/semgrep/semgrep | static code analysis |
| Trivy | https://github.com/aquasecurity/trivy | container/dependency/config scan |
| Syft | https://github.com/anchore/syft | SBOM |
| Grype | https://github.com/anchore/grype | vulnerability scan SBOM |
| Gitleaks | https://github.com/gitleaks/gitleaks | secret scanning |
| ShellCheck | https://github.com/koalaman/shellcheck | Bash lint |
| Ruff | https://github.com/astral-sh/ruff | Python lint/format |
| pytest | https://github.com/pytest-dev/pytest | tests |
| pre-commit | https://github.com/pre-commit/pre-commit | hooks |
| OpenSSF Scorecard | https://github.com/ossf/scorecard | supply-chain posture |

## ترتیب پیشنهادی
1. Git، Python 3.11+، VS Code، WSL2 Ubuntu
2. Docker Desktop/Podman (اگر نیاز شد)
3. QEMU و OpenWrt x86 image برای تست عمومی
4. Binwalk v3 و unblob در VM تحلیل
5. Ghidra
6. Syft/Grype، Semgrep، ShellCheck، Gitleaks
7. EMBA در VM جدا
8. FACT/FirmAE/OFRAK پس از ارزیابی نیاز
9. MTKClient و Flasherها: فعلاً نصب/اجرا نشوند؛ فقط مستندات

ابزار بیشتر مساوی مهندسی بهتر نیست؛ هر ابزار باید برای یک سؤال مشخص انتخاب شود.
