# کنترل اجرای D5H-A • ۲۰۲۶-۱۲-۱۳ تهران

**مرجع نهایی [SUMMARY_FA_v2.md](SUMMARY_FA_v2.md) است.** در [نسخه اول](SUMMARY_FA.md) شمارش اولیه ۳۷ بود. آزمون شمارش مستقل با انتظار ۳۷ شکست خورد. شمارش مستقیم شناسه‌ها ۷ هویت، ۸ سخت‌افزار، ۱۱ رادیو، ۵ شبکه، ۵ سیستم و ۴ پایداری، در مجموع ۴۰ است. کنترل اصلاح‌شده موفق شد. هیچ‌یک از ردیف‌های شناسنامه تغییر نکردند. نسخه قبلی طبق منع بازنویسی حفظ شد.

## محیط و فرمان‌ها

INFERRED از اجرای محلی در D:\HomeNet OS. ویندوز NT 10.0.26300.0، PowerShell 7.7.0، Git 2.56.0.windows.4، ripgrep 15.2.0، pdfinfo 26.11.0، Node 24.24.0.0 و tar 10.0.26100.9711 بر پایه metadata، py launcher 3.14.7150.1013. در PATH برای python، python3، pdftotext، 7z، docker، podman، qemu-system-x86_64، binwalk، tshark و ghidra نتیجه‌ای پیدا نشد. py -0 نیز Python نصب‌شده گزارش نکرد. Python همراه محیط Codex نسخه 3.12.14 با pypdf 6.10.0 از مسیر مستقل در دسترس بود. نصب انجام نشد.

فرمان‌های اصلی در PowerShell، با خروجی محدود به حوزه مطالعه و بدون ثبت محتوای خصوصی، در زیر آمده‌اند. دو فرمان Git در ابتدا و پیش از تحویل خارج از مخزن بودند. کنترل دوم کد ۱۲۸ برای هر دو برگرداند. شاخه و تغییرات Git قابل تعیین نیست. ساخت مخزن و کار پیاده‌سازی انجام نشد.

```powershell
git status --short --branch
git rev-parse --show-toplevel
Get-Location
Get-ChildItem -Force | Select-Object Name,Length
Get-ChildItem -Force -Recurse -Attributes ReparsePoint | Select-Object Name
Get-ChildItem -Recurse -Force -File | Group-Object Extension | Select-Object Name,Count
[Environment]::OSVersion.VersionString
$PSVersionTable.PSVersion.ToString()
git --version
py -0
pdfinfo -v
pdfinfo (Get-ChildItem references/*.pdf).FullName | Select-String 'Pages|PDF version'
rg --version | Select-Object -First 1
Get-Command git,py,python,python3,rg,7z,pwsh,node,pdfinfo,pdftotext,docker,podman,qemu-system-x86_64,binwalk,tshark,ghidra,tar -ErrorAction SilentlyContinue | ForEach-Object {"$($_.Name) $($_.Version)"}
```

متون با Get-Content -LiteralPath و UTF8 و مرور موضوعی در حافظه خوانده شدند. Get-FileHash در بازبینی مستقل و hashlib در اجرای Lead استفاده شد. کنترل مسیر پیش از نوشتن، ریشه و زیرشاخه‌ها را از نظر resolve، reparse point و شناسه حجم سنجید. پوشه reports پیش‌تر وجود نداشت، فایل‌های تازه فقط با حالت ایجاد انحصاری نوشته شدند. بازگشت از این تغییر با کنارگذاشتن پوشه اجرای 20261212T204515Z-eb588e از تصمیم‌گیری انجام می‌شود. هیچ حذف یا تغییری برای بازگرداندن ورودی‌ها لازم نیست.

## نتیجه آزمون مستندات

