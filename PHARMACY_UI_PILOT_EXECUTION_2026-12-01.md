# Pharmacy UI Pilot Execution Record

**Run date:** 2026-12-01 (Africa/Kigali; browser displayed local time)  
**Application:** `https://kubika-ebmf.vercel.app`  
**Test plan:** [PHARMACY_UI_PILOT_TEST_PLAN.md](PHARMACY_UI_PILOT_TEST_PLAN.md)  
**Run status:** **INCOMPLETE — Pharmacy profile readiness, role coverage, test fixtures and formal stage gates remain incomplete.**  
**Build/version:** Not exposed in the UI during this run.  
**Evidence:** Browser accessibility snapshots, UI status messages, and browser console event captured during the session. No screenshots containing account details or patient data were saved.

## 1. Safety and scope

- The user confirmed this is a non-production staging/test environment with sandbox integrations and authorized synthetic setup/patient/prescription data, simulated sandbox transactions, and sandbox return/stock workflows.
- The environment designation and integration endpoints could not be independently verified from the UI. No external fiscal/insurer/payment submission was attempted.
- Clearly labeled synthetic setup data and one synthetic patient profile were created. The selected Main warehouse branch status is “Approved by tenant” for test workflow only; the overall implementation review remains Draft and this is not external regulatory approval. A synthetic insurer and formulary row are active with enforcement enabled. No prescription, clinical history, product, batch, sale, refund, or claim was successfully created.
- Account credentials are intentionally not repeated in this file.

## 2. Result legend

| Result | Meaning |
|---|---|
| **PASS** | Action was performed and expected UI result was observed. This is not a stage sign-off by itself. |
| **FAIL / FINDING** | A mismatch or application/browser error was observed and needs owner review. |
| **BLOCKED** | A prerequisite is missing; the scenario was not performed. |
| **NOT RUN** | Not attempted in this execution. |
| **PARTIAL** | Some controls in the stage were exercised, but the stage gate is not satisfied. |

No whole stage is marked passed unless all applicable plan cases, evidence, reconciliation and sign-offs are complete.

**Stage-gate note:** The companion test plan requires formal stages to run in order and blocks progression until prerequisites and sign-offs are satisfied. Environment verification, role coverage, Pharmacy profile approval and stock/prescription fixtures remain incomplete. Some later-page checks below were exploratory route/UI observations made to identify blockers; they are **not** formal stage completion or sign-off. No later-stage transaction was completed.

## 3. Stage summary

| Stage | Result | Execution outcome |
|---|---|---|
| 0 — Environment and safety readiness | **PARTIAL** | User confirmed staging/sandbox; application mode and endpoints were not independently verifiable. |
| 1 — Sign-in, navigation and session guards | **PARTIAL** | User paired a designated till. Navigation from setup back to the Till required cashier re-authentication; re-sign-in succeeded and the shift is open again. |
| 2 — Setup and readiness metadata | **PARTIAL** | Test-only profile/branch data persisted; the user-selected administrator registration is assigned to Main warehouse. Branch status is Approved by tenant for testing, while implementation review remains Draft. Synthetic insurer is active, formulary enforcement is on, and its test Paracetamol row persisted. |
| 3 — Catalogue, batches and stock | **PARTIAL / FINDING** | Pharmacy product form exposed classification-specific controls and forced batch/lot tracking. A clearly labeled synthetic product could not be saved: the generic-name requirement was surfaced, then the corrected form submission returned HTTP 413 (“limit must not exceed 500 for an http read”). Search confirmed the SKU was not created. A dated Paracetamol batch was visible in the batch register, but checkout could not allocate an eligible dated batch. No stock was changed. |
| 4 — Prescription intake | **PARTIAL / BLOCKED** | After pharmacist registrations were verified, the capture form and patient safety fields loaded. One clearly labeled synthetic patient was created and found again by search; safety-history controls and the empty patient-creation form were inspected without saving clinical data or another patient. No prescription was saved. |
| 5 — Pharmacist review and dispensing | **PARTIAL / BLOCKED** | Queue and review views open, but no prescriptions exist. No review or dispensing action was tested; the active cashier account differs from the branch-assigned responsible pharmacist account. |
| 6 — Checkout and payment | **PARTIAL / FINDING** | Paracetamol and Cetirizine carts both reported no eligible dated batch; the Complete Pharmacy sale button remained enabled for Cetirizine. Cart quantity accepted 0, -1 and 1.5 boxes, producing zero, negative and fractional totals. Test items were removed without sale. |
| 7 — Insurance claims and credit | **BLOCKED** | Claims/settlements dialog opened and showed no Pharmacy claims. No eligibility or claim transaction was attempted; payment and credit workflows remain untested. |
| 8 — Returns, recalls and exceptions | **PARTIAL / FINDING** | Returned-items dialog displayed no goods-return credit notes, but the browser recorded an HTTP 401 during loading and the UI did not expose an error/retry state. No return, refund, recall or stock adjustment was submitted. |
| 9 — Reports and reconciliation | **PARTIAL** | Report sections and refresh loaded; reversed-date validation returned an explicit error. A journal-reconciliation warning needs review. Exports were not generated. |
| 10 — End-to-end regression and launch gate | **BLOCKED** | Depends on completion and sign-off of preceding stages. |

