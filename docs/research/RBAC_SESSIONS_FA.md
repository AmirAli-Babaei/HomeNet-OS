# HomeNet OS — اسپک عمیق RBAC، کاربران و نشست‌ها (فارسی)

> **برچسب وضعیت: `LAB_ONLY`**
> **دامنهٔ سخت‌افزاری: فقط GreenPacket D5H-EA62 (D5H) و ZLT X28 (X28)**
> این سند اسپک طراحی و تحقیق آزمایشگاهی است؛ ادعای firmware آماده، محصول قابل عرضه،
> یا سازگاری اثبات‌شده روی سخت‌افزار واقعی D5H/X28 ندارد.
> هر جا رفتار واقعی دستگاه معلوم نیست، با برچسب `[UNKNOWN]` مشخص شده و نباید در کد
> به‌صورت فرض قطعی پیاده شود.

- نسخهٔ سند: `0.1.0-lab`
- زبان اصلی: فارسی؛ شناسه‌های فنی، نام permission و کد خطا انگلیسی می‌مانند.
- مخاطب: کدنویس‌های HomeNet OS (core، dashboard، agent)، بازبین امنیتی، تستر.
- مرتبط با: داشبورد فارسی/انگلیسی، multi-WAN، QoS/quota، VPN policy، firewall/DNS،
  پایش سلولی — اما این سند فقط هویت، مجوز و نشست را پوشش می‌دهد.

## ۰. برچسب‌های شواهد

| برچسب | معنا |
|---|---|
| `[FACT]` | از منبع بیرونیِ لینک‌شده در بخش ۲۱ پشتیبانی می‌شود. |
| `[INFERENCE]` | نتیجه‌گیری طراحی ما از چند واقعیت؛ قابل بازنگری با دادهٔ جدید. |
| `[LAB_ONLY]` | فقط برای نمونهٔ آزمایشگاهی/QEMU/تست؛ پیش از محصول نیازمند اعتبارسنجی. |
| `[UNKNOWN]` | روی D5H/X28 هنوز سنجیده نشده؛ تسک اندازه‌گیری لازم دارد. |
| `[MUST]` / `[SHOULD]` / `[MAY]` | سطح الزام در همین اسپک (شبیه RFC 2119). |

قاعده: هیچ `[UNKNOWN]` نباید با حدس پر شود؛ یا اندازه‌گیری می‌شود یا قابلیت
پشت feature-flag خاموش می‌ماند.

## ۱. اهداف و غیرهدف‌ها

### ۱.۱ اهداف

1. `[MUST]` هر درخواست dashboard/API از یک لایهٔ مجوز واحد عبور کند؛
   deny-by-default: هرچه صریحاً مجاز نشده، رد است. `[FACT]`
2. `[MUST]` نقش‌ها مجموعه‌ای از permissionهای `resource:action` باشند، نه چک
   پراکندهٔ `if role == admin` در کد. `[FACT]`
3. `[MUST]` نشست مرورگر قابل ابطال سمت سرور باشد (logout، تغییر رمز، حذف کاربر،
   تنزل نقش، تشخیص reuse) — نه توکن بی‌حالتِ غیرقابل ابطال به‌تنهایی. `[INFERENCE]`
4. `[MUST]` کاربر فقط‌خواندنی (viewer) واقعاً نتواند هیچ stateای را تغییر دهد،
   حتی با فراخوانی مستقیم API یا ubus/rpcd. `[INFERENCE]`
5. `[MUST]` عملیات حساس (تغییر رمز/نقش، ساخت توکن، factory reset، خاموش‌کردن
   firewall، تغییر VPN) نیازمند step-up (احراز تازه) باشند. `[FACT]`
6. `[MUST]` همهٔ رویدادهای هویتی در audit log ثبت شوند، بدون ثبت secret.
7. `[SHOULD]` تجربهٔ فارسی/RTL کامل: پیام خطا، قفل حساب، انقضای نشست،
   فهرست نشست‌های فعال، با معادل انگلیسی هم‌معنا.

### ۱.۲ غیرهدف‌ها

- SSO سازمانی، LDAP/Active Directory، SAML/OIDC به‌عنوان IdP بیرونی: خارج از فاز LAB.
- چندمستأجری (multi-tenancy) واقعی: یک دستگاه = یک خانوار/یک سازمان کوچک.
  ولی مدل داده طوری باشد که بعداً `scope` به آن اضافه شود.
- مدیریت کاربران شبکهٔ LAN (DHCP clientها) با حساب dashboard یکی نیست؛
  آن‌ها «دستگاه/کلاینت»‌اند، نه «کاربر». قاطی‌کردن این دو ممنوع. `[INFERENCE]`
- جایگزینی حساب root سیستم‌عامل: حساب‌های dashboard لایهٔ جدا هستند و
  نباید خودکار به shell/SSH راه بدهند (بخش ۱۲).

## ۲. مدل تهدید خلاصه

| تهدید | مثال در HomeNet | کنترل اصلی این اسپک |
|---|---|---|
| Broken Access Control | viewer با curl تنظیم WAN را عوض کند | permission سمت سرور در هر endpoint + تست منفی |
| Session hijack | دزدیدن کوکی روی LAN ناامن | HTTPS، کوکی `__Host-`، idle/absolute timeout |
| Session fixation | مهاجم session id از پیش تعیین کند | صدور id تازه پس از login و هر تغییر سطح دسترسی |
| CSRF | سایت مخرب از مرورگر admin به روتر POST بزند | synchronizer token + `SameSite` + چک Origin |
| Brute force | حدس رمز admin روی LAN/WAN | rate-limit، قفل تدریجی، رمز قوی، MFA اختیاری |
| Privilege escalation افقی | کاربر A نشست/توکن کاربر B را ببیند | object-level check روی هر رکورد |
| Privilege escalation عمودی | operator خودش را owner کند | permission جدا برای `users:manage` + step-up |
| Token leak | توکن API در git/log لو برود | پیشوند قابل اسکن، hash در DB، scope کم، انقضا، ابطال فوری |
| Replay | استفادهٔ دوباره از refresh/TOTP مصرف‌شده | rotation + reuse detection؛ TOTP یک‌بارمصرف |
| Lockout مالک | فراموشی رمز تنها owner | recovery امن فیزیکی/محلی، بدون backdoor شبکه‌ای |
| ساعت دستگاه غلط | انقضای نشست/TOTP روی مودم بدون NTP | سیاست clock-skew و fallback صریح (بخش ۹.۶) |

`[FACT]` OWASP، Broken Access Control را ریسک شمارهٔ یک وب می‌داند و بر
least privilege و deny-by-default تأکید دارد (منبع ۱ و ۲ در بخش ۲۱).

## ۳. نقش‌ها (Roles)

### ۳.۱ نقش‌های پیش‌فرض

| نقش | شناسه | شرح فارسی | نمونهٔ کاربر |
|---|---|---|---|
| مالک | `owner` | همهٔ کارها + مدیریت کاربران و بازیابی | صاحب خانه/دستگاه |
| مدیر | `admin` | پیکربندی کامل شبکه، بدون حذف owner | هم‌خانهٔ فنی |
| اپراتور | `operator` | عملیات روزمره: WAN، Wi-Fi، quota، ری‌استارت سرویس | پشتیبانی/تکنسین |
| بیننده | `viewer` | فقط مشاهدهٔ وضعیت و گزارش | عضو خانواده، مانیتورینگ |
| مهمان محدود | `guest` | `[LAB_ONLY]` مشاهدهٔ بسیار محدود، بدون IP/MAC دیگران | — |
| سرویس | `service` | حساب ماشینی برای agent/اتوماسیون، نه انسان | اسکریپت، مانیتورینگ |

قواعد:

- `[MUST]` دقیقاً دست‌کم یک `owner` فعال همیشه وجود داشته باشد؛ حذف/تنزل
  آخرین owner رد شود (`ERR_LAST_OWNER`).
- `[MUST]` نقش سفارشی در فاز LAB ساخته نمی‌شود؛ فقط همین نقش‌های ثابت،
  ولی permissionها داده‌محور تعریف شوند تا بعداً نقش سفارشی ممکن شود. `[INFERENCE]`
- `[SHOULD]` سلسله‌مراتب ضمنی نباشد: هر نقش فهرست permission صریح خودش را دارد؛
  ارث‌بری پنهان منبع باگ مجوز است. اگر ارث‌بری لازم شد، در فایل سیاست صریح نوشته شود.