- ۱۱۴ مسیر مبنا پس از تولید گزارش‌ها با SHA-256 اولیه تطبیق داشتند. ۱۱۳ مقصد حاضر در نقشه و ۳۲ رکورد دانش‌نامه مطابق بودند. جزئیات مسیرهای غایب در [یادداشت منابع](SOURCE_NOTES.md) است.
- چهار CSV با ۱۴۷، ۱۲۳، ۹۹ و ۷ ردیف داده، تعداد ستون ثابت و شناسه یکتا خوانده شدند. هر ۱۱۴ شناسه نیاز در ماتریس موجود است. وضعیت زنده همه NOT RUN و اثر و ماندگاری UNKNOWN است.
- کنترل ساختار، متن UTF-8، الگوهای عمومی داده حساس و شروع فرمول CSV برای خروجی‌های پیش از این سند موفق شد. این آزمون تضمین کشف تمام گونه‌های افشا نیست. این پرونده ممیزی محلی است. فهرست مسیرها و هش‌ها برای ارسال به پشتیبانی تهیه نشده است.
- فهرست پیش از تغییر همان L001–L114 در SOURCE_INDEX است. فهرست پس از تغییر SHA256SUMS.txt تمام ۱۵ خروجی دیگر را پوشش می‌دهد و خودش را شامل نمی‌شود. نتیجه بازخوانی انتهایی در پاسخ تحویل گزارش می‌شود.
- اتصال دستگاه، آزمون سرویس، پشتیبان واقعی، بازیابی، اجرای اسکریپت‌های پروژه یا ثالث، آزمون‌های محصول، شبیه‌سازی، commit و انتشار همگی NOT RUN هستند. [دفتر اجرا](OBSERVATIONS.md) علت هر گروه را آورده است.

## متن کنترل برای بازتولید آفلاین

فرمان اجرای قطعه‌های Python در حافظه با ورودی استاندارد از PowerShell به شکل زیر بود. اگر بعداً فایل تازه‌ای در ریشه ایجاد شود، مقایسه کل مجموعه عمداً اختلاف نشان می‌دهد. بخش دوم پس از ایجاد فهرست نهایی اجرا می‌شود. هیچ کد پروژه در این آزمون بارگذاری نمی‌شود.

```powershell
@'
import csv, hashlib, re
from pathlib import Path
out=Path('reports/d5h/20261212T204515Z-eb588e')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p): return p.read_text(encoding="utf-8-sig")
def table(p):
    with p.open(encoding="utf-8-sig",newline="") as f:
        a=list(csv.reader(f,strict=True))
    assert all(len(r)==len(a[0]) for r in a)
    return [dict(zip(a[0],r)) for r in a[1:]]
src={r['source']:r['sha256'] for r in table(out/'SOURCE_INDEX.csv') if r['id'].startswith('L')}
before={p.as_posix():sha(p) for p in Path('.').rglob('*') if p.is_file() and out not in p.parents}
assert len(src)==114 and src==before
print('inputs',len(src),'distinct',len(set(src.values())))
for name,n in [('SOURCE_INDEX',147),('CAPABILITIES',123),('HISTORICAL_EVIDENCE',99),('WEB_EVIDENCE',7)]:
    a=table(out/(name+'.csv'))
    assert len(a)==len({r['id'] for r in a})==n
    assert not any(v.lstrip().startswith(('=','+','-','@')) for r in a for v in r.values())
    if name=='CAPABILITIES':
        assert all(r['live_test']=='NOT RUN' and r['effective']==r['persistence']=='UNKNOWN' for r in a)
        assert {'C-'+r['ID'] for r in table(Path('docs/knowledge-base/requirements.csv'))}<={r['id'] for r in a}
    print(name,n)
assert len(re.findall(r'^\|[A-Z]\d\d\|',read(out/'DEVICE_FACTS.md'),re.M))==40
suspect=r'(?i)(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])|(?:[\da-f]{2}[:-]){5}[\da-f]{2}|(?<!\w)\d{14,22}(?!\w)|\b(?:password|token|cookie|imei|imsi|iccid|ssid|serial|bearer|authorization)\s*[:=]\s*\S+|-----BEGIN [A-Z ]*PRIVATE KEY|[\w.+-]+@[\w-]+\.[a-z]{2,}\b'
for p in out.iterdir():
    t=read(p)
    assert t.strip() and '\ufffd' not in t
    assert not re.search(suspect,t),p.name
    if p.suffix=='.md':
        for link in re.findall(r'\]\(([^)]+)\)',t):
            if not link.startswith('https://'): assert (out/link).is_file() or link in ['VALIDATION.md','SHA256SUMS.txt']
        width=None
        for l in t.splitlines():
            if not l.startswith('|'): width=None
            else:
                width=width or l.count('|')
                assert width==l.count('|'),p.name
print('integrity and structural checks OK')
items=[p for p in out.iterdir() if p.name!='SHA256SUMS.txt']
assert len(items)==15
for p in items:
    if p.suffix=='.md':
        for link in re.findall(r'\]\(([^)]+)\)',read(p)):
            if not link.startswith('https://'): assert (out/link).is_file()
manifest={s[66:]:s[:64] for s in read(out/'SHA256SUMS.txt').splitlines()}
assert manifest=={p.name:sha(p) for p in items}
print('verified',len(items),'outputs and local links')
'@ | & "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe" -I -B -X utf8 -
```