## 4. Detailed test register

### Stage 0 — Environment and safety readiness

| Case | Action / check | Result | Observed outcome |
|---|---|---|---|
| S0-01 | User authorization and test-data scope | **PASS — user-confirmed** | User confirmed staging, sandbox integrations, synthetic records, and sandbox-only transactions/returns. |
| S0-02 | Independently verify staging environment and payment/fiscal/insurer endpoints | **BLOCKED** | The UI does not expose a definitive environment banner or integration endpoint status. No external submission was attempted. |
| S0-03 | Verify test fixtures, approved pharmacist test data, and designated Pharmacy register | **BLOCKED** | POS pairing is absent; the Pharmacy profile is draft, no cold-storage unit or insurer existed initially, and no pharmacist registration was recorded. |

### Stage 1 — Sign-in, navigation and session guards

| Case | Action / check | Result | Observed outcome |
|---|---|---|---|
| S1-01 | Sign in with the user-provided account | **PASS** | Sign-in completed and opened `/launcher`. Credentials are not recorded here. |
| S1-02 | Launcher visibility and Pharmacy entry | **PASS** | Launcher displayed 12 applications, including Pharmacy Till. |
| S1-03 | Open Pharmacy Till from launcher and pair designated test till | **PASS — user-confirmed pairing** | Initially displayed till setup. After the user paired the designated till, the browser reached cashier selection and then the Pharmacy workspace at Main warehouse. |
| S1-04 | Recover existing paired till credential | **BLOCKED** | Recovery reported that this browser no longer has the paired device key. No replacement/claim action was attempted. |
| S1-05 | Open Pharmacy checkout after pairing | **PASS** | Checkout loaded after cashier sign-in. |
| S1-06 | Open Pharmacy reports after pairing | **PASS** | Reports loaded after cashier sign-in. |
| S1-07 | Open `/pos/admin/pharmacy-setup` directly | **PASS** | Setup page loaded. Pharmacy sidebar entries were visible. No role-denial path was tested. |
| S1-08 | Cashier sign-in and active shift state | **PARTIAL** | One entry attempt failed because the keypad digits were entered in the wrong order; the UI reported 4 attempts remaining. The corrected user-provided test PIN then signed in successfully. The session showed an open shift. The PIN is not recorded here. |
| S1-09 | Lock register, role-specific route denial, logout and shift close | **NOT RUN** | No register lock, logout or shift close was performed. Session re-authentication is recorded separately in S1-10. |
| S1-10 | Return to Pharmacy Till after saving branch setup | **PARTIAL — session recovery** | The Till displayed “Pharmacy register session required”; several setup requests returned 401. Selecting the available cashier and re-authenticating restored the Pharmacy workspace and open shift. No PIN is recorded here. |

### Stage 2 — Pharmacy setup and readiness metadata

