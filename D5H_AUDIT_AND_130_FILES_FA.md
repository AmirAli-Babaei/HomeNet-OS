# راهنمای پروندهٔ D5H و نتیجهٔ بازبینی مستقل

۱۳ دسامبر ۲۰۲۶ به وقت تهران | GreenPacket D5H-EA62 با پنل Etisalat

**جمع‌بندی برای مالک** — بررسی اسناد قبلی انجام شده است. شناسایی زندهٔ دستگاه و تهیهٔ نسخهٔ قابل بازیابی هنوز انجام نشده‌اند. داخل ۱۱۴ فایل اولیه و ۱۶ گزارش، هیچ بستهٔ قابل استناد برای بازگرداندن همین برد به نسخهٔ فعلی شناسایی نشد. در این بازبینی هیچ ارتباطی با دستگاه برقرار نشد و هیچ فایل پروژه تغییر نکرد.

## از کجا شروع کنم؟

۱. برای خواندن سریع نتیجه، SUMMARY_FA_v2.md را باز کن. برای تصمیم دربارهٔ بکاپ، BACKUP_AND_RECOVERY.md مهم‌ترین سند است.

۲. برای ادامهٔ آفلاین، فقط D5H_NEXT_CODEX_FA.md را به همان پروژهٔ Codex بده. رونویسی بخش‌های عمومی عکس‌ها در آن هست. نیازی به انتقال عکس کامل، لاگ خصوصی یا فایل‌های خام پنل نیست.

۳. برای عبور از مانع اصلی، مهم‌ترین سؤال از سازنده یا مرکز مجاز این است که اگر پنل و سیستم عادی بالا نیایند، آیا همین برد را با حفظ داده‌های اختصاصی به همان نسخه برمی‌گردانند؟ پاسخ باید مشخص کند این امکان به کدام نسخهٔ برد، بازار و build تعلق دارد. متن دو زبانه در VENDOR_REQUEST_FA_EN.md آماده است. استعلامی ارسال نشده است.

## نتیجهٔ کنترل مستقل

|آزمون|نتیجه و معنی|
|---|---|
|آرشیو گزارش|۱۶ فایل سالم در آزمون CRC. هش ۱۵ فایل با SHA256SUMS.txt منطبق بود. این کنترل به‌تنهایی اصالت ناشر را نشان نمی‌دهد.|
|پوشهٔ اصلی|مسیر، اندازه و SHA-256 هر ۱۱۴ ردیف L با بستهٔ اولیه مطابق بود. ۱۱۲ محتوا یکتا بود. این مقایسه به نسخه‌های ارائه‌شده محدود است و وضعیت فعلی درایو ویندوز را تعیین نمی‌کند.|
|۳۳ ردیف M|مسیرهای مقایسه‌ای غایب در اجرای قبلی بودند. هر ۳۳ هش معادل در بسته دارند. برای آن‌ها نیازی به بازسازی نسخهٔ تکراری نیست.|
|شناسنامه|۴۰ شناسهٔ یکتا شامل ۷ هویت، ۸ سخت‌افزار، ۱۱ رادیو، ۵ شبکه، ۵ سیستم و ۴ پایداری. عدد ۳۷ در خلاصهٔ نخست غلط است.|
|ماتریس|شناسه، عنوان و اولویت هر ۱۱۴ نیاز با requirements.csv تطبیق داشت. ۹ ردیف دیگر برای بررسی شواهد است. ۲۹ مورد سابقهٔ گزارش‌شده دارند و ۹۴ مورد ناشناخته‌اند. اثر و ماندگاری هر ۱۲۳ مورد نامعلوم است. هیچ‌کدام در آن اجرا روی مودم آزموده نشد.|
|تاریخچهٔ منتخب|برای ۹۹ ارجاع در آرشیو گسترده‌تر، بایت‌هایی با اندازه و هش مطابق پیدا شد. ۶۵ هش یکتا هستند. ۹ ردیف قبلاً هم در پوشهٔ Codex تطبیق داشتند. ۹۰ ردیف دیگر معادل ۵۶ هش یکتای اضافه‌اند.|
|کل نمایهٔ تاریخی|۴۰۶ ردیف sources.csv با ۱۷۵ هش متمایز به محتوای موجود، اعضای آرشیوها یا متن UTF-8 داخل JSON تطبیق داده شد. این شمارش وجود محتوای هم‌هش را بررسی می‌کند. خواندن معنایی تک‌تک ۴۰۶ ردیف یا تأیید اصالت منبع از آن نتیجه نمی‌شود.|
|فایل‌های رابط کاربری|سه JSON هم‌هش‌اند. هر هفت محتوای JS داخل ZIP بین یازده محتوای متمایز JSON نیز هستند. هیچ JS اجرا نشد.|
|کنترل ساختار|چهار CSV به‌ترتیب موضوع شامل ۱۴۷ منبع، ۱۲۳ قابلیت، ۹۹ شاهد تاریخی و ۷ منبع وب هستند. تعداد ستون‌ها، یکتایی شناسه‌ها و مقصد پیوندهای داخلی بررسی شد. منابع وب در این نوبت دوباره بررسی نشدند.|
|چهار بازبینی|SOURCE_NOTES.md جمع‌بندی نقش‌های متخصص دستگاه، تحلیلگر فریمور، بازبین بازیابی و بازبین امنیت را دارد. دامنهٔ بررسی امنیت فقط ۸ خروجی آن زمان بوده است. گزارش مستقل امضاشدهٔ چهار نفر در ZIP نیست. استقلال فرایند از این آرشیو به‌تنهایی قابل اثبات نیست.|

