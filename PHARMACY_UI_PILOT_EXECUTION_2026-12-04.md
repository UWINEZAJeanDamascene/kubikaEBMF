# Pharmacy UI Pilot Execution Record

**Execution ID:** `PHARMACY-UI-2026-12-04-01`  
**Run date:** 2026-12-04 (client timezone: Europe/Bucharest)  
**Overall result:** **BLOCKED at Stage 1, step 3 (role-based access). Stage 0 production-isolation checks remain incomplete; Stage 1 was limited to UI navigation, session, and read-only checks after the user confirmed this is a test tenant.**
**Method:** Browser UI only; no backend APIs used.

## Environment record

| Field | Observed value |
|---|---|
| Application origin | `https://kubika-ebmf.vercel.app` |
| Tenant | BluePeak. The user confirmed this is a test tenant; the visible UI does not label it `TEST` or `STAGING`. |
| Build/version | Not displayed in the UI. |
| App account | Jay code, shown as ADMIN in the tenant shell. Account email omitted from this record. |
| POS actor/role | Jay, cashier session. |
| Branch/warehouse | Main warehouse (`WH-001`). Other warehouse choices visible: Cold Room, Musanze warehouse, Rubavu warehouse. |
| Register | Tresor KAMANZI; earlier UI showed register code `POS-A3C0B830`. |
| Currency | RWF. |
| Timezone | Client timezone is Europe/Bucharest. The report page says its daily snapshot runs at 23:59 UTC; the app's date/timezone configuration was not independently visible. |
| Browser/device | Google Chrome on Windows desktop; browser version and hardware model not recorded. |
| Viewport | 1280 × 540 pixels in the captured browser view. |
| Test peripherals | Scanner, receipt printer, label printer, and payment simulator were not confirmed available. |
| Test sign-offs | Environment owner, Pharmacy owner, security/privacy owner, pilot lead, pharmacist, and observer sign-offs were not provided. |

## Stage 0 — Test environment and safety readiness

**Status: BLOCKED — gate not passed.**

| Check | Result | Evidence/notes |
|---|---|---|
| Non-production environment | **BLOCKED** | User confirmed the tenant is for testing, but the visible tenant name and hosted origin do not identify it as test/staging. The environment owner has not confirmed database isolation. |
| No real external effects | **BLOCKED** | Pharmacy tender settings show manual mobile-money confirmation; the report shows fiscal status `not_required` and no fiscal submissions. The UI did not establish that email/SMS, payment, insurer, and fiscal endpoints cannot reach live services. |
| Build and run metadata | **BLOCKED** | Tenant, branch, register, currency, browser family, client timezone, and viewport were captured above. Build number, Chrome version, device model, and app timezone remain unknown. |
| Separate role accounts | **BLOCKED** | Only the admin shell account and cashier session were available. Separate pharmacist, manager, stock operator, report-only, and denied-access accounts were not supplied. No accounts or permissions were changed. |
| Two branches and Till types | **BLOCKED** | Several warehouse choices are visible, but only one Pharmacy register was verified. A second Pharmacy register and a non-Pharmacy register were not verified. |
| Required synthetic fixtures | **BLOCKED** | Checkout shows 27 medicines, including OTC, prescription, and restricted items. Batch reports show 28 active batches. Required combination, cold-chain, multi-unit, regulated-ceiling, serial, expired, quarantined, recalled, missing-expiry, and reserved fixtures were not all verified. |
| Synthetic patient/prescription/insurer data | **PARTIAL** | A synthetic patient and a prescription marked `RX-UI-TEST-20261204-01` exist. A UI-test insurer/formulary entry was visible. There is no approved pharmacist script, manager account, or complete set of claim/payment scenarios. |
| Peripherals and clinical script | **BLOCKED** | Devices/simulators and a pharmacist-approved clinical test script were not available or confirmed. |
| Sign-offs and evidence handling | **BLOCKED** | Required environment, Pharmacy, security/privacy, pilot, and observer sign-offs are absent. |

**Stage 0 gate:** Initially recorded as STOP. The user later confirmed this is a test tenant and authorized a test register session. I proceeded only with low-impact UI navigation/session checks and read-only views; external endpoint isolation and required sign-offs remain unverified, so sale, dispense, refund, stock movement, claim settlement, and fiscal submission were not attempted.

## Exploratory UI observations before the formal checklist run

These are useful evidence for the eventual run, but they do **not** pass any checklist stage because Stage 0 is still blocked and the tests were not executed with all required pilot roles and sign-offs.