| Case | Action / check | Result | Observed outcome |
|---|---|---|---|
| S2-01 | Render profile and branch setup controls | **PASS — render only** | Pharmacy license number, issuer, expiry, responsible pharmacist, registration ID, premises permit, restricted-medicine authorization and privacy-notice checkbox rendered. Main warehouse profile showed Draft. No profile values were changed or saved. |
| S2-02 | Inspect implementation readiness | **PASS — observed state** | UI displayed Draft and stated external regulatory approval is still required. This is a readiness finding, not a passed approval test. |
| S2-03 | Inspect pharmacist registration controls (initial check) | **PASS — observed state** | Registration number, licence expiry and “I checked this licence” were present. At the initial check, displayed staff had no registration recorded. No credential was invented or attested. |
| S2-04 | Open and close Returns & medicine safety chooser | **PASS — open/close** | Dialog opened with receipt return, credit-note/refund, batch recall/quarantine and expiry/damage/loss choices; close action returned to setup. Child workflows were not opened. |
| S2-05 | Open Add insurer dialog and inspect inputs | **PASS — dialog** | Provider code, insurer name, contact, phone, email, manual claim instructions and preauthorization/formulary checkboxes rendered. |
| S2-06 | Exercise preauthorization checkbox | **PASS** | Checkbox toggled on and back off before save. |
| S2-07 | Save and deactivate synthetic insurer | **PASS — sandbox record** | Saved a clearly labeled UI-test-only provider with a reserved `.invalid` email and no real contact endpoint; verified its card, then deactivated it. No insurer was contacted. The record remains **inactive** because no delete control was available. |
| S2-08 | Open insurer formulary editor | **PARTIAL** | Medicine choices and reimbursement/quantity/effective-date/coverage/active/authorization controls rendered. Save was disabled before a medicine and required values were selected. No catalog medicine was selected and no formulary item was saved. |
| S2-09 | Add synthetic cold-storage unit | **PASS — sandbox record** | Created a UI-test-only unit under the Cold Room warehouse with safe range 2–8 °C and 60-minute interval. |
| S2-10 | Record normal cold-storage reading | **PASS** | Recorded 5 °C with a synthetic test note; UI showed Normal and one reading. |
| S2-11 | Record out-of-range reading | **PASS — synthetic unit** | Recorded 9 °C; UI showed Out of range and Review required. Reading history reported 0 batches quarantined. |
| S2-12 | Record safe follow-up reading | **PASS** | Recorded a subsequent 5 °C reading; review remained required until assessment. |
| S2-13 | Submit stock assessment and review excursion | **PASS — zero affected batches** | Entered a synthetic-unit-only assessment. UI reported: “Excursion reviewed. 0 affected batch(es) were released from temperature quarantine.” History retained three readings and showed 0 batches quarantined for each. |
| S2-14 | Deactivate synthetic cold-storage unit | **PASS — cleanup** | Unit now shows Normal and Inactive; no batches were affected. The unit and its three test readings remain as inactive audit history. |
| S2-15 | Pharmacy license/profile approval, insurer edit/claim settings, cold-unit boundary/invalid input and permission-denial cases | **NOT RUN** | Requires organization-approved setup values and/or more controlled test identities. Fake licensing/authorization data was not entered. |
| S2-16 | Recheck pharmacist registration and test-record cleanup state | **PARTIAL — observed state** | Setup shows two verified registrations. The Main warehouse profile was still Draft before the user-selected branch pharmacist was assigned. The synthetic insurer and cold-storage unit remain inactive. |
| S2-17 | Assign the user-selected verified test pharmacist to Main warehouse | **PASS — user-authorized setup change** | The user selected the verified administrator account. Saving the branch profile returned “Branch Pharmacy profile saved.” Its profile status remained Draft; no pharmacy license, issuer, expiry or premises permit was supplied or approved. No new pharmacist credential was created. |
| S2-18 | Recheck branch assignment after save | **PASS — observed state** | Main warehouse now shows the selected administrator as responsible pharmacist. The branch profile remains Draft and the page states external regulatory approval is still required. |
| S2-19 | Save and reload test-only pharmacy profile and branch details | **PASS — persistence; not approval** | Setup displayed the clearly labeled test license/issuer/permit values and selected responsible pharmacist after navigation back to the page. Main warehouse profile status is “Approved by tenant” for the test workflow; the implementation review still displays Draft and explicitly states external regulatory approval remains required. |
| S2-20 | Activate synthetic insurer and enable formulary enforcement | **PASS — test-only record** | The insurer card shows Active and “Formulary enforced.” No real insurer was contacted; its contact uses the reserved `.invalid` domain. |
| S2-21 | Add, reload and edit the synthetic formulary item | **PASS — persistence and form validation** | Saved Paracetamol 500mg Tablets 100s (MED-001), maximum reimbursement RWF 1,000 per base unit, maximum quantity 10, effective 2026-12-01 through 2027-12-31. An end date earlier than the start date returned HTTP 400 with “Effective to must be on or after effective from”; corrected dates saved. Reopening the dialog showed the saved values and “Formulary enforcement is ON.” Edit fields populated; Cancel left the saved row unchanged. |