## اصلاحات مؤثر

- در تصویر F357 مقدار Product Model و Hardware Version هر دو D5H-EA62 و Software Version برابر 130.4249.401.051 است. این شاهد تاریخی، شمارهٔ بازبینی برد یا build امروز را مشخص نمی‌کند. تصویر F364 نام Etisalat را نشان می‌دهد.
- در F337 و F354 واحدها روی خود تصویر دیده می‌شوند. در ردیف‌های R08 و R09 تعبیر «واحد استنباطی» در سطح نمایش پنل قابل اصلاح است. دربارهٔ مقیاس دادهٔ خام و مقادیر امروز نتیجه‌ای نداریم.

|تصویر|4G RSRP|4G SINR|5G RSRP|5G SINR|
|---|---:|---:|---:|---:|
|F337|−78 dBm|4 dB|−107 dBm|12 dB|
|F354|−80 dBm|5 dB|−107 dBm|14 dB|

- دو تصویر Lock Band فهرست‌های متفاوتی دارند. هیچ‌کدام الزاماً نشان‌دهندهٔ تجمیع هم‌زمان باندها نیست. گزارش F220 یک هشدار حرارتی را نقل می‌کند و علت قطعی خاموشی را مشخص نمی‌کند.
- NEXT_SESSION.md به نسخهٔ اولیهٔ خلاصه لینک می‌دهد. پیوند باز می‌شود، اما نسخهٔ معتبر v2 است.
- در VALIDATION.md متن کنترل منتشرشده، استثنای اعلام‌شده برای شمارهٔ نسخهٔ Node را ندارد. در بازآزمایی الگو فقط همان یک مورد پیدا شد. پس از کنارگذاشتن همان عبارت در حافظه و در همان محل، سایر فایل‌ها با آن الگو بدون هشدار بودند. این آزمون پوشش کامل اطلاعات حساس را تضمین نمی‌کند.
- در ادامهٔ کار، مقایسهٔ تمام فایل‌های فعلی ریشه با ۱۱۴ مسیر قدیم به دلیل اضافه‌شدن خروجی‌ها خطا می‌دهد. ۱۱۴ مسیر مشخص باید جدا از فایل‌های تازه کنترل شوند.

## چه چیزی واقعاً مانع ادامه است؟

