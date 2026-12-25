# مشخصات مدیریت Wi-Fi در HomeNet OS — فقط آزمایشگاهی (LAB_ONLY)

> **وضعیت:** `LAB_ONLY` — این سند مشخصات طراحی و آزمون آزمایشگاهی است، نه ادعای آماده‌بودن محصول، نه تأیید قانونی طیف در ایران و نه دستور فلش‌کردن D5H یا X28.
> **دامنه سخت‌افزاری:** فقط GreenPacket D5H-EA62 و ZLT X28. سایر دستگاه‌ها و ماژول‌ها فقط مرجع پژوهشی‌اند.
> **تاریخ گردآوری شواهد وب:** 2026-12-26
> **زبان سند:** فارسی؛ نام گزینه‌های UCI/hostapd/usteer عمداً انگلیسی و دقیق نگه داشته شده‌اند.
> **قاعده شاهد:** هر ادعای مهم برچسب دارد. نبودِ شاهد با «نامشخص» مشخص می‌شود و نباید در داشبورد به‌صورت قابلیت قطعی نمایش داده شود.

## 0. برچسب‌های شواهد

| برچسب | معنا | نحوه استفاده در کد |
|---|---|---|
| `[شاهد-وب]` | در منبع وب بازیابی‌شده در 2026-12-26 دیده شد | می‌توان به‌عنوان مبنای طراحی آورد، اما جای آزمون روی دستگاه را نمی‌گیرد |
| `[منبع-ثانویه]` | فروشنده، دفترچه بازنشرشده یا انجمن؛ سند اولیه سازنده نیست | در UI با احتیاط؛ نیازمند راستی‌آزمایی |
| `[استنتاج-مهندسی]` | نتیجه‌گیری طراحی از شواهد | باید در تست قابل ابطال باشد |
| `[تصمیم-LAB_ONLY]` | انتخاب محافظه‌کارانه این مشخصات | قابل تغییر با داده آزمایشگاهی |
| `[نامشخص]` | شاهد کافی نداریم | قابلیت باید `unknown` بماند، نه `supported` |
| `[ممنوع-تا-اثبات]` | تا اثبات روی سخت‌افزار واقعی فعال نشود | پیش‌فرض خاموش/مسدود |

## 1. خلاصه اجرایی

1. `[تصمیم-LAB_ONLY]` مدل مدیریت Wi-Fi باید **رادیومحور** باشد: هر رادیو (`radio0`/`radio1` یا معادل vendor) جدا، و روی هر رادیو چند `wifi-iface`/SSID.
2. `[تصمیم-LAB_ONLY]` پیش‌فرض دو باند:
   - 2.4 GHz: `HE20`، کانال از {1,6,11} پس از اسکن، توان محافظه‌کارانه.
   - 5 GHz: حداکثر `HE80` در ایرانِ این طرح؛ `HE160` و `HE80+80` در نسخه آزمایشگاهی **ممنوع** تا وقتی مقررات، regdb، آنتن و پایداری روی هر دو دستگاه اثبات شود.
3. `[استنتاج-مهندسی]` سقف 80 MHz یعنی در 5 GHz عملاً یک بلوک 36–48 یا بلوک DFS یا بلوک بالای 149 به بالا، بسته به regdb واقعی دستگاه؛ انتخاب نهایی را نباید از روی کشور حدس زد.
4. `[تصمیم-LAB_ONLY]` یک SSID اصلی یکسان روی هر دو باند برای roaming/band-steering، به‌علاوه SSID جدا برای IoT و Guest؛ هر SSID به یک شبکه/VLAN جدا نگاشت می‌شود.
5. `[شاهد-وب]` usteer برای هماهنگی بین APها، neighbor report، سیاست probe/auth/assoc و درخواست roaming با 802.11v به کار می‌رود؛ تصمیم نهایی roaming با کلاینت است.
6. `[ممنوع-تا-اثبات]` 802.11r در فاز اول خاموش می‌ماند؛ ابتدا 802.11k/v با `wpad` کامل آزموده می‌شود.
7. `[تصمیم-LAB_ONLY]` توان ارسال هرگز از سقف regdb/EEPROM/firmware بالاتر درخواست نمی‌شود؛ تغییر کشور برای دورزدن سقف توان ممنوع است.
8. `[نامشخص]` چیپ دقیق Wi-Fi در D5H-EA62 از شواهد این دور ثابت نشد؛ نسبت‌دادن MT7915 به D5H ممنوع است.
9. `[منبع-ثانویه]` برای X28، ترکیب `MT7915+MT7975` و AX1800 دو بانده گزارش شده است؛ اما مسیر درایور روی OpenWrt سفارشی، طبق یک گزارش انجمن، vendor `mt_wifi` بوده نه الزاماً `mt76` mainline.
10. `[تصمیم-LAB_ONLY]` هر تغییر Wi-Fi باید اعتبارسنجی، اعمال اتمی، بررسی سلامت، و بازگشت خودکار (rollback) داشته باشد؛ ویرایش مستقیم UCI از داشبورد بدون این لایه ممنوع است.

## 2. شواهد سخت‌افزاری و مرز آن‌ها

### 2.1 ZLT X28

- `[منبع-ثانویه]` دفترچه‌های بازنشرشده X28 را Wi-Fi 6 دو بانده AX1800 با MIMO ‏2×2 در هر باند معرفی می‌کنند و در برخی نسخه‌ها `Wi-Fi Chipset: MT7915+MT7975` آمده است:
  - https://manuals.plus/ae/1005007446730537
  - https://manuals.plus/ae/1005009448671958
  - https://manuals.plus/ae/1005006729427580
- `[منبع-ثانویه]` یک گزارش OpenWrt انجمنی برای X28 مبتنی بر MT6890 می‌گوید هر دو رادیوی 2.4/5 GHz با درایور vendor `mt_wifi` و netifd handler بالا آمده‌اند و بخش‌هایی از پشته سلولی/بی‌سیم به باینری vendor وابسته‌اند؛ تست توان عملیاتی در آن گزارش هنوز pending بوده است:
  - https://forum.openwrt.org/t/zlt-x28-5g-cpe-mt6890-custom-openwrt-23-05-running-as-my-daily-router-heading-for-a-stable-release-need-advice-on-publishing-and-the-wiki-page/254974
- `[استنتاج-مهندسی]` پس برای X28 دو مسیر باید جدا مدل شوند:
  - مسیر A: `mt76/mt7915e` اگر روی بیلد واقعی enum و پایدار شد.
  - مسیر B: vendor `mt_wifi` با API/UCI متفاوت؛ در این مسیر نباید گزینه‌های hostapd/mt76 را فرض گرفت.