### Stage 3 — Medicine catalogue, batch receipt and stock safety

| Case group | Result | Notes |
|---|---|---|
| Product catalogue and OTC filter | **PARTIAL** | Catalogue rendered with existing medicine items and All/OTC/Prescription/Restricted filters. OTC filter was selected. No product was created or edited. |
| Batch search, filters, expiry, quarantine, recall, price ceiling, trace and pagination | **PARTIAL** | Pharmacy safety shortcut opened the general `/batches` register. Search, product/warehouse/quarantine selectors, expiry filter and paging rendered. It displayed non-Pharmacy grocery inventory as well as other stock. No filters or batch actions were submitted; checkout cart exposed the separate expiry-allocation issue recorded under Stage 6. |
| Pharmacy product create form and classification behavior | **PARTIAL — FINDING** | Opened the new-product form and inspected its Pharmacy-specific fields. Enabling Pharmacy classification automatically selected Batch/Lot Tracking and disabled the already-checked Track Inventory switch. Create without a generic name was blocked with “Medicine generic name is required for Pharmacy catalogue items.” |
| Synthetic product save and persistence check | **FAIL — application response; no record created** | Entered a clearly labeled non-medicine test fixture and synthetic SKU. After satisfying the generic-name validation with “TEST FIXTURE - NOT A REAL MEDICINE,” submission returned HTTP 413 with “limit must not exceed 500 for an http read.” Searching the product list for the SKU returned “No products found.” No product or stock was persisted. |
| Batch register view | **PARTIAL — view only** | The register rendered 49 batches, 1,345 units and three expiry-risk batches, with zero quarantined at the time observed. Filter controls and batch actions rendered. No existing batch was changed; the test SKU had no batch. |
| Pharmacy batch lookup and price-ceiling dialog | **PARTIAL — view only** | Filtering the batch register to the Paracetamol item showed a Main warehouse batch with 120 units and expiry 2028-03-09. Its batch-specific price-ceiling editor opened and was canceled without changes. This conflicts with checkout's “no eligible batches with a recorded expiry date” message; see UI-03. |
| Receipt/adjustment and stock reconciliation | **BLOCKED / NOT RUN** | No stock movement was attempted. The product-save failure prevents a clean synthetic Pharmacy batch fixture; no existing tenant stock was used as a substitute. |

### Stage 4 — Patient and prescription intake

| Case group | Result | Notes |
|---|---|---|
| Patient search and profile form | **PARTIAL** | Search returned no match for a synthetic sentinel query. Name, optional phone and optional date of birth were present. Created one profile named “PHARMACY PILOT TEST ONLY 2026-12-01” with no phone or date of birth; the UI confirmed creation, and a later search returned that profile for selection. A blank new-patient form was also opened; required-field validation prevented an empty save, and it was closed without creating another patient. No patient code is copied into this report. |
| Prescription capture fields | **PARTIAL** | Reference, prescriber, prescriber registration, refill count, issue/expiry date, optional scan and medicine search controls rendered. After patient selection, Save remained disabled until prescription content was supplied. A synthetic medicine search query produced no selectable result in the observed view. |
| Patient safety history | **PARTIAL — no save** | Allergy/current-medicine history controls loaded for the synthetic profile. A history selector was changed and restored; both histories remained “Not reviewed.” No clinical assertion was saved. |
| Prescription line validation, attachment upload, draft/submit and recovery | **BLOCKED / NOT RUN** | No prescription, clinical history, or attachment was created/uploaded. Do not fabricate prescriber or prescription information to advance the workflow. |

### Stage 5 — Pharmacist review and dispensing