|موضوع|تصمیم|
|---|---|
|F048 و F065|اولی شروط ورود به آزمایش سخت‌افزاری را می‌گوید. دومی پیش‌نویس تأییدنشده‌ای برای ممیزی محدود است و اجازهٔ استثنا نمی‌دهد. تعارض برای خواندن مدارک قبلی مانعی ایجاد نمی‌کند. برای تماس احتمالی آینده، حدود مشاهده باید پیش از تغییر رسمی وضعیت، جدا و مکتوب تعیین شود.|
|B1 و B2|خروجی تنظیمات فقط موارد مستندشده را پوشش می‌دهد. بستهٔ به‌روزرسانی ممکن است افزایشی باشد. هیچ‌کدام به‌تنهایی اثبات پشتیبان کامل نیست.|
|B3 و B4|پوشش نسخهٔ پشتیبان و روش بازگشت مستقل از پنل دو سؤال جدا هستند. هر دو نامعلوم مانده‌اند. بدون شواهد سازگار با همان برد، نصب روی مودم اصلی توصیه نمی‌شود.|
|کار قابل انجام|می‌توان سناریوهای آزمایش مصنوعی و قرارداد دادهٔ هستهٔ مشترک را طراحی کرد. برای ساخت مخصوص برد، شناسهٔ برد، نسخه، منابع سخت‌افزاری، درایورها، سیاست امضا و بازیابی همچنان بازند. اجرای موفق شبیه‌سازی، سازگاری برد را اثبات نمی‌کند.|

## تک‌تک ۱۶ فایل گزارش

پوشهٔ اجرای اولیه در ویندوز `reports/d5h/20261212T204515Z-eb588e` است.

|فایل|کاربرد|
|---|---|
|SUMMARY_FA_v2.md|خلاصهٔ معتبر برای مالک و وضعیت تصمیم‌های اصلی.|
|SUMMARY_FA.md|نسخهٔ قدیمی با شمارش اشتباه ۳۷ ردیف. برای حفظ سابقه مانده است.|
|DEVICE_FACTS.md|شناسنامهٔ ۴۰ ردیفی با منبع و محدودهٔ اطمینان هر ادعا.|
|CAPABILITIES.csv|مقایسهٔ خواسته، نمایش، مشاهده، اثر و ماندگاری برای هر ردیف.|
|BACKUP_AND_RECOVERY.md|معیار چهار نوع مدرک و ریسک باقی‌مانده در بازگشت سیستم.|
|REVIEW_REQUEST.md|فرم خالی تصمیم مالک و محدودهٔ احتمالی آینده. مجوز اجرا صادر نمی‌کند.|
|VENDOR_REQUEST_FA_EN.md|متن آمادهٔ فارسی و انگلیسی برای پشتیبانی دربارهٔ برد، نسخه و بازیابی.|
|PORT_DECISION.md|مقایسهٔ چهار معماری، ده شرط ساخت و برنامهٔ طراحی آزمایشگاه.|
|NEXT_SESSION.md|اولویت‌های پیگیری و قالب مدرک قبلی. لینک خلاصهٔ آن قدیمی است.|
|OBSERVATIONS.md|دفتر فعالیت‌ها و فهرست کارهای انجام‌نشده با دلیل هر مورد.|
|SOURCE_INDEX.csv|مسیر و هش ۱۱۴ فایل حاضر و ۳۳ ارجاع مقایسه‌ای.|
|SOURCE_NOTES.md|راهنمای منشأ منابع، تکرار محتوا و دامنهٔ چهار بازبینی.|
|HISTORICAL_EVIDENCE.csv|۹۹ ارجاع به شواهد قبلی و نتیجهٔ تطبیق در پوشهٔ اجرای اولیه.|
|WEB_EVIDENCE.csv|۷ نشانی عمومی با خلاصهٔ ادعا و محدودیت هر منبع.|
|VALIDATION.md|محیط اجرای قبلی، کنترل‌ها، خطای شمارش و روش بازتولید.|
|SHA256SUMS.txt|اثر انگشت ۱۵ خروجی دیگر برای تشخیص تغییر بایت‌ها.|

## راهنمای ۱۱۴ فایل اصلی

شماره‌های L دقیقاً از SOURCE_INDEX.csv آمده‌اند. هر مسیر نسبت به ریشهٔ پروژه است. توضیح‌ها کارکرد فایل‌ها را خلاصه می‌کنند. وجود نقش، ابزار یا برنامهٔ آزمون به معنی فعال بودن آن نیست.

### راهنماهای کاری تیم