- `[نامشخص]` تعداد SSID هم‌زمان، سقف کلاینت هر رادیو، پشتیبانی واقعی 802.11k/v/r، MU-MIMO/OFDMA قابل استفاده، TWT، و سقف توان هر کانال روی X28 واقعی ما.
- `[نامشخص]` نگاشت دقیق `phy0/phy1` به باندها؛ در برخی بردهای MT7915 ترتیب برعکس انتظار کاربر است و باید از `iw list` خوانده شود، نه از شماره رادیو حدس زده شود.

### 2.2 GreenPacket D5H-EA62

- `[منبع-ثانویه]` منابع فروشگاهی D5H-EA62 را Wi-Fi 6 دو بانده معرفی می‌کنند، اما این دور شاهد اولیه‌ای برای چیپ Wi-Fi، تعداد زنجیره‌ها، یا درایور پیدا نکرد:
  - https://5grouters.pk/new-arrival-greenpacket-d5h-ea62-the-best-5g-outdoor/
- `[نامشخص]` چیپ Wi-Fi ‏D5H، DBDC بودن یا نبودن، پشتیبانی HE80، DFS، 802.11k/v/r، تعداد BSS، و API مدیریت vendor.
- `[ممنوع-تا-اثبات]` در کد و UI برای D5H عبارت‌هایی مثل «MT7915»، «AX1800»، «2×2» یا «usteer-ready» نمایش داده نشود تا وقتی `lspci`/`iw list`/لاگ بوت یا سند معتبر آن را ثابت کند.
- `[تصمیم-LAB_ONLY]` D5H در مدل داده با `wifi_chip: "unknown"` و `capabilities_source: "unverified"` شروع می‌شود.

### 2.3 خود MT7915 به‌عنوان مرجع، نه حکم برای هر دو دستگاه

- `[شاهد-وب]` ماژول‌های MT7915DAN به‌صورت DBDC ‏2×2+2×2 با عرض 20/40 در 2.4 و 20/40/80 در 5 GHz و درایور Linux `mt76/mt7915e` عرضه شده‌اند؛ نرخ PHY نظری 573 Mbit/s در 2.4/40 و 1201 Mbit/s در 5/80 برای آن ماژول ذکر شده است:
  - https://www.524wifi.com/524wifi-p7915dan-2x2-dbdc-mp-pro-plus-mediatek-mt7915dan-wi-fi-6-2x2-dual-band-concurrent-mini-pcie-ap-module-2-4-5-ghz.html
- `[شاهد-وب]` گونه MT7915AN ‏4×4 band-selectable است، یعنی یک باند انتخابی، و تا 160 MHz در 5 GHz برای آن ماژول ذکر شده؛ این با DBDC یکی نیست:
  - https://www.524wifi.com/524wifi-p7915an-4x4-m2ae-pro-plus-mediatek-mt7915an-wi-fi-6-4x4-band-selectable-m-2-a-e-key-ap-module-2-4-or-5-ghz.html
- `[استنتاج-مهندسی]` نام «MT7915» به‌تنهایی مشخص نمی‌کند دستگاه DBDC است یا band-selectable، چند آنتن دارد، یا HE160 مجاز/پایدار است. مدل قابلیت باید از `iw list` و EEPROM/board-data بیاید.
- `[شاهد-وب]` برای ماژول‌های مرجع، بسته‌های `kmod-mt7915e` و `kmod-mt7915-firmware` و نیاز به firmware/board-data متناسب با revision ذکر شده است؛ همان منبع بالا.
- `[تصمیم-LAB_ONLY]` در HomeNet OS، نبود firmware یا board-data اشتباه باید خطای صریح `WIFI_FIRMWARE_MISSING`/`WIFI_BOARD_DATA_MISMATCH` بدهد، نه تلاش بی‌صدا با توان/کانال پیش‌فرض.

## 3. اصول طراحی

### 3.1 جداسازی لایه‌ها

```text
Dashboard/API
    │  درخواست اعتبارسنجی‌شده (intent)
    ▼
wifi-service (HomeNet OS)
    ├─ capability probe: iw list / iw reg get / ubus / vendor API
    ├─ policy validator: کشور، عرض کانال، توان، SSID/VLAN، امنیت
    ├─ renderer: UCI (OpenWrt) یا vendor adapter (D5H/X28)
    ├─ apply + health-check + rollback
    └─ telemetry: کلاینت‌ها، RSSI/SNR، retry، کانال، DFS event
    ▼
netifd + hostapd + mt76/vendor driver + usteer (اختیاری)
```

- `[تصمیم-LAB_ONLY]` داشبورد هرگز فایل `/etc/config/wireless` را مستقیم ویرایش نمی‌کند.
- `[تصمیم-LAB_ONLY]` هر adapter باید قابلیت‌هایش را اعلام کند: `supports_he80`, `supports_dfs`, `supports_80211k`, `supports_80211v`, `supports_80211r`, `max_bss_per_radio`, `supports_dynamic_vlan`.
- `[تصمیم-LAB_ONLY]` قابلیت `unknown` در UI خاکستری و غیرقابل فعال‌سازی است؛ `false` یعنی آزموده و پشتیبانی نمی‌شود؛ این دو یکی نیستند.

### 3.2 حالت‌های کاری

| حالت | کاربرد LAB_ONLY | SSIDها |
|---|---|---|
| `single_ap` | یک دستگاه D5H یا X28 تنها | Main دو بانده + IoT + Guest |
| `dual_ap_roam` | D5H و X28 هر دو AP در یک خانه/آزمایشگاه | Main یکسان روی هر دو؛ usteer روی شبکه مدیریت |
| `ap_only` | دستگاه فقط AP و gateway جای دیگر است | همان SSID/VLAN، بدون DHCP روی AP |
| `recovery` | بازیابی پس از کانفیگ خراب | یک SSID موقت با توان کم و زمان انقضا؛ فقط با اقدام فیزیکی/محلی |

- `[ممنوع-تا-اثبات]` حالت repeater/mesh ‏802.11s در این سند فعال نمی‌شود؛ سند جداگانه و آزمون جدا می‌خواهد.
- `[تصمیم-LAB_ONLY]` WPS خاموش پیش‌فرض است و در LAB_ONLY دکمه فعال‌سازی در داشبورد ندارد.

## 4. مدل داده پیشنهادی