| Case group | Result | Notes |
|---|---|---|
| Queue, permission boundaries, pharmacist review decisions and audit history | **PARTIAL / BLOCKED** | After two registrations showed verified, the queue and review views opened without the earlier registration error; the queue was empty. The active POS cashier differs from the branch-assigned responsible pharmacist account, so role-specific review permission remains unverified. No review decision or audit-history behavior was exercised. |
| Substitution, partial dispense, refill, hold/resume, label preview/print | **BLOCKED** | No prescription workflow was entered. |

### Stage 6 — Pharmacy Checkout and payments

| Case group | Result | Notes |
|---|---|---|
| Product shelf, search, product cards, categories, cart and pricing | **PARTIAL** | Catalogue loaded and the OTC filter worked. A Paracetamol OTC item was added to the cart; the cart showed one box and the displayed price. The item was removed; cart returned to zero and Complete Pharmacy sale became disabled. No stock movement occurred. |
| FEFO batch allocation and sale guard | **FINDING — investigate before sale testing** | Paracetamol cart showed “No eligible batches with a recorded expiry date are available” despite the batch register showing a matching Main warehouse batch with 120 units and expiry 2028-03-09. The same no-eligible-batch message appeared for a single Cetirizine OTC cart item; its Complete Pharmacy sale button remained enabled. Both items were removed without completing a sale. |
| Cart quantity boundaries | **FAIL — validation blocker** | For Cetirizine sold by the box, the quantity control accepted `-1`, `0` and `1.5`. `-1` calculated a negative subtotal/estimated total of FRW -4,500; `0` produced a zero total; `1.5` produced a fractional box total of FRW 6,750. Complete Pharmacy sale remained enabled for the zero and negative quantities. The line was removed without completing a sale. |
| Patient/prescription context | **PARTIAL — dialog only** | Dialog opened with approved-prescription selection, optional patient search and customer account field; closed without selecting or saving anything. |
| Scanner, held sales, claims and sales activity | **PARTIAL — safe inspection** | Camera scanner dialog was opened and canceled; browser reported `NotAllowedError: Permission denied`, so scanning was not tested. Hold and X-report were disabled while the cart was empty; held-sales dialog showed no held sales. Claims/settlements showed no recorded claims. Transactions dialog exposed existing tenant invoices with Open/Print/Refund actions; a synthetic no-match search returned “No invoices match your search.” No invoice was opened, printed or refunded. |
| Returns history | **FINDING — error state not surfaced** | Returned Items dialog displayed “No goods-return credit notes were found,” while the browser recorded an HTTP 401 during load. No visible error/retry state appeared; treat the empty result as unverified. No return or refund was initiated. |
| Discounts, manager approval, payment, tenders and receipts | **NOT RUN** | No discount, approval, sale, tender or payment action was performed. |
| Pharmacy offline capability | **FINDING — investigate** | Checkout emitted a 403 and “The active POS session does not match this device and register” while the UI otherwise showed Online and allowed catalogue/cart access. This may affect offline operation; no offline write was attempted. |

### Stage 7 — Claims, settlements and credit

| Case group | Result | Notes |
|---|---|---|
| Member eligibility, formulary, claim submit/status/retry and reconciliation | **BLOCKED** | Claims/settlements dialog opened and stated that no Pharmacy claims are recorded. The view exposed no eligibility or claim submission flow. No claim was submitted to any insurer. |
| Claim settlement and credit sale workflows | **BLOCKED** | No settlement or credit sale was attempted. |

### Stage 8 — Returns, recalls and exceptions

| Case group | Result | Notes |
|---|---|---|
| Open the safety-tools chooser | **PASS** | The four safety workflow entry cards rendered. |
| Start a receipt return | **PARTIAL — route and blank form only** | Entry opened the general `/credit-notes/new` form, titled Create Credit Note. Invoice and reason were required; no invoice was selected and Save Draft remained disabled. Back returned to an empty Credit Notes list. No credit note or refund was created. |
| Review credit notes and refunds | **PASS — list view only** | Entry opened the general Credit Notes list, which showed no credit notes. No refund or export action was taken. |
| Checkout returned-items history | **PARTIAL — empty result with load error** | Returned Items displayed “No goods-return credit notes were found,” but the browser recorded HTTP 401 during the request and no error/retry message was shown. The displayed empty state is not reliable evidence that the endpoint succeeded. No return/refund was initiated. |
| Recall or quarantine a batch | **PARTIAL — route and list only** | Entry opened general `/batches`, not a Pharmacy-filtered list. The screen included grocery inventory; no quarantine/recall button was activated. |
| Record expiry, damage or loss | **PARTIAL — dialog only** | Entry opened the general `/stock-movements` page. Adjust Stock dialog rendered product, warehouse, stock-in/out, quantity, reason, source-reference and notes fields. Add Stock was disabled until required values; Cancel closed it. No movement was created. |