|شناسه|مسیر|کاربرد|
|---|---|---|
|L001|`.agents/skills/agent-handoff/SKILL.md`|تحویل زمینه، نتیجه و کار ناتمام بین مسئولان|
|L002|`.agents/skills/change-impact-review/SKILL.md`|بررسی اثر تغییر بر اجزای دیگر و مسیر برگشت|
|L003|`.agents/skills/device-compatibility-matrix/SKILL.md`|تفکیک سازگاری مدل‌ها و نسخه‌های برد|
|L004|`.agents/skills/evidence-first-research/SKILL.md`|ثبت ادعا همراه منبع، میزان اعتبار و ابهام|
|L005|`.agents/skills/firmware-inventory/SKILL.md`|ثبت مشخصات و هش فایل فریمور موجود|
|L006|`.agents/skills/firmware-static-analysis/SKILL.md`|چارچوب بررسی ایستای فایل مجاز بدون اجرا|
|L007|`.agents/skills/lab-only-test-design/SKILL.md`|طراحی آزمون با دادهٔ مصنوعی|
|L008|`.agents/skills/network-simulation/SKILL.md`|برنامه‌ریزی شبیه‌سازی لینک‌ها و خرابی‌ها|
|L009|`.agents/skills/project-intake/SKILL.md`|پذیرش اولیه و شناخت ساختار پروژه|
|L010|`.agents/skills/qemu-openwrt-lab/SKILL.md`|راهنمای طراحی محیط مجازی OpenWrt|
|L011|`.agents/skills/recovery-readiness-gate/SKILL.md`|ارزیابی مدارک لازم برای بازگردانی|
|L012|`.agents/skills/release-gate/SKILL.md`|چک‌لیست آمادگی انتشار|
|L013|`.agents/skills/sbom-vulnerability-review/SKILL.md`|مرور فهرست اجزای نرم‌افزاری و ریسک وابستگی‌ها|
|L014|`.agents/skills/threat-modeling/SKILL.md`|شناسایی دارایی‌ها، مرز اعتماد و تهدیدها|

### تعریف نقش‌ها و تنظیمات Codex

|شناسه|مسیر|کاربرد|
|---|---|---|
|L015|`.codex/agents/build-release-engineer.toml`|مسئول ساخت و انتشار و قابلیت تکرار ساخت|
|L016|`.codex/agents/d5h-specialist.toml`|متخصص مدل D5H و محدودیت تعمیم داده‌ها|
|L017|`.codex/agents/documentation-engineer.toml`|مسئول مستندسازی و یکسان‌سازی سوابق|
|L018|`.codex/agents/firmware-analyst.toml`|تحلیلگر مشخصات و منشأ فریمور|
|L019|`.codex/agents/lab-simulation-engineer.toml`|طراح آزمایشگاه و شبیه‌سازی|
|L020|`.codex/agents/network-engineer.toml`|مسئول سیاست مسیریابی و چند اینترنت|
|L021|`.codex/agents/qa-engineer.toml`|مسئول کیفیت و معیار پذیرش|
|L022|`.codex/agents/recovery-reviewer.toml`|بازبین شواهد پشتیبان و بازگشت|
|L023|`.codex/agents/research-coordinator.toml`|هماهنگ‌کنندهٔ جمع‌آوری و تطبیق منابع|
|L024|`.codex/agents/security-reviewer.toml`|بازبین امنیت و محرمانگی|
|L025|`.codex/agents/x28-specialist.toml`|متخصص مستقل خانوادهٔ X28|
|L026|`.codex/config.toml`|پیکربندی محلی نقش‌های Codex|

### فایل‌های ریشه

|شناسه|مسیر|کاربرد|
|---|---|---|
|L027|`AGENTS.md`|قواعد کار تیم و مرز آزمایشگاه|
|L028|`D5H_CODEX_MASTER_FA.md`|مأموریت اصلی مرحله‌بندی‌شده برای D5H|
|L029|`New-HomeNetWorkspace.ps1`|پیش‌نمایش و کپی کنترل‌شده به پوشهٔ تازه با بررسی هش|
|L030|`REVIEW_FORM_FA.md`|فرم پیشنهادی بررسی و تصمیم مالک|
|L031|`SOURCE_MAP.csv`|نقشهٔ مبدأ، مقصد و هش‌های مورد انتظار|
|L032|`START_HERE_FA.md`|راهنمای شروع فارسی بسته|