```json
{
  "wifi": {
    "country": "IR",
    "regdb_verified_on_device": false,
    "radios": [
      {
        "id": "radio0",
        "band": "2g",
        "chip": "unknown",
        "driver": "unknown",
        "channel": 6,
        "htmode": "HE20",
        "txpower_dbm": 14,
        "txpower_mode": "capped_by_regdb",
        "enabled": true
      },
      {
        "id": "radio1",
        "band": "5g",
        "chip": "unknown",
        "driver": "unknown",
        "channel": 36,
        "htmode": "HE80",
        "txpower_dbm": 17,
        "txpower_mode": "capped_by_regdb",
        "enabled": true
      }
    ],
    "ssids": [
      {"name": "HomeNet", "radios": ["radio0", "radio1"], "network": "lan", "vlan": 10},
      {"name": "HomeNet-IoT", "radios": ["radio0"], "network": "iot", "vlan": 20},
      {"name": "HomeNet-Guest", "radios": ["radio0", "radio1"], "network": "guest", "vlan": 30}
    ],
    "roaming": {"usteer": false, "ieee80211k": false, "bss_transition": false, "ieee80211r": false}
  }
}
```

- `[تصمیم-LAB_ONLY]` مقادیر توان در مثال بالا فقط سقف شروع آزمایش‌اند، نه ادعای قانونی یا بهینه.
- `[تصمیم-LAB_ONLY]` رمز SSID هرگز در مدل خواندنی API، لاگ، یا خروجی تشخیصی برنمی‌گردد؛ فقط `key_set: true/false`.

## 5. برنامه کانال و عرض کانال — ایران و سقف 80 MHz

### 5.1 چه چیزی را می‌دانیم و چه چیزی را نمی‌دانیم

- `[شاهد-وب]` در یک diff قدیمی wireless-regdb، مدخل `country IR: DFS-JP` و خط `(2402 - 2482 @ 40), (20)` دیده می‌شود، اما بقیه خط‌های IR در آن diff نیامده‌اند؛ از این تکه نمی‌توان فهرست کامل کانال‌های 5 GHz ایران یا سقف توان آن‌ها را نتیجه گرفت:
  - https://www.spinics.net/lists/wireless-regdb/msg01075.html
- `[نامشخص]` متن جاری و کامل مدخل IR در نسخه regdb نصب‌شده روی D5H/X28، و اینکه firmware/EEPROM آن را محدودتر می‌کند یا نه.
- `[تصمیم-LAB_ONLY]` تا وقتی خروجی واقعی `iw reg get` و `iw list` از هر دستگاه ثبت نشده، UI باید بنویسد: «قواعد طیف ایران روی این دستگاه راستی‌آزمایی نشده است».
- `[ممنوع-تا-اثبات]` انتخاب کشور دیگری (مثل US) برای بازکردن کانال/توان بیشتر در بیلد ایران ممنوع است. منابع انجمنی تغییر کشور را توضیح می‌دهند، اما این کار در HomeNet OS سیاست محصول نیست:
  - https://forum.openwrt.org/t/tl-wr842nd-change-transmission-power/36870

### 5.2 قواعد عرض کانال

| باند | پیش‌فرض LAB_ONLY | مجاز با شرط | ممنوع در این فاز |
|---|---|---|---|
| 2.4 GHz | `HE20` | `HE40` فقط در محیط خلوت و پس از اسکن و تست IoT | عرض بالاتر از 40 |
| 5 GHz | `HE80` روی بلوک غیر-DFS در صورت مجازبودن در regdb | `HE40` در آپارتمان متراکم/تداخل؛ بلوک DFS با CAC و تست radar-event | `HE160`، `HE80+80` |

- `[شاهد-وب]` در OpenWrt، `channel` کانال اصلی 20 MHz و `htmode` نسل/عرض را مشخص می‌کند؛ برای Wi-Fi 6 مقادیر `HE20/HE40/HE80/HE160` به کار می‌روند و برای 80 MHz باید کانال اصلی معتبر مثل 36/40/44/48 در بلوک 36–48 انتخاب شود:
  - https://homelabinsider.com/how-to-enable-channel-bonding-on-openwrt/
- `[شاهد-وب]` هر کانال اصلی بین 36 تا 48 در حالت VHT80/HE80 همان بازه فرکانسی با مرکز کانال 42 را می‌سازد؛ پس «عوض‌کردن 36 به 44» در عرض 80، فرار از تداخل همان بلوک نیست:
  - https://forum.openwrt.org/t/primary-channel-is-not-changing-as-expected/212248/3
- `[استنتاج-مهندسی]` در ساختمان متراکم، `HE40` روی 5 GHz اغلب انتخاب پایدارتری از `HE80` پرتداخل است؛ داشبورد باید این را به‌صورت پیشنهاد «پایداری» نشان دهد، نه خطا.
- `[تصمیم-LAB_ONLY]` انتخاب خودکار کانال (ACS/auto) فقط از میان کانال‌های مجاز regdb و با سقف عرض بالا انجام می‌شود؛ `channel: auto` بدون ثبت کانال نهایی در telemetry ممنوع است.

### 5.3 DFS

- `[شاهد-وب]` کانال‌های 52–144 در بسیاری از حوزه‌ها DFS هستند؛ AP باید پیش از ارسال روی کانال DFS بررسی CAC انجام دهد و هنگام تشخیص رادار کانال را ترک کند. کانال‌های 36–48 و در بسیاری حوزه‌ها 149–165 غیر-DFS‌اند، اما فهرست دقیق به حوزه مقرراتی وابسته است:
  - https://www.purple.ai/en-us/guides/dfs-channels-what-they-are-and-when-to-avoid-them
  - https://www.wirelessapfactory.com/blog/5ghz-dfs-channels-wifi-design/
- `[شاهد-وب]` در عرض 80 MHz، رویداد رادار روی هر زیرکانال 20 MHz کل بلوک 80 MHz را مجبور به جابه‌جایی می‌کند:
  - https://www.purple.ai/en-us/guides/dfs-channels-what-they-are-and-when-to-avoid-them
- `[تصمیم-LAB_ONLY]` پیش‌فرض آزمایش خانگی: بلوک غیر-DFS ‏36–48 با `HE80`، **فقط اگر** regdb دستگاه آن را مجاز بداند.
- `[تصمیم-LAB_ONLY]` اگر فقط بلوک DFS در دسترس بود، UI باید زمان CAC، احتمال قطع هنگام radar event و کانال پشتیبان را صریح نشان دهد.
- `[ممنوع-تا-اثبات]` «Zero-Wait DFS» یا اسکن پس‌زمینه روی MT7915 برای D5H/X28 ادعا نشود؛ چنین قابلیتی به زنجیره RX اضافه، firmware و درایور وابسته است.

### 5.4 برنامه کانال دو AP

