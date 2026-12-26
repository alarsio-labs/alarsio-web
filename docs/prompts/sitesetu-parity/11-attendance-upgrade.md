# B8 · Mark attendance filters, search, hours

```text
autopilot. Issue #473. Task B8: upgrade marking attendance on web and phone. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read apps/web/src/app/(app)/attendance and attendance/[id], the phone DayRegisterScreen and WorkerMonthScreen, overtime (#409) and gang marking (#408).

Goal, like SiteSetu's Mark Attendance:
- A date stepper, "Mark all present", filters All / Not marked / Present / Paid leave, and search by name, worker ID or father's name.
- Each row shows Direct or the contractor's name, and an Hours button for overtime.
- Phone: the same filters and search, still one tap per worker and offline.

Done when: tests cover the filters, search and offline marking, and the phone still marks a worker in one tap.
```