- The company till idle-lock value was changed to **5 minutes** under the user's earlier instruction. It remained 5 after saving and reloading the settings page.
- Pharmacy checkout opened after cashier sign-in, showed Main warehouse, and loaded 27 medicines.
- Checkout barcode search, OTC/prescription/restricted filters, and FEFO display were observed. A held OTC basket was recalled and cleared without completing a sale.
- The synthetic patient was selectable. A synthetic prescription with test-only, non-clinical instructions was saved and remained **Needs pharmacist review**. No approval or dispensing was performed.
- The cashier session displayed an enabled **Approve for dispensing** control on the prescription review panel. It was not activated. This needs a separate-role permission test before sign-off.
- The Batch Register product filter showed Paracetamol batch `BATCH-2026-001` with 120 on hand and the same lot was displayed by FEFO in checkout. No sale was completed.
- Reports showed non-Pharmacy products in Pharmacy sales (including a laptop and HDMI cable) and an invoice/journal difference of **RWF 12,773**. This is a high-priority scope/reconciliation defect to investigate.
- Current shift tender totals render as readable cash and MTN MoMo amounts. CSV, Excel, and PDF controls entered a brief busy state and re-enabled; actual downloaded files were not confirmed.
- A temporary price list remains in the test tenant, clearly marked unused, with no custom prices and no branch assignment. The UI did not expose a delete action when it was checked.
- The cold-storage page showed an inactive UI-test unit and historical temperature readings, including an excursion; no affected batches were quarantined in the visible history. No settings or readings were changed in this formal run.

## Stages 1–10

| Stage | Result | Reason |
|---|---|---|
| 1 — Sign-in, route access, navigation and session guards | **IN PROGRESS — BLOCKED at role-access check** | Pharmacy navigation and routes were exercised; see Stage 1 execution update below. A separate non-admin test account and denied-role credentials were unavailable, so the checklist requires stopping here. |
| 2 — Pharmacy setup, branches and readiness metadata | **NOT STARTED — blocked by Stage 0** | No formal field-by-field run; required owner/pharmacist sign-offs and branch fixtures are missing. |
| 3 — Medicine catalogue, batch receipt and stock safety | **NOT STARTED — blocked by Stage 0** | No controlled fixture set for the required batch states and peripherals/roles. |
| 4 — Patient and prescription intake | **NOT STARTED — blocked by Stage 0** | One synthetic intake flow was exploratory; full validation, upload, failure, and audit checks remain undone. |
| 5 — Pharmacist review and dispensing | **NOT STARTED — blocked by Stage 0** | Requires a separately authenticated registered pharmacist and an approved synthetic clinical script. No approval/dispense action was taken. |
| 6 — Pharmacy Checkout | **NOT STARTED — blocked by Stage 0** | Only exploratory cart/search/hold behavior was checked. Payment and completed-sale steps were not performed. |
| 7 — Insurance claims and customer credit | **NOT STARTED — blocked by Stage 0** | No verified insurer sandbox or approved test claim pathway. |
| 8 — Returns, recalls, adjustments and recovery | **NOT STARTED — blocked by Stage 0** | No return/refund or recall mutation was executed; these need verified test fixtures and authorized roles. |
| 9 — Reports, controlled ledger and reconciliation | **NOT STARTED — blocked by Stage 0** | Read-only reports were inspected, but the required role-based reconciliation, export file checks, and approved controlled-ledger procedure were not completed. |
| 10 — Full workflow regression and launch sign-off | **NOT STARTED — blocked by Stage 0** | Depends on all prior stages and the listed owner sign-offs. |

## Known follow-up items

1. Make the test environment visibly identifiable and obtain confirmation that its database and all messaging, payment, insurer, and fiscal endpoints are isolated from live services.
2. Provide separate, already provisioned test accounts for the required roles and a denied-access user. The UI security/permission settings were not changed.
3. Confirm the two-branch/Till fixture set, test peripherals/simulators, and an approved synthetic pharmacist script.
4. Investigate Pharmacy report inclusion of non-Pharmacy items and the RWF 12,773 journal difference before pilot sign-off.
5. Re-run the complete checklist from Stage 0 in order after the gate is approved; attach sanitized evidence and record each action's persisted result.

**No overall PASS or market-readiness claim is made.**

## Stage 1 execution update (2026-12-04; UI only)

**Status: BLOCKED at checklist step 3 (role-based access).** The user confirmed the hosted tenant is for testing and authorized opening a cashier session. I did not complete a sale, dispense, refund, cash movement, stock movement, or configuration change.