- `[MUST]` `service` هرگز login تعاملی مرورگر ندارد؛ فقط API token با scope.
- `[MUST]` `guest` پیش‌فرض خاموش است و فعال‌سازی‌اش نیازمند تصمیم owner است.

### ۳.۲ ماتریس نقش × حوزه (خلاصه؛ مرجع نهایی جدول permission بخش ۴)

| حوزه | owner | admin | operator | viewer | guest | service |
|---|---|---|---|---|---|---|
| مشاهدهٔ وضعیت کلی | ✓ | ✓ | ✓ | ✓ | محدود | با scope |
| WAN/failover/bonding | ✓ | ✓ | ✓ | — | — | با scope |
| Wi-Fi/LAN/DHCP | ✓ | ✓ | ✓ | — | — | — |
| QoS/quota | ✓ | ✓ | ✓ | مشاهده | — | — |
| VPN/firewall/DNS | ✓ | ✓ | — | — | — | — |
| کاربران و نقش‌ها | ✓ | محدود* | — | — | — | — |
| توکن‌های API خود | ✓ | ✓ | ✓ | — | — | — |
| توکن‌های دیگران | ✓ | — | — | — | — | — |
| audit log | ✓ | ✓ | مشاهدهٔ خود | — | — | — |
| پشتیبان/بازیابی تنظیمات | ✓ | ✓ | — | — | — | — |
| firmware/factory reset | ✓ | — | — | — | — | — |
| SSH/shell (اگر فعال شود) | ✓† | — | — | — | — | — |

\* admin می‌تواند operator/viewer بسازد ولی نمی‌تواند owner بسازد/حذف کند
و نمی‌تواند نقش خودش را بالا ببرد.
† حتی owner هم فقط با فعال‌سازی صریح + step-up + کلید جدا؛ بخش ۱۲.

## ۴. کاتالوگ Permissionها

قالب: `resource:action` با حروف کوچک و خط تیره در resource چندکلمه‌ای.
`[FACT]` شروع از مدل permission (نه نقش) و تفکیک `read` از عمل حساس،
الگوی توصیه‌شدهٔ RBAC است (منبع ۳).

### ۴.۱ فهرست مرجع (v1)

```text
dashboard:read
wan:read            wan:write           wan:failover-test
cellular:read       cellular:write      (band lock و مانند آن: حساس)
wifi:read           wifi:write
lan:read            lan:write           dhcp:read        dhcp:write
qos:read            qos:write           quota:read       quota:write
vpn:read            vpn:write           vpn:secrets      (مشاهده/صدور کلید)
firewall:read       firewall:write
dns:read            dns:write
users:read          users:write         users:manage     (نقش/حذف/قفل)
sessions:read-own   sessions:revoke-own sessions:read-all sessions:revoke-all
tokens:read-own     tokens:write-own    tokens:revoke-all
audit:read          audit:export
backup:read         backup:write        backup:restore
firmware:read       firmware:write
system:read         system:reboot       system:factory-reset
settings:read       settings:write
```

### ۴.۲ قواعد کاتالوگ

- `[MUST]` هر endpoint دقیقاً یک permission لازم اعلام کند؛ endpoint بدون
  اعلام، در CI رد شود (تست T-SEC-01).
- `[MUST]` `*:write` به‌معنای `*:read` نیست و برعکس؛ هر دو صریح داده شوند.
  این با رفتار rpcd هم‌خوان است که write لزوماً read نمی‌دهد. `[FACT]` (منبع ۱۰)
- `[MUST]` permission ناشناخته در فایل سیاست = خطای بارگذاری (fail closed)،
  نه نادیده‌گرفتن.
- `[SHOULD]` عمل‌های برگشت‌ناپذیر permission جدا داشته باشند
  (`system:factory-reset` جدا از `system:reboot`).
- `[MUST]` چک مجوز دو لایه است: (۱) permission نقش، (۲) مالکیت/دامنهٔ رکورد
  (مثلاً توکن متعلق به خود کاربر). `[FACT]` (منبع ۳: object-level check)
- `[MUST]` UI فقط برای تجربهٔ کاربری دکمه را پنهان می‌کند؛ امنیت فقط سمت سرور است.

### ۴.۳ نگاشت نقش → permission (پیش‌فرض LAB)

```yaml
owner:    ["*"]                      # فقط در سیاست پیش‌فرض؛ در کد wildcard چک نشود، بسط داده شود
admin:    [dashboard:read, wan:*, cellular:*, wifi:*, lan:*, dhcp:*,
           qos:*, quota:*, vpn:read, vpn:write, firewall:*, dns:*,
           users:read, users:write, sessions:read-own, sessions:revoke-own,
           sessions:read-all, tokens:read-own, tokens:write-own,
           audit:read, backup:read, backup:write, backup:restore,
           firmware:read, system:read, system:reboot, settings:*]
operator: [dashboard:read, wan:read, wan:write, cellular:read,
           wifi:read, wifi:write, lan:read, dhcp:read, qos:read, qos:write,
           quota:read, quota:write, vpn:read, firewall:read, dns:read,
           sessions:read-own, sessions:revoke-own,
           tokens:read-own, tokens:write-own, system:read, settings:read]
viewer:   [dashboard:read, wan:read, cellular:read, wifi:read, lan:read,
           qos:read, quota:read, vpn:read, dns:read, system:read,
           sessions:read-own, sessions:revoke-own]
guest:    [dashboard:read]           # پاسخ API برای guest فیلترشده است؛ بخش ۱۱
service:  []                         # فقط scope توکن؛ بدون permission ذاتی
```

نکته: بسط `wan:*` هنگام بارگذاری سیاست به فهرست صریح تبدیل و در audit
ثبت شود تا بازبینی دقیق ممکن باشد. `[INFERENCE]`

## ۵. مدل داده

ذخیره‌سازی LAB: SQLite یا فایل JSON اتمیک روی overlay — انتخاب نهایی
`[UNKNOWN]` وابسته به فضای فلش/رم D5H و X28 و دوام نوشتن (بخش ۱۶).
مدل منطقی مستقل از ذخیره‌ساز:

```sql
users(
  id TEXT PRIMARY KEY,               -- ULID/UUID، نه نام کاربری
  username TEXT UNIQUE NOT NULL,     -- نرمال‌شده: lowercase، بدون فاصله
  display_name TEXT,                 -- می‌تواند فارسی باشد
  password_hash TEXT NOT NULL,       -- PHC string؛ بخش ۶
  role TEXT NOT NULL,
  status TEXT NOT NULL,              -- active|disabled|locked|must_change_password
  locale TEXT DEFAULT 'fa',          -- fa|en
  totp_secret_enc BLOB,              -- رمزنگاری‌شده؛ هرگز plaintext
  totp_last_step INTEGER,            -- ضد replay
  failed_logins INTEGER DEFAULT 0,
  locked_until INTEGER,              -- epoch ثانیه
  password_changed_at INTEGER,
  created_at INTEGER, updated_at INTEGER, last_login_at INTEGER
)

sessions(
  id_hash TEXT PRIMARY KEY,          -- SHA-256 شناسهٔ نشست؛ خود id ذخیره نمی‌شود
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  idle_expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL,
  auth_level INTEGER NOT NULL,       -- 1=رمز، 2=رمز+MFA/step-up تازه
  step_up_until INTEGER,             -- تا کی احراز تازه معتبر است
  ip TEXT, user_agent_hash TEXT,     -- برای نمایش به کاربر؛ نه مبنای مجوز
  csrf_hash TEXT NOT NULL,
  revoked_at INTEGER, revoke_reason TEXT
)

api_tokens(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,                -- «مانیتورینگ خانه»
  prefix TEXT NOT NULL,              -- بخش غیرمحرمانه برای نمایش/اسکن
  token_hash TEXT NOT NULL,          -- SHA-256 کل توکن
  scopes TEXT NOT NULL,              -- JSON آرایهٔ permission
  created_at INTEGER, expires_at INTEGER,
  last_used_at INTEGER, last_used_ip TEXT,
  revoked_at INTEGER
)

audit_log(
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL, actor_user_id TEXT, actor_token_id TEXT,
  action TEXT NOT NULL,              -- auth.login.ok و مانند آن
  target TEXT, result TEXT NOT NULL, -- ok|deny|error
  ip TEXT, detail_json TEXT          -- بدون secret، بدون رمز، بدون توکن کامل
)

recovery_codes(
  user_id TEXT, code_hash TEXT, used_at INTEGER
)
```

