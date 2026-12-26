# B2 · Org module switches

```text
autopilot. Issue #467. Task B2: switch add-on modules on or off per organisation. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read ADR-090, the #406 hide-amounts work (20261225100000_identity_hide_amounts.sql, set_hide_amounts, can_see_amounts) as the pattern for an owner-set, per-organisation Identity setting, and the B1 shell.

Goal: the owner opens Settings and switches each add-on module on or off. Off means: hidden in the web sidebar and on the phone, and its writes refused by the server.
- One Identity table or column set and a helper such as module_enabled(org, module) that later modules call in RLS and in their write functions.
- Core modules cannot be switched off.
- The phone pulls the switches and hides switched-off modules.

Done when: tests prove a switched-off module is hidden and refused, and switching back on restores it with no data lost.
```
