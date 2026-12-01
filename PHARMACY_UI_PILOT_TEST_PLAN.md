# Pharmacy UI Test and Pilot-Readiness Plan

## 1. Purpose and release rule

This plan is the execution checklist for validating the complete Pharmacy user interface before launch. It covers the Pharmacy Checkout, prescription desk (Till), setup, reports, and the shared product, batch, returns, POS-session, and navigation surfaces that Pharmacy depends on.

**No stage may be skipped.** Run each stage in order, record its evidence, obtain its required sign-off, and only then start the next stage. A stage is not passed because its screen renders or because an automated test passes: the pilot user must complete the listed workflows against a controlled test tenant and the expected persisted results must be checked. Any failed, blocked, or untested item holds the stage and every later stage.

This is a test plan, not evidence that the tests or a live pilot have already passed. Do not treat UI setup as proof of medicine registration, pharmacist licensing, insurer authorization, clinical safety, cold-chain compliance, or fiscal acceptance. Obtain the applicable organizational and regulatory approvals before any production dispensing.

## 2. Scope and application map

| Surface | Route / entry | Main pilot focus |
|---|---|---|
| Pharmacy Checkout | `/pos/pharmacy/checkout` | Medicine shelf, basket, payment, sales, claims, held sales, returns, reports/tools |
| Prescription desk | `/pos/pharmacy/till` | Patient and prescription intake, pharmacist review, dispense, labels |
| Pharmacy reports | `/pos/pharmacy/reports` | Date filters, operational reports, exports, controlled ledger, reconciliation |
| Pharmacy setup | `/pos/admin/pharmacy-setup` | Pharmacy profile, branches, staff registration, cold storage, insurers/formulary |
| Product form | Product catalogue create/edit | Medicine classification, identifiers, safety metadata, sell units and pricing |
| Batch register | Stock > Batches | Expiry, quarantine, recall, price ceilings, customer recall trace |
| POS session and register | POS session/register flows | Register binding, cashier PIN, shift state, idle lock and permissions |

Review these source files when logging defects or confirming which control was tested:

- [PharmacyCheckoutPage.tsx](src/app/pages/pos/PharmacyCheckoutPage.tsx)
- [PharmacyTillPage.tsx](src/app/pages/pos/PharmacyTillPage.tsx)
- [PharmacySetupPage.tsx](src/app/pages/pos/PharmacySetupPage.tsx)
- [PharmacyReportsPage.tsx](src/app/pages/pos/PharmacyReportsPage.tsx)
- [PharmacyTransactionHistoryDialog.tsx](src/app/pages/pos/PharmacyTransactionHistoryDialog.tsx)
- [ProductFormPage.tsx](src/app/pages/ProductFormPage.tsx)
- [BatchesPage.tsx](src/app/pages/BatchesPage.tsx)
- [ReturnedItemsDialog.tsx](src/app/components/ReturnedItemsDialog.tsx)
- [App.tsx](src/app/App.tsx) (routes and route guards)

## 3. Safety, privacy, and pilot rules

1. Use a non-production tenant, test register, and synthetic patient, prescriber, prescription, insurer, and medicine records. Do not enter real patient identifiers or clinical records into screenshots, recordings, bug reports, exports, or test evidence.
2. Do not dispense, sell, refund, or transmit real transactions during UI testing. Use test payments and fiscal/insurer sandboxes where available. Clearly label any simulated integration result.
3. Use a pharmacist-approved test script and test medicines. Clinical interaction, substitution, dosage, controlled-medicine, and allergy checks are UI/system checks only; a qualified pharmacist owns clinical interpretation and approval.
4. Do not use a controlled medicine in a live workflow. Exercise controlled-medicine UI only with an authorized, synthetic test record and approved test process. If there is no approved test process, mark that scenario **BLOCKED**; do not substitute a live record.
5. Any suspected wrong-patient display, unauthorized access, unsafe medicine availability, incorrect quantity/price, missing audit record, or privacy exposure is an immediate **STOP**. Preserve sanitized evidence, notify the designated owner, and do not continue the stage.
6. Test each role using its own account. Do not use an administrator account to claim that cashier or pharmacist permissions work.
7. Record real results only. Do not mark “pass” based on expected behavior, code inspection, or a mocked unit test.

## 4. Roles, devices, and seeded test data

### Required pilot roles

Create and verify these users in the test tenant before Stage 1. Map them to actual tenant roles and permissions; do not assume the names below exist as literal role names.

| Pilot actor | Minimum purpose |
|---|---|
| Pharmacy administrator | Configure settings, branches, pharmacists, insurers and formulary; cannot bypass required approvals in the test |
| Registered pharmacist | Review prescriptions, document decisions, dispense and use pharmacist-only tools |
| Cashier | Search medicines and complete only the checkout actions granted to the cashier role |
| Shift manager | Approve only manager-gated discounts/overrides and perform assigned till duties |
| Stock operator | Review batches, receive/adjust stock, quarantine and recall only with assigned stock permissions |
| Report-only user | View permitted reports and exports without performing sales, configuration or stock mutations |
| Unauthorized user | Verify direct-route denial and that hidden/disabled actions cannot be invoked through the UI |