### Stage 9 — Reports and reconciliation

| Case group | Result | Notes |
|---|---|---|
| Date range, report data and refresh | **PARTIAL** | Report filters defaulted to a 30-day period. Refresh loaded report data and sections. Setting the start date after the end date produced the explicit alert “The start date must be on or before the end date” (HTTP 400); restoring the original start date reloaded the report successfully. |
| Report sections and access messaging | **PARTIAL** | Sales/margin, shifts, journal and stock reconciliation, prescription performance, expiry forecast, batch safety, insurance ageing, controlled totals/ledger, fiscal reconciliation, Z reports, workload, loss and branch comparison sections rendered. The page stated patient/prescription details require registered pharmacist access; ledger details require an active registered pharmacist with dispensing-review access. |
| Journal and stock reconciliation | **FINDING — review with finance owner** | Report warned invoice totals and cost of goods do not fully match posted sale journals; debit and credit differences each showed RWF 12,578 in absolute value. Stock product quantity matched stock-ledger quantity. This is a report observation, not an independently verified accounting defect. |
| CSV, Excel and PDF exports | **NOT RUN** | Export controls were visible/enabled, but no files were generated because the report contains tenant financial and staff data. |
| Controlled ledger details | **BLOCKED** | The UI restricts details to an active registered pharmacist with dispensing-review access. No credential was fabricated or used to bypass the gate. |

### Stage 10 — End-to-end regression and launch sign-off

| Case group | Result | Notes |
|---|---|---|
| End-to-end OTC and prescription scenarios, role/device/accessibility regression | **BLOCKED** | Preceding stages are incomplete. |
| Automated suites and final owner sign-offs | **NOT RUN** | This was browser UI execution; no automated test suite was run and no launch sign-off was requested or recorded. |

## 5. Findings for review

| ID | Priority | Finding | Evidence / impact |
|---|---|---|---|
| UI-01 | **Readiness blocker** | Main warehouse Pharmacy profile remains Draft and lacks approved pharmacy license/premises information. | A verified pharmacist has been assigned at the user's direction, but no pharmacy license, issuer, expiry or premises permit was supplied. The UI explicitly says setup does not establish regulatory approval. |
| UI-02 | **Operational finding — investigate** | Pharmacy checkout reports that the active POS session does not match this device and register (403) when refreshing offline capability. | The user confirmed the backend was deployed and that they re-authenticated. After reloading and re-entering checkout, the same 403 and message recurred. The catalogue and unsaved cart remained usable, but the UI showed “Shift ended.” Offline operation and queued writes were not tested. |
| UI-03 | **FEFO lookup blocker — still open** | Checkout does not allocate eligible dated batches for tested OTC items. | The batch register filter confirmed `BATCH-2026-001` for Paracetamol 500mg Tablets 100s at Main warehouse, with 120 units and expiry 2028-03-09; its recall trace showed no linked sales. After the user confirmed backend deployment, a fresh checkout load still showed 120 available and the unsaved cart reported no eligible batches. The sale button was disabled. The UI also showed “Shift ended,” and the separate offline-capability request returned 403 for a device/register mismatch, so the FEFO result cannot yet be isolated from the session/binding state. No sale was completed. Verify the server-side eligibility result against this exact batch before accepting Pharmacy sales. |
| UI-04 | **Finance reconciliation finding — investigate** | Pharmacy reports warned that invoice totals and cost of goods do not fully match posted sale journals. | Debit and credit differences each showed RWF 12,578 in absolute value for the selected report period. Confirm against source invoices/journals before treating as a defect. |
| UI-05 | **Browser compatibility finding — investigate** | Adding the cold-storage unit emitted a browser console error for its HTML `pattern`: `Invalid regular expression: /[A-Za-z0-9][A-Za-z0-9_-]{1,39}/v: Invalid character in character class`. | Unit creation still succeeded, but native pattern validation behavior was not verified. Re-test on supported browsers and correct the pattern if required. |
| UI-06 | **Pharmacy scope/UX finding — investigate** | Pharmacy “Recall or quarantine a batch” opened the general `/batches` register, which displayed non-Pharmacy grocery stock. | No batch was changed. Confirm the shared register is intended; otherwise the Pharmacy shortcut should scope results to Pharmacy medicines. |
| UI-07 | **Accessibility finding — investigate** | Opening the general Stock Adjustment dialog emitted: `Missing Description or aria-describedby={undefined} for DialogContent`. | Dialog fields were accessible in the browser snapshot, but the dialog is missing its description association. No adjustment was submitted. |
| UI-08 | **Product creation blocker — investigate** | Saving a clearly labeled synthetic Pharmacy product returned HTTP 413 with `limit must not exceed 500 for an http read`. | The form first surfaced the generic-name requirement; after satisfying it, save failed. Searching the product list confirmed no product was created. No stock was changed. |
| UI-09 | **Returns-history reliability finding — 401 not reproduced after re-authentication** | Returned Items initially displayed an empty state while its load request returned HTTP 401. | The first run showed no error/retry despite HTTP 401. On two later opens after POS re-authentication, the dialog showed its empty state without a visible error/retry or new 401 in the captured page events. Treat this as an empty result from the current view, not proof that no historical return records exist; no return or refund was initiated. |
| UI-10 | **Quantity validation — deployed retest passed** | Non-positive and fractional box quantities now surface validation. | `-1` and `0` were invalid. After the follow-up deployment, entering `1.5` for Paracetamol (catalog base unit “box”) showed “Pack quantities must be whole numbers. Use the base unit to sell a partial pack.” The item was removed from the unsaved cart. No sale was completed. |