### مدیریت مهندسی

|شناسه|مسیر|کاربرد|
|---|---|---|
|L033|`docs/ai-engineering/AGENT_TEAM.md`|تقسیم کار تیم و نحوهٔ تحویل|
|L034|`docs/ai-engineering/AI_ECOSYSTEM.md`|نقشهٔ محیط ابزارهای هوش مصنوعی|
|L035|`docs/ai-engineering/CHANGE_CONTROL.md`|ثبت، بازبینی و کنترل تغییرات|
|L036|`docs/ai-engineering/COMPATIBILITY.md`|نیازهای سازگاری محیط و ابزارها|
|L037|`docs/ai-engineering/DECISIONS.md`|تصمیم‌های معماری و محدودیت‌های آن‌ها|
|L038|`docs/ai-engineering/DEVICE_MATRIX_TEMPLATE.md`|جدول خالی برای مقایسهٔ دستگاه‌ها|
|L039|`docs/ai-engineering/DEVICE_RESEARCH_NOTES.md`|یادداشت تحقیق اولیهٔ مدل‌ها|
|L040|`docs/ai-engineering/FIRMWARE_HANDLING.md`|قواعد نگهداری و کار با فایل فریمور|
|L041|`docs/ai-engineering/GITIGNORE_ADDENDUM.txt`|پیشنهاد مواردی که نباید در Git ثبت شوند|
|L042|`docs/ai-engineering/INSTALL_ORDER_FA.md`|ترتیب پیشنهادی آماده‌سازی ابزارها|
|L043|`docs/ai-engineering/LAB_RUNBOOK.md`|راهنمای عملیاتی محیط آزمایشگاهی|
|L044|`docs/ai-engineering/LAB_TEST_STRATEGY.md`|راهبرد آزمون و شروط گذار به سخت‌افزار، همان F048|
|L045|`docs/ai-engineering/LICENSE_AND_PROVENANCE.md`|منشأ و مجوز استفاده و توزیع اجزا|
|L046|`docs/ai-engineering/MCP_CANDIDATES.md`|اتصال‌دهنده‌های پیشنهادی برای ارزیابی|
|L047|`docs/ai-engineering/PHASE_1_LAB_PROMPT.md`|متن مأموریت مرحلهٔ اول آزمایشگاه|
|L048|`docs/ai-engineering/PROJECT_STATE.md`|وضعیت رسمی پروژه و هدف‌ها، همان F052|
|L049|`docs/ai-engineering/REPOSITORY_CATALOG.md`|فهرست مخزن‌های قابل مطالعه|
|L050|`docs/ai-engineering/RESEARCH_SOURCES.md`|منابع تحقیق مهندسی|
|L051|`docs/ai-engineering/RISK_REGISTER.md`|ثبت خطرها و راه کاهش آن‌ها|
|L052|`docs/ai-engineering/SAFETY_MODEL.md`|مرز فعالیت‌ها و مدل ایمنی پروژه|
|L053|`docs/ai-engineering/START_HERE_CODEX.md`|راهنمای شروع برای Codex|
|L054|`docs/ai-engineering/TOOL_ADOPTION_MATRIX.md`|اولویت و معیار انتخاب ابزار|
|L055|`docs/ai-engineering/TOOL_CATALOG.md`|شرح ابزارها و کاربرد هر کدام|
|L056|`docs/ai-engineering/templates/AGENTS.homenetos.template.md`|نسخهٔ الگوی قواعد اصلی تیم|
|L057|`docs/ai-engineering/templates/codex.config.fragment.toml`|الگوی تنظیمات تعریف نقش‌ها|

### پروندهٔ اختصاصی مودم