### Minimum synthetic fixtures

- At least two branches and warehouses, including one Pharmacy register and one non-Pharmacy register for isolation checks.
- One active register with an open test shift, and a separate closed/locked session for guard tests.
- Medicines covering OTC and prescription-required status; single-ingredient and combination products; multiple dosage forms; one restricted test medicine; one cold-chain medicine; one product with multiple selling units; and one item with a configured regulated price ceiling.
- Batch fixtures covering normal stock, near-expiry, expired, quarantined, recalled, and cold-chain excursion stock. Include separate lots so one state cannot contaminate another test.
- Synthetic patients: new, existing with no clinical warnings, allergy/history warning, and duplicate-search candidates.
- Synthetic prescriptions: valid, incomplete, expired, already filled, held, rejected, partially dispensable, and containing more than one line.
- Test prescribers, insurer/provider and formulary entries, membership/claim responses, test payment tenders, and a manager account eligible for an approval prompt.
- A controlled-medicine test fixture only if the organization has authorized the controlled-stock sandbox procedure.

Record fixture IDs in a restricted test record, not in this guide. Keep screenshots and exports free of real personal data.

### Device and browser coverage

At minimum, execute each stage on the supported desktop browser and one supported mobile/tablet viewport. For cashier-facing stages, also test the actual supported scanner, receipt printer, label printer, and payment terminal or approved simulator. Record OS, browser/version, viewport, printer/scanner model, and integration mode. Verify keyboard-only operation for every workflow that can be completed without a touch device.

## 5. Evidence and stage tracking

Create one execution record per stage and pilot run. Use the same execution ID across screenshots, sanitized recordings, API/audit verification, and defect tickets.

```text
Execution ID:
Tenant/environment:
Build/version:
Stage and scenario IDs:
Date/time and timezone:
Pilot operator / role:
Observer / sign-off owner:
Device, browser, viewport, peripherals:
Synthetic fixture IDs:
Steps completed:
Expected result:
Observed result:
Persisted result / audit evidence:
Evidence links (sanitized):
Defect IDs:
Result: PASS / FAIL / BLOCKED
Sign-off:
```

### Required decision rules

- **PASS:** All listed actions work; validation and permission outcomes match expectations; records persist correctly; no unresolved release-blocking defect; evidence and required sign-offs exist.
- **FAIL:** Any observable outcome is wrong, inconsistent, unsafe, or not persisted. Stop the stage, log a defect, retest the failed scenario after the fix, and rerun any dependent scenario.
- **BLOCKED:** Environment, permission, approved test data, external sandbox, or policy prerequisite is unavailable. Record the blocker and owner. A blocked item is not a pass and does not permit progression.
- **N/A:** Allowed only when the named owner documents why the feature is not enabled for this tenant and approves the exclusion. Do not use N/A to avoid testing a feature that is enabled.

**Stage gate:** Every scenario is PASS or explicitly approved N/A, every defect is dispositioned, evidence is attached, and the named stage owner signs off. No “conditional pass” moves the pilot forward.

## 6. Existing automated-test baseline (not pilot sign-off)

The following focused tests were found during plan preparation. They are useful regression checks but do not cover every field, branch, role, device, integration, or failure state in this plan. No test run or pilot execution is claimed by this document.

| Existing test | Coverage observed |
|---|---|
| [PharmacyCheckoutPage.test.tsx](src/app/pages/pos/PharmacyCheckoutPage.test.tsx) | 21 tests; checkout behaviors include manager discount approval and sale payload handling |
| [PharmacyTillPage.test.tsx](src/app/pages/pos/PharmacyTillPage.test.tsx) | 8 tests; prescription desk focused behavior |
| [PharmacyReportsPage.test.tsx](src/app/pages/pos/PharmacyReportsPage.test.tsx) | 5 tests; report loading/date controls, report values and company reports without an active till session |
| [PharmacySetupPage.test.tsx](src/app/pages/pos/PharmacySetupPage.test.tsx) | 1 test; records cold-storage temperature and displays an excursion result |
| [PharmacyTillRoute.test.tsx](src/app/pages/pos/PharmacyTillRoute.test.tsx) | 2 route tests |
| [ReturnedItemsDialog.test.tsx](src/app/components/ReturnedItemsDialog.test.tsx) | 1 test; current/legacy goods returns and original invoice references |
| [BatchesPage.test.tsx](src/app/pages/BatchesPage.test.tsx) | 1 test; recall trace pagination |
| [GlobalPosGuard.test.tsx](src/app/pos-auth/GlobalPosGuard.test.tsx) | 9 tests; Pharmacy checkout idle lock and reports guard behavior |
| [posNavigation.test.ts](src/app/layout/posNavigation.test.ts) | Pharmacy navigation order and route checks |
| [posAuthService.test.ts](src/services/posAuthService.test.ts) | Service-level Pharmacy cold-chain request coverage among other POS service tests |

No `ProductFormPage.test.tsx` was found in the inspected source tree. No dedicated UI test for the full Pharmacy setup, all Checkout dialogs, or all batch recall/quarantine controls was identified. Confirm the current test inventory before each release candidate; test-file counts can change.

## 7. Stage-by-stage execution

### Stage 0 — Test environment and safety readiness