قواعد داده:

- `[MUST]` هیچ secretای plaintext ذخیره نشود: رمز (hash کند)، session id و
  API token و recovery code (hash سریع روی مقدار پرآنتروپی)، TOTP secret
  (رمزنگاری با کلید دستگاه). `[FACT]` (منابع ۵، ۱۲، ۱۳)
- `[MUST]` حذف کاربر = ابطال فوری همهٔ نشست‌ها و توکن‌های او + audit؛
  رکورد کاربر برای ارجاع audit به‌صورت tombstone بماند یا `actor` در audit
  snapshot نام داشته باشد. `[INFERENCE]`
- `[SHOULD]` همهٔ زمان‌ها epoch UTC ذخیره و فقط در UI به Asia/Tehran/محلی
  نمایش داده شوند؛ فارسی‌سازی تاریخ (جلالی) فقط لایهٔ نمایش است.

## ۶. رمز عبور

### ۶.۱ هش

- `[FACT]` انتخاب اول OWASP، Argon2id با حداقل `m=19MiB, t=2, p=1` است و
  ترکیب‌های معادل کم‌حافظه‌تر هم داده شده (مثلاً `m=7MiB, t=5, p=1`)؛
  scrypt جایگزین بعدی، bcrypt فقط legacy، PBKDF2 برای FIPS است (منبع ۵).
- `[UNKNOWN]` رم آزاد واقعی D5H/X28 هنگام login هم‌زمان با سرویس‌های شبکه
  معلوم نیست؛ 19MiB برای هر تلاش login روی مودم ممکن است سنگین یا
  بردار DoS حافظه باشد. پس:
  - `[MUST]` پیش از انتخاب پارامتر، بنچمارک روی هر دو دستگاه (یا نزدیک‌ترین
    سخت‌افزار موجود) ثبت شود: زمان verify، اوج رم، اثر بر throughput.
  - `[MUST]` تعداد verify هم‌زمان محدود شود (مثلاً ۲) و صف/رد با `429`.
  - `[LAB_ONLY]` مقدار موقت QEMU: Argon2id `m=19456,t=2,p=1`؛ روی دستگاه
    واقعی فقط پس از بنچمارک، و هرگز پایین‌تر از ردیف‌های معادل OWASP
    بدون تصمیم مستند و برچسب ریسک.
- `[MUST]` قالب PHC ذخیره شود تا پارامترها همراه hash سفر کنند و ارتقای
  پارامتر در login بعدی (rehash شفاف) ممکن باشد. `[FACT]` (منبع ۶)
- `[MUST]` مقایسهٔ hash و توکن با تابع constant-time.

### ۶.۲ سیاست رمز

- حداقل ۱۰ نویسه؛ `[SHOULD]` عبارت عبور فارسی/انگلیسی بلند تشویق شود.
  سقف معقول (مثلاً ۱۲۸ بایت) برای جلوگیری از DoS هش؛ برش بی‌صدا ممنوع.
- `[MUST]` رمز پیش‌فرض کارخانه‌ای مشترک وجود نداشته باشد؛ first-run
  بخش ۱۳. رمزهای بدیهی (`admin`, `123456`, نام دستگاه) در فهرست رد باشند.
- `[SHOULD]` انقضای دوره‌ای اجباری رمز نباشد (باعث رمز ضعیف‌تر می‌شود)؛
  تغییر اجباری فقط پس از نشت/بازیابی/ساخت توسط admin.
- `[MUST]` تغییر رمز: رمز فعلی + step-up؛ پس از آن همهٔ نشست‌های دیگر و
  توکن‌های کاربر (به‌جز نشست جاریِ چرخیده) باطل شوند. `[FACT]` (منبع ۹)
- پیام خطای login یکسان برای «کاربر نیست» و «رمز غلط است»
  (`ERR_INVALID_CREDENTIALS`) تا enumeration نشود؛ زمان پاسخ هم تا حد ممکن یکسان
  (verify ساختگی برای کاربر ناموجود). `[INFERENCE]`

## ۷. MFA و step-up

- `[SHOULD]` TOTP (RFC 6238) برای owner/admin فعال‌سازی‌پذیر؛ برای
  operator/viewer اختیاری. SMS ممنوع به‌عنوان عامل دوم. `[FACT]` (منابع ۱۳، ۱۴)
- ثبت TOTP: secret تصادفی ≥۱۶۰ بیت، نمایش QR + متن گروه‌بندی‌شده، فعال‌سازی
  فقط پس از ورود یک کد درست؛ secret رمزنگاری‌شده در rest. `[FACT]`
- تأیید: گام ۳۰ ثانیه، ۶ رقم، پنجرهٔ ±۱ گام برای drift ساعت؛ هر کد فقط
  یک بار پذیرفته شود (`totp_last_step`) تا replay نشود. `[FACT]`
- کدهای بازیابی: ۱۰ کد یک‌بارمصرف پرآنتروپی، نمایش فقط یک بار، ذخیرهٔ
  hash، تولید دوباره = ابطال دستهٔ قبلی، نیازمند step-up. `[FACT]`
- rate-limit جدا برای تلاش TOTP/recovery (کد ۶ رقمی فضای کوچکی دارد).

### ۷.۱ step-up (احراز تازه)

`[FACT]` الگوی step-up: نشست عادی برای مرور کافی است، اما عمل حساس
اثبات تازه می‌خواهد (منابع ۱۳ تا ۱۵).

عمل‌های نیازمند step-up (اعتبار پیش‌فرض LAB: ۵ دقیقه، تک‌عمل یا پنجرهٔ کوتاه):

```text
users:manage, users:write (ساخت/حذف/تغییر نقش)
تغییر رمز خود، فعال/غیرفعال‌کردن MFA، مشاهده/تولید recovery code
tokens:write-own (ساخت توکن)، tokens:revoke-all
vpn:secrets, firewall:write (خاموش‌کردن/بازکردن WAN), dns:write (DoH/سرور سفارشی)
backup:restore, firmware:write, system:factory-reset, system:reboot
فعال‌سازی SSH یا دسترسی WAN به dashboard
```

- اگر MFA فعال است step-up با TOTP/recovery؛ وگرنه با رمز فعلی.
- پاسخ API هنگام نیاز: `403` با `ERR_STEP_UP_REQUIRED` و UI مودال فارسی
  «برای ادامه، دوباره احراز هویت کنید» — بدون از دست رفتن فرم پرشده. `[INFERENCE]`
- توکن API هرگز step-up نمی‌گیرد؛ scope‌اش از اول محدود است و عمل‌های
  بالا اصلاً در scope توکن قابل اعطا نیستند (بخش ۱۰).

## ۸. نشست مرورگر (Browser Session)

### ۸.۱ انتخاب معماری

`[INFERENCE]` برای dashboard روی خود دستگاه، نشست سمت سرور با کوکی
opaque انتخاب اصلی است، نه JWT بی‌حالت:

- ابطال فوری (logout، تنزل نقش، تغییر رمز) بدون فهرست سیاه پیچیده.
- permission در هر درخواست از سیاست جاری خوانده می‌شود، نه از claim کهنهٔ توکن.
- تعداد کاربر کم است؛ هزینهٔ lookup نشست ناچیز است.

JWT فقط اگر بعداً کلاینت موبایل/راه‌دور لازم شد، با access کوتاه‌عمر +
refresh چرخان (بخش ۹) اضافه می‌شود؛ در LAB پیاده‌سازی‌اش اختیاری است.

### ۸.۲ شناسه و کوکی

- `[FACT]` شناسهٔ نشست: دست‌کم ۱۲۸ بیت از CSPRNG، opaque، بدون دادهٔ شخصی
  در خودش؛ صدور تازه پس از هر login و تغییر سطح دسترسی (ضد fixation)
  (منابع ۷، ۸).
- `[MUST]` در DB فقط `SHA-256(session_id)` ذخیره شود؛ نشت DB نباید نشست
  زنده تحویل دهد. `[INFERENCE]` هم‌خانواده با قاعدهٔ hash توکن (منبع ۱۲).
- کوکی مرجع (روی HTTPS):

