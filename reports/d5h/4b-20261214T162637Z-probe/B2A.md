# HomeNet OS • B2A 2.2 • LAB_ONLY

PASS / compare

4b-20261214T162637Z-probe / COPYTORAM_UNMOUNT_FAILED_CLEAN_RELEASE_UNKNOWN
- [guest.log](../4b-20261214T162637Z-probe/guest.log) SHA256 26d39d43493c715253b7d3c9006946d2d571965256a9e6565a3481da74f338a5
- [boot.log](../4b-20261214T162637Z-probe/boot.log) SHA256 90b36943a53507b9a501e5398297e60eddefacd573b278f4a89bd489d956481f

4b-20261214T162952Z-task / COPYTORAM_UNMOUNT_FAILED_CLEAN_RELEASE_UNKNOWN
- [guest.log](../4b-20261214T162952Z-task/guest.log) SHA256 e37617fa0e5982dd16d969162704d7d2f592fe3e8123724d7ea0ee8a79e364ef
- [boot.log](../4b-20261214T162952Z-task/boot.log) SHA256 2421923088640e10abebe37d64ebc4c95c21cfd0ff5e7444cf7c28de50b44d98

|IP|Case|Expected|Observed|Unique|Status|
|---|---|---|---|---|---|
|v4|control_FIBER|FIBER|FIBER|8|PASS|
|v4|control_CELLULAR|CELLULAR|CELLULAR|8|PASS|
|v4|C01|DSL|DSL|8|PASS|
|v4|C02|DENY|NONE|0|PASS|
|v4|C03|FIBER|FIBER|8|PASS|
|v6|control_FIBER|FIBER|FIBER|8|PASS|
|v6|control_CELLULAR|CELLULAR|CELLULAR|8|PASS|
|v6|C01|DSL|DSL|8|PASS|
|v6|C02|DENY|NONE|0|PASS|
|v6|C03|FIBER|FIBER|8|PASS|

[B2A_observations.csv](B2A_observations.csv)

مرجع مقایسه V4_MODEL.json و COMPARISON.csv است. در C02 پیوستگی و اختلاف شمارنده‌ها ملاک است. کلیدهای مسیر شمارندهٔ پذیرش‌اند، tx_ خروج مجازی و peer_ ورود به سمت مقابل‌اند. تعداد دریافت‌نشده در مقصد در حالت منع باید هشت باشد. این آزمون فقط بسته‌های ساختگی شبکهٔ مجازی را می‌سنجد. هر هشدار copytoram باز است. هیچ ادعایی دربارهٔ مودم، بازیابی، تجمیع یا تداوم نشست نداریم.

Local audit D:\HomeNetFlow\progress\local-ded86f7c0d