| سناریو | AP-1 ‏2.4 | AP-2 ‏2.4 | AP-1 ‏5 | AP-2 ‏5 |
|---|---|---|---|---|
| خانه کوچک، یک AP | 1/6/11 بر اساس اسکن، HE20 | — | بلوک 36–48، HE80 | — |
| دو AP، 5 GHz خلوت | 1 و 11 |  | بلوک 36–48، HE80 | بلوک مجاز دیگر، HE80 یا HE40 |
| دو AP، متراکم | 1 و 11، HE20 |  | HE40 کانال 36 | HE40 کانال 44 |
| DFS اجباری | 1 و 11، HE20 |  | DFS ‏HE80 با CAC | غیر-DFS ‏HE40 پشتیبان |

- `[استنتاج-مهندسی]` دو AP روی یک بلوک HE80 یکسان یعنی اشتراک هوا و roaming بی‌فایده؛ جداسازی کانال بر «قدرت بیشتر» مقدم است.
- `[تصمیم-LAB_ONLY]` اسکن همسایه‌ها پیش از پیشنهاد کانال انجام و نتیجه با زمان ثبت می‌شود؛ پیشنهاد بدون اسکن تازه (بیش از 24 ساعت) برچسب `stale` می‌گیرد.

## 6. توان ارسال (TX power)

### 6.1 قواعد

- `[شاهد-وب]` در OpenWrt گزینه‌های `country` و `txpower` در بخش `wifi-device` قرار می‌گیرند و کشور کانال‌ها و توان‌های مجاز را تعیین می‌کند؛ تنظیم‌نشدن کشور به محدودترین حالت می‌انجامد:
  - https://oldwiki.archive.openwrt.org/doc/uci/wireless
  - https://forum.openwrt.org/t/tl-wr842nd-change-transmission-power/36870
- `[شاهد-وب]` ابزار `iw` توان را با `iw dev/phy set txpower` و واحد mBm تنظیم می‌کند و `iw reg set <alpha2>` حوزه مقرراتی را با کد ISO کشور تعیین می‌کند:
  - https://wireless.docs.kernel.org/en/latest/_sources/en/users/documentation/iw.rst.txt
- `[تصمیم-LAB_ONLY]` توان درخواستی کاربر همیشه با این سقف بریده می‌شود: `min(user, regdb, EEPROM/board-data, firmware, thermal_limit)`.
- `[تصمیم-LAB_ONLY]` UI توان را هم dBm و هم mW نشان می‌دهد و اگر درخواست کاربر بریده شد، دلیل برش را نشان می‌دهد؛ برش بی‌صدا ممنوع است.
- `[استنتاج-مهندسی]` توان بیشتر همیشه بهتر نیست: سلول بزرگ‌تر roaming را خراب، تداخل همسایه را بیشتر و عدم‌تقارن uplink/downlink را شدیدتر می‌کند. در بحث usteer هم کم‌کردن توان هر دو AP گاهی از تنظیم usteer مؤثرتر دانسته شده است:
  - http://forum.openwrt.org/t/spectrum-sbe1v1k-ipq9574-openwrt-support/245244?page=17

### 6.2 پروفایل‌های شروع آزمایش

| پروفایل | 2.4 GHz | 5 GHz | کاربرد |
|---|---:|---:|---|
| `low` | 10 dBm | 14 dBm | آپارتمان کوچک، دو AP نزدیک |
| `balanced` (پیش‌فرض) | 14 dBm | 17 dBm | شروع LAB_ONLY |
| `high` | تا سقف مجاز، گام‌به‌گام | تا سقف مجاز، گام‌به‌گام | فقط پس از اندازه‌گیری پوشش و دما |

- `[تصمیم-LAB_ONLY]` این اعداد نقطه شروع آزمون‌اند و اگر regdb/سخت‌افزار کمتر اجازه داد، همان کمتر اعمال می‌شود.
- `[تصمیم-LAB_ONLY]` افزایش توان فقط با اندازه‌گیری قبل/بعد (RSSI در نقاط ثابت، retry rate، throughput، دما) ثبت می‌شود.
- `[نامشخص]` بهره آنتن داخلی D5H/X28 و در نتیجه EIRP واقعی؛ پس داشبورد نباید EIRP قطعی نمایش دهد، فقط توان هدایتی درخواستی/اعمال‌شده.
- `[تصمیم-LAB_ONLY]` اگر دمای رادیو/SoC از آستانه امن بیلد گذشت، توان یک گام کم و رویداد `WIFI_THERMAL_THROTTLE` ثبت می‌شود؛ آستانه از داده واقعی دستگاه می‌آید، نه حدس.

## 7. SSID، امنیت و نگاشت VLAN

### 7.1 نگاشت پیش‌فرض

| SSID | باند | شبکه منطقی | VLAN پیشنهادی | جداسازی کلاینت | دسترسی |
|---|---|---|---:|---|---|
| `HomeNet` | 2.4+5 | `lan` | 10 | خاموش | LAN + اینترنت |
| `HomeNet-IoT` | فقط 2.4 | `iot` | 20 | روشن | اینترنت محدود؛ بدون دسترسی به LAN مگر قاعده صریح |
| `HomeNet-Guest` | 2.4+5 | `guest` | 30 | روشن | فقط اینترنت |
| `HomeNet-Recovery` | فقط 2.4 | `mgmt` | 99 | روشن | فقط مدیریت محلی، موقت |

- `[تصمیم-LAB_ONLY]` شماره VLANها قرارداد داخلی HomeNet OS هستند، نه واقعیت سخت‌افزار؛ اگر شبکه موجود کاربر شماره دیگری دارد، نگاشت باید قابل ویرایش باشد.
- `[تصمیم-LAB_ONLY]` SSID اصلی روی هر دو باند دقیقاً یک نام و یک رمز دارد تا band-steering/roaming ممکن شود؛ SSID جدا با پسوند `-5G` فقط حالت عیب‌یابی است.
- `[تصمیم-LAB_ONLY]` حداکثر SSID فعال پیش‌فرض روی هر رادیو 3 است؛ BSS بیشتر یعنی beacon overhead و افت هوا، و سقف واقعی هر دستگاه `[نامشخص]` است.

### 7.2 مدل پیاده‌سازی در OpenWrt

- `[شاهد-وب]` الگوی پایه: برای هر VLAN یک interface/bridge جدا ساخته و هر `wifi-iface` با `option network '<name>'` به همان شبکه وصل می‌شود؛ فریم 802.11 خودش تگ 802.1Q ندارد و تگ روی سمت Ethernet/bridge معنا پیدا می‌کند:
  - https://forum.openwrt.org/t/how-to-set-up-a-separate-wifi-ssid-with-vlan-on-openwrt/95375
  - https://forum.openwrt.org/t/wifi-interface-attached-to-vlan-tagged-bridge/90301