```http
Set-Cookie: __Host-homenet_session=<opaque>; Secure; HttpOnly; SameSite=Strict; Path=/
```

- `[FACT]` `__Host-` مرورگر را وادار به Secure، بدون Domain و Path=/ می‌کند؛
  HttpOnly جلوی خواندن با JS را می‌گیرد و SameSite لایهٔ دوم ضد CSRF است،
  نه جایگزین توکن CSRF (منابع ۷، ۸، ۱۶).
- `[UNKNOWN]` دسترسی HTTP محلی بدون گواهی معتبر روی LAN در LAB رایج است؛
  `Secure` روی HTTP ساده کوکی را می‌شکند. سیاست:
  - حالت عادی: فقط HTTPS (گواهی self-signed دستگاه یا دامنهٔ محلی) + `Secure`.
  - `[LAB_ONLY]` پرچم صریح `allow_insecure_http` فقط در build آزمایشگاهی،
    با بنر هشدار دائمی در UI و audit؛ در build محصول وجود نداشته باشد.
  - هرگز بی‌صدا به HTTP سقوط نکن (no silent downgrade).
- شناسهٔ نشست هرگز در URL نیاید (log/history/Referer نشت می‌دهد). `[FACT]`
- `Max-Age` کوکی از absolute timeout بیشتر نباشد؛ ترجیحاً session cookie
  بدون Max-Age و انقضای واقعی سمت سرور. `[INFERENCE]`

### ۸.۳ timeoutها

`[FACT]` هر نشست دو ساعت سمت سرور دارد: idle و absolute؛ OWASP برای
کاربرد کم‌ریسک idle حدود ۱۵ تا ۳۰ دقیقه و absolute حدود ۴ تا ۸ ساعت
پیشنهاد می‌کند و NIST سقف‌های AAL2 را بزرگ‌تر می‌گیرد (منابع ۷، ۸).
روتر خانگی حساس‌تر از «کم‌ریسک» است، پس پیش‌فرض LAB:

| پارامتر | owner/admin | operator | viewer |
|---|---|---|---|
| idle timeout | ۱۵ دقیقه | ۲۰ دقیقه | ۳۰ دقیقه |
| absolute timeout | ۸ ساعت | ۸ ساعت | ۱۲ ساعت |
| هشدار پیش از انقضا در UI | ۲ دقیقه | ۲ دقیقه | ۲ دقیقه |
| «مرا به خاطر بسپار» | ممنوع | ممنوع | تا ۷ روز، فقط read* |

\* فقط اگر دستگاه شخصی و HTTPS باشد؛ نشست remember سطح `auth_level=1`
می‌ماند و برای هر write نیازمند login تازه است. `[LAB_ONLY]`

- تمدید idle فقط با درخواست واقعی کاربر، نه polling پس‌زمینهٔ داشبورد؛
  وگرنه idle هیچ‌وقت نمی‌رسد. polling وضعیت نباید `last_seen_at` را جلو ببرد،
  یا باید سقف تمدید جدا داشته باشد. `[INFERENCE]` — نکتهٔ مهم پیاده‌سازی.
- انقضا سمت سرور اجباری است؛ شمارش معکوس UI فقط نمایشی است. `[FACT]`

### ۸.۴ چرخهٔ حیات نشست

```text
login موفق ──► صدور id تازه + CSRF تازه ──► active
active ──(idle/absolute)──► expired (حذف/ابطال سمت سرور)
active ──(logout)──► revoked (فوری، سمت سرور؛ پاک‌کردن کوکی کافی نیست)
active ──(تغییر رمز/نقش/MFA)──► چرخش id همین نشست + ابطال بقیه
active ──(کاربر disabled/حذف)──► revoked همهٔ نشست‌ها
active ──(step-up)──► همان نشست، auth_level=2 تا step_up_until
```

- `[MUST]` logout یک POST با CSRF است، نه GET.
- `[MUST]` صفحهٔ «نشست‌های فعال من»: زمان ساخت، آخرین فعالیت، IP،
  مرورگر (خلاصه)، دکمهٔ «خروج از این نشست» و «خروج از همه». owner علاوه
  بر آن `sessions:read-all/revoke-all` دارد.
- سقف نشست هم‌زمان هر کاربر: پیش‌فرض ۵؛ نشست ششم قدیمی‌ترین را باطل و
  audit کند (نه اینکه login را بی‌توضیح رد کند). `[INFERENCE]`
- بستن IP به نشست به‌صورت سخت ممنوع (IP خانه/موبایل عوض می‌شود)؛ تغییر
  IP ناگهانی فقط سیگنال audit/step-up برای عمل حساس است. `[INFERENCE]`

### ۸.۵ CSRF

- `[FACT]` برای نرم‌افزار stateful الگوی synchronizer token توصیه می‌شود:
  توکن تصادفی سمت سرور، یکتا برای هر نشست، ارسال در هدر سفارشی
  `X-CSRF-Token`، مقایسهٔ constant-time، چرخش هنگام login/تغییر سطح؛
  توکن در URL یا log نیاید (منابع ۱۶، ۱۷).
- `[MUST]` همهٔ POST/PUT/PATCH/DELETE با کوکی نیازمند CSRF باشند؛
  GET/HEAD هرگز state عوض نکنند.
- `[SHOULD]` دفاع لایه‌ای: `SameSite=Strict` + چک `Origin`/`Referer`
  برای endpointهای تغییردهنده + Fetch Metadata (`Sec-Fetch-Site`) اگر بود.
- درخواست با `Authorization: Bearer` (توکن API) ambient نیست و CSRF
  نمی‌خواهد؛ ولی اگر هر دو کوکی و Bearer آمدند، قاعده صریح و تست‌شده باشد:
  اولویت با Bearer و نادیده‌گرفتن کوکی، یا رد درخواست مبهم. `[INFERENCE]`

## ۹. Refresh Token (فقط اگر کلاینت غیرمرورگری آمد)

این بخش `[LAB_ONLY]` و مشروط است؛ اگر فقط dashboard مرورگری داریم،
پیاده نشود تا سطح حمله بی‌جهت بزرگ نشود.

- `[FACT]` طبق RFC 9700 توکن refresh برای کلاینت عمومی باید یا
  sender-constrained باشد یا بچرخد: هر refresh یک توکن تازه می‌دهد و قبلی
  را باطل می‌کند؛ ارائهٔ دوبارهٔ توکن باطل‌شده نشانهٔ لو رفتن است و کل
  خانوادهٔ توکن (family) باطل می‌شود (منابع ۱۸ تا ۲۰).
- مدل: `family_id`، `parent_hash`، وضعیت `active|rotated|revoked`،
  فقط hash ذخیره شود، دقیقاً یک توکن active در هر خانواده، چرخش اتمیک
  در یک تراکنش تا race دو refresh هم‌زمان reuse detection را خاموش نکند.
  `[FACT]` (منبع ۱۸)
- پنجرهٔ ارفاق کوتاه (مثلاً ۱۰ ثانیه) برای پاسخ گم‌شده/دو تب هم‌زمان:
  ارائهٔ دوباره در پنجره همان جانشین را برگرداند، بیرون پنجره = ابطال
  خانواده + audit + اجبار login. مقدار دقیق با تست race تعیین شود. `[FACT]`
- access token: حداکثر ۱۰ دقیقه، scope محدود، بدون permission حساس بخش ۷.۱.
- خطای refresh همیشه عمومی (`invalid_grant`)؛ علت دقیق فقط در audit.
- تغییر رمز/logout/حذف کاربر = ابطال همهٔ خانواده‌های او.

### ۹.۶ ساعت دستگاه و انقضا

- `[UNKNOWN]` D5H/X28 ممکن است RTC باتری‌دار نداشته باشند و پس از قطع برق
  ساعت از epoch یا زمان build شروع شود تا NTP برسد. اثر: انقضای نشست،
  TOTP، قفل حساب، اعتبار گواهی.
- `[MUST]` سیاست صریح: تا وقتی ساعت «قابل اعتماد» نشده (NTP sync یا تنظیم
  دستی owner)، نشست‌های موجود با monotonic clock برای idle سنجیده شوند،
  TOTP با هشدار «ساعت دستگاه تنظیم نیست» رد/محدود شود، و هیچ قفلی
  به‌خاطر پرش ساعت به گذشته دائمی نشود. `[INFERENCE]`