**Pilot:** Administrator and observer perform a dry run using only synthetic fixtures. No sale or dispensing is completed.

- [ ] Confirm environment is non-production and visibly identifiable as test.
- [ ] Verify build/version, tenant, branch, Pharmacy register, timezone, currency and test integration endpoints.
- [ ] Confirm seeded fixtures exist and are isolated from production data.
- [ ] Confirm operator roles, permissions, pharmacist registration status, test payment and fiscal modes.
- [ ] Confirm supported desktop and mobile/tablet devices and peripherals are available.
- [ ] Confirm privacy-safe evidence capture, incident contact, defect tracker and approved clinical test script.
- [ ] Ensure test workflow cannot email, text, charge, submit claims to real insurers, or submit real fiscal transactions.

**Pass gate:** Environment owner, Pharmacy owner, security/privacy owner and pilot lead approve the test environment and data handling. Any missing test-mode protection blocks all later stages.

### Stage 1 — Sign-in, route access, navigation and session guards

**Pilot:** Each role signs in separately and follows its authorized Pharmacy navigation paths, including a direct URL attempt for restricted pages.

- [ ] Verify Pharmacy launcher/section entries and their displayed names; open Checkout, prescription desk, reports and setup from the expected navigation.
- [ ] Verify permitted roles can open only their assigned routes; unauthorized users receive the expected denial/redirect and no protected data flashes before the guard.
- [ ] Verify direct navigation to `/pos/pharmacy/checkout`, `/pos/pharmacy/till`, `/pos/pharmacy/reports` and `/pos/admin/pharmacy-setup` respects route permissions and required session state.
- [ ] Verify an unbound or wrong-type register cannot operate the Pharmacy checkout or prescription desk as if it were a Pharmacy register.
- [ ] Verify signed-out/expired/locked session states, PIN unlock, session recovery, explicit sign-out and navigation back into Pharmacy.
- [ ] Verify idle lock activates on Checkout as configured, returns the cashier to the PIN screen, and does not end the underlying session unexpectedly.
- [ ] Verify reports remain accessible according to the report role/session rules; do not infer cashier-session behavior from report access.
- [ ] Verify browser refresh, back/forward, duplicate tab, and expired-token/error states do not bypass access checks or lose an in-progress transaction silently.
- [ ] Verify section/sidebar changes, top/bottom navigation, focus order, page titles, loading states, no-data states and error/retry actions.

**Pass gate:** Each role’s permitted and denied paths are recorded, no unauthorized route/data access is observed, and register/session recovery is understood by the pilot users.

### Stage 2 — Pharmacy setup, branch configuration and readiness metadata

**Pilot:** Pharmacy administrator configures a test branch, a test pharmacist, an insurer/formulary entry and a cold-storage unit; pharmacist verifies the displayed readiness state.

#### Pharmacy profile and settings

- [ ] Open each profile field; enter, save, reload and verify persistence for pharmacy license number, license issuer, license expiry, responsible pharmacist name, responsible pharmacist ID, premises permit, controlled-medicine authorization and privacy-notice setting.
- [ ] Check empty, whitespace-only, malformed date, past expiry, boundary date and long-value behavior where applicable. Confirm the UI explains invalid or incomplete values and never implies external verification that has not occurred.
- [ ] Verify review status (including draft and any available review state), updated-by metadata, saved timestamp, branch restrictions and register restrictions.
- [ ] Verify save, cancel/navigation away, reload, server error, retry and duplicate submit behavior.

#### Branch profiles, registrations, insurers and formulary

- [ ] For every branch-profile input shown, test add/edit, required fields, selection controls, save/cancel, reload and cross-branch isolation. Verify branch-specific providers, price lists, register restrictions and any pharmacist association are not accidentally shared with another branch.
- [ ] For pharmacist registrations, test staff selection, registration/license identifier, issuer, expiry and status/review actions that the current UI exposes. Confirm invalid, expired, unverified and inactive staff are clearly differentiated and cannot be mistaken for currently authorized staff.
- [ ] For each insurer/provider form field, test provider name/code, contact or claim configuration fields exposed by the UI, active/inactive state and any required identifier. Validate duplicate provider handling and editing without losing linked formulary rows.
- [ ] For each formulary row, test provider, medicine/product, insurer code, coverage/benefit or price fields exposed by the UI, effective dates/status and save/update behavior. Verify unknown medicines and inactive providers are handled safely.
- [ ] Verify insurer/formulary setup does not itself claim that a real insurer contract or coverage determination is valid.

#### Cold-storage unit and temperature records

- [ ] Test warehouse, unit code, unit name, minimum temperature, maximum temperature, maximum logging interval and active/inactive state.
- [ ] Save valid range and verify reload; attempt blank/duplicate code, missing warehouse, minimum equal to/above maximum, non-numeric temperature, and invalid interval.
- [ ] Record a normal reading and readings below/at/within/at/above thresholds. Check timestamp, operator attribution, unit association and resulting status.
- [ ] Record an excursion and verify warning visibility, affected batch quarantine, count, reason, audit history and that the affected stock is not available for sale.
- [ ] Test excursion resolution reason/notes, resolve and cancel actions, wrong-unit selection, retry/error, and permissions. Confirm resolution does not silently release stock that still requires review.
- [ ] Verify temperature log history, ordering, empty/loading/error states and any pagination or refresh actions.