- `[تصمیم-LAB_ONLY]` پیاده‌سازی فاز اول: **یک SSID = یک شبکه** (static mapping). ساده، قابل تست و قابل توضیح برای کاربر است.
- `[شاهد-وب]` Dynamic VLAN در hostapd ممکن است یک SSID را بر اساس رمز/RADIUS به VLANهای مختلف ببرد و در OpenWrt با بخش‌های `wifi-vlan` و `wifi-station` و گزینه‌هایی مثل `dynamic_vlan`/`hostapd_bss_options 'vlan_no_bridge=1'` پیکربندی می‌شود؛ همان منبع هشدار امنیتی و پیچیدگی LuCI را هم ذکر می‌کند:
  - https://openwrt.org/docs/guide-user/network/wifi/dynamic-vlan
- `[ممنوع-تا-اثبات]` Dynamic VLAN و رمز متفاوت برای هر VLAN در فاز اول فعال نمی‌شود؛ نشت بین VLAN در این حالت شکست امنیتی محسوب می‌شود و تست جدا می‌خواهد.
- `[نامشخص]` پشتیبانی AP-VLAN در درایور vendor ‏X28 و در D5H؛ در mt76/hostapd هم باید روی بیلد واقعی تست شود.

### 7.3 نمونه UCI مرجع (فقط برای adapter ‏OpenWrt/mt76)

```uci
config wifi-device 'radio0'
	option type 'mac80211'
	option band '2g'
	option channel '6'
	option htmode 'HE20'
	option country 'IR'
	option txpower '14'

config wifi-device 'radio1'
	option type 'mac80211'
	option band '5g'
	option channel '36'
	option htmode 'HE80'
	option country 'IR'
	option txpower '17'

config wifi-iface 'main_2g'
	option device 'radio0'
	option mode 'ap'
	option network 'lan'
	option ssid 'HomeNet'
	option encryption 'psk2+ccmp'
	option key '<SECRET_FROM_VAULT>'
	option ieee80211k '1'
	option bss_transition '1'

config wifi-iface 'main_5g'
	option device 'radio1'
	option mode 'ap'
	option network 'lan'
	option ssid 'HomeNet'
	option encryption 'psk2+ccmp'
	option key '<SECRET_FROM_VAULT>'
	option ieee80211k '1'
	option bss_transition '1'

config wifi-iface 'iot_2g'
	option device 'radio0'
	option mode 'ap'
	option network 'iot'
	option ssid 'HomeNet-IoT'
	option encryption 'psk2+ccmp'
	option key '<SECRET_FROM_VAULT>'
	option isolate '1'

config wifi-iface 'guest_5g'
	option device 'radio1'
	option mode 'ap'
	option network 'guest'
	option ssid 'HomeNet-Guest'
	option encryption 'psk2+ccmp'
	option key '<SECRET_FROM_VAULT>'
	option isolate '1'
```

- `[تصمیم-LAB_ONLY]` این نمونه روی دستگاه vendor بدون ترجمه adapter نباید کپی شود.
- `[تصمیم-LAB_ONLY]` `path` رادیو از probe خوانده و حفظ می‌شود؛ حذف/حدس `path` می‌تواند رادیوها را جابه‌جا کند.

### 7.4 امنیت SSID

| موضوع | تصمیم LAB_ONLY |
|---|---|
| رمزنگاری اصلی | WPA2-PSK/CCMP برای سازگاری؛ WPA3-SAE یا mixed فقط پس از تست کلاینت‌ها |
| PMF/802.11w | `optional` در شروع؛ `required` فقط با تست IoT |
| رمز | حداقل 12 نویسه، ذخیره در vault، عدم نمایش در لاگ/API |
| SSID مخفی | ممنوع به‌عنوان اقدام امنیتی؛ فقط گزینه ظاهری با هشدار |
| MAC filter | ابزار مدیریت، نه امنیت؛ پیش‌فرض خاموش |
| Guest | جداسازی کلاینت + عدم دسترسی به LAN/mgmt + سقف نرخ اختیاری |
| IoT | جداسازی کلاینت + فایروال پیش‌فرض deny به LAN |

- `[شاهد-وب]` ترکیب WPA2/WPA3 mixed با 802.11r منبع رایج roam ناموفق دانسته شده و تست ابتدا با WPA2 یا WPA3 خالص پیشنهاد شده است:
  - http://forum.openwrt.org/t/spectrum-sbe1v1k-ipq9574-openwrt-support/245244?page=17
- `[استنتاج-مهندسی]` پس تغییر هم‌زمان «WPA3 + 11r + usteer + کانال» در یک آزمایش ممنوع است؛ هر بار یک متغیر.

## 8. Roaming و band-steering با usteer

### 8.1 واقعیت پروتکل

- `[شاهد-وب]` تصمیم roaming در نهایت با کلاینت است؛ 802.11k فهرست همسایه‌ها را می‌دهد، 802.11v با BSS Transition Management پیشنهاد جابه‌جایی می‌دهد و کلاینت می‌تواند نپذیرد، و 802.11r خودِ پرش را سریع‌تر می‌کند:
  - https://sumguy.com/wifi-roaming-80211r-k-v/
- `[شاهد-وب]` usteer اطلاعات کلاینت/همسایه را بین APها همگام می‌کند، روی probe/auth/assoc سیاست می‌گذارد، بر اساس سطح سیگنال درخواست roam می‌فرستد و channel-load steering دارد:
  - https://sumguy.com/wifi-roaming-80211r-k-v/
- `[شاهد-وب]` برای k/v در OpenWrt، `wpad-basic-*` کافی نیست و باید `wpad` کامل (mbedtls/openssl/wolfssl) باشد؛ در غیر این صورت interface ممکن است بالا نیاید یا bss_transition فعال نشود:
  - https://sumguy.com/wifi-roaming-80211r-k-v/
  - http://forum.openwrt.org/t/spectrum-sbe1v1k-ipq9574-openwrt-support/245244?page=17
- `[تصمیم-LAB_ONLY]` پیش‌شرط فعال‌سازی usteer در HomeNet OS: بررسی خودکار بسته wpad، فعال‌بودن `ieee80211k` و `bss_transition` روی SSID اصلی هر دو AP، و دیده‌شدن AP مقابل در `ubus call usteer remote_hosts`.

### 8.2 سیاست فازبندی

| فاز | فعال | هدف | معیار عبور |
|---|---|---|---|
| R0 | هیچ‌کدام | خط مبنا | ثبت RSSI/roam طبیعی |
| R1 | 802.11k neighbor report | کلاینت همسایه را بشناسد | `rrm_nr_list` هر AP دیگری را نشان دهد |
| R2 | R1 + 802.11v + usteer ملایم | پیشنهاد roam بدون kick | BSS-TM response موفق در لاگ |
| R3 | band-steering 2.4→5 | کلاینت قوی روی 5 GHz | بدون ping-pong در 30 دقیقه |
| R4 | 802.11r آزمایشی | roam سریع | فقط SSID آزمایشی جدا؛ شکستش SSID اصلی را خراب نکند |