- `[MUST]` پرش بزرگ ساعت (جلو/عقب) audit شود و نشست‌ها را یک‌باره
  منقضی/ابدی نکند؛ تست T-CLK-* بخش ۱۹.
- زمان ساخت نشست هم wall-clock و هم monotonic نگه داشته شود. `[INFERENCE]`

## ۱۰. توکن‌های API و حساب سرویس

- قالب: `hnet_pat_<prefix>_<secret>` — پیشوند برای شناسایی نوع، اسکن نشت
  در log/git و نمایش امن؛ secret دست‌کم ۳۲ بایت CSPRNG. `[FACT]` (منابع ۲۱، ۲۲)
- نمایش فقط یک بار هنگام ساخت؛ بعد از آن فقط پیشوند + نام + آخرین استفاده.
- ذخیره: `SHA-256(token)`؛ چون آنتروپی کامل است KDF کند لازم نیست و
  برای هر درخواست گران تمام می‌شود. `[FACT]` (منابع ۲۱، ۲۲)
- scope = زیرمجموعهٔ permissionهای خود کاربر در لحظهٔ ساخت و در هر
  استفاده اشتراک با permission فعلی کاربر؛ تنزل نقش توکن را خودکار
  کوچک کند. `[INFERENCE]`
- scope ممنوع برای توکن: `users:*`، `tokens:*`، `vpn:secrets`،
  `firmware:write`، `system:factory-reset`، `backup:restore`.
- انقضای پیش‌فرض ۹۰ روز، سقف ۳۶۵ روز؛ توکن بدون انقضا فقط برای
  `service` و با تصمیم owner + هشدار UI. `[INFERENCE]` هم‌جهت با منبع ۲۳.
- ابطال فوری و یک‌کلیکه؛ چرخش با هم‌پوشانی: ساخت تازه، مهاجرت، ابطال قدیمی.
- rate-limit و audit جدا به ازای هر توکن؛ `last_used_at/ip` ثبت شود؛
  توکن ۹۰ روز استفاده‌نشده نامزد ابطال و در UI علامت‌دار شود. `[FACT]` (منبع ۲۱)
- ارسال فقط در هدر `Authorization: Bearer` روی HTTPS؛ هرگز query string.
- حساب `service`: بدون رمز تعاملی، مالک مشخص (owner سازنده)، نام هدف‌دار
  («مانیتورینگ»، «بکاپ خودکار»)، و با حذف مالک/غیرفعال‌شدن سرویس توکن‌ها باطل.

## ۱۱. حریم خصوصی و فیلتر پاسخ بر اساس نقش

- viewer نباید secretها را ببیند: رمز Wi-Fi، کلید VPN، توکن‌ها،
  رمز PPPoE/سیم‌کارت — حتی اگر endpoint خواندن دارد؛ فیلدها حذف شوند،
  نه فقط در UI پنهان. `[INFERENCE]`
- guest: بدون فهرست کلاینت‌های LAN، بدون MAC/IP دیگران، بدون SSIDهای
  مخفی؛ فقط وضعیت کلی اینترنت (آنلاین/آفلاین، سرعت تقریبی).
- operator: IP/MAC برای عیب‌یابی لازم است ولی تاریخچهٔ مرور/DNS کاربران
  شبکه جزو permission او نیست؛ `dns:read` یعنی تنظیمات DNS، نه لاگ پرس‌وجوها.
  اگر لاگ DNS روزی آمد، permission جدا (`dns:query-log`) و پیش‌فرض خاموش.
- audit log خودش دادهٔ حساس است: IP و زمان فعالیت افراد را دارد؛
  `audit:read` فقط owner/admin و export نیازمند step-up.

## ۱۲. مرز با سیستم‌عامل، SSH و rpcd/ubus

- `[FACT]` در OpenWrt، rpcd مدیریت نشست و UCI روی ubus را بر عهده دارد و
  ACLها در `/usr/share/rpcd/acl.d/` با دو scope خواندن/نوشتن روی اشیای
  ubus و فایل‌های UCI تعریف می‌شوند؛ حساب‌ها در `/etc/config/rpcd` به
  ACL گره می‌خورند و `list write '*'` یعنی دسترسی نوشتن به همهٔ ACLها
  (منابع ۱۰، ۱۱).
- `[UNKNOWN]` اینکه روی ایمیج واقعی D5H/X28 اصلاً OpenWrt/rpcd/LuCI هست
  یا stack اختصاصی سازنده، در این سند معلوم نیست و نباید فرض شود.
- اگر stack مبتنی بر OpenWrt شد:
  - `[MUST]` برای هر نقش HomeNet یک ACL جدا تولید شود؛ `'*'` فقط owner و
    آن هم ترجیحاً فهرست صریح.
  - `[MUST]` نگاشت permission → (ubus object/method، uci config) جدول
    داده‌محور و تست‌شده باشد؛ متد جدید ubus بدون نگاشت = deny.
  - `[MUST]` دو لایهٔ ACL اشتباه گرفته نشود: `/usr/share/acl.d/` برای
    ubus محلی و `/usr/share/rpcd/acl.d/` برای HTTP/rpcd. `[FACT]` (منبع ۱۱)
  - نشست rpcd (timeout پیش‌فرض حدود ۳۰۰ ثانیه در نمونه‌ها) با نشست
    HomeNet یکی نیست؛ یا HomeNet نشست خودش را نگه می‌دارد و rpcd را
    داخلی صدا می‌زند، یا عمرها هماهنگ و ابطال‌ها زنجیره‌ای می‌شوند.
    تصمیم و تست لازم است؛ رهاکردن هر دو به حال خود ممنوع. `[INFERENCE]`
- حساب dashboard ≠ حساب Unix: ساخت viewer نباید `/etc/passwd` را تغییر دهد.
- SSH پیش‌فرض خاموش؛ فعال‌سازی فقط owner + step-up + کلید عمومی (نه رمز)،
  فقط LAN، با audit و مهلت خودکار خاموش‌شدن (مثلاً ۲۴ ساعت) در LAB.
- دسترسی dashboard از WAN پیش‌فرض خاموش؛ فعال‌سازی owner + MFA اجباری +
  هشدار؛ ترجیح با VPN به‌جای بازکردن پورت مدیریت. `[INFERENCE]`

## ۱۳. راه‌اندازی اول، بازیابی و بازنشانی

### ۱۳.۱ First-run

1. دستگاه تازه/پس از factory reset: فقط از LAN و فقط صفحهٔ setup.
2. ساخت owner با نام کاربری و رمز قوی؛ بدون رمز پیش‌فرض مشترک.
3. پیشنهاد فعال‌سازی TOTP و دانلود recovery codeها همان‌جا.
4. انتخاب زبان (فارسی پیش‌فرض؟ تصمیم محصول) و منطقهٔ زمانی.
5. تا پایان setup، سرویس‌های دیگر (WAN admin، SSH، توکن) خاموش بمانند.
6. `[UNKNOWN]` آیا روی D5H/X28 برچسب/QR یکتای هر دستگاه یا دکمهٔ فیزیکی
   قابل اتکا برای اثبات مالکیت هست؟ اگر هست، setup به آن گره بخورد؛
   اگر نیست، پنجرهٔ setup محدود زمانی و فقط LAN باشد. `[INFERENCE]`

### ۱۳.۲ بازیابی رمز

- مسیر ایمیل/SMS در دستگاه آفلاین قابل اتکا نیست؛ بازیابی اصلی:
  recovery code یا reset فیزیکی.
- `[MUST]` هیچ backdoor شبکه‌ای، رمز مهندسی یا حساب پنهان وجود نداشته باشد.
- reset فیزیکی (دکمه) اگر روی سخت‌افزار تأیید شد: نگه‌داشتن طولانی =
  factory reset کامل (کاربران، نشست‌ها، توکن‌ها، کلیدها) با audit پس از
  بالا آمدن، نه فقط «رمز admin را 1234 کن». `[INFERENCE]`
- admin می‌تواند رمز operator/viewer را با step-up بازنشانی کند و کاربر
  در login بعدی مجبور به تغییر شود (`must_change_password`)؛ رمز موقت
  یک‌بارمصرف و کوتاه‌عمر باشد و در audit «چه کسی» ثبت شود، نه خود رمز.
- owner دوم به‌عنوان بیمهٔ lockout در UI پیشنهاد شود.

### ۱۳.۳ Factory reset و پشتیبان

