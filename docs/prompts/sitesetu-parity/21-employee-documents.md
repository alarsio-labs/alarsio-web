# C9 · Employee documents (DPDP)

```text
autopilot. Issue #483. Task C9: worker documents, after a security review. Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read ADR-090's DPDP section, docs/SECURITY.md, docs/RETENTION.md, and the money photos bucket (#449) as the storage pattern.

Step 1, then stop and report if anything is unclear: write a DPDP ADR (purpose, consent from the worker, who may see, masked numbers, retention and deletion when a worker leaves or the organisation closes) and run /security-review on the design.
Step 2: a private bucket for Aadhaar, PAN and bank proof photos; owner-only by default; numbers stored masked (last 4) unless the ADR says otherwise; uploads from the web worker page's Documents tab; deletion with the worker's erase flow.

Done when: tests prove no other role or organisation can read a document, deletion removes the file and the row, and the security review findings are fixed.
```