## 6. Test data created and cleanup state

| Synthetic record | Current state | Cleanup status |
|---|---|---|
| `UITEST-20261201` insurer (“UI TEST ONLY - DO NOT USE”) | Active, formulary enforcement on | Retained as a synthetic record; it uses a reserved `.invalid` email and was not contacted. Deactivate it after claim-flow testing; the setup UI offers deactivate/activate but no delete. |
| Paracetamol 500mg Tablets 100s (MED-001) synthetic insurer formulary row | Active; max RWF 1,000/base unit and quantity 10; 2026-12-01 to 2027-12-31 | Retained for test claims; no claim was submitted. |
| `UI-TEST-FRIDGE-20261201` monitored unit | Inactive, normal after reviewed excursion | Retained inactive with three synthetic readings; each reading reported zero batches quarantined. The unit can be reactivated from the UI, but this run leaves it inactive. |
| “PHARMACY PILOT TEST ONLY 2026-12-01” patient profile | Created; no phone, date of birth, allergies, or current medicines entered | Retained as a clearly labeled synthetic profile. No delete/cleanup action was tested; no patient code is included here. |

The attempted Pharmacy product was not created. No batch, prescription, payment, claim, return or refund was created. The user-selected branch responsible pharmacist and test-only branch/profile settings are persisted; the branch selection is not evidence of regulatory approval. The transaction-history dialog showed existing tenant invoices and Open/Print/Refund actions; no invoice was opened, printed or refunded. Held-sales showed no records; X-report was disabled with an empty cart.
The register session was opened using the cashier unlock response supplied by the user; credentials are not recorded here. The camera scanner request was denied by the browser (`NotAllowedError: Permission denied`). No sale, shift close or refund was performed.

## 7. Local code remediation status

The fixes have been deployed and selectively retested in the staging browser. Results are limited to the cases below and do not constitute stage or launch sign-off.