- `[ممنوع-تا-اثبات]` kick اجباری کلاینت (`min_snr` سخت/قطع) در R1/R2 ممنوع است؛ اول پیشنهاد، بعد اندازه‌گیری.
- `[تصمیم-LAB_ONLY]` usteer فقط روی SSID اصلی فعال می‌شود، نه IoT/Guest؛ دستگاه IoT ثابت نباید steer شود.

### 8.3 آستانه‌ها و دام SNR در برابر dBm

- `[شاهد-وب]` نمونه‌های انجمنی usteer آستانه‌هایی مثل `roam_scan_snr -55`، `min_snr -70`، `signal_diff_threshold 10` و `band_steering_interval 5000` را نشان می‌دهند:
  - https://forum.openwrt.org/t/proper-configuration-of-802-11k-and-802-11v/152994/25
- `[شاهد-وب]` نمونه دیگری با usteer-NG مقادیر بسیار منفی‌تر مثل `min_snr -86` و `band_steering_interval 0` (خاموش) را برای پایداری ترجیح داده است:
  - https://forum.openwrt.org/t/lets-talk-about-usteer/124603/364
- `[شاهد-وب]` هشدار مهم: آستانه‌های usteer در برخی نسخه‌ها SNR هستند نه dBm؛ با noise floor حدود ‎-95 dBm، کلاینت ‎-77 dBm یعنی SNR حدود 18 و آستانه باید بر همان مبنا تنظیم شود:
  - http://forum.openwrt.org/t/spectrum-sbe1v1k-ipq9574-openwrt-support/245244?page=17
- `[تصمیم-LAB_ONLY]` HomeNet OS نباید عدد خام usteer را بدون واحد به کاربر نشان دهد؛ UI واحد را از نسخه usteer نصب‌شده می‌خواند و اگر واحد نامشخص بود، تنظیم آستانه قفل می‌شود.
- `[تصمیم-LAB_ONLY]` مقادیر شروع فقط در پروفایل `roam-gentle` و با لاگ کامل آزموده می‌شوند؛ کپی‌کردن کانفیگ انجمن به‌عنوان پیش‌فرض محصول ممنوع است.

### 8.4 نمونه usteer مرجع برای آزمایش، نه پیش‌فرض قطعی

```uci
config usteer
	option network 'lan'
	option syslog '1'
	option local_mode '0'
	option ipv6 '0'
	option debug_level '2'
	option assoc_steering '1'
	option signal_diff_threshold '10'
	option steer_reject_timeout '10000'
	list ssid_list 'HomeNet'
```

- `[تصمیم-LAB_ONLY]` شبکه ارتباط بین APها باید شبکه مدیریت/LAN مطمئن باشد؛ usteer روی Guest/IoT VLAN ممنوع است.
- `[تصمیم-LAB_ONLY]` اگر دو AP روی VLAN مدیریت جدا هستند، usteer فعال نمی‌شود تا مسیر ارتباطی امن و تست‌شده ساخته شود.

## 9. رفتار کلاینت و کیفیت هوا

- `[تصمیم-LAB_ONLY]` `disassoc_low_ack` و timeoutهای inactivity در شروع دست‌کاری نمی‌شوند؛ تغییرشان فقط با تست کلاینت خواب‌آلود IoT.
- `[تصمیم-LAB_ONLY]` airtime fairness / cell density اگر در adapter موجود بود، اول در حالت مشاهده (report-only) ثبت و بعد فعال می‌شود.
- `[نامشخص]` پشتیبانی واقعی OFDMA/MU-MIMO/TWT روی هر دو دستگاه و اثرشان با کلاینت‌های موجود آزمایشگاه.
- `[تصمیم-LAB_ONLY]` داشبورد برای هر کلاینت حداقل این‌ها را نشان می‌دهد: SSID، باند، کانال، RSSI، SNR/noise در صورت وجود، نرخ PHY، retry، زمان اتصال، AP فعلی.
- `[تصمیم-LAB_ONLY]` MAC کلاینت در لاگ صادراتی پیش‌فرض hash می‌شود؛ نمایش MAC کامل فقط در UI محلی و با اقدام کاربر.

## 10. اعتبارسنجی کانفیگ (validator)

قواعد زیر باید پیش از اعمال، خطای قابل فهم فارسی بدهند:

1. کشور خالی یا غیر `IR` در پروفایل ایران: خطا، مگر حالت آزمایش صریح با هشدار.
2. `htmode=HE160` یا `HE80+80`: خطای `WIFI_WIDTH_NOT_ALLOWED_LAB`.
3. 2.4 GHz با عرض بالاتر از 40: خطا.
4. کانال خارج از فهرست مجاز `iw list` برای همان رادیو: خطا.
5. کانال DFS بدون تأیید کاربر و بدون کانال پشتیبان: هشدار مسدودکننده.
6. توان درخواستی بالاتر از سقف مجاز: برش + نمایش دلیل، نه اعمال خام.
7. SSID تکراری با رمز متفاوت روی دو باند در حالت roaming: خطا.
8. SSID بدون شبکه/VLAN یا VLAN تکراری برای Guest و LAN: خطا.
9. فعال‌کردن k/v بدون wpad کامل: خطای پیش‌شرط.
10. فعال‌کردن usteer روی SSID غیر اصلی: خطا.
11. 802.11r روی SSID اصلی در فاز R0–R3: خطا.
12. رمز کمتر از 12 نویسه یا رمز پیش‌فرض شناخته‌شده: خطا.
13. بیش از 3 SSID روی یک رادیو: هشدار مسدودکننده تا سقف واقعی دستگاه ثابت شود.
14. تغییر کانال/عرض/توان هم‌زمان با تغییر امنیت در یک اعمال: هشدار «یک متغیر در هر آزمایش».
15. نبود مسیر بازگشت: اگر تنها راه مدیریت کاربر همان Wi-Fi در حال تغییر است، اعمال بدون تایمر rollback ممنوع است.

## 11. اعمال، سلامت و بازگشت

```text
validate → snapshot → render → apply → wait hostapd/ubus
        → check BSS up + regdb + channel + txpower
        → check DHCP روی هر VLAN آزمایشی
        → commit یا rollback خودکار
```

