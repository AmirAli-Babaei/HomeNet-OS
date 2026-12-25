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