| Check | Result | Observed UI evidence |
|---|---|---|
| Pharmacy navigation visibility | **PARTIAL** | The Pharmacy Till sidebar group showed Checkout, Prescriptions, Reports, and Setup while the Main warehouse Pharmacy register was active. Only one active Pharmacy register was available, so the non-Pharmacy-till visibility comparison could not be checked. |
| Route access | **PARTIAL / FAIL** | Pharmacy Checkout opened through the visible button and loaded the medicine shelf (27 items) with an empty sale. Pharmacy Reports and Pharmacy Setup loaded by direct URL. The Prescription desk route showed a session-required screen when signed out and loaded after cashier sign-in. Typing the direct Checkout URL redirected through /pos/till and ended at /pos/pharmacy/till; opening Checkout using the visible Pharmacy button worked. Record this as a direct-link routing defect. |
| Role and denied-route checks | **BLOCKED** | Only the admin shell and one available cashier profile were present. There was no separately authenticated pharmacist, manager, report-only, stock-operator, or denied-access user. The checklist says stop the stage when a step is blocked; no roles or access settings were changed. |
| Register context | **PASS for available register** | POS Register Settings showed one register, Tresor KAMANZI, assigned to Main warehouse, with 7 paired devices. The checkout header showed the same register/location, Online, and Shift open. Non-Pharmacy, wrong-branch, unbound, and inactive register cases remain untested because no such test register was available. |
| Lock and recovery | **PARTIAL** | Register settings showed a 5-minute inactivity lock. After extended inactivity the UI showed REGISTER LOCKED; entering the supplied test cashier PIN returned to the Pharmacy workspace. After further inactivity the route required a new POS session; signing in again returned to the active Shift 5 on Tresor KAMANZI. The exact timeout duration was not measured, and idle-lock behavior with a cart open was not tested. |
| Duplicate tab | **PASS for session separation** | The duplicate tab did not inherit the cashier register session or stock-location context. It required its own POS sign-in/initialization. |
| Stage stop | **BLOCKED** | The role-based access check blocked full completion. Some session and duplicate-tab checks were also observed during this exploration, but they do not replace the missing role checks. Network/token failure, non-Pharmacy/inactive register, keyboard/focus order, and remaining checks are still untested. |

The Pharmacy Reports view again showed non-Pharmacy sales mixed into Pharmacy totals and a journal debit/credit difference of RWF 12,773. These remain high-priority defects already noted above. The synthetic prescription RX-UI-TEST-20261204-01 remained pending review; it was not approved or dispensed.

**Next required input to complete Stage 1:** provide credentials for a pre-provisioned non-admin test user and a denied-access test user, or provide the test-only email addresses and intended roles for creating them. Creating or assigning accounts that can access patient or prescription data requires an action-time confirmation before those access changes or invitations are submitted.

## Stage 1 continuation using the current account (2026-12-04; UI only)

At the user's direction, I continued with the current test identity rather than creating another account. No new account was created, and no sale, dispense, return, stock/cash movement, claim settlement, configuration save, or fiscal action was made.

| Check | Result | Observed UI evidence |
|---|---|---|
| Current identity suitability | **PARTIAL** | Tenant shell shows Jay code as Admin. Pharmacy Till session shows Jay as cashier; Pharmacy Setup lists Jay as a verified pharmacist. This combined identity can inspect the available Admin/pharmacist path but is not a clean ordinary-cashier or denied-role account. |
| Pharmacy Reports navigation | **PASS for page access** | Opened Pharmacy Reports from the Pharmacy sidebar. The report rendered sales, product/category/cashier/payment breakdowns, shift reconciliation, journal and stock-ledger reconciliation, prescription status, expiry windows, batch safety, controlled-substance ledger, fiscal status, and exports. Export buttons were visible; no export file was downloaded or inspected in this continuation. |
| Report data integrity | **FAIL / defect observed** | The Pharmacy report included non-Pharmacy items (including a Dell laptop and HDMI cable) in Pharmacy sales. It reported invoice total RWF 1,502,300 and COGS RWF 1,065,150 versus journal debits/credits RWF 2,580,223, with debit and credit differences of RWF 12,773. Stock quantity and stock-ledger quantity both showed 1,711. The figures were read from the test tenant UI and were not changed. |
| Pharmacy Setup navigation | **PASS for page access** | Opened Setup from the Pharmacy sidebar. The page displayed test-only tenant and branch profiles, pharmacist rows, cold-storage configuration/history, and a UI-test insurer. No field was edited or saved. The UI states regulator verification is not performed by the system. |
| Prescription desk route | **PARTIAL** | Earlier in this continuation, the synthetic prescription `RX-UI-TEST-20261204-01` was opened and closed without approval or dispensing. Its approval action was disabled while safety checks were unresolved. This does not prove pharmacist approval end to end. |
| Pharmacy Checkout navigation | **PASS for page access** | Returned by sidebar navigation. Main warehouse (WH-001), Online status, and an open shift for Jay were shown; the medicine shelf loaded 27 items and the sale was empty. OTC add controls were enabled; prescription and restricted product controls were disabled. No item was added. |
| Role denial, non-Pharmacy register, and branch denial | **BLOCKED** | The current Admin shell and registered-pharmacist cashier profile cannot establish what a non-pharmacist cashier or denied-role user is prevented from viewing/doing. No non-Pharmacy or inactive register was available. |
| Stage 1 result | **BLOCKED, not certified complete** | The current account verifies the visible navigation and allowed-page path, but the checklist's denied-role and non-Pharmacy-register checks remain required. Existing session, lock, duplicate-tab, and direct-route observations are recorded above. No account creation or permission changes were performed. |