#### Safety and related links/cards

- [ ] Open every returns, safety, regulatory or help link/card shown in setup; verify destination, back navigation and no broken link.
- [ ] Verify status cards distinguish configured, missing, expired, pending review and externally unverified data.
- [ ] Verify all dialogs/popovers close with their close control, cancel action, Escape where supported, and outside click where permitted; unsaved form state must not be silently saved.

**Pass gate:** Pharmacy administrator and registered pharmacist sign off each enabled configuration area. Any unresolved license/expiry or cold-chain state blocks its dependent pilot workflow.

### Stage 3 — Medicine catalogue, batch receipt and stock safety

**Pilot:** Stock operator and pharmacist create/review synthetic medicine records, receive test lots, and demonstrate that unsafe stock is excluded from sellable stock.

#### Product form fields

Test every visible field, selection, checkbox and save/cancel action in both create and edit mode. Confirm that existing Pharmacy classification lock behavior is understandable and does not corrupt existing stock tracking.

- [ ] Shared identity/commerce inputs: product name, SKU, barcode, alternate barcodes, image URL/image list, barcode type, category, unit of measure, supplier and description.
- [ ] Pharmacy classification toggle; verify enabling it forces the intended batch/stock-tracking behavior, and existing Pharmacy medicine classification remains protected as designed.
- [ ] Pharmacy text/date/number inputs: generic name, brand name, manufacturer, strength, route, pack size, storage temperature, monitored cold-storage unit code, Rwanda FDA registration number, registration expiry, dispensing limit, minimum stock, maximum stock, regulated price ceiling per base unit, substitution group, ATC code, ATC classification name, therapeutic category and pharmacological category.
- [ ] Ingredient editor: add up to the supported limit, enter ingredient name and strength, edit each row, remove a row, save/reload combination ingredients, and verify an empty ingredient list is handled intentionally.
- [ ] Pharmacy selectors: dosage form and prescription status (OTC, prescription required, restricted medicine).
- [ ] Pharmacy safety warning; test normal text, long text and line breaks.
- [ ] Pharmacy toggles: restricted medicine, requires pharmacist review, cold-chain medicine, light-sensitive and humidity-sensitive.
- [ ] Selling-unit configuration: each line of sell units (`code,label,base units per pack[,whole-RWF price]`); quantity break lines (`sell-unit code,minimum pack quantity,whole-RWF price[,customer group tag]`); customer-group price lines (`sell-unit code,customer group tag,whole-RWF price`). Test blank lines, malformed columns, duplicate codes, invalid quantities/prices, pack conversion rounding, unknown customer group and valid multi-unit prices.
- [ ] Shared inventory/tax/financial inputs used by the medicine: cost/selling prices, costing method, tracking type, stockable toggle, no-discount setting, low-stock threshold, reorder quantity, default warehouse, tax code/rate and any enabled COGS/revenue account selections.
- [ ] Save valid record, edit it, cancel an edit, reload, and confirm persisted values and corresponding Checkout shelf display. Verify no information is lost on API validation or network failure.
- [ ] Confirm that registration numbers, ATC classifications, prices, medicine approval and pack semantics are verified by the appropriate external/business owner, not inferred from a successful save.

#### Batch register and stock safety controls

- [ ] Test batch search, product filter, warehouse filter, quarantine filter, expiry-before date, refresh, empty results, pagination/page size and row counts.
- [ ] Verify each batch card shows the correct batch/lot, product, warehouse, on-hand quantity, unit cost, expiry/manufacture dates and total value.
- [ ] Verify near-expiry, expired, quarantined, recall and temperature-excursion badges. Confirm expired, recalled, quarantined and unresolved excursion stock cannot be sold.
- [ ] Test quarantine/unquarantine with allowed and denied stock roles, busy state, success/error and reloading the batch record. Confirm excursion-origin quarantine cannot be bypassed through generic unquarantine.
- [ ] Test batch-specific price ceiling: blank optional value, valid positive value, zero/negative/invalid value, cancel, save, reload and enforcement when product and batch ceilings differ (the lower applicable ceiling must govern).
- [ ] Test recall dialog: reason required/minimum length, maximum length, cancel, mark recalled, clear recall, persistence, audit reason, and immediate quarantine/no-sale behavior.
- [ ] Test recall trace loading, failure/retry, empty trace, linked sales, unlinked legacy sale warning, customer/invoice details, page navigation, previous/next boundaries, close and tenant isolation.
- [ ] Verify stock receipt/adjustment paths used by the pilot create the expected batch, manufacture/expiry data, quantity, warehouse and ledger history. Use the dedicated inventory receipt workflow and do not assume batch-register display is a receipt form.
- [ ] Check that browser refresh and concurrent changes do not resurrect quarantined, recalled or depleted stock as sellable.

**Pass gate:** Stock operator and pharmacist reconcile test quantities from receipt through available stock and confirm all unsafe stock is excluded. No clinical or registration claim is accepted without named-owner sign-off.

### Stage 4 — Prescription desk: patient and prescription intake

