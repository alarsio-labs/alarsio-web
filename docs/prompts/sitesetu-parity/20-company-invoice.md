# C8 · GST invoice to the client

```text
autopilot. Issue #482. Task C8: company invoice with GST (an add-on). Follow the shared rules in docs/prompts/sitesetu-parity/00-README.md. Do not stop until it is merged, unless truly blocked.

Read ADR-090 and the organisation and site details (GSTIN fields may need adding).

Goal: the owner or accountant makes an invoice to the client for a site: lines (description, quantity, unit, rate), GST % with CGST/SGST or IGST, totals in words, numbering per organisation and financial year, PDF and Print.
- Issued invoices are never edited; a correction is a credit note. Drafts can change.
- Write the GST rule choices in a short ADR. Do not claim e-invoicing.

Done when: tests cover totals and rounding, intra and inter-state GST, numbering, credit notes, roles and a hidden-amounts user.
```
