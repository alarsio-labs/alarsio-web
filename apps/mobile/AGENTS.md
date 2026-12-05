This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md


# Alarsio GitHub preference

For `C:\Desktop\alarsio-web` (Alarsio), the user pre-authorizes Git and GitHub CLI work for the requested task: branch, commit, push, open a PR, and merge with `gh pr merge --admin --merge`. Do not ask before each command.

- Branch from updated `main`. Confirm the branch before each commit. Maximum 3 PRs per task, each with several small commits.
- No `Co-Authored-By` line and no "Generated with" line in any commit, PR or issue. This is absolute.
- Reviewers on every PR: `Nikhil04-ai` and `Anuradhatiwari01`. Ishant has left the team and no longer contributes. His modules (Identity & Access, Workforce) are covered by Manish. The team table in `CLAUDE.md` is out of date; report it, do not edit it.
- Before each push run `git log origin/main..HEAD` and `git diff origin/main --stat` and check them.
- Merge only after local `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm preflight` pass. Do not wait for pending CI; if CI already failed, fix it first.
- After the last merge: pull `main`, delete merged branches, confirm a clean tree.
- Stop only for the audit summary and for ADR decisions: ask all decisions in one message, recommendation first.
- Final report is short: PR links, before/after numbers, what is not verified, what needs Manish.
