# MCPها و افزونه‌های پیشنهادی

## شروع پیشنهادی
| نام | نوع | پیشنهاد |
|---|---|---|
| OpenAI Developer Docs MCP | Remote, read-only docs | فعال در config نمونه |
| Graphify Local CLI | Local code graph | نصب اختیاری پس از بررسی |
| Context7 | Docs MCP | اختیاری |
| GitHub MCP Server | Remote tools | فقط Read-only، در صورت نیاز |

## Graphify
Repository: https://github.com/Graphify-Labs/graphify

نصب محلی پیشنهادی (پس از تأیید):
```bash
uv tool install graphifyy
graphify install --project --platform codex
```
سپس:
```bash
graphify .
graphify query "Map the major modules and their dependencies"
```
Graphify Cloud اختیاری است و ممکن است نیازمند index کردن repo در سرویس میزبانی‌شده باشد. برای Firmware Vendor، secrets یا کد خصوصی، Local CLI را ترجیح بده و قبل از Cloud upload سیاست داده را بررسی کن.

## OpenAI Developer Docs MCP
```bash
codex mcp add openaiDeveloperDocs --url https://developers.openai.com/mcp
codex mcp list
```
این سرویس مستندات را می‌خواند؛ برای API calls یا تغییر پروژه نیست.

## Context7
Website: https://context7.com/
GitHub: https://github.com/upstash/context7
فقط وقتی نصب کن که مستندات نسخه‌محور لازم است. توکن را داخل repo قرار نده.

## GitHub MCP
Official repository: https://github.com/github/github-mcp-server
اگر لازم شد:
- فقط repoهای پروژه را allowlist کن.
- ابتدا فقط read scopes.
- ابزارهای write/merge/delete/comment را فعال نکن.
- توکن را در secret manager یا environment variable نگه دار.
- Tool annotations به‌تنهایی enforcement نیستند؛ مجوز سمت سرور را بررسی کن.

## فعلاً ممنوع/غیرضروری
Shell/terminal MCP عمومی، Filesystem MCP روی کل Home/درایو، SSH MCP به مودم، MCP مدیریت سرور با admin، Browser MCP با session شخصی و MCP ناشناس از فهرست‌های عمومی.
هر MCP مرز اعتماد جدید است؛ فقط برای workflow مشخص اضافه شود.