**Pilot:** A trained intake user creates/finds synthetic patients and captures valid and intentionally incomplete prescriptions; no medicine is dispensed in this stage.

- [ ] Verify patient search by every supported identifier and matching behavior for exact, partial, duplicate and no-result queries.
- [ ] Open the patient create/edit form and test every visible field: patient name, patient code/identifier, date of birth or age, sex/gender, phone/contact, address and any additional demographic fields displayed in the current build. Check required, optional, format, length and duplicate validation. Avoid real identifiers.
- [ ] Verify patient profile displays allergies, current medications, relevant history, warnings and privacy notice only to permitted roles; confirm blank profile differs from “not checked”.
- [ ] Edit/add/remove allergy, medication and history entries wherever the UI allows it; verify confirmation, persistence, display order, duplicate handling, error/retry and that a change is auditable.
- [ ] Verify the prescription form’s patient association, prescription number/reference, prescriber name, license/registration, date/expiry, diagnosis/notes and each medicine line’s product, dosage, route, frequency, duration, quantity, refill allowance and instructions wherever shown.
- [ ] Test missing patient, missing prescriber/license, invalid/past expiry, missing product/quantity/directions, duplicate prescription number, unsupported product and multi-line prescription.
- [ ] Attach supported prescription scans/images; test allowed file types/sizes, preview, removal/replacement, upload failure/retry and privacy-safe display. Confirm attachment is associated with the right patient/prescription and is not exposed to another account.
- [ ] Test save draft, submit/intake, cancel, reopen and search. Confirm statuses and validation messages are clear, and failed saves do not create duplicate prescriptions.
- [ ] Verify allergy and interaction alerts are readable, linked to the correct patient and prescription, and do not claim a clinical decision was automatically made unless that behavior has been explicitly approved.
- [ ] Test empty, loading, no-match, network failure and retry states; preserve unsaved input or clearly warn before discarding it.

**Pass gate:** Intake user and pharmacist confirm synthetic patient/prescription data is correct, isolated, auditable and ready for the review stage.

### Stage 5 — Pharmacist review, decision and dispensing

**Pilot:** Registered pharmacist reviews synthetic prescriptions, records each supported outcome, and completes a controlled test dispense only if the approved test process permits it.

- [ ] Open queue/list and verify status filters, search, sorting, counts, pagination and patient/prescription details.
- [ ] Confirm cashier/intake role cannot perform pharmacist-only review or dispensing actions. Confirm a registered pharmacist can do only actions granted by the current role.
- [ ] Review patient identity, allergy/history, current medication, interaction warnings, prescriber details, prescription expiry, medicine, dose, route, frequency, duration, quantity and refill allowance before taking action.
- [ ] Test approve, reject, hold, cancel and any available review/defer action; enter required decision/reason/notes, confirm/cancel confirmation dialogs, and verify persisted status, reviewer identity/time and audit record.
- [ ] Test invalid transition attempts (e.g. already completed, cancelled, expired or rejected prescription); verify the UI prevents duplicate or conflicting actions and explains why.
- [ ] Test substitution: permitted equivalent, non-equivalent, wrong strength/form/route, no stock, substitution group and required approval. Verify the original and selected product remain auditable and patient-facing instructions are correct. Pharmacist sign-off is mandatory.
- [ ] Test partial dispense and quantity boundaries; verify remaining quantity/refills/status update correctly, stock decrement matches the dispensed quantity and a repeated submit cannot duplicate stock movement.
- [ ] Test refill rules, exhausted refills, already-filled prescription and duplicate dispense request.
- [ ] Test hold and resume across navigation, refresh and a different permitted user; verify the hold reason/status and no accidental dispense.
- [ ] Verify cold-chain, expiry, quarantine, recall, price ceiling and stock availability checks are re-evaluated at the time of dispense, not only when the page loaded.
- [ ] Print/preview medicine labels in supported languages: medicine/patient identity, directions, quantity, required caution text, print/cancel/reprint, printer unavailable, long text wrapping, barcode/QR and correct label per line.
- [ ] Verify concurrent review, stale data, API failure, timeout and retry behavior; pharmacist decisions must not silently disappear or duplicate.

**Pass gate:** Pharmacist and Pharmacy owner sign off decision flows, clinical warnings, quantities, stock movement, label content and audit evidence. A failed safety check blocks all sale stages for the affected scenario.

### Stage 6 — Pharmacy Checkout, OTC and payment

**Pilot:** Cashier completes an OTC test sale; pharmacist completes a prescription-linked sale. A manager performs any required approval. Use simulated payments only.

#### Shelf, search and cart

- [ ] Test medicine search by name, generic name, brand, ingredient, SKU, barcode and other supported search terms; verify filter chips, category/product filters, pagination or scrolling, no-result and retry states.
- [ ] Verify medicine cards show correct product, generic/brand/strength, ingredients/manufacturer/ATC metadata where present, dosage form, barcode/SKU, stock, price and prescription indicator.
- [ ] Test keyboard and pointer card selection, disabled/out-of-stock items, pending-sale state and duplicate rapid clicks.
- [ ] Verify prescription-required/restricted medicines cannot be added without the correct linked prescription, matching prescription line, pharmacist approval and permission.
- [ ] For OTC product, select each sell unit, verify base/pack quantity conversion, unit price, quantity tiers and customer-group price. For prescription products verify the correct unit restrictions.
- [ ] Test cart line quantity increase/decrease, removal, item switching, stock boundary, decimal/whole quantity rules, recalculation, price ceiling and no-discount/category rules.
- [ ] Confirm cart subtotal, discounts, tax, insurance allocation, totals and change/payment due match independently calculated fixture values.

