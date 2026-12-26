# B9 · Phone: site tabs, More grid, summary cards

```text
autopilot. Issue #474. Task B9: phone structure pass. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/mobile/src/app/(tabs)/_layout.tsx, SitesScreen, HomeScreen, the site screens (attendance, materials, cash, parties, advances, reports), apps/mobile/src/ui/, and the B2 module switches.

Goal, like SiteSetu's app, in our look:
- Opening a site gives site tabs: Home, Workers, Parties, More, DPR.
- More is a grid grouped as Money, Stock and machines, Team and work, showing only switched-on modules the role may use.
- Each list screen has a summary card on top and a floating Add button.
- Every field entry still takes 3 taps or fewer and saves offline.

Done when: jest tests cover the module grid per role and switch, and tap counts for attendance, material and cash entries are unchanged or fewer. List what a tester should check on a real phone.
```