| Finding | Local change | Automated verification | Still required |
|---|---|---|---|
| UI-03 | Batch lookup treats missing and mixed-case `active` statuses consistently while excluding recalled, expired and unavailable stock. Online checkout is gated on verified, sufficient eligible batch availability; offline checkout retains signed-snapshot allocation. | Pharmacy checkout tests and batch-controller tests pass, including missing/uppercase-active and recalled batch cases. | User confirmed backend redeployment. A fresh checkout load still reports no eligible batches for Paracetamol despite the matching dated 120-unit register record. Verify the API's product/warehouse match and eligibility values for `BATCH-2026-001`; the device/register mismatch and ended shift remain confounding conditions. |
| UI-09 | Returned Items displays query errors and Retry even when a refresh fails while cached data exists. | Returned-items regression test passes for a failed refetch with cached empty data. | The original 401 was not reproduced after re-authentication. Confirm actual historical records before concluding there are none. |
| UI-10 | Cart validation covers non-positive values, base-unit precision, configured pack units, and box/pack labels used as a catalog base unit. | Automated regressions and a deployed browser retest pass for `-1`, `0`, configured fractional pack, and `1.5` of a box-labeled base unit. | The UI-level invalid-input behavior is verified. Full payment-control isolation remains untested because the register shift is ended and FEFO stock is unavailable. |

Targeted local automated results: frontend Pharmacy checkout and Returned Items suites **27/27 passed**; Pharmacy batch-controller suite **7/7 passed**. These results do not replace browser pilot retesting or stage sign-off.

## 8. Post-deployment focused retest

| Case | Result | Observed outcome |
|---|---|---|
| Verify deployed Pharmacy checkout and load catalogue | **PARTIAL** | After the user confirmed backend deployment and re-authentication, a page reload returned to Pharmacy Till. Re-entering checkout and selecting Main warehouse loaded Paracetamol 500mg Tablets 100s with 120 available. The shift showed “Shift ended”; the offline-capability refresh returned 403: “The active POS session does not match this device and register.” No sale was attempted. |
| FEFO batch availability and checkout guard | **FAIL — batch lookup remains unresolved** | On the fresh checkout load, adding Paracetamol to the unsaved cart still showed no eligible batch. The read-only batch-register filter confirmed `BATCH-2026-001`, Main warehouse, 120 units, expiry 2028-03-09; its recall trace had no linked sales. The sale button was disabled. The ended shift and separate device/register mismatch still prevent isolating the FEFO result. The item was removed; no sale was made. |
| Quantity validation for `-1` and `0` | **PASS — UI validation observed** | `-1` showed an invalid input and “Enter a quantity greater than zero.” Zero remained invalid. |
| Quantity validation for `1.5` box | **PASS — deployed fix verified** | After the follow-up deployment, Paracetamol's box-labeled base unit showed the whole-pack validation error for `1.5`. The item was removed from the unsaved cart; no sale was submitted. |
| Returned Items initial load | **PARTIAL — 401 not reproduced after re-authentication** | Dialog opened twice and showed the empty state without a visible error/retry. No new 401 appeared in the captured events. This does not establish that no historical return records exist. |
| Resume batch inspection after session expiry | **BLOCKED — device/register mismatch persists** | The user confirmed re-authentication directly in the browser. After a page reload, the app returned to Pharmacy Till with “Shift ended.” Re-entering checkout again triggered the 403 offline-capability error: “The active POS session does not match this device and register.” No PIN was recorded, no shift was opened, and no transaction was made. |

The browser retest left the cart empty and created no transaction, payment, stock movement, return, or refund. Although the user re-authenticated, the app still reports a POS session/device mismatch and the shift remains ended.

## 9. Required inputs to resume

1. Confirm that the assigned responsible pharmacist account is available for the Pharmacy register and has the required review role; only the cashier account was available in the register selector during this run.
2. Provide/enter organization-approved Main warehouse pharmacy license and premises permit details and complete the appropriate profile approval through the authorized process. The profile remains Draft; do not invent regulatory details or treat registration verification as external approval.
3. Verify the test register/device pairing and resolve the POS session/device mismatch before testing offline behavior or completing sales. The latest browser state shows “Shift ended,” and the offline-capability request returns 403 for the mismatch.
4. Investigate and fix/retest the product-create HTTP 413 response; create a clearly labeled synthetic Pharmacy product and valid-expiry batch before checkout-to-payment and return scenarios.
5. Verify why batch lookup still returns no eligible stock despite the catalog quantity; then repeat those browser checks before any sale.
6. Confirm the Returned Items endpoint response and historical data before signing off returns history.
7. Have the finance owner review the report's journal reconciliation warning before financial sign-off.

Until these prerequisites are available, all blocked cases above remain untested and the Pharmacy UI is **not certified ready for launch**.
