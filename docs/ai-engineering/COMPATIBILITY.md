# سازگاری فایل‌ها بین اکوسیستم‌های Agent

| مفهوم | Codex | Claude Code | Gemini CLI | GitHub Copilot |
|---|---|---|---|---|
| دستورالعمل پروژه | `AGENTS.md` | `CLAUDE.md` | `GEMINI.md` | `.github/copilot-instructions.md` و AGENTS.md |
| Skill | `.agents/skills/*/SKILL.md` | `.claude/skills/` | Agent Skills / extensions | `.github/skills/` یا `.agents/skills/` |
| Custom Agent | `.codex/agents/*.toml` | `.claude/agents/*.md` | subagents/extensions | `.github/agents/*.agent.md` |
| MCP | project/global config | `claude mcp` | `gemini mcp` / extensions | MCP config |
| Hooks/plugins | قابلیت‌های پشتیبانی‌شده | hooks/plugins | extensions/hooks | hooks/plugins با تفاوت محیط |

## تصمیم HomeNet OS
- Codex تنها harness اصلی در فاز اول.
- Skillها در `.agents/skills/` برای قابلیت انتقال نگهداری شوند.
- Agent profileها native Codex TOML باشند.
- برای Claude/Gemini/Copilot بعداً adapter جدا بساز؛ فایل Codex را به‌زور تبدیل نکن.
- دو harness را هم‌زمان روی یک working tree با write permission اجرا نکن.