- `[تصمیم-LAB_ONLY]` مهلت سلامت پیش‌فرض 90 ثانیه است؛ اگر BSS اصلی بالا نیامد، کانفیگ قبلی برمی‌گردد.
- `[تصمیم-LAB_ONLY]` تغییر کانال DFS زمان CAC را داخل مهلت سلامت حساب می‌کند و UI شمارش معکوس نشان می‌دهد.
- `[تصمیم-LAB_ONLY]` هر اعمال یک `change_id`، diff بدون رمز، نتیجه سلامت و دلیل rollback دارد.
- `[ممنوع-تا-اثبات]` `wifi reload` کور بدون بررسی اینکه کدام رادیو reload می‌شود ممنوع است؛ reload یک رادیو نباید رادیوی دیگر را بی‌دلیل قطع کند، مگر adapter خلافش را ثابت کند.

## 12. تله‌متری و عیب‌یابی

رویدادهای الزامی:

- `WIFI_RADIO_UP/DOWN` با باند، کانال، عرض، توان اعمال‌شده.
- `WIFI_REGDB_MISMATCH` وقتی کشور درخواستی با `iw reg get` یکی نیست.
- `WIFI_DFS_CAC_START/DONE` و `WIFI_DFS_RADAR_EVENT`.
- `WIFI_CLIENT_JOIN/LEAVE/ROAM` با AP قبلی/جدید و RSSI.
- `WIFI_STEER_REQUEST/ACCEPT/REJECT` برای usteer/802.11v.
- `WIFI_TX_POWER_CLIPPED` با سقف و منبع سقف.
- `WIFI_THERMAL_THROTTLE`.
- `WIFI_CONFIG_ROLLBACK` با دلیل.

دستورهای تشخیصی مرجع برای adapter ‏OpenWrt:

```sh
iw reg get
iw list
iw dev
iwinfo
ubus call usteer remote_hosts
ubus call usteer connected_clients
logread | grep -iE 'hostapd|usteer|mt76|DFS|radar'
```

- `[تصمیم-LAB_ONLY]` خروجی تشخیصی پیش از اشتراک‌گذاری، رمزها، MAC کامل و IP عمومی را حذف می‌کند.

## 13. وظایف کدنویس (Coder Tasks)

### WIFI-01 — Probe قابلیت رادیو
- خواندن `iw list`/`iw reg get` یا vendor API و ساخت مدل قابلیت با `supported/unsupported/unknown`.
- خروجی برای D5H و X28 جدا؛ هیچ قابلیتی از روی نام مدل حدس زده نشود.
- تست واحد با fixtureهای: DBDC، band-selectable، رادیوی گمشده، regdb ‏`00`.

### WIFI-02 — Validator کانال/عرض/توان ایران
- سقف HE80 در 5 GHz و HE40 در 2.4 GHz، رد HE160، بررسی کانال مجاز و DFS.
- برش توان با دلیل قابل نمایش.
- تست واحد برای هر قاعده بخش 10.

### WIFI-03 — Renderer ‏UCI برای OpenWrt
- تولید `wifi-device` و `wifi-iface` از مدل داده، حفظ `path`، بدون چاپ رمز در لاگ.
- تست snapshot برای Main/IoT/Guest روی دو باند.

### WIFI-04 — Adapter ‏vendor برای X28 و D5H
- رابط یکسان با renderer ‏UCI، اما پیاده‌سازی جدا؛ قابلیت نامشخص = خطای صریح.
- تا وقتی API واقعی ثابت نشده، adapter در حالت `probe-only` بماند.

### WIFI-05 — SSID/VLAN static mapping
- ساخت/بررسی interface و bridge هر VLAN، اتصال SSID به شبکه، جداسازی Guest/IoT.
- تست نشت: کلاینت Guest نباید به LAN/mgmt برسد.

### WIFI-06 — اعمال اتمی و rollback
- snapshot، apply، health-check، rollback با `change_id`.
- شبیه‌سازی خرابی hostapd و کانال نامعتبر در تست یکپارچه.

### WIFI-07 — usteer و 802.11k/v
- بررسی wpad کامل، تولید کانفیگ usteer فقط برای SSID اصلی، خواندن remote_hosts.
- واحد آستانه‌ها از نسخه usteer خوانده شود؛ واحد نامشخص = قفل تنظیم.

### WIFI-08 — داشبورد فارسی Wi-Fi
- نمایش رادیو، باند، کانال، عرض، توان درخواستی/اعمال‌شده، DFS، کلاینت‌ها و هشدار regdb راستی‌آزمایی‌نشده.
- متن فارسی برای همه خطاهای validator؛ نام گزینه فنی در پرانتز بماند.

### WIFI-09 — تله‌متری و صادرات تشخیصی امن
- رویدادهای بخش 12، حذف رمز/MAC/IP از صادرات.
- تست اینکه رمز SSID در هیچ لاگ/خروجی نیست.

### WIFI-10 — پروفایل‌های کانال و توان
- پروفایل‌های `low/balanced/high` و پیشنهاد HE40 در محیط متراکم بر اساس اسکن.
- ثبت اسکن با زمان و برچسب stale.

## 14. برنامه آزمون

### 14.1 آزمون واحد و شبیه‌سازی

| شناسه | آزمون | معیار قبولی |
|---|---|---|
| T-U01 | HE160 در 5 GHz | رد با `WIFI_WIDTH_NOT_ALLOWED_LAB` |
| T-U02 | HE80 کانال 36 با regdb مجاز | قبول |
| T-U03 | HE80 کانال خارج از regdb | رد پیش از اعمال |
| T-U04 | توان بالاتر از سقف | برش + دلیل |
| T-U05 | SSID اصلی با رمز متفاوت دو باند | رد در حالت roaming |
| T-U06 | Guest و LAN روی یک VLAN | رد |
| T-U07 | k/v با wpad-basic | رد پیش‌شرط |
| T-U08 | usteer روی IoT | رد |
| T-U09 | رمز در لاگ renderer | وجود ندارد |
| T-U10 | قابلیت unknown در D5H | UI غیرقابل فعال‌سازی |

### 14.2 آزمون روی دستگاه واقعی (LAB_ONLY)

