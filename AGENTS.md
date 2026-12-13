<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Alarsio: rules for coding agents

`CLAUDE.md` is the project rules file. Read it first, then `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `docs/DECISIONS-INDEX.md`, `docs/WORKFLOW.md` and `docs/SECURITY.md`. Read only the ADRs the work cites.

## Setup
- Work in the repo root. Use the pnpm version in `package.json` `packageManager`. Run tasks through `pnpm` / `turbo`, never inside an app folder.
- One task per session. Branch from updated `main`. Do not touch files in `docs/audit/` that are not yours.

## Hard limits
- No service-role key. RLS is never disabled or worked around. No secrets in git (`.env.example` placeholders only).
- Field capture must not lose data on a weak or dropped signal (rule 6, ADR-084); do not remove the outbox or sync. Four roles only: `owner`, `project_manager`, `supervisor`, `accountant`. One writer per table. No MVP module reads a later-release module.
- A new library, table, flow or module needs a short spec and an ADR (`docs/DECISIONS.md` and the index) before code. If a change may be a tenth module, stop and ask.
- Migrations: a new file, LF line endings, never edit a merged one, never apply to production. List such steps in the PR body under "needs owner".

## Checks and honesty
- Before a commit: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm preflight`. Add `pnpm test:db` if a migration changed; run `docker info` first and skip DB tests if Docker is down.
- Search the diff for `service_role` and for edits to merged migrations (the Claude hooks do not run for other agents).
- Never claim a test or a number you did not run. If a tool or device is missing, give the exact command and write "not measured".
- Stage files by name. Commits: imperative subject, one logical change each. Keep diffs small.

