# اکوسیستم AI Agent، Skill، Plugin و MCP

این فهرست منابع چند اکوسیستم را جمع می‌کند. قرار نیست همه را نصب کنیم؛ Codex ابزار اصلی است و سایر منابع برای الگو، بررسی متقابل یا استفاده موردی هستند.

## استاندارد مشترک Agent Skills
- Agent Skills: https://agentskills.io/
- Skill معمولاً پوشه‌ای شامل `SKILL.md` با frontmatter و در صورت نیاز `scripts/`, `references/`, `assets/` است.
- Codex پروژه‌ای: `.agents/skills/<name>/SKILL.md`
- Claude Code: `.claude/skills/`
- Copilot: `.github/skills/` یا `.agents/skills/`
- Gemini CLI از Agent Skills و Extensions پشتیبانی می‌کند.
- Skill یک دستورالعمل است، نه sandbox؛ اسکریپت‌هایش باید جداگانه بررسی شوند.

## OpenAI / Codex
- Codex CLI: https://github.com/openai/codex
- OpenAI Plugins (مرجع رسمی نمونه Plugin): https://github.com/openai/plugins
- OpenAI Docs MCP (فقط‌خواندنی): https://developers.openai.com/learn/docs-mcp
- Codex Customization: https://learn.chatgpt.com/docs/customization/overview
- Codex Subagents: https://learn.chatgpt.com/docs/agent-configuration/subagents
- Skills: https://developers.openai.com/plugins/concepts/skills
- Plugins: https://developers.openai.com/plugins/concepts/plugins
- OpenAI Agents SDK: https://github.com/openai/openai-agents-python
- مخزن قدیمی `openai/skills` deprecated شده؛ برای نمونه‌های جدید OpenAI Plugins را ترجیح بده.

## Anthropic / Claude
- Claude Code: https://docs.anthropic.com/en/docs/claude-code
- Anthropic Agent Skills: https://github.com/anthropics/skills
- Claude Code plugins: https://docs.anthropic.com/en/docs/claude-code/plugins
- Subagents: https://docs.anthropic.com/en/docs/claude-code/sub-agents
- Hooks: https://docs.anthropic.com/en/docs/claude-code/hooks
- Skillهای Anthropic نمونه‌اند؛ مجوز و کد هر Skill را جدا بررسی کن.

## Google / Gemini
- Gemini CLI: https://github.com/google-gemini/gemini-cli
- Gemini CLI Extensions: https://geminicli.com/docs/extensions/
- Google Gemini Skills: https://github.com/google-gemini/gemini-skills
- Google Agents CLI: https://github.com/google/agents-cli
- Extensions می‌توانند MCP، skill، hook، command و subagent بسته‌بندی کنند.

## GitHub Copilot
- Custom Agents: https://docs.github.com/en/copilot/concepts/customizations/custom-agents
- Customization cheat sheet: https://docs.github.com/en/copilot/reference/customization-cheat-sheet
- Agent profiles: `.github/agents/*.agent.md`
- Repository instructions: `.github/copilot-instructions.md`
- Skills: `.github/skills/` یا `.agents/skills/`

## Cross-harness coding agents
- Cursor: https://www.cursor.com/
- OpenCode: https://github.com/anomalyco/opencode
- Cline: https://github.com/cline/cline
- OpenHands: https://github.com/All-Hands-AI/OpenHands
- Aider: https://github.com/Aider-AI/aider
- Goose: https://github.com/block/goose
- Qwen Code: https://github.com/QwenLM/qwen-code
- Pi coding agent: https://github.com/badlogic/pi-mono

این‌ها را هم‌زمان روی یک Working Tree با write permission اجرا نکن. اگر برای second opinion استفاده شدند، در clone/worktree جدا و read-only باشند.

## کاتالوگ‌های Agent و Skill
- wshobson/agents: https://github.com/wshobson/agents
  - هنگام بررسی: 93 Plugin، 199 Agent، 185 Skill و 103 Command اعلام شده بود؛ تعدادها تغییر می‌کنند.
  - چند harness را هدف می‌گیرد؛ adapterها و محدودیت هر harness را بخوان.
- VoltAgent/awesome-agent-skills: https://github.com/VoltAgent/awesome-agent-skills
  - کاتالوگ بزرگ جامعه‌محور؛ تعداد و کیفیت متغیر است.
- Anthropic skills: https://github.com/anthropics/skills
- Google Gemini skills: https://github.com/google-gemini/gemini-skills
- awesome-mcp-servers: https://github.com/punkpeye/awesome-mcp-servers
- MCP Registry: https://registry.modelcontextprotocol.io/

## روش‌های توسعه
- Superpowers: https://github.com/obra/superpowers
  - Brainstorming، plan، TDD، subagent-driven development، review و Git Worktrees.
- GitHub Spec Kit: https://github.com/github/spec-kit
  - Specify → Plan → Tasks → Implement → Converge.
- BMAD Method: https://github.com/bmad-code-org/BMAD-METHOD
  - فرآیند توسعه با نقش‌ها و مراحل تخصصی؛ برای شروع ممکن است سنگین باشد.
- فقط یکی را به‌عنوان روش اصلی انتخاب کن؛ نصب هم‌زمان چند چارچوب workflow می‌تواند دستورهای متناقض بسازد.

## Codebase intelligence
- Graphify: https://github.com/Graphify-Labs/graphify
  - تبدیل کد، docs، schema و config به knowledge graph؛ CLI محلی و MCP اختیاری.
  - پیشنهاد: ابتدا local CLI و بدون Cloud.
- Context7: https://context7.com/
  - مستندات نسخه‌محور کتابخانه‌ها و APIها.
- Sourcegraph: https://sourcegraph.com/
- OpenGrok: https://github.com/oracle/opengrok

## Agent frameworks — فعلاً برای ساخت خود محصول لازم نیستند
- OpenAI Agents SDK: https://github.com/openai/openai-agents-python
- LangGraph: https://github.com/langchain-ai/langgraph
- CrewAI: https://github.com/crewAIInc/crewAI
- Google ADK: https://github.com/google/adk-python
- AutoGen: https://github.com/microsoft/autogen
- LlamaIndex: https://github.com/run-llama/llama_index

این‌ها برای ساخت یک برنامه Agent اختصاصی‌اند، نه برای روشن‌کردن Subagentهای Codex. فعلاً نصب نکن.

## Evaluation / Observability
- Promptfoo: https://github.com/promptfoo/promptfoo
- Inspect AI: https://github.com/UKGovernmentBEIS/inspect_ai
- DeepEval: https://github.com/confident-ai/deepeval
- Langfuse: https://github.com/langfuse/langfuse
- Arize Phoenix: https://github.com/Arize-ai/phoenix

برای فاز اول لازم نیست. ابتدا تست‌های قطعی نرم‌افزار و review انسانی را درست کن.