|شناسه|مسیر|کاربرد|
|---|---|---|
|L058|`docs/devices/greenpacket-d5h-ea62/AUTHORIZATION_REQUIREMENTS.md`|مدارک و شرایط اخذ مجوز|
|L059|`docs/devices/greenpacket-d5h-ea62/DEVICE_PROFILE.md`|شناسنامهٔ اولیهٔ دستگاه پیش از تکمیل آرشیو|
|L060|`docs/devices/greenpacket-d5h-ea62/DISCOVERY_BLOCKERS.md`|کسری‌های شناسایی دستگاه|
|L061|`docs/devices/greenpacket-d5h-ea62/HARDWARE_TEST_PLAN.md`|طرح آزمون تأییدنشدهٔ F065|
|L062|`docs/devices/greenpacket-d5h-ea62/PROJECT_STATE_PROPOSED.patch`|پیشنهاد ویرایش وضعیت که اعمال نشده|
|L063|`docs/devices/greenpacket-d5h-ea62/README.md`|راهنمای پوشهٔ این مدل|
|L064|`docs/devices/greenpacket-d5h-ea62/TOOLING_AVAILABILITY.md`|وضعیت دسترسی به ابزارها در بررسی قبلی|
|L065|`docs/devices/greenpacket-d5h-ea62/api/API_CATALOG.md`|فهرست مستندات رابط‌های نرم‌افزاری|
|L066|`docs/devices/greenpacket-d5h-ea62/evidence/EVIDENCE_INDEX.md`|نمایهٔ شواهد دستگاه|
|L067|`docs/devices/greenpacket-d5h-ea62/management/SSH_TELNET.md`|سوابق و ابهام‌های دسترسی مدیریتی|
|L068|`docs/devices/greenpacket-d5h-ea62/reports/FINAL_GAP_ANALYSIS.md`|گزارش شکاف‌های شناسایی اولیه|

### دانش‌نامه و داده‌های ساختاریافته

|شناسه|مسیر|کاربرد|
|---|---|---|
|L069|`docs/knowledge-base/00_MASTER_README.md`|فهرست فصل‌ها و ترتیب مطالعه|
|L070|`docs/knowledge-base/01_MASTER_CONTEXT.md`|هدف، دامنه و زمینهٔ پروژه|
|L071|`docs/knowledge-base/02_SOURCE_INVENTORY.md`|روش ثبت و پالایش منابع تکراری|
|L072|`docs/knowledge-base/03_CHAT_CONSOLIDATION.md`|ترکیب مطالب گفت‌وگوها بر اساس موضوع|
|L073|`docs/knowledge-base/04_PROJECT_TIMELINE.md`|خط زمانی رخدادها و تصمیم‌ها|
|L074|`docs/knowledge-base/05_CURRENT_PROJECT_STATE.md`|وضعیت پروژه و حدود اختیارات هنگام تدوین دانش‌نامه|
|L075|`docs/knowledge-base/06_REQUIREMENTS_SPECIFICATION.md`|شرح نیازمندی‌ها و اولویت‌ها|
|L076|`docs/knowledge-base/07_D5H_EA62_ETISALAT_PROFILE.md`|پروندهٔ مدل D5H-EA62 با برند Etisalat|
|L077|`docs/knowledge-base/08_ZLT_X28_PROFILE.md`|شناسنامهٔ مستقل ZLT X28|
|L078|`docs/knowledge-base/09_ZLT_X28_PRO_PROFILE.md`|شناسنامهٔ مستقل ZLT X28 Pro|
|L079|`docs/knowledge-base/10_HARDWARE_COMPATIBILITY_MATRIX.md`|مقایسهٔ سازگاری سخت‌افزار هدف‌ها|
|L080|`docs/knowledge-base/11_FIRMWARE_REVERSE_ENGINEERING.md`|نیازهای شناخت ساختار فریمور، اصالت و بازیابی|
|L081|`docs/knowledge-base/12_SOFTWARE_ARCHITECTURE.md`|هستهٔ مشترک و اجزای مختص هر دستگاه|
|L082|`docs/knowledge-base/13_NETWORK_AND_MULTIWAN_SPEC.md`|سیاست چند اینترنت، سلامت و جابه‌جایی مسیر|
|L083|`docs/knowledge-base/14_TRUE_BONDING_RESEARCH.md`|شرایط تجمیع واقعی برای یک جریان|
|L084|`docs/knowledge-base/15_VPN_AND_PROXY_ARCHITECTURE.md`|معماری VPN، پروکسی و جلوگیری از خروج ناخواسته|
|L085|`docs/knowledge-base/16_AI_AGENT_TEAM.md`|نقش‌های پیشنهادی و تقسیم کار تیم|
|L086|`docs/knowledge-base/17_RESEARCH_AND_REPOSITORY_CATALOG.md`|مرور منابع تحقیق و مخزن‌ها|
|L087|`docs/knowledge-base/18_EVIDENCE_LEDGER.md`|دفتر ادعاها و شواهد پشتیبان|
|L088|`docs/knowledge-base/19_DECISION_LOG.md`|تصمیم‌های ثبت‌شده و گزینه‌های باز|
|L089|`docs/knowledge-base/20_RISK_REGISTER.md`|ریسک‌های محصول و اولویت رسیدگی|
|L090|`docs/knowledge-base/21_OPEN_QUESTIONS.md`|پرسش‌های بی‌پاسخ پروژه|
|L091|`docs/knowledge-base/22_PROJECT_ROADMAP.md`|مراحل پیشرفت و وابستگی‌ها|
|L092|`docs/knowledge-base/23_CODEX_MASTER_HANDOFF.md`|متن تحویل دانش‌نامه به Codex|
|L093|`docs/knowledge-base/24_D5H_WEBUI_EVIDENCE.md`|تحلیل شواهد قدیمی رابط وب D5H|
|L094|`docs/knowledge-base/25_MEASUREMENTS.md`|سوابق اندازه‌گیری شبکه، گرما و پایداری|
|L095|`docs/knowledge-base/26_CONFLICTS.md`|تعارض بین منابع و محدودیت تفسیر|
|L096|`docs/knowledge-base/27_QA_AND_FINAL_REPORT.md`|نتیجهٔ کنترل کیفیت دانش‌نامه|
|L097|`docs/knowledge-base/SHA256SUMS.txt`|هش فایل‌های دیگر دانش‌نامه|
|L098|`docs/knowledge-base/acceptance.json`|۱۶ سناریوی پذیرش پیشنهادی و انتظار هر کدام|
|L099|`docs/knowledge-base/repositories.csv`|فهرست جدولی مخزن‌های مرجع|
|L100|`docs/knowledge-base/requirements.csv`|۱۱۴ نیاز با اولویت، وابستگی و معیار پیشنهادی|
|L101|`docs/knowledge-base/sources.csv`|۴۰۶ ردیف تاریخی با هش، اندازه و ارجاع تکرارها|