- factory reset: ابطال همهٔ نشست/توکن، حذف کاربران و secretها، چرخش
  کلید دستگاه و گواهی TLS؛ نیازمند owner + step-up + تایپ تأیید.
- فایل backup شامل hash رمزها و secretهاست؛ رمزنگاری با رمز جدا، و
  restore روی دستگاه دیگر کاربران را منتقل می‌کند ولی نشست/توکن را نه
  (همه باطل و login تازه). `[INFERENCE]`

## ۱۴. قفل حساب، rate-limit و ضد سوءاستفاده

| کنترل | پیش‌فرض LAB |
|---|---|
| تلاش login ناموفق | ۵ تلاش / ۱۵ دقیقه به ازای (کاربر+IP) → تأخیر تدریجی |
| قفل موقت | پس از ۱۰ شکست: قفل ۱۵ دقیقه؛ تکرار: دوبرابر تا سقف ۴ ساعت |
| سقف verify هم‌زمان Argon2 | ۲؛ بقیه `429` با `Retry-After` |
| تلاش TOTP/recovery | ۵ / ۱۵ دقیقه، جدا از رمز |
| ساخت توکن/کاربر | rate-limit + step-up |
| پاسخ خطا | یکسان و بدون enumeration؛ جزئیات فقط audit |

- قفل دائمی ممنوع (DoS علیه مالک)؛ قفل موقت + audit + اعلان در dashboard.
- شمارنده‌ها روی reboot نپرند مگر با سیاست صریح؛ وگرنه مهاجم با ری‌استارت
  دستگاه شمارنده را صفر می‌کند — ولی نوشتن مداوم روی فلش هم فرسایش دارد.
  `[UNKNOWN]` نوع/دوام حافظهٔ D5H/X28؛ راه‌حل میانی: ذخیرهٔ شمارنده با
  تأخیر و در نقاط عطف. `[INFERENCE]`
- CAPTCHA روی دستگاه محلی معنا ندارد؛ به‌جای آن تأخیر و قفل.

## ۱۵. Audit Log

رویدادهای الزامی (نام ثابت انگلیسی، نمایش فارسی در UI):

```text
auth.login.ok / auth.login.fail / auth.logout / auth.lockout
auth.step_up.ok / auth.step_up.fail / auth.mfa.enroll / auth.mfa.disable
auth.password.change / auth.password.reset_by_admin / auth.recovery.used
users.create / users.update / users.role_change / users.disable / users.delete
sessions.revoke / sessions.revoke_all / sessions.expired
tokens.create / tokens.revoke / tokens.use_denied
authz.deny            (هر رد مجوز، با permission خواسته‌شده)
system.factory_reset / system.backup.restore / system.ssh.enable
auth.refresh.reuse_detected   (اگر بخش ۹ فعال شد)
clock.jump
```

- `[MUST]` در audit هرگز رمز، توکن کامل، session id، TOTP secret یا
  recovery code نیاید؛ فقط پیشوند/شناسهٔ رکورد.
- نگهداری: چرخش بر اساس حجم (مثلاً ۵۰۰۰ رویداد یا ۲MB، هرکدام زودتر)
  تا فلش پر نشود؛ export با `audit:export` + step-up. `[LAB_ONLY]`
- audit قابل ویرایش از UI نیست؛ حذف دستی ندارد؛ factory reset آن را پاک می‌کند.

## ۱۶. محدودیت‌های سخت‌افزاری D5H/X28 (پرسش‌های باز)

همهٔ این‌ها `[UNKNOWN]` و پیش‌شرط خروج از LAB هستند:

1. رم/فلش آزاد واقعی و فضای overlay برای DB کاربران و audit.
2. وجود CSPRNG سالم در early boot (entropy) برای صدور session/token؛
   تولید secret پیش از آماده‌شدن entropy ممنوع.
3. شتاب رمزنگاری/TLS و هزینهٔ HTTPS روی CPU دستگاه برای dashboard.
4. RTC و رفتار ساعت پس از قطع برق؛ منبع NTP در شبکهٔ ایران/آفلاین.
5. دکمهٔ فیزیکی reset و امکان تشخیص نگه‌داشتن طولانی از فشردن کوتاه.
6. stack واقعی: OpenWrt/rpcd/LuCI یا اختصاصی؛ نسخهٔ kernel و libc.
7. دوام نوشتن فلش برای audit/شمارندهٔ قفل و خطر قطع برق وسط نوشتن DB
   (نیاز به نوشتن اتمیک/journal).
8. آیا دو دستگاه (D5H و X28) می‌توانند یک سیاست یکسان داشته باشند یا
   پارامتر هش/timeout باید per-device پروفایل شود؟ `[INFERENCE]` پروفایل
   per-device در فایل سیاست، با مقادیر پیش‌فرض مشترک.

## ۱۷. API سطح بالا (قرارداد)

```text
POST   /api/v1/auth/login            {username,password,totp?} -> کوکی + {user,csrf}
POST   /api/v1/auth/logout           (CSRF)
POST   /api/v1/auth/step-up          {password|totp|recovery_code}
GET    /api/v1/auth/me               -> کاربر، نقش، permissionهای بسط‌یافته، انقضای نشست
GET    /api/v1/auth/sessions         sessions:read-own
DELETE /api/v1/auth/sessions/{id}    sessions:revoke-own (یا revoke-all برای owner)
POST   /api/v1/auth/password         تغییر رمز خود + step-up
POST   /api/v1/auth/mfa/enroll|confirm|disable
GET    /api/v1/users                 users:read
POST   /api/v1/users                 users:write + step-up
PATCH  /api/v1/users/{id}            users:write/manage + step-up برای نقش
DELETE /api/v1/users/{id}            users:manage + step-up
GET    /api/v1/tokens                tokens:read-own
POST   /api/v1/tokens                tokens:write-own + step-up (نمایش یک‌باره)
DELETE /api/v1/tokens/{id}           مالک یا tokens:revoke-all
GET    /api/v1/audit                 audit:read (صفحه‌بندی، فیلتر)
```

کدهای خطای ثابت (پیام فارسی/انگلیسی در UI از روی کد):

```text
ERR_INVALID_CREDENTIALS  ERR_ACCOUNT_LOCKED     ERR_ACCOUNT_DISABLED
ERR_MFA_REQUIRED         ERR_MFA_INVALID        ERR_STEP_UP_REQUIRED
ERR_FORBIDDEN            ERR_SESSION_EXPIRED    ERR_CSRF
ERR_LAST_OWNER           ERR_USERNAME_TAKEN     ERR_WEAK_PASSWORD
ERR_TOKEN_SCOPE          ERR_RATE_LIMITED       ERR_CLOCK_UNTRUSTED
```

- `[MUST]` پاسخ `403` برای «مجوز نداری» و `401` برای «نشست نداری/منقضی»؛
  قاطی‌کردنشان UI را به login loop می‌اندازد.
- `[MUST]` `auth/me` permissionها را برگرداند تا UI دکمه‌ها را درست
  نشان/پنهان کند؛ ولی سرور در هر درخواست دوباره چک کند.

## ۱۸. تسک‌های کدنویس (Coder Tasks)

هر تسک: خروجی مشخص + معیار پذیرش. ترتیب تقریبی وابستگی است.
هیچ تسکی نباید به GitHub یا سخت‌افزار واقعی وابسته باشد مگر صریح گفته شود؛
همه در LAB/QEMU و با تست خودکار قابل تحویل‌اند.

### فاز A — هستهٔ مجوز

- **RBAC-01 سیاست داده‌محور:** فایل سیاست نقش→permission (بخش ۴.۳) با
  بسط wildcard، رد permission ناشناخته، fail-closed هنگام خطای بارگذاری.
  پذیرش: تست واحد بسط و خطا؛ سیاست خراب = هیچ‌کس وارد نمی‌شود، سرویس بالا می‌آید.
- **RBAC-02 میان‌افزار مجوز:** هر route یک permission اعلام کند؛
  deny-by-default؛ `authz.deny` در audit. پذیرش: route بدون permission در CI قرمز.
- **RBAC-03 object-level check:** مالکیت توکن/نشست/رکورد کاربر.
  پذیرش: تست افقی A روی رکورد B در همهٔ endpointهای دارای `{id}`.
- **RBAC-04 فیلتر پاسخ بر اساس نقش:** حذف secret از پاسخ viewer/guest
  (بخش ۱۱). پذیرش: snapshot تست پاسخ هر نقش؛ جست‌وجوی secret در بدنه صفر.