**To finish Stage 1:** test with an already provisioned ordinary cashier and denied-access user, and provide a non-Pharmacy or inactive test register. If those accounts do not exist, specify a test-only email and intended least-privilege role for each account before creating or inviting them.

### System Control access-test setup (2026-12-04; UI only)

- User Management showed two active team members: Jay code (Administrator, no branch assigned) and Jay (Cashier, Main warehouse). Pharmacy Setup lists Jay as a verified pharmacist, so this is not a clean non-pharmacist cashier fixture.
- Roles & Permissions showed 13 built-in system roles, 0 custom roles, and 118 permission grants. The built-in Cashier role displayed Point of Sale/Till, Products, and Customers permissions. No role or grant was changed.
- The Add team member form states that invitations send a secure, one-time password setup link by email. It offers a role and branch assignment. I opened the form but did not enter an address or send an invitation; the destination and access would need to be confirmed before that security-sensitive action.
- Selecting “Back to POS apps” from Pharmacy Checkout returned to the App Launcher and showed the cashier as signed out. The shift was not closed.

The Stage 1 access check remains blocked pending a separate test identity without Pharmacy/pharmacist access. A Purchaser-role account with no branch is a candidate for the denied-route check, but it has not been created or invited.

### Access-test invitations (2026-12-04; UI only)

At the user's direction, two test-only invitations were sent through User Management. The form stated that the recipients receive one-time password setup links.

| Test identity | Role / branch | Observed status |
|---|---|---|
| Pharmacy Route Test | Purchaser / no branch | Invitation pending; no password setup or sign-in observed. |
| Pharmacy Route Test 2 | Purchaser / no branch | User Management showed “Invitation pending”; a success notice confirmed the invitation was sent. No password setup or sign-in observed. |

The first pending invite was left unchanged when the second email address was requested. Stage 1 remains **BLOCKED** until an invitee completes password setup and the Pharmacy route denial is tested with that identity. No password was created or viewed by the tester.

### Accepted invite status and sign-in handoff (2026-12-04; UI only)

- User Management now lists **Pharmacy Route Test 2** with the Purchaser role and no branch, without the earlier “Invitation pending” label. This confirms the invitation is no longer pending in the UI; a sign-in as that identity has not yet been observed.
- The user supplied a password in chat. The tester did not enter, use, or record it. Because the credential was disclosed in chat, the user was advised to replace it with a new unique password and enter that directly in a private browser window.
- Browser automation became unavailable for this chat, so the Pharmacy-route denial check awaits the user signing into the test account and returning control of the browser session.

**Stage 1 remains BLOCKED** until the Purchaser identity is signed in and Pharmacy route denial is observed, along with the remaining non-Pharmacy/inactive register checks.

### Test-account Pharmacy access grant (2026-12-04; User Management UI)

At the user's explicit confirmation, Pharmacy Route Test 2 (`jineza74@gmail.com`) was changed from **Purchaser / no branch** to **Cashier / Main warehouse (RRA 00)**. User Management closed the access editor after save and displayed the account with the new role and branch, verifying the update persisted.

This account is now intended for the allowed Pharmacy/POS route check; it is no longer the denied-access fixture. Pharmacy access as this user has not yet been verified: the controlled Chrome window remained signed in as Jay code (Administrator), including the other visible KUBIKA tab. Refresh/re-authenticate as Pharmacy Route Test 2 before continuing the allowed route check. Pharmacy Route Test (`inezaq467@gmail.com`) remains Purchaser / no branch and invitation pending as shown in User Management, so it remains the candidate denied-access fixture after its invite is accepted.