#### Patient, prescription, discounts and dialogs

- [ ] Open patient/prescription context from the main flow and More tools; search/select an existing patient, create or change patient if permitted, associate/replace prescription and verify correct line linkage.
- [ ] Verify interaction/allergy warnings remain visible during checkout and do not disappear behind the cart or a dialog.
- [ ] Test discount dialog fields (percent/amount as offered, reason, line/cart scope), limits, no-discount item, invalid/negative/over-limit values and cancel.
- [ ] Trigger manager approval: select eligible manager, confirm action/context, approve/deny/cancel/timeout, retry safely, and verify approval is bound to the exact discount and sale. Unauthorized manager or unrelated approval must not work.
- [ ] Test More Pharmacy tools popover: patient/prescription, barcode/QR scanner, hold sale, held sales, claims, prescription desk, reports, X-report, transactions and returned items. Confirm permission/availability disabled states and every destination.
- [ ] Test scanner dialog: supported barcode/QR, valid medicine, unknown/ambiguous code, duplicate scan, camera permission denied, no camera/device, invalid code, close/cancel and manual fallback. Verify scan cannot add a blocked medicine.
- [ ] Test sale/payment dialog: open, close/cancel, back to cart, validation errors, double submission, timeout, service failure, retry and success receipt. Ensure no partial or duplicate sale.

#### Tender, held sale and shift behaviors

- [ ] Test every enabled tender type in the test environment, including cash, card, mobile money and credit where configured; do not test a tender that is not enabled as though it were available.
- [ ] Test exact amount, underpayment, overpayment/change, zero/negative/invalid amount, split tender, payment reference/confirmation fields, declined/pending/timeout and reconciliation.
- [ ] Verify payment-method labels, totals, change, receipt and invoice records agree. Verify that a failed payment does not decrement stock or create a completed invoice unless the intended pending state is visible and recoverable.
- [ ] Hold a valid cart; verify patient/prescription/context, lines, quantities, prices and discounts are retained. Resume it as an allowed user; test stale stock/price, duplicate resume, cancel/delete if available and empty held-sales list.
- [ ] Test X-report access, loading/error/retry, current shift totals and privacy; confirm report-only or cashier roles see only the permitted scope and that X-report does not close the shift.
- [ ] Test register switch/shift change/session lock during a cart; verify safe recovery or explicit discard warning, correct cashier attribution and no cross-register transaction.

#### Receipt, transaction history and sales records

- [ ] Confirm sale success links to the correct invoice, patient, prescription, cashier, register, tender, batch allocation and fiscal status.
- [ ] Verify receipt preview/print/reprint permission, receipt text, totals, tax, discounts, tender/change, customer details and return reference. Test printer failure and safe retry.
- [ ] Open Transactions and test loading, error/retry, search by receipt/reference/customer/phone, no matches, invoice open, print, refund permission, close and “All invoices” navigation.
- [ ] Verify a non-permitted role cannot print/reprint or refund by direct action.
- [ ] Verify transaction history does not expose unnecessary patient data to roles that do not need it.

**Pass gate:** Cashier, pharmacist and shift manager each sign off their own authorized path; totals, patient/prescription linkage, stock movement and invoice/receipt are reconciled.

### Stage 7 — Insurance claims, settlements and customer credit

**Pilot:** Claims user/cashier submits a synthetic eligible and ineligible claim through the test insurer path and reconciles the response. No real insurer submission or patient data.

- [ ] Verify provider selection, member/policy identifiers, patient match, coverage/formulary result, co-pay, insurer-covered amount, manual override and required reason fields displayed by the current build.
- [ ] Test eligible, ineligible, expired policy, unknown member, non-formulary product, partial coverage, duplicate claim, pending response, rejection, timeout and retry.
- [ ] Verify claim amount plus patient payment equals the sale total, including quantity, discount and tax; prevent over-coverage and negative patient balance.
- [ ] Test claim creation, status transition, cancel/resubmit if available, claim number/reference, audit details and duplicate-submit idempotency.
- [ ] Open claims/settlements tool and test search/filter/status/date controls, claim details, settlement amount/date/reference inputs shown in the UI, save/cancel, validation, permissions, export/print if offered, and error/retry.
- [ ] Verify user cannot mark an insurer claim paid/settled without the required role and documented settlement evidence.
- [ ] Test customer credit path only if enabled: customer selection, credit eligibility/limit, balance, due terms and authorization. Verify a denied or over-limit credit sale is blocked and recorded clearly.
- [ ] Compare claim details and balances to the corresponding invoice and reports. Confirm patient-sensitive fields are appropriately restricted.

**Pass gate:** Pharmacy/finance owner signs the tested insurer response and accounting reconciliation. If no approved insurer sandbox exists, mark the claim stage BLOCKED; do not use a live insurer.

