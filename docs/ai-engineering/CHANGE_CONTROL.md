# کنترل تغییرات و Git

1. پیش از هر کار: `git status --short`.
2. هیچ تغییر بدون Task و Acceptance Criteria.
3. تحقیق و Review روی branch اصلی فقط read-only.
4. پیاده‌سازی در branch یا worktree مستقل.
5. هر agent فقط فایل‌هایی را تغییر دهد که به او واگذار شده‌اند.
6. قبل از merge: tests، lint/static analysis، security review، change-impact review و docs update.
7. تغییر در update/boot/partition/recovery: Recovery Gate اجباری.
8. Release: hash، SBOM، provenance، version، changelog و human approval.
9. هیچ commit/merge/push یا انتشار بدون تأیید مالک.
