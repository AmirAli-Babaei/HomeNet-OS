# تیم پیشنهادی

جلسه اصلی Codex = Lead Architect. ده Custom Agent تعریف می‌شوند، اما حداکثر چهار کار هم‌زمان.

| Agent | مسئولیت | حالت |
|---|---|---|
| research_coordinator | جمع‌بندی منابع و هماهنگی | read-only |
| x28_specialist | شواهد اختصاصی X28 | read-only |
| d5h_specialist | شواهد اختصاصی D5H | read-only |
| firmware_analyst | تحلیل ایستای باینری | read-only |
| lab_simulation_engineer | طراحی QEMU/Container/mock | read-only تا تأیید |
| network_engineer | طراحی تست شبکه مجازی | read-only تا تأیید |
| security_reviewer | بررسی مستقل امنیت | read-only |
| recovery_reviewer | بررسی مستقل بازیابی | read-only |
| qa_engineer | تست محلی | write فقط با تأیید |
| build_release_engineer | Build provenance و release gate | write فقط با تأیید |
| documentation_engineer | مستندسازی | write فقط با تأیید |

تحقیق D5H و X28 مستقل بماند. یک ایجنت مالک هر فایل در هر لحظه باشد. Review توسط همان ایجنتی که تغییر را نوشته مستقل محسوب نمی‌شود.