### Stage 8 — Returns, recalls, adjustments and exception recovery

**Pilot:** Manager and stock operator process a synthetic test return/refund and demonstrate one recalled-batch trace. No real refund or recalled product movement.

- [ ] Open Returned items; verify only eligible goods returns appear, current and legacy invoice references are recognizable, price adjustments are not misrepresented as returned goods, and links open the correct source invoice/credit note.
- [ ] Test empty, loading, API error, retry, long list, scrolling, close and reopen. Verify tenant/company boundary and role permissions.
- [ ] Start return/refund from the correct original invoice; test item selection, return quantity, reason, condition/disposition, refund tender/reference and confirmation fields shown. Test over-return, already returned quantity, non-returnable item and duplicate submit.
- [ ] Verify return authorization, inventory disposition, credit note, payment refund, batch traceability and audit event agree. Returned medicine must not automatically become sellable stock; follow the approved policy.
- [ ] Use batch register to mark a synthetic lot recalled and confirm it is quarantined and excluded from Checkout; trace linked customer/invoice allocations and verify pagination and unlinked legacy warnings.
- [ ] Clear a recall only with the designated role and valid reason; verify the action does not release quarantine without the required review.
- [ ] Exercise generic quarantine, cold-chain excursion, expiry and stock adjustment paths; confirm they cannot accidentally restore unsafe stock.
- [ ] Simulate browser refresh, lost response, network error and repeated click around return/refund/recall. Verify idempotency and no duplicate financial or inventory movement.
- [ ] Verify error messages, audit history and recovery instructions are actionable and do not leak credentials or patient information.

**Pass gate:** Finance/manager and stock owner reconcile invoice, credit note/refund, stock state and audit trail. Recall trace must be understood and accepted before production batch handling.

### Stage 9 — Reports, controlled ledger and reconciliation

**Pilot:** Report-only user reviews one complete test period; authorized pharmacist records an approved synthetic ledger movement only if the controlled test process is approved.

- [ ] Set report start/end dates independently; test valid period, same day, reversed dates, boundaries, no-data period and dates across timezone/daylight changes where relevant.
- [ ] Refresh report and verify request/error/omitted-data states, retry availability and correct selected period.
- [ ] Reconcile summary cards: sales, invoices, gross margin, prescription fills, expiring batches and reorder items.
- [ ] Reconcile sales and margin: net sales, cost of goods, gross margin/percent, tax and invoice total.
- [ ] Reconcile prescription performance, status counts, fills, reviews and dispenses.
- [ ] Reconcile expiry forecast (expired and each horizon bucket), batch dispositions, stock turn, reorder quantities and stock-ledger reconciliation.
- [ ] Reconcile insurance status/ageing, controlled medicine totals, fiscal invoice/submission state, journal debit/credit differences, Z reports, pharmacist workload, product/category/user/tender sales, shift reconciliation, shrinkage/loss, branch comparison and alerts.
- [ ] Verify sensitive detail is hidden when role/session/registered-pharmacist requirements are not met; verify report summary availability does not imply access to detailed controlled ledger.
- [ ] Controlled ledger: select medicine and warehouse, movement type (opening/receipt/adjustment), signed/positive/negative quantity rules, optional batch number, required reason length, submit, cancel/retry and reconcile balance-after. Verify role denial and pharmacist requirements.
- [ ] Export CSV, Excel and PDF (where offered): verify file opens, selected period, totals, row completeness, encoding, null/empty values, numeric/date formats and no unapproved patient identifiers. Treat exports as sensitive; store only sanitized evidence.
- [ ] Verify export error, retry, repeated click, permission denied, and very large/empty result behavior.
- [ ] Check small viewport and horizontal table scrolling; verify headers and values remain associated and no important totals are clipped.

**Pass gate:** Report-only user, pharmacist and finance owner reconcile totals to source test invoices, batch records, shifts and ledger. Any unexplained difference blocks release.

### Stage 10 — Full workflow regression, accessibility and launch sign-off

**Pilot:** All named roles perform a single end-to-end synthetic day, from setup and stock through prescription intake, pharmacist decision, checkout/claim, return exception, reporting and shift review.

- [ ] Complete an OTC sale from product setup/stock through receipt and report.
- [ ] Complete a prescription sale from synthetic prescription intake through pharmacist approval, label, checkout and stock/claim/report reconciliation.
- [ ] Complete an ineligible or blocked scenario and verify it is stopped safely with a clear message and no unintended stock/payment mutation.
- [ ] Complete one hold/resume, one approved discount, one simulated payment failure/retry, and one return/credit-note scenario.
- [ ] Verify recalled, quarantined, expired and unresolved cold-chain stock remains unavailable across refresh, register change and concurrent sessions.
- [ ] Verify the same scenarios on desktop and supported mobile/tablet viewport, with long text, small screen, keyboard, screen reader labels/focus, zoom and high-contrast/color-only warning alternatives.
- [ ] Verify dialogs/popovers are reachable, focus is trapped/restored correctly where appropriate, close/cancel works, and the page beneath does not scroll unexpectedly.
- [ ] Verify every action gives a clear progress/success/error response; no action stays indefinitely busy and no failure is presented as success.
- [ ] Run the focused automated tests for affected surfaces and the required CI suite. Record exact command, build commit/version, results and any known failures. Do not claim an automated test passed unless it was run.
- [ ] Retest every fixed defect and rerun dependent stage scenarios. Confirm no release-blocking/high-severity defects remain open.
- [ ] Obtain final Pharmacy owner, pharmacist, cashier/operations, finance, stock, privacy/security and deployment sign-offs as applicable.

