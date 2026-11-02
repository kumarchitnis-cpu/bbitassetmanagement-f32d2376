# Verify invoice upload & scan, and show asset details

## Current state (verified from code)
- The Invoices tab already has "Upload Invoice" with an "Upload & Scan" flow: file is uploaded to the workspace documents store, then the AI scan (Lovable AI, no key needed) extracts fields.
- The AI extraction prompt already returns every field requested: invoice number, PO number, date, currency, total; supplier, line items (description, HSN, quantity, unit price); bank details (name, account, IFSC, branch); asset details (manufacturer/make, model, serial number). Confidence and a review reason gate the status (Under review vs Pending).
- The upload modal shows all extracted fields for review before saving, and the register table shows invoice number, PO, supplier, date, HSN, quantity, unit price, total, and bank details.

## Gaps to fix
1. The saved invoice's details dialog (click an invoice number) shows line items and bank details but **not asset details (make, model, serial)**. Add an "Asset details" section to the dialog.
2. End-to-end verification has not been done for this exact field list.

## Steps
1. Add an "Asset details" section to the invoice details dialog, listing make · model · serial for each extracted asset.
2. Build a test invoice image containing every requested field (supplier, invoice no, PO, date, currency, total, line items with HSN/qty/unit price, bank details with IFSC and branch, asset make/model/serial).
3. Sign in to the preview, open Invoices → Upload Invoice → Upload & Scan with the test file, and confirm the extraction returns every field correctly.
4. Save it to the register, reopen the details dialog, and confirm line items, bank details, and the new asset-details section all display.
5. Run any project tests relevant to invoices; fix any failures found during verification.

## Not changing
- Sign-in, backend, roles, or existing invoice data stay as they are.