### فاز B — کاربران و رمز

- **USR-01 مدل داده و مهاجرت:** جداول بخش ۵ + نوشتن اتمیک + بازیابی از
  قطع برق وسط نوشتن (شبیه‌سازی). پذیرش: تست kill وسط تراکنش.
- **USR-02 هش رمز:** Argon2id با پارامتر قابل تنظیم، PHC، rehash شفاف،
  سقف verify هم‌زمان و `429`. پذیرش: بنچمارک ثبت‌شده + تست ارتقای پارامتر.
- **USR-03 CRUD کاربر:** ساخت/ویرایش/غیرفعال/حذف با قواعد آخرین owner،
  سقف admin (بخش ۳.۲)، نام کاربری یکتا و نرمال‌سازی فارسی/انگلیسی.
- **USR-04 قفل و rate-limit:** جدول بخش ۱۴ + پیام یکسان ضد enumeration
  + verify ساختگی. پذیرش: تست زمان‌بندی تقریبی و شمارنده.
- **USR-05 تغییر/بازنشانی رمز:** step-up، ابطال نشست‌های دیگر،
  `must_change_password`. پذیرش: ماتریس تست بخش ۱۹.

### فاز C — نشست و CSRF

- **SES-01 صدور/ابطال نشست:** CSPRNG ≥۱۲۸ بیت، ذخیرهٔ hash، چرخش پس از
  login و تغییر سطح، کوکی `__Host-` روی HTTPS. پذیرش: هدر Set-Cookie در تست.
- **SES-02 timeout دوگانه:** idle/absolute سمت سرور، polling بدون تمدید
  idle، هشدار UI. پذیرش: تست با ساعت جعلی (fake clock).
- **SES-03 فهرست و ابطال نشست‌ها:** خود/همه، سقف ۵ نشست، نمایش IP/زمان فارسی.
- **SES-04 CSRF:** synchronizer token، هدر `X-CSRF-Token`، چک Origin،
  چرخش توکن. پذیرش: POST بدون/با توکن غلط = `ERR_CSRF` و بدون تغییر state.
- **SES-05 ساعت نامطمئن:** monotonic برای idle، `ERR_CLOCK_UNTRUSTED`
  برای TOTP، audit پرش ساعت (بخش ۹.۶). پذیرش: تست T-CLK-*.

### فاز D — MFA و step-up

- **MFA-01 TOTP:** ثبت با تأیید کد، پنجرهٔ ±۱، ضد replay، secret رمزنگاری‌شده.
  پذیرش: بردار تست RFC 6238 + replay رد شود.
- **MFA-02 recovery code:** ۱۰ کد، hash، یک‌بارمصرف، تولید دوباره با step-up.
- **MFA-03 step-up:** فهرست عمل‌های بخش ۷.۱، اعتبار ۵ دقیقه،
  `ERR_STEP_UP_REQUIRED` و مودال فارسی بدون از دست رفتن فرم.

### فاز E — توکن و سرویس

- **TOK-01 ساخت/ابطال توکن:** قالب پیشونددار، نمایش یک‌باره، hash،
  scope زیرمجموعه و اشتراک با permission جاری، scopeهای ممنوع.
- **TOK-02 مصرف توکن:** Bearer روی HTTPS، rate-limit و audit به ازای توکن،
  `last_used`، انقضا و هشدار توکن بلااستفاده.
- **TOK-03 حساب service:** بدون login تعاملی، مالک و هدف مشخص.

### فاز F — یکپارچه‌سازی و UI

- **INT-01 نگاشت rpcd/ubus (مشروط):** فقط اگر stack OpenWrt تأیید شد؛
  تولید ACL هر نقش از سیاست واحد + تست deny متد نگاشت‌نشده. `[UNKNOWN]`
- **INT-02 first-run و بازیابی:** setup فقط LAN، ساخت owner، پیشنهاد MFA،
  بدون رمز پیش‌فرض؛ مسیر recovery و factory reset بخش ۱۳.
- **UI-01 صفحات فارسی/RTL:** login، قفل، انقضا، نشست‌های فعال، کاربران،
  توکن‌ها، MFA، audit؛ همهٔ پیام‌ها از کد خطا و دو زبانه.
- **UI-02 پنهان‌سازی بر اساس `auth/me`:** بدون اتکا به UI برای امنیت؛
  تست مستقیم API برای هر دکمهٔ پنهان.
- **AUD-01 audit log:** رویدادهای بخش ۱۵، چرخش حجمی، export با step-up،
  اسکن نبود secret در لاگ.

### فاز G — سخت‌افزار (خارج از LAB نرم‌افزاری)

- **HW-01 بنچمارک D5H و X28:** رم/زمان Argon2، هزینهٔ TLS، entropy بوت،
  RTC/ساعت، فلش و دوام نوشتن، دکمهٔ reset. خروجی: جدول اندازه‌گیری که
  `[UNKNOWN]`های بخش ۱۶ را یکی‌یکی می‌بندد. تا آن روز ادعای محصول ممنوع.

## ۱۹. ماتریس تست

### ۱۹.۱ مجوز (SEC)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-SEC-01 | route بدون permission اعلام‌شده | CI قرمز |
| T-SEC-02 | viewer هر write را مستقیم با API بزند | `403 ERR_FORBIDDEN` + audit deny |
| T-SEC-03 | operator به `users:manage` و `firewall:write` | `403` |
| T-SEC-04 | admin ساخت owner یا حذف owner | `403` |
| T-SEC-05 | حذف/تنزل آخرین owner | `ERR_LAST_OWNER` |
| T-SEC-06 | کاربر A توکن/نشست B را حذف کند | `403` یا `404` یکدست، بدون نشت وجود |
| T-SEC-07 | permission ناشناخته در سیاست | بارگذاری رد، fail-closed |
| T-SEC-08 | پاسخ viewer/guest شامل رمز Wi-Fi/کلید VPN | نباید باشد |
| T-SEC-09 | تنزل نقش کاربرِ لاگین‌کرده | درخواست بعدی با permission جدید سنجیده شود |
| T-SEC-10 | غیرفعال/حذف کاربر لاگین‌کرده | نشست و توکن فوراً باطل |

### ۱۹.۲ احراز و رمز (AUTH)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-AUTH-01 | رمز غلط و کاربر ناموجود | پیام و کد یکسان |
| T-AUTH-02 | ۱۰ شکست پیاپی | قفل موقت + `ERR_ACCOUNT_LOCKED` + audit |
| T-AUTH-03 | login هم‌زمان بیش از سقف verify | `429`، بدون سقوط سرویس |
| T-AUTH-04 | رمز ضعیف/پیش‌فرض/نام دستگاه | `ERR_WEAK_PASSWORD` |
| T-AUTH-05 | تغییر رمز | نشست‌های دیگر باطل، نشست جاری چرخیده |
| T-AUTH-06 | بازنشانی توسط admin | `must_change_password` در login بعدی |
| T-AUTH-07 | ارتقای پارامتر Argon2 | rehash شفاف پس از login موفق |
| T-AUTH-08 | کاربر disabled با رمز درست | رد، بدون افشای علت به مهاجم |

### ۱۹.۳ نشست و CSRF (SES)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-SES-01 | هدر کوکی پس از login | `__Host-` + Secure + HttpOnly + SameSite + Path=/ |
| T-SES-02 | session id پیش از login پس از login | عوض شده باشد (ضد fixation) |
| T-SES-03 | بی‌فعالیتی بیش از idle | `401 ERR_SESSION_EXPIRED` سمت سرور |
| T-SES-04 | فعالیت مداوم تا absolute | انقضا سر وقت، با وجود فعالیت |
| T-SES-05 | polling داشبورد به‌تنهایی | idle را تمدید نکند |
| T-SES-06 | logout و استفادهٔ دوباره از کوکی | رد سمت سرور |
| T-SES-07 | نشست ششم | قدیمی‌ترین باطل + audit |
| T-SES-08 | POST بدون CSRF / با CSRF نشست دیگر | `ERR_CSRF`، state عوض نشود |
| T-SES-09 | GET تغییردهندهٔ state | وجود نداشته باشد؛ تست routeها |
| T-SES-10 | کوکی + Bearer هم‌زمان | رفتار صریح بخش ۸.۵، بدون ابهام |
| T-SES-11 | نشت DB نشست‌ها | فقط hash؛ نشست زنده از DB قابل ساخت نباشد |