### شبیه‌ساز، مراجع و ابزارهای کمکی

|شناسه|مسیر|کاربرد|
|---|---|---|
|L102|`lab/mock_modem_api.py`|شبیه‌ساز محلی و فقط‌خواندنی وضعیت مودم با دادهٔ ساختگی|
|L103|`references/HomeNetOS_AI_Engineering_Kit_README_FA.md`|راهنمای فارسی بستهٔ مهندسی نسخهٔ اول|
|L104|`references/HomeNet_OS_Codex_Master_Handoff.md`|شرح اصلی محصول برای تحویل به Codex|
|L105|`references/HomeNet_OS_D5H_Etisalat_Deep_Dive.md`|تحقیق اختصاصی قدیمی دربارهٔ D5H اپراتور Etisalat|
|L106|`references/HomeNet_OS_Deep_Research_and_Codex_Handoff.md`|گزارش جامع نیازها و گزینه‌های سخت‌افزاری|
|L107|`references/Prompt.txt`|متن آغازین مأموریت قدیمی|
|L108|`references/deep-research-report (1).md`|یادداشت کوتاه تحویل و ارجاع به گزارش تحقیق|
|L109|`references/deep-research-report.md`|نسخهٔ متنی تحقیق و طراحی پایه|
|L110|`references/سند پایه تحقیق و طراحی HomeNet OS.pdf`|نسخهٔ PDF سند پایهٔ طراحی|
|L111|`scripts/firmware_inventory.py`|اسکریپت ثبت اندازه و هش فایل محلی فریمور|
|L112|`scripts/lab_preflight.py`|بررسی وجود پیش‌نیازهای محیط بدون نصب|
|L113|`scripts/verify_kit.py`|بررسی ساختار بسته و قالب تنظیمات نقش‌ها|
|L114|`tests/test_mock_modem_api.py`|آزمون پاسخ‌ها و رد درخواست تغییر در شبیه‌ساز|