| شناسه | آزمون | ثبت لازم |
|---|---|---|
| T-H01 | `iw reg get` و `iw list` روی D5H و X28 جدا | خروجی کامل، نسخه firmware/regdb |
| T-H02 | بالا آمدن هر دو باند هم‌زمان | کانال/عرض/توان واقعی هر رادیو |
| T-H03 | HE80 بلوک 36–48 | throughput محلی، retry، دما، 30 دقیقه پایداری |
| T-H04 | HE40 در برابر HE80 در تداخل | مقایسه latency/jitter/throughput |
| T-H05 | کانال DFS | زمان CAC، رفتار radar event در محیط کنترل‌شده، کانال پشتیبان |
| T-H06 | توان low/balanced/high | RSSI نقاط ثابت، roaming، دما |
| T-H07 | SSID/VLAN ‏Main/IoT/Guest | DHCP، اینترنت، نشت بین VLAN |
| T-H08 | جداسازی کلاینت Guest/IoT | دو کلاینت هم‌SSID به هم نرسند |
| T-H09 | 802.11k neighbor report | هر AP دیگری را در فهرست ببیند |
| T-H10 | usteer ‏802.11v | درخواست، پاسخ کلاینت، زمان roam |
| T-H11 | band-steering | کلاینت قوی به 5 GHz برود و ping-pong نکند |
| T-H12 | کلاینت قدیمی/IoT روی WPA2 | اتصال پایدار 24 ساعت |
| T-H13 | rollback کانفیگ خراب | بازگشت خودکار زیر مهلت سلامت |
| T-H14 | قطع برق و بوت سرد | Wi-Fi با همان کانفیگ برگردد |
| T-H15 | بار چند کلاینت | افت throughput و retry ثبت شود، بدون ادعای سقف نامشخص |

### 14.3 معیار توقف آزمایش

- دمای غیرعادی، reboot خودکار، یا افت مکرر رادیو.
- نشت Guest/IoT به LAN یا mgmt.
- اعمال توان/کانالی خارج از regdb دستگاه.
- rollback ناموفق یا از دست رفتن مدیریت محلی.
- roam اجباری منجر به قطع مکرر کلاینت.

در هر مورد، آزمایش متوقف، کانفیگ قبلی برگردانده و رویداد با `change_id` ثبت می‌شود.

## 15. پرسش‌های باز و داده لازم از سخت‌افزار

1. چیپ و درایور دقیق Wi-Fi در D5H-EA62 چیست؟ خروجی `lspci -nnk`، `iw list` و لاگ بوت لازم است.
2. X28 واقعی ما با mt76 بالا می‌آید یا vendor `mt_wifi`؟ نسخه firmware و بیلد چیست؟
3. مدخل کامل `IR` در regdb هر دستگاه چیست و EEPROM چه محدودیتی اضافه می‌کند؟
4. سقف BSS و کلاینت هر رادیو در عمل چقدر است؟
5. 802.11k/v روی هر دو دستگاه با کدام wpad/firmware واقعاً کار می‌کند؟
6. بهره آنتن و EIRP واقعی هر باند چقدر است؟
7. رفتار DFS و زمان CAC روی هر دستگاه چقدر است؟
8. آیا Dynamic VLAN روی درایور هر دستگاه بدون نشت کار می‌کند؟ تا پاسخ روشن نیست، static mapping می‌ماند.

## 16. منابع وب بازیابی‌شده در 2026-12-26

- MT7915DAN ‏DBDC و عرض کانال/درایور: https://www.524wifi.com/524wifi-p7915dan-2x2-dbdc-mp-pro-plus-mediatek-mt7915dan-wi-fi-6-2x2-dual-band-concurrent-mini-pcie-ap-module-2-4-5-ghz.html
- MT7915AN ‏band-selectable: https://www.524wifi.com/524wifi-p7915an-4x4-m2ae-pro-plus-mediatek-mt7915an-wi-fi-6-4x4-band-selectable-m-2-a-e-key-ap-module-2-4-or-5-ghz.html
- X28 و MT7915+MT7975 ‏(منبع ثانویه): https://manuals.plus/ae/1005007446730537
- X28 روی OpenWrt سفارشی و vendor mt_wifi: https://forum.openwrt.org/t/zlt-x28-5g-cpe-mt6890-custom-openwrt-23-05-running-as-my-daily-router-heading-for-a-stable-release-need-advice-on-publishing-and-the-wiki-page/254974
- D5H-EA62 دو بانده Wi-Fi 6 ‏(منبع فروشگاهی): https://5grouters.pk/new-arrival-greenpacket-d5h-ea62-the-best-5g-outdoor/
- roaming و usteer و wpad کامل: https://sumguy.com/wifi-roaming-80211r-k-v/
- نمونه آستانه‌های usteer: https://forum.openwrt.org/t/proper-configuration-of-802-11k-and-802-11v/152994/25
- نمونه usteer-NG و خاموش‌کردن band-steering: https://forum.openwrt.org/t/lets-talk-about-usteer/124603/364
- دام SNR/dBm و توان و roaming: http://forum.openwrt.org/t/spectrum-sbe1v1k-ipq9574-openwrt-support/245244?page=17
- Dynamic VLAN در OpenWrt: https://openwrt.org/docs/guide-user/network/wifi/dynamic-vlan
- SSID جدا و VLAN با interface جدا: https://forum.openwrt.org/t/how-to-set-up-a-separate-wifi-ssid-with-vlan-on-openwrt/95375
- تگ VLAN روی bridge و Wi-Fi: https://forum.openwrt.org/t/wifi-interface-attached-to-vlan-tagged-bridge/90301
- DFS و CAC و عرض 80: https://www.purple.ai/en-us/guides/dfs-channels-what-they-are-and-when-to-avoid-them
- گروه‌های کانال 5 GHz و DFS: https://www.wirelessapfactory.com/blog/5ghz-dfs-channels-wifi-design/
- تکه مدخل IR در wireless-regdb: https://www.spinics.net/lists/wireless-regdb/msg01075.html
- `channel` و `htmode` و HE80: https://homelabinsider.com/how-to-enable-channel-bonding-on-openwrt/
- مرکز بلوک HE80 ‏36–48: https://forum.openwrt.org/t/primary-channel-is-not-changing-as-expected/212248/3
- گزینه‌های UCI ‏`country` و `txpower`: https://oldwiki.archive.openwrt.org/doc/uci/wireless
- `iw reg set` و تنظیم توان با mBm: https://wireless.docs.kernel.org/en/latest/_sources/en/users/documentation/iw.rst.txt
- اثر کشور بر توان در OpenWrt ‏(انجمن): https://forum.openwrt.org/t/tl-wr842nd-change-transmission-power/36870

## 17. نتیجه برای فاز بعد

- `[تصمیم-LAB_ONLY]` پیاده‌سازی از WIFI-01 تا WIFI-03 و WIFI-05/WIFI-06 شروع شود؛ usteer بعد از اثبات k/v روی سخت‌افزار.
- `[ممنوع-تا-اثبات]` هیچ ادعای MT7915 برای D5H، هیچ HE160، هیچ Dynamic VLAN و هیچ 802.11r روی SSID اصلی تا داده دستگاه واقعی.
- `[تصمیم-LAB_ONLY]` اولین داده‌ای که باید از آزمایشگاه برگردد خروجی `iw reg get` + `iw list` هر دو دستگاه است؛ برنامه کانال ایران بدون آن فقط چارچوب محافظه‌کارانه است، نه حکم نهایی.
