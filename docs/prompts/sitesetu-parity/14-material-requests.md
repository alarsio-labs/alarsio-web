# C2 · Material requests

```text
autopilot. Issue #476. Task C2: finish material requests (an add-on). Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read the existing material request code behind a flag (search the repo for material_request), the Materials module, payment requests (#417, #422) as the pattern for ask, decide and status on the phone, and ADR-090.

Goal: a supervisor asks for material (item, quantity, needed by, note, photo) offline. The office approves, marks it sent or declines. The supervisor sees the status. Received material still enters through the existing receipt flow, linked to the request.
- Company menu "Material requests" with Requested / Pending / Done counts.

Done when: tests cover offline ask, each decision, the link to a receipt, the module switch, and roles.
```