### ۱۹.۴ MFA و step-up (MFA)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-MFA-01 | بردار تست RFC 6238 | کد درست تولید/تأیید شود |
| T-MFA-02 | استفادهٔ دوباره از همان کد TOTP | رد (replay) |
| T-MFA-03 | کد گام ±۲ | رد؛ ±۱ پذیرفته |
| T-MFA-04 | recovery code مصرف‌شده دوباره | رد |
| T-MFA-05 | تولید دوبارهٔ recovery | دستهٔ قبلی باطل |
| T-MFA-06 | عمل حساس بدون step-up تازه | `ERR_STEP_UP_REQUIRED` |
| T-MFA-07 | step-up منقضی (بیش از ۵ دقیقه) | درخواست دوبارهٔ احراز |
| T-MFA-08 | خاموش‌کردن MFA بدون step-up | رد + audit |

### ۱۹.۵ توکن API (TOK)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-TOK-01 | ساخت توکن | نمایش یک‌باره؛ بعد فقط پیشوند |
| T-TOK-02 | scope فراتر از permission سازنده | `ERR_TOKEN_SCOPE` |
| T-TOK-03 | scope ممنوع (`users:*` و مانند آن) | رد |
| T-TOK-04 | توکن منقضی/باطل‌شده | `401` فوری در درخواست بعدی |
| T-TOK-05 | تنزل نقش مالک توکن | scope مؤثر کوچک شود |
| T-TOK-06 | توکن در query string | رد/نادیده + audit |
| T-TOK-07 | نشت DB توکن‌ها | فقط hash و پیشوند |

### ۱۹.۶ ساعت، بازیابی، audit (CLK/REC/AUD)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-CLK-01 | بوت بدون NTP و ساعت عقب | login رمز کار کند، TOTP با `ERR_CLOCK_UNTRUSTED` |
| T-CLK-02 | پرش ساعت به جلو وسط نشست | نشست‌ها یک‌باره نمیرند؛ audit `clock.jump` |
| T-CLK-03 | پرش ساعت به عقب | قفل حساب دائمی نشود |
| T-REC-01 | first-run از WAN | رد؛ فقط LAN |
| T-REC-02 | factory reset | کاربران/نشست/توکن/کلیدها پاک، setup از نو |
| T-REC-03 | restore backup روی دستگاه دیگر | کاربر منتقل، نشست/توکن منتقل نشود |
| T-AUD-01 | همهٔ رویدادهای بخش ۱۵ | ثبت با actor و نتیجه |
| T-AUD-02 | اسکن audit و log برنامه | هیچ رمز/توکن کامل/session id نباشد |
| T-AUD-03 | پرشدن سهمیهٔ audit | چرخش حجمی، بدون پرشدن فلش |

### ۱۹.۷ Refresh (فقط اگر بخش ۹ فعال شد)

| شناسه | سناریو | انتظار |
|---|---|---|
| T-REF-01 | چرخش عادی | توکن تازه، قبلی باطل |
| T-REF-02 | ارائهٔ دوباره بیرون پنجرهٔ ارفاق | ابطال کل خانواده + audit |
| T-REF-03 | دو refresh هم‌زمان با یک توکن | دقیقاً یک جانشین active |
| T-REF-04 | پاسخ گم‌شده و retry در پنجره | همان جانشین، بدون logout اجباری |

## ۲۰. تصمیم‌های باز برای مالک پروژه

1. فارسی پیش‌فرض first-run باشد یا انتخاب زبان اولین صفحه؟
2. `guest` اصلاً در محصول باشد یا فقط LAB بماند؟
3. MFA برای owner اجباری شود یا فقط پیشنهاد قوی؟
4. دسترسی dashboard از WAN هرگز، یا با MFA و هشدار؟
5. سقف‌های timeout بخش ۸.۳ برای مصرف خانگی واقعی مناسب‌اند؟
6. نگهداری audit چقدر باشد (حجم/زمان) با توجه به حریم خصوصی خانواده؟

این تصمیم‌ها جلوی فاز A تا F را نمی‌گیرند؛ پیش‌فرض‌های همین سند در LAB
اجرا و بعد با دادهٔ تست بازنگری شوند.

## ۲۱. منابع (URLها عیناً از جست‌وجو)

1. OWASP Authorization Cheat Sheet — least privilege، مدل مجوز:
   https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
2. OWASP Proactive Controls C7 — deny by default، همهٔ درخواست‌ها از چک مجوز:
   https://top10proactive.owasp.org/v3/en/c7-enforce-access-controls/
3. RBAC design — permission به‌صورت `resource:action` و object-level check:
   https://www.skillsdirectory.com/skills/intense-visions-security-rbac-design
4. OWASP Proactive Controls C1 — JIT/JEA و سخت‌کد نکردن نقش:
   https://top10proactive.owasp.org/the-top-10/c1-accesscontrol/
5. OWASP Password Storage — Argon2id حداقل `m=19MiB,t=2,p=1` و جایگزین‌ها:
   https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
6. ذخیرهٔ رمز و قالب PHC:
   https://www.softwaresecurity.com/domains/identity-crypto/authentication/password-storage/
7. مدیریت نشست — کوکی `__Host-`، timeout دوگانه، آنتروپی ۱۲۸ بیت:
   https://www.softwaresecurity.com/domains/identity-crypto/authentication/session-lifecycle/
8. چک‌لیست نشست OWASP — چرخش id، idle/absolute، logout سمت سرور:
   https://electrified.vlvd.net/@miguel/session-management-ids-timeouts-and-logout-done-right
9. (ارجاع درون‌متنی تغییر رمز و ابطال نشست از منابع ۷ و ۸ گرفته شده است.)
10. rpcd و ACLهای ubus/UCI، write لزوماً read نیست:
    https://dev.iopsys.eu/fork/rpcd/-/tree/docs
11. دو لایهٔ ACL در OpenWrt و نمونهٔ `/etc/config/rpcd`:
    https://forum.openwrt.org/t/rpcd-service-script-call-from-nonpriv-user-with-ubus/70458
12. طراحی توکن API — پیشوند، hash، scope، چرخش و ابطال:
    https://www.noddev.tech/blog/api-key-management
13. MFA/TOTP/recovery/step-up:
    https://guptadeepak.com/ebooks/build-authentication-in-house/multi-factor-authentication/
14. TOTP و replay و step-up:
    https://www.mertozen.com/en/blog/mfa-totp-recovery-code-step-up-authentication
15. step-up پیش از عمل حساس:
    https://docs.qpher.ai/security/mfa
16. OWASP CSRF Prevention — synchronizer token و SameSite به‌عنوان لایهٔ دوم:
    https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
17. CSRF، SameSite و توکن — چرخش و مقایسهٔ constant-time:
    https://www.hackuniversity.dev/cheatsheets/web-security/csrf
18. چرخش refresh token و reuse detection طبق RFC 9700:
    https://www.aicassindra.com/blogs/security/refresh_token_rotation_reuse_detection.html
19. تشخیص reuse و ابطال خانوادهٔ توکن:
    https://www.session-management.com/oidc-oauth-20-implementation/secure-token-refresh-and-rotation-patterns/detecting-refresh-token-reuse-with-rotation/
20. الزام RFC 9700 برای کلاینت عمومی:
    https://mojoauth.com/blog/refresh-token-rotation-consumer-mobile-app
21. بهترین روش کلید API — scope، `lastUsedAt`، ابطال فوری:
    https://yas.sh/blog/api-keys-best-practices
22. صدور/چرخش/ابطال کلید API — hash سریع روی آنتروپی کامل:
    https://www.activeskill.dev/blog/api-keys-issue-rotate-revoke
23. مدیریت کلید API — انقضا و rate-limit به ازای کلید:
    https://knowledgelib.io/software/patterns/api-key-management/2026

> یادآوری پایانی: این سند `LAB_ONLY` است و فقط D5H و X28 را هدف می‌گیرد.
> هیچ بخش آن مجوز ادعای امنیت محصول، firmware آماده، یا رفتار تأییدشده
> روی سخت‌افزار واقعی نیست؛ بستن `[UNKNOWN]`های بخش ۱۶ با اندازه‌گیری
> (تسک HW-01) شرط هر ادعای بعدی است.