**Final launch gate:** Every earlier stage is signed off, all enabled workflows have evidence, external approvals are independently verified, remaining defects have explicit approved dispositions, and the production rollout/rollback owner is named. Otherwise the Pharmacy release remains **NOT READY**.

## 8. Cross-stage field and action inventory

Use this as a reconciliation checklist against the exact build under test. If the UI contains any additional field, toggle, select, popover, card action or dialog not named here, add it to the execution record and test it before the relevant stage can pass. If a listed control is no longer present, record the build/version and obtain owner approval before marking it N/A.

| Surface | Inputs and actions that must each be exercised |
|---|---|
| Pharmacy setup | License number, issuer, expiry, responsible pharmacist name/ID, premises permit, controlled-medicine authorization, privacy notice, branch/register restrictions, review status; branch profile fields; staff/registration/expiry/status fields; cold-storage warehouse/code/name/min/max/log interval/active, reading, excursion resolution; provider and formulary fields/actions |
| Product form | Core identity/barcodes/category/unit/supplier/description; all Pharmacy classification and medicine details; ingredient rows; dosage and prescription status; warning; safety toggles; sell-unit, quantity-tier and customer-group price text areas; shared stock/cost/reorder/warehouse/tax/account fields; save/cancel/edit/validation |
| Batch register | Search, product/warehouse/quarantine/expiry filters, refresh, pagination/page size, quarantine toggle, batch price ceiling input, recall reason and recall/clear actions, trace open/close/retry/pagination |
| Prescription desk | Patient search/create/edit and all visible demographics; allergy/medication/history controls; prescription and line fields; scan upload/preview/remove; queue filters/actions; review/approval/rejection/hold/cancel; substitution/partial dispense/refill; label preview/print/reprint |
| Checkout | Search/filter chips, medicine cards, sell unit, quantity, cart controls; patient/prescription context; discount fields and approval; scanner; hold/resume; payment and split tender fields; insurance/member/claim/settlement fields; credit controls; X-report; transaction search/open/print/refund; returned-items and all popovers/dialogs |
| Reports | Start/end dates, refresh, exports, all report sections/tables, role/session variations; controlled-ledger medicine/warehouse, movement type, quantity, optional batch number, reason and submit |
| Shared POS | Register/session selection, cashier PIN/unlock, idle lock, permission-denied actions, navigation, browser refresh/back, loading/error/retry, peripheral failure and recovery |

For **every** form and dialog, test: default values; required/optional behavior; valid input; blank/whitespace; malformed input; lower/upper/boundary values; long text; selection changes; keyboard operation; save/submit; cancel/close; unsaved changes; repeated submit; permission denial; server/network error; retry; reload/persistence; and audit/result verification. Do not enter unsafe clinical instructions as test values; use pharmacist-approved synthetic data.

## 9. Defect severity and retest policy

- **Release blocker:** Wrong patient/medicine/quantity, unsafe medicine sold/dispensed, privacy/tenant boundary failure, permission bypass, incorrect financial/stock mutation, missing critical audit trail, production endpoint used by test, or inability to recover a transaction safely.
- **High:** Core workflow unavailable, critical field not persisted, incorrect role behavior, payment/claim/refund mismatch, or reports materially misstate operational totals.
- **Medium/low:** Non-critical layout, wording or usability issue without unsafe or financially incorrect behavior. Still record and obtain an owner-approved disposition.

Every defect must include execution ID, stage/scenario, role, build, sanitized steps, expected vs actual, frequency, evidence, data impact, severity, owner and retest result. Retest the original scenario and all dependent flows; a fix is not accepted solely because the original screen now renders.

## 10. Final completion checklist

- [ ] All stages 0–10 executed in order, with a pilot user and observer in each stage.
- [ ] All visible fields, buttons, filters, cards, menus, dialogs, popovers, links and error/retry actions in the tested build are listed and exercised.
- [ ] All enabled roles and denied-role paths tested using separate accounts.
- [ ] Synthetic-only data policy maintained; evidence scrubbed of sensitive information.
- [ ] Checkout totals, payment/claim/return/refund, stock quantities, batch safety, prescription status and reports reconciled.
- [ ] All required automated suites run and results recorded; no claim is made for unrun tests.
- [ ] No unresolved release blocker/high-severity defect; any accepted lower-severity issue has named owner and approval.
- [ ] Pharmacist, Pharmacy operations, finance, stock, privacy/security and release owners signed the final gate.
- [ ] Production approvals, integrations, monitoring, support owner and rollback plan verified separately from this UI pilot.

**A single unchecked item, missing evidence, missing sign-off, failed test, or unapproved blocker means the Pharmacy UI is not ready to launch.**
