# Stopwash Order Management System (SWOMS)

**Version:** 2.5 (current production file: `SWOMS2.5.html`)
**Last Updated:** March 2026
**Platform:** Browser-based single-file web application
**Currency:** LKR (Sri Lankan Rupees)
**Timezone:** Asia/Colombo (Sri Lanka, UTC+5:30)

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [File Structure](#3-file-structure)
4. [Architecture Overview](#4-architecture-overview)
5. [Firebase Configuration & Database Schema](#5-firebase-configuration--database-schema)
6. [Access Control & Authentication](#6-access-control--authentication)
7. [Shift Lifecycle (User Flow)](#7-shift-lifecycle-user-flow)
8. [Core Features — Detailed Breakdown](#8-core-features--detailed-breakdown)
   - [8.1 Pre-Shift: Stock & Equipment Check](#81-pre-shift-stock--equipment-check)
   - [8.2 Start Shift / Opening Cash Count](#82-start-shift--opening-cash-count)
   - [8.3 Order Management](#83-order-management)
   - [8.4 Cash Out / Expense Logging](#84-cash-out--expense-logging)
   - [8.5 End Shift & Reconciliation](#85-end-shift--reconciliation)
   - [8.6 Session History](#86-session-history)
   - [8.7 Customer Retention Analytics](#87-customer-retention-analytics)
   - [8.8 Sales Performance Analytics](#88-sales-performance-analytics)
   - [8.9 EOD Accounts Approval Dashboard](#89-eod-accounts-approval-dashboard)
   - [8.10 Employee Management](#810-employee-management)
   - [8.11 Payroll & Salary Slips](#811-payroll--salary-slips)
   - [8.12 Incentive Rules](#812-incentive-rules)
   - [8.13 Leave Management](#813-leave-management)
   - [8.14 Audit Trail](#814-audit-trail)
   - [8.15 Invoice System](#815-invoice-system)
   - [8.16 Reports & Exports](#816-reports--exports)
9. [UI Layout & Navigation](#9-ui-layout--navigation)
10. [Multilingual Support](#10-multilingual-support)
11. [WhatsApp Integration](#11-whatsapp-integration)
12. [Client-Side Storage (localStorage / sessionStorage)](#12-client-side-storage-localstorage--sessionstorage)
13. [Service Pricing Table](#13-service-pricing-table)
14. [Key JavaScript Functions Reference](#14-key-javascript-functions-reference)
15. [Version History](#15-version-history)
16. [Development & Debug Scripts](#16-development--debug-scripts)
17. [Known Notes & Decisions](#17-known-notes--decisions)
18. [Deployment](#18-deployment)
19. [Handover Checklist for New Developer](#19-handover-checklist-for-new-developer)

---

## 1. Project Overview

SWOMS is a **point-of-sale and operations management dashboard** built for a physical car wash business ("Stopwash"). It is a **self-contained single HTML file** — no server, no build step, no framework — that a staff member opens in a browser (tablet or desktop) to manage the full daily workflow:

- Logging vehicle wash orders with payment
- Tracking cash, expenses, and bank deposits per shift
- Reconciling the cash drawer at shift end with mandatory manager sign-off
- Managing staff, leave, payroll, and performance bonuses
- Generating branded PDF reports and salary slips
- Analysing customer retention and daily revenue trends

The application is **cloud-backed by Google Firebase Firestore**, so data syncs in real-time across all devices open to the same file.

---

## 2. Technology Stack

| Layer | Technology | Version / Source |
|---|---|---|
| **HTML/CSS/JS** | Vanilla browser stack | No build tools |
| **CSS Framework** | Tailwind CSS | CDN: `cdn.tailwindcss.com` |
| **Font** | Inter (Google Fonts) | CDN |
| **Backend / Database** | Google Firebase Firestore | SDK v11.6.1 (ESM CDN) |
| **Auth** | Firebase Anonymous Auth | SDK v11.6.1 |
| **Charts** | Chart.js | CDN: `cdn.jsdelivr.net/npm/chart.js` |
| **PDF Generation** | jsPDF | CDN: `cdnjs.cloudflare.com`, v2.5.1 |
| **Screenshot (PDF)** | html2canvas | CDN: `cdnjs.cloudflare.com`, v1.4.1 |
| **Testing Scripts** | Playwright (Node.js) | `^1.58.2` (dev only, not part of the app) |

All external libraries are loaded from public CDNs. **The app requires an internet connection** both for CDN assets and for Firebase.

---

## 3. File Structure

```
Stopwash-POS-HTML/
│
├── SWOMS2.5.html              ← PRODUCTION FILE — use this one (10,594 lines)
│
├── --- Archived Versions (do not use in production) ---
├── SWOMS1.3.html              ← Early prototype
├── SWOMS1.4.html
├── SWOMS1.5.html
├── SWOMS1.6.html
├── SWOMS1.7.html
├── SWOMS1.8.html
├── SWOMS1.9.html
├── SWOMS2.0.html
├── SWOMS2.1.html
├── SWOMS.2.2.html             ← Note: odd naming (dot before 2.2)
├── SWOMS2.3.html
├── SWOMS2.4.html
│
├── --- Documentation ---
├── README.md                  ← This file
├── SYSTEM_SUMMARY.md          ← Feature summary (high-level, non-technical)
├── attendance_implementation.md ← Notes on the branded PDF attendance report feature
│
├── --- Development / Debug Scripts (not part of the app) ---
├── check_page.js              ← Playwright: loads pages, captures console errors
├── debug_elements.js          ← Playwright: checks critical DOM element presence
├── fix_swoms.py               ← Python: surgical line-based patch script for SWOMS2.0
├── scratch/check_syntax.py   ← Python: bracket-counter JS syntax checker
├── temp.js                    ← Scratch JS (Firebase boilerplate / retention logic)
├── temp19.js                  ← Scratch JS file
├── test.py                    ← Minimal Python note file
├── test_write.js              ← Playwright write-test script
│
├── package.json               ← Only dependency: playwright ^1.58.2
├── package-lock.json
└── node_modules/              ← Playwright install (dev only)
```

**The only file that matters for production is `SWOMS2.5.html`.** Everything else is development history or tooling.

---

## 4. Architecture Overview

```
Browser
  │
  ├── SWOMS2.5.html (single file)
  │     ├── <head>: Tailwind CSS, Chart.js, jsPDF, html2canvas (all CDN)
  │     ├── <body>: All HTML modals + main app content (lines 1–2875)
  │     └── <script type="module"> (lines 2876–10594)
  │           ├── Firebase SDK imports (ESM)
  │           ├── Constants & Global State
  │           ├── Helper/utility functions
  │           ├── Auth & passcode logic
  │           ├── Shift management (start/end/reconcile)
  │           ├── Order management (CRUD)
  │           ├── Employee / HR management
  │           ├── Payroll engine
  │           ├── Analytics (retention, sales)
  │           ├── Reporting (PDF, CSV)
  │           └── Event listeners (wired on DOMContentLoaded)
  │
  └── Google Firebase
        ├── Firestore Database (real-time data)
        └── Anonymous Authentication
```

The entire application is one JavaScript module (ES Module, `type="module"`) inside a single `<script>` tag. All functions that need to be called from HTML `onclick` attributes are explicitly assigned to `window.*` since module scope is not global.

---

## 5. Firebase Configuration & Database Schema

### Firebase Project Details

```javascript
const firebaseConfig = {
    apiKey:            "AIzaSyBPe3t4j9QbwHXwWw07q-7m2k0eFQ4fG2g",
    authDomain:        "stopwash-dashboard-001.firebaseapp.com",
    projectId:         "stopwash-dashboard-001",
    storageBucket:     "stopwash-dashboard-001.firebasestorage.app",
    messagingSenderId: "449182674276",
    appId:             "1:449182674276:web:0690a2051e0d4c4fc6de71",
    measurementId:     "G-5MN5RVTD4X"
};
const appId = "stopwash-dashboard-001"; // used as path prefix
```

The app uses **Firebase Anonymous Authentication** — it signs in silently with `signInAnonymously()` on load. No user accounts are needed.

### Firestore Data Path Convention

All data lives under one root path:

```
artifacts/{appId}/public/data/{collection}
```

Which expands to:

```
artifacts/stopwash-dashboard-001/public/data/{collection}
```

### Collections

| Collection | Description | Key Fields |
|---|---|---|
| `orders` | Every vehicle wash order (pending or completed) | `plateNumber`, `customerName`, `customerPhone`, `vehicleSize`, `services` (array), `calculatedPrice`, `finalPaidAmount`, `paymentMethod` (`CASH`/`CARD`), `status` (`PENDING`/`COMPLETED`), `timestamp`, `sessionId` |
| `sessions` | Each shift/session record | `startTime`, `endTime`, `staffName`, `openingBalance`, `closingBalance`, `cashSales`, `cardSales`, `totalExpenses`, `totalDeposits`, `variance`, `notes`, `status` (`OPEN`/`CLOSED`), `verifiedBy` (handover manager), `openingDenominations` (object), `closingDenominations` (object), `eodApproved` (boolean) |
| `expenses` | Cash outs and bank deposits | `type` (`EXPENSE`/`DEPOSIT`), `amount`, `category`, `paidTo`, `description`, `sessionId`, `timestamp` |
| `employees` | Employee directory | `code`, `name`, `phone`, `role` (`Washer`/`Supervisor`/`Trainee`/`Manager`), `baseSalary`, `recurringDeduction`, `recurringAddition`, `passcode` (4-digit PIN), `incentiveRuleId`, `canOpenShift` (boolean), `skipRecurring` (boolean) |
| `leaves` | Leave requests | `employeeId`, `employeeName`, `startDate`, `endDate`, `reason`, `status` (`PENDING`/`APPROVED`/`REJECTED`), `submittedAt` |
| `incentiveRules` | Named bonus rule sets | `name`, `tiers` (array of `{type, target, bonus}`), `weekdayTiers`, `weekendTiers` |
| `deductions` | One-off employee deductions | `employeeId`, `amount`, `reason`, `month`, `year`, `createdAt` |
| `bonusAdjustments` | Manual bonus additions/reductions per employee | `employeeId`, `amount`, `reason`, `month`, `year`, `createdAt` |
| `audit_logs` | Immutable action log | `timestamp`, `userId`, `userRole`, `action`, `category`, `targetId`, `before`, `after`, `reason` |
| `invoice_settings` | Single document `global` — company details for invoice header | `companyName`, `companyAddress`, `companyPhone`, `taxId` |
| `invoice_history` | Generated invoice records | `customerName`, `items` (array), `total`, `isPaid`, `createdAt` |
| `settings/stockLevels` | Single document — current stock status | `shampoo`, `tyreShine`, `glassCleaner`, `airFreshener`, `wiperFluid` (each `HIGH`/`LOW`) |

---

## 6. Access Control & Authentication

The system uses a **hardcoded 4-digit passcode** system — there are no real user accounts. Role is derived from which passcode is entered:

| Passcode | Role | Access |
|---|---|---|
| `5252` | `EMPLOYEE` (Supervisor) | Full operational access: start shift, record orders, log expenses, view attendance, request stock. **Cannot** access HR/Payroll menus. |
| `6225` | `HR` | Full access to everything including: Employee Management, Payroll, Incentive Rules, Audit Trail, Create Invoice, Session History, all management menus. Also bypasses the stock checker on login and goes directly to the main app. **Can also set backdated timestamps** on expenses and orders. |
| `0706` | `ACCOUNTS` | Shows only the **EOD Accounts Approval Dashboard**. All standard operational UI is hidden. Used by an accounts officer to review and approve closed shifts. |

### How Passcode State is Preserved

- The entered passcode is stored in `sessionStorage` under key `swPasscode` for the duration of the browser session.
- On page load/refresh, the app reads this value to determine the role and automatically resumes the session without re-entering the passcode.
- On logout (`logoutUser()`), `sessionStorage` is cleared and the passcode modal is shown again.

### Individual Employee PINs (for Handover Verification)

Each employee stored in Firestore has a 4-digit `passcode` field. This PIN is **not** used for system login. It is only used during the **End Shift Handover** step, where the incoming manager must select their name and enter their PIN to digitally countersign the shift handover.

---

## 7. Shift Lifecycle (User Flow)

This is the complete step-by-step flow from opening the browser to closing the shift.

```
1. Page Load
   └── Firebase initialises, app checks sessionStorage for stored passcode
       ├── If passcode found AND open session in Firestore:
       │     └── Show "Resume Session" modal → Resume or Start New
       ├── If passcode found, no open session:
       │     └── Show main app directly (role determined from stored passcode)
       └── If no passcode:
             └── Show Passcode Modal

2. Passcode Entry (SUPERVISOR 5252 / HR 6225 / ACCOUNTS 0706)
   └── SUPERVISOR → Stock Checker Modal
       └── HR / ACCOUNTS → Main App (bypass stock check)

3. Stock Checker Modal [SUPERVISOR only]
   ├── Staff marks stock levels: Shampoo, Tyre Shine, Glass Cleaner,
   │   Air Freshener, Wiper Fluid → "Have Stock" or "Running Low"
   ├── Equipment check: Vacuum Cleaner, Pressure Gun, Mitts & Cloths,
   │   Power & Water → "Working/Clean/Stable" or "Faulty/Need Wash/Issues"
   ├── On "Save Stock & Next":
   │     ├── If any item is LOW → WhatsApp pre-composed stock alert sent to supervisor
   │     └── If any equipment FAULTY → WhatsApp equipment failure alert sent
   └── Proceeds to Start Shift Modal

4. Start Shift Modal
   ├── Live time/date display
   ├── Select Manager/Staff name (from Firestore employees list)
   ├── Cash Drawer Count: enter count of each denomination
   │     (LKR 5000, 1000, 500, 100, 50, 20, coins)
   │     → Total Opening Cash auto-calculated
   ├── Carryover notes (optional)
   └── "OBTAIN RECEIPT & START" → Creates session document in Firestore
         └── Stores session ID in localStorage ('sw_current_session_id')

5. Main Dashboard (Shift Active)
   ├── Order form: enter vehicle plate, phone, name
   │     → Select vehicle size (Bike/Small/Medium/Large)
   │     → Select add-ons/products (Air Freshener, Wiper Fluid, Vacuum)
   │     → Calculated price displayed
   │     → "Add Order" → saves to Firestore `orders`
   ├── Live queue: all PENDING/COMPLETED orders for current session
   │     → Mark complete → Payment modal (Cash/Card, final amount)
   │     → Edit / Delete order
   ├── Record Expense (nav button) → Cash Out Modal
   ├── Reports, Inventory, Staff menus
   └── "End Shift" button (header, SUPERVISOR role)

6. End Shift Modal
   ├── Shows: Opening Balance, Cash Sales, Card Sales, Expenses, Deposits, Expected Cash
   ├── Closing Denomination Count → Digitized Physical Count auto-calculated
   ├── Variance = Physical Count − Expected Cash
   │     ├── If variance > LKR 500 → mandatory explanation required
   │     └── Variance box turns red (over) or green (under) with colour coding
   ├── Handover Verification:
   │     └── Incoming manager selects their name + enters their 4-digit PIN
   │           → "Verify" checks PIN against Firestore employee record
   │           → Status changes to "SIGNED OFF"
   └── "CLOSE & SIGN-OFF" → Updates session in Firestore, clears localStorage session ID
         └── Auto-downloads PDF daily revenue report
```

---

## 8. Core Features — Detailed Breakdown

### 8.1 Pre-Shift: Stock & Equipment Check

**Triggered:** After SUPERVISOR passcode entry.

**Stock Items Checked:**
- Shampoo
- Tyre Shine
- Glass Cleaner
- Air Freshener
- Wiper Fluid

Each item has two buttons: **"Have Stock"** (default, blue) or **"Running Low"** (grey when not selected).

**Equipment Checked:**
- Vacuum Cleaner → Working / Faulty
- Pressure Gun → Working / Faulty
- Mitts & Cloths → Clean / Need Wash
- Power & Water → Stable / Issues

**On Save:**
1. The current stock status is written to Firestore at `settings/stockLevels`.
2. If **any** item is Running Low, the app generates a WhatsApp message listing low items and opens `wa.me/` in a new tab.
3. If **any** equipment is Faulty, a separate WhatsApp alert with a timestamp is sent.
4. The "Mark All In Stock" button instantly sets all items to HIGH/WORKING.

In **INVENTORY mode** (accessible from the navbar mid-shift via "Request Stock"), the same modal opens but in request mode — the save button sends a WhatsApp stock request instead of a stock update.

### 8.2 Start Shift / Opening Cash Count

The Start Shift modal includes a **denomination counter** for the physical cash drawer:

| Denomination | Input field |
|---|---|
| LKR 5,000 | `denom-5000` |
| LKR 1,000 | `denom-1000` |
| LKR 500 | `denom-500` |
| LKR 100 | `denom-100` |
| LKR 50 | `denom-50` |
| LKR 20 | `denom-20` |
| Coins (total value) | `denom-coins` |

The `calculateOpeningBalance()` function sums all denominiation × count values and displays the **Total Opening Cash** live. The denomination breakdown is saved into the session document in Firestore as `openingDenominations`.

The session document created in Firestore looks like:

```javascript
{
  startTime: ISO string,
  staffName: "Selected manager name",
  openingBalance: 12500,
  openingDenominations: { "5000": 2, "1000": 1, ... },
  carryoverNotes: "...",
  status: "OPEN",
  cashSales: 0,
  cardSales: 0,
  totalExpenses: 0,
  totalDeposits: 0,
}
```

### 8.3 Order Management

**Order Form Fields:**
- Vehicle Number Plate (mandatory, `#number-plate`) — with autocomplete from `<datalist>` populated by recent orders stored in localStorage.
- Phone Number (optional, `#customer-phone`) — with autocomplete.
- Customer Name (optional, `#customer-name`) — with autocomplete.

**Vehicle Sizes (radio buttons):**

| Size | Value | Price |
|---|---|---|
| Bike | `BIKE` | LKR 500 |
| Small (Car) | `SMALL` | LKR 750 |
| Medium (SUV) | `MEDIUM` | LKR 1,000 |
| Large (Van) | `LARGE` | LKR 1,250 |

**Products / Add-ons (checkboxes with quantity):**

| Item | Price |
|---|---|
| Air Freshener | LKR 500 per unit |
| Wiper Fluid | LKR 250 per unit |
| Interior Vacuum | LKR 500 |

`calculateTotal()` adds the selected base price + any checked product (price × quantity) and shows the total in the "Calculated Price" display.

**Order Lifecycle:**
1. `addOrder()` — saves order to Firestore `orders` collection with status `PENDING`.
2. Orders appear in the **Live Queue** (table on mobile becomes card grid).
3. `showPaymentModal()` — called when marking an order complete.
4. `finalizePaymentAndCompletion()` — marks order as `COMPLETED`, records `finalPaidAmount` and `paymentMethod` (`CASH`/`CARD`).
5. `saveOrderChanges()` — used by the Edit modal to update an order.
6. `deleteOrder()` — removes order from Firestore (HR only, with audit log).

**Queue Display:**
- 10 orders per page (`itemsPerPage = 10`)
- `changePage()` / `goToPage()` for pagination
- Search bar filters by plate, name, or phone in real time
- Daily target progress bar: `DAILY_TARGET = 15` vehicles (completed orders counted)
- Returning customer badge shown if same plate was seen in prior orders

**Autocomplete persistence:**
- `saveToRecentData()` saves vehicle plates, phones, names to localStorage (`RECENT_DATA_KEY`)
- `populateDatalists()` reads this data and fills `<datalist>` elements

### 8.4 Cash Out / Expense Logging

Accessed via "Record Expense" in the nav bar at any time during a shift.

**Two types:**

| Type | Description |
|---|---|
| `EXPENSE` | Cash paid out (cleaning supplies, wages, fuel, etc.) |
| `DEPOSIT / DROP` | Cash removed from the drawer and deposited to the bank safe |

**Fields:**
- Amount (LKR)
- Category (dropdown, populated from a hardcoded list)
- Paid To (vendor or staff name)
- Description (optional)

**HR Date Override:** When logged in as HR (6225), an additional date/time field appears allowing the transaction timestamp to be backdated for historical logging corrections.

All expenses are saved to Firestore `expenses` collection and linked to the current `sessionId`. The End Shift reconciliation then reads all expenses/deposits for the session to compute Expected Cash.

The modal also shows a **Recent Transactions** table with edit and delete actions.

### 8.5 End Shift & Reconciliation

Triggered by the **"End Shift"** button in the header. Only visible to EMPLOYEE (SUPERVISOR) role.

**Reconciliation Calculation:**
```
Expected Cash = Opening Balance + Cash Sales − Expenses − Deposits
Variance      = Physical Closing Count − Expected Cash
```

The **Closing Denomination Count** works identically to the Opening count — staff enters physical note counts, the total is computed, and the variance is shown live with colour coding:
- Green box = within tolerance
- Red box = discrepancy detected

**Mandatory notes if variance > LKR 500** — the textarea is highlighted and the close button checks for this.

**Handover Verification flow:**
1. Incoming manager selects their name from dropdown (`handover-verified-by`)
2. Enters their 4-digit PIN (`handover-pin`)
3. Clicks "Verify" → `verifyHandover()` fetches the employee record from Firestore, compares the PIN
4. If correct → status label shows "SIGNED OFF", `handover-confirmed-by` hidden field is set
5. "CLOSE & SIGN-OFF" button becomes active → `finalizeCloseShift()` runs

On close:
- Session doc is updated with all closing data, `status: "CLOSED"`
- `currentSessionId` is cleared from localStorage
- A **Daily Revenue PDF** is auto-generated and downloaded via jsPDF

### 8.6 Session History

Accessible from the **Reports** menu (HR only in the nav, but the modal appears for all roles once menu is accessed).

**Columns shown:**
Date, Staff, Opening Balance, Sales (Cash), Sales (Card), Closing Balance, Variance, Notes, Prioritize

**HR-only features within the modal:**
- **Manual Session Opening** — opens a backdated session manually, used to force the system to recalculate sales from a specific historical time window. Fields: Staff Member, Start Date/Time, End Date/Time (optional), Opening Balance.
- **Edit Session** — `editSession(sessionId)` opens the Edit Session Modal allowing full editing of session times, opening/closing balances, cash/card sales, expenses, deposits, denomination breakdowns, and closing notes. Also has a "Recalculate Totals from List" button that re-sums expenses/deposits from the Firestore records.
- **Redownload Report** — regenerates the PDF for any historical session.
- **Delete Session** — removes session from Firestore (with confirmation).
- **Clear All History** — deletes all sessions (destructive).

### 8.7 Customer Retention Analytics

Only shown for **HR** role. Displayed as a card above the order form.

**Purpose:** Identifies whether vehicles visiting in the selected period are new (first-ever visit) or returning (seen in prior orders).

**Periods:** WEEKLY, MONTHLY, QUARTERLY, YEARLY, CUSTOM (date range picker)

**Calculation logic (`calculateRetention()`):**
1. Loads **all** orders from Firestore `orders`
2. Determines the selected period's date window
3. Splits orders into "current period" and "prior" sets
4. For each vehicle plate in the current period, checks if that plate appears in the prior set
   - Found in prior → **Returning** customer
   - Not found → **New** customer
5. Renders progress bars and percentage

**Display:**
- Returning Vehicles count + blue progress bar
- New Arrivals count + green progress bar
- Retention percentage (returning / total)
- Management insight summary text
- Analysis period label (date range displayed as a chip)

### 8.8 Sales Performance Analytics

Only shown for **HR** role. Chart.js bar/line chart comparing revenue.

**Periods:** WEEKLY, MONTHLY, QUARTERLY, YEARLY

`calculateSalesStats()` queries Firestore orders for the selected period and the previous period for comparison, then `updateChartUI()` renders a Chart.js chart with:
- Current period revenue bars
- Previous period comparison line overlay
- Revenue summary stats (total, average, best day, etc.)

### 8.9 EOD Accounts Approval Dashboard

Only shown for **ACCOUNTS** role (`0706` passcode). The standard operational UI is entirely hidden.

**Shows:**
- Count of unapproved shifts
- Total System Revenue (sum of all sales)
- Total Actual Cash (sum of physical closing counts)
- Logged Expenses total

**Table columns:**
Shift Name/Time, Managers, Gross Sales, System Balance, Drawer Count, Difference, Status, Actions

**Actions:**
- `approveEOD(sessionId)` — marks session `eodApproved: true` in Firestore
- `toggleEodDetails()` — expands a row to show full session detail breakdown

### 8.10 Employee Management

HR-only modal. Two-panel layout: Add/Edit form (left) + Employee Directory table (right).

**Employee record fields:**
- **Emp Code** (e.g. `SW001`)
- **Full Name**
- **Phone Number**
- **Role** — dropdown: `Washer`, `Supervisor`, `Trainee`, `Manager`
- **Monthly Base Salary** (LKR)
- **Fixed Deduction** (recurring monthly deduction)
- **Fixed Addition** (recurring monthly addition)
- **Login PIN** (4-digit, used for shift handover verification)
- **Incentive Rule** — dropdown populated from `incentiveRules` collection
- **Can Open/Close Shifts** — checkbox (supervisor-role flag)
- **Skip Recurring Adjustments** — checkbox to skip deduction/addition for the current month

**Actions per employee:**
- Edit — loads record into form
- Deductions button — opens Deductions sub-modal for one-off deductions
- Adjustments button — opens Bonus Adjustments sub-modal
- Delete — soft-delete (removes from Firestore with audit log)

All saves/edits/deletes are logged to the `audit_logs` collection.

### 8.11 Payroll & Salary Slips

HR-only modal. Shows all employees with their monthly payroll summary.

**Payroll Calculation per employee (`loadPayrollDashboard()`):**

```
Net Pay = Base Salary
        + Attendance Bonus (from Incentive Rule, if assigned)
        + Bonus Adjustments (one-off, from bonusAdjustments collection)
        + Fixed Addition (recurringAddition)
        - Fixed Deductions (recurringDeduction)
        - One-off Deductions (from deductions collection)
```

> **Important note on attendance-linked bonuses:** As of v2.5, the attendance link to bonus calculation has been **removed**. The bonus multiplier is always 100% regardless of attendance status. The comment in the code at line 6687 reads: `// 7. Attendance has been completely removed`. The bonus is now purely based on the daily vehicle count against the incentive rule tiers.

**Incentive Bonus calculation:**
- All orders for the selected month are loaded
- Orders are grouped by date
- For each date, the total vehicle count is checked against the employee's assigned incentive rule tiers
- If the count meets a tier threshold, the bonus for that tier is added
- Weekday vs weekend differentiation is applied using `isWeekend()` (Saturday=6, Sunday=0)

**Salary Slip PDF Generation (`generateSalarySlip()`):**
- Generated with jsPDF
- Branded with Stopwash header (dark blue `#001828` background)
- Contains: Employee name, code, role, month/year, base salary, itemised bonus breakdown by date, deductions list, bonus adjustments, net pay
- Downloaded as `SalarySlip_[name]_[month].pdf`
- Audit log entry created for each salary slip generation

**Payroll Breakdown Modals:**
- `showBonusBreakdown(empId)` — lists each date and the bonus earned
- `showDeductionsBreakdown(empId)` — lists all deductions

### 8.12 Incentive Rules

HR-only modal. Manages named bonus rule sets that can be assigned to employees.

**Rule structure:**
```javascript
{
  name: "Standard Weekday Rule",
  weekdayTiers: [
    { target: 10, bonus: 250 },  // 10+ vehicles = LKR 250
    { target: 15, bonus: 500 },  // 15+ vehicles = LKR 500
    { target: 20, bonus: 750 },
  ],
  weekendTiers: [
    { target: 15, bonus: 500 },
    { target: 20, bonus: 750 },
  ]
}
```

The UI has a dynamic form with "+ Add Tier" buttons for both weekday and weekend tier sets. `addIncentiveTier()` adds a new row with target and bonus inputs.

Multiple employees can share the same incentive rule. Deleting a rule does not affect employees already assigned to it (their `incentiveRuleId` becomes a dangling reference — the payroll calculation skips rules that cannot be found).

### 8.13 Leave Management

Accessible to **all roles** from the Staff menu.

**Two views (role-gated):**
- **Staff view** — employees see only their own leave request history and can submit new requests
- **HR view** — HR sees all pending requests with Approve/Reject/Delete controls

**Leave request fields:**
- Employee name (select from list)
- Start Date
- End Date
- Reason (confidential)

**Status values:** `PENDING`, `APPROVED`, `REJECTED`

`processLeave(leaveId, newStatus)` updates the document in Firestore.

### 8.14 Audit Trail

HR-only modal. Shows a filterable log of all system actions.

**Every significant action calls `logAuditAction()`:**
```javascript
window.logAuditAction(action, category, targetId, before, after, reason)
```

This writes to Firestore `audit_logs` with:
- `timestamp` — ISO string
- `userId` — Firebase anonymous user ID
- `userRole` — `EMPLOYEE`, `HR`, `ACCOUNTS`
- `action` — e.g. `CREATE_ORDER`, `EDIT_SESSION`, `DELETE_EMPLOYEE`, `GENERATE_SALARY_SLIP`
- `category` — e.g. `ORDER`, `SESSION`, `EMPLOYEE`, `EXPENSE`
- `targetId` — Firestore document ID of the affected record
- `before` — snapshot of the data before the change
- `after` — snapshot of the data after the change
- `reason` — reason provided (for edits/deletes)

Logs are immutable — no delete function exists for audit logs.

### 8.15 Invoice System

HR-only modal. Creates custom invoices for corporate clients or special billing.

**Tabs:**
1. **New Invoice** — form with customer name, multiple line items (description, quantity, unit price), calculated total, paid/unpaid status
2. **Invoice History** — table of all generated invoices with reprint, edit, toggle paid status, and delete

**Invoice Settings** (separate panel):
- Company name, address, phone, tax/registration ID
- Saved to `invoice_settings/global` document in Firestore

**PDF generation (`generateCustomInvoicePDF()`):**
- Uses html2canvas to render the invoice HTML element to an image
- Embeds the image in a jsPDF document
- Downloaded as `Invoice_[customer].pdf`

**`loadInvoiceCustomers()`** — pre-populates customer autocomplete from existing orders.

### 8.16 Reports & Exports

| Report | Function | Format | Notes |
|---|---|---|---|
| Today's Revenue PDF | `exportOrdersToPDF()` | PDF (jsPDF) | Branded report of current day's completed orders and totals |
| Previous Day Report | `exportOrdersToPDF(targetDate)` | PDF (jsPDF) | Same format but for a selected prior date |
| Master CSV Export | `exportCompletedOrdersToCSV()` | CSV | All completed orders (all time) with all fields |
| Salary Slip | `generateSalarySlip()` | PDF (jsPDF) | Per employee, per month |
| Session PDF | `redownloadReport()` | PDF (jsPDF) | Regenerates the end-of-shift revenue report |

All PDFs are client-side generated (no server) and downloaded directly.

---

## 9. UI Layout & Navigation

### Header (sticky, `bg-white`)
- Hamburger menu (mobile)
- Title: "Stopwash Order Management"
- Language switcher (EN / සිං / தமிழ்)
- "● Active" session badge (green pill, shown when shift is active)
- "Switch" button (logout/switch user)
- "End Shift" button (red, only shown to EMPLOYEE role when session is active)

### Navigation Bar (sticky, `bg-[#001828]` dark navy)

**Desktop** (hidden on mobile, `hidden md:block`):

| Menu Item | Type | Contents |
|---|---|---|
| Record Expense | Button | Opens Cash Out Modal directly |
| Reports | Dropdown | Today's Revenue PDF, Previous Day Report, Master CSV Export, Session History |
| Inventory | Dropdown | Request Stock (opens Stock Checker in request mode) |
| Staff | Dropdown | Leave Requests; Management sub-menu → Manage Employees, Run Payroll, View Audit Trail, Incentive Rules, Create Invoice |

**Mobile** (slide-out panel, `#mobile-nav-panel`): Same items in vertical list format. The "Management" sub-items are hidden in a nested `#mobile-hr-container` div which is shown/hidden based on role.

### Main Content Area (scrollable, `container mx-auto`)

Order of sections from top to bottom:
1. **Accounts Dashboard** — shown only for ACCOUNTS role, hidden otherwise (`id="accounts-dashboard"`)
2. **Stock Warning Widget** — red banner, shown when stock was marked low at start of shift (`id="stock-warning-container"`)
3. **Customer Retention Dashboard** — shown only for HR role (`id="customer-retention-dashboard"`)
4. **Sales Performance Analytics** — shown only for HR role (`id="sales-performance-dashboard"`)
5. **New Order Form** — shown for EMPLOYEE role (`class="non-accounts"`)
6. **Order History / Live Queue** — shown for EMPLOYEE role

### Modal Stack (z-index ordering)

All modals use fixed positioning with high z-index values:

| Modal | z-index | ID |
|---|---|---|
| Passcode | 100 | `passcode-modal` |
| Stock Checker | 99 | `stock-checker-modal` |
| Resume Session | 99 | `resume-session-modal` |
| Start Shift | 98 | `start-shift-modal` |
| End Shift | 110 | `end-shift-modal` |
| History | 100 | `history-modal` |
| Edit Session | 101 | `edit-session-modal` |
| Cash Out | 102 | `cash-out-modal` |
| Employee Mgmt | 100 | `hr-employee-modal` |
| Leave Mgmt | 100 | `hr-leave-modal` |
| Payroll | (standard) | `hr-payroll-modal` |
| Incentive Rules | (standard) | `hr-incentive-rules-modal` |
| Audit Trail | (standard) | `hr-audit-modal` |
| Invoice | (standard) | `invoice-modal` |

---

## 10. Multilingual Support

The app supports three languages switchable in real-time from the header:

| Code | Language | Button Label |
|---|---|---|
| `en` | English (default) | EN |
| `si` | Sinhala | සිං |
| `ta` | Tamil | தமிழ் |

**Implementation:**
- HTML elements that need translation have a `data-i18n="key"` attribute
- The `TRANSLATIONS` object (defined in JS) contains key→text mappings for all three languages
- `changeLanguage(lang)` iterates all `[data-i18n]` elements and updates their `textContent`
- Selected language is saved to `localStorage` under key `sw_lang`
- On page load, the saved language is applied automatically

**Translation keys cover:** All navigation labels, button text, modal titles, status labels, and section headers.

---

## 11. WhatsApp Integration

Two places in the app send WhatsApp messages by opening `https://wa.me/` URLs in a new tab.

### Low Stock Alert (during Stock Checker)
- Triggered when one or more stock items are marked "Running Low"
- Phone number: hardcoded in the `saveStockAndShowStartShift()` function
- Message format: lists all low-stock items by name, includes a greeting and request line
- Opens `window.open(whatsappUrl, '_blank')`

### Equipment Failure Alert (during Stock Checker)
- Triggered when one or more equipment items are marked "Faulty"
- Message format: `⚠️ Equipment Failure Alert — [timestamp] — [list of faulty items]`
- Same `wa.me` mechanism

> **Note for developer:** The supervisor's WhatsApp phone number is hardcoded inside `saveStockAndShowStartShift()`. Search for `wa.me/` in `SWOMS2.5.html` to find and update the number.

---

## 12. Client-Side Storage (localStorage / sessionStorage)

| Storage | Key | Purpose | Cleared when |
|---|---|---|---|
| `sessionStorage` | `swPasscode` | Stores the entered passcode to preserve role across page refreshes | On logout (`logoutUser()`) or browser tab close |
| `localStorage` | `sw_current_session_id` | Stores the active Firestore session document ID | On shift close (`finalizeCloseShift()`) |
| `localStorage` | `sw_lang` | Selected language (`en`, `si`, `ta`) | Never (persists until manually cleared) |
| `localStorage` | `sw_recent_data` (RECENT_DATA_KEY) | Autocomplete data: `{plates: [...], phones: [...], names: [...]}` | Never (accumulates indefinitely) |

---

## 13. Service Pricing Table

Prices are **hardcoded in the HTML** (not stored in Firestore). To change prices, edit the HTML directly and update the `calculateTotal()` and `calculateBreakdown()` functions in the JavaScript block.

| Service | Element ID | Price (LKR) |
|---|---|---|
| Bike wash | `size-bike` | 500 |
| Small / Car wash | `size-small` | 750 |
| Medium / SUV wash | `size-medium` | 1,000 |
| Large / Van wash | `size-large` | 1,250 |
| Air Freshener (product) | `product-air-freshener` | 500 per unit |
| Wiper Fluid (product) | `product-wiper-fluid` | 250 per unit |
| Interior Vacuum (add-on) | `product-vacuum` | 500 |

The price labels displayed next to each option (e.g. `id="price-bike"`) are updated by the `calculateTotal()` function when a size is selected.

---

## 14. Key JavaScript Functions Reference

All functions are defined inside the `<script type="module">` block starting at line 2876. Functions that need to be accessible from HTML `onclick=""` attributes are attached to `window.*`.

### Authentication & Access
| Function | Line (approx.) | Description |
|---|---|---|
| `window.attemptPasscodeLogin()` | 3569 | Validates entered passcode, sets role, triggers next flow step |
| `window.updateUIVisibilityByRole()` | 3601 | Shows/hides menus and sections based on `currentUserRole` |
| `window.logoutUser()` | 3672 | Clears sessionStorage, resets state, shows passcode modal |
| `window.showMainApp()` | 3698 | Hides all pre-login modals, shows main dashboard |

### Shift Management
| Function | Line (approx.) | Description |
|---|---|---|
| `showStockChecker(mode)` | 3766 | Shows stock/equipment check modal in INITIAL or REQUEST mode |
| `window.saveStockAndShowStartShift()` | 4875 | Saves stock levels, sends WhatsApp alerts if needed, shows Start Shift modal |
| `window.calculateOpeningBalance()` | 4853 / 5178 | Sums denomination inputs, updates opening total display |
| `window.confirmStartShift()` | 5200 | Creates session document in Firestore, stores ID in localStorage |
| `window.showEndShiftModal(sessionId)` | 5348 | Loads session data, populates reconciliation figures |
| `window.calculateClosingBalance()` | 5268 | Sums closing denomination inputs |
| `window.calculateVariance()` | 5323 | Computes Expected Cash and Variance, updates colour-coded display |
| `window.verifyHandover()` | 5283 | Validates incoming manager PIN against Firestore |
| `window.finalizeCloseShift()` | 5547 | Writes closing data to Firestore, clears session state, generates PDF |
| `window.resumeExistingSession()` | 6517 | Resumes a previously open session |
| `window.startNewShiftAnyway()` | 6547 | Overrides resume, starts a fresh session |

### Order Management
| Function | Line (approx.) | Description |
|---|---|---|
| `window.addOrder()` | 8851 | Validates form, adds order to Firestore |
| `window.calculateTotal()` | 4233 | Reads selected size + products, computes and displays total |
| `window.showPaymentModal(orderId, amount)` | 4002 | Opens payment confirmation modal |
| `window.finalizePaymentAndCompletion()` | 4168 | Marks order COMPLETED, records payment details |
| `window.showEditModal(orderId)` | 4041 | Loads order data into edit form |
| `window.saveOrderChanges()` | 8556 | Updates order in Firestore |
| `window.deleteOrder(orderId)` | 8914 | Deletes order from Firestore |
| `window.changePage(delta)` | 8522 | Paginate order list ±1 |
| `window.saveToRecentData(plate, name, phone)` | 8681 | Adds to localStorage autocomplete |
| `window.populateDatalists()` | 8693 | Fills `<datalist>` from localStorage |

### HR / Employee
| Function | Line (approx.) | Description |
|---|---|---|
| `window.showEmployeeModal()` | 5727 | Opens employee management modal, loads data |
| `window.loadEmployeeList()` | 5751 | Fetches employees from Firestore, renders table |
| `window.saveEmployee()` | 5833 | Creates or updates employee document |
| `window.editEmployee(id)` | 5905 | Loads employee into form for editing |
| `window.deleteEmployee(id)` | 5992 | Deletes employee document, logs audit |
| `window.updateStaffDropdowns()` | 6420 | Refreshes all employee-name dropdowns app-wide |

### Payroll
| Function | Line (approx.) | Description |
|---|---|---|
| `window.showPayrollModal()` | 6555 | Opens payroll modal |
| `window.loadPayrollDashboard()` | 6566 | Calculates payroll for selected month/year for all employees |
| `window.generateSalarySlip()` | 6895 | Generates and downloads PDF salary slip |
| `window.showBonusBreakdown(empId)` | 6836 | Opens bonus detail breakdown modal |
| `window.showDeductionsBreakdown(empId)` | 6868 | Opens deductions breakdown modal |

### Analytics
| Function | Line (approx.) | Description |
|---|---|---|
| `window.calculateRetention()` | 3245 | Computes new vs returning customers for selected period |
| `window.updateRetentionStats(period)` | 3211 | Sets active period tab and triggers calculation |
| `window.calculateSalesStats()` | 3025 | Queries orders for selected period, builds chart data |
| `window.updateSalesStats(period)` | 3008 | Sets active sales period tab and triggers recalculation |
| `window.updateChartUI()` | 3137 | Renders/updates the Chart.js bar chart |

### Cash Out / Expenses
| Function | Line (approx.) | Description |
|---|---|---|
| `window.showCashOutModal()` | 7456 | Opens cash out/expense modal |
| `window.saveCashOut()` | 7687 | Saves expense or deposit to Firestore |
| `window.editExpense(id)` | 7520 | Loads expense into form for editing |
| `window.deleteExpense(id)` | 7561 | Removes expense from Firestore |
| `window.setCashOutType(type)` | 7603 | Toggles between EXPENSE and DEPOSIT UI |

### Reports
| Function | Line (approx.) | Description |
|---|---|---|
| `window.exportOrdersToPDF(targetDate)` | 8989 | Generates PDF revenue report (today or specific date) |
| `window.exportCompletedOrdersToCSV()` | 8930 | Generates CSV of all completed orders |
| `window.generateInvoicePDF(orderId)` | 9148 | Generates per-order invoice PDF |
| `window.generateCustomInvoicePDF()` | 9903 | Generates custom invoice from invoice form |

### Utility / Helpers
| Function | Line (approx.) | Description |
|---|---|---|
| `window.parseFlexibleDate(d)` | 2911 | Parses ISO strings, JS Dates, Firestore Timestamps, DD/MM/YYYY strings |
| `window.toLocalISOString(date)` | 2970 | Converts Date to `YYYY-MM-DDTHH:MM` in local timezone (avoids UTC shift) |
| `window.getSLDate(dateObj)` | 3381 | Returns date string in `YYYY-MM-DD` format in Asia/Colombo timezone |
| `window.logAuditAction()` | 2981 | Writes audit log entry to Firestore |
| `window.changeLanguage(lang)` | 3494 | Switches UI language and saves to localStorage |
| `formatLKR(price)` | 3884 | Formats number as `LKR X,XXX.XX` string |
| `calculateBreakdown(order)` | 3890 | Builds human-readable service breakdown for an order |
| `initializeAppAndAuth()` | 4283 | Firebase init, anonymous auth, active session detection |
| `initializeEventListeners()` | 4385 | Wires up all button click handlers on DOM load |

---

## 15. Version History

All versions use the same Firebase project and data. They are self-contained snapshots of the application at different points in development.

| File | Lines | Key Additions |
|---|---|---|
| `SWOMS1.3.html` | ~2,900 | Initial working prototype — basic order form, shift start/end, Firebase integration |
| `SWOMS1.4.html` | — | Incremental refinement |
| `SWOMS1.5.html` | — | Add-ons and service options expanded |
| `SWOMS1.6.html` | — | Employee management added |
| `SWOMS1.7.html` | — | Payroll and incentive rules introduced |
| `SWOMS1.8.html` | — | Leave management added |
| `SWOMS1.9.html` | ~8,871 | Denomination counters, reconciliation, handover verification |
| `SWOMS2.0.html` | ~8,200 | Invoice system added; fix_swoms.py was a patch script for this version |
| `SWOMS2.1.html` | ~9,112 | Sales performance analytics chart (Chart.js) |
| `SWOMS.2.2.html` | ~9,815 | Note: odd naming convention (dot before version) — customer retention dashboard |
| `SWOMS2.3.html` | ~10,297 | Accounts role / EOD approval dashboard; ACCOUNTS_PASSCODE `0706` added |
| `SWOMS2.4.html` | ~10,498 | Session editing expanded; denomination editing in session edit modal |
| `SWOMS2.5.html` | ~10,594 | **Current production.** Audit trail improvements, manual session opening (HR), attendance removed from bonus calculation, UI refinements, iOS scroll fix |

---

## 16. Development & Debug Scripts

These files are **not part of the application** — they were used during development and debugging.

### `check_page.js`
Playwright script that launches a headless Chromium browser, loads `SWOMS2.0.html` and `SWOMS1.9.html`, and captures all `console.log` and `pageerror` events to terminal.

**To run:**
```bash
node check_page.js
```
Requires Playwright: `npm install` (already in `node_modules`).

### `debug_elements.js`
Playwright script that checks for the presence of critical DOM elements (passcode modal, stock modal, HR menu containers, etc.) in `SWOMS2.0.html` and logs the results.

**To run:**
```bash
node debug_elements.js
```

> **Note:** Both scripts have hardcoded file paths pointing to `/Users/thalalizzath/Downloads/...` (a Mac path). Update these paths if running on a different machine.

### `fix_swoms.py`
A Python script used to apply a surgical patch to `SWOMS2.0.html` — it fixed the invoice PDF generation (html2canvas positioning bug) and removed a redundant code block (lines 7116–7862, likely an old attendance section). This script has already been applied and is kept for reference only.

### `scratch/check_syntax.py`
A Python script that extracts the `<script type="module">` block from an HTML file and does a bracket-matching pass to detect unclosed `{`, `[`, `(` characters. Used as a quick JS syntax sanity check when the browser console wasn't clear enough.

**To run:**
```bash
python scratch/check_syntax.py
```
The target file path (`/Users/thalalizzath/Downloads/Stopwash System/SWOMS2.5.html`) is hardcoded at the bottom of the script.

### `temp.js` / `temp19.js`
Scratch JavaScript files — partial extracts of Firebase boilerplate and customer retention logic used during feature development. Not needed for production.

---

## 17. Known Notes & Decisions

### Attendance Removed from Bonus Calculation
In version 2.5, the bonus multiplier that was previously linked to attendance status (Present=100%, Half-Day=50%, Absent=0%) was removed. The comment in the code reads: `// 7. Attendance has been completely removed`. All employees now receive their full incentive bonus based solely on the daily vehicle count against their assigned incentive rule tiers. If attendance-linked bonuses need to be re-enabled, the original logic was: multiply the calculated bonus by a factor (1.0 / 0.5 / 0.0) based on the employee's attendance status for each day.

### Prices Are Hardcoded
Service prices (Bike: 500, Car: 750, SUV: 1000, Van: 1250, Air Freshener: 500, Wiper Fluid: 250, Vacuum: 500) are hardcoded in the HTML, not stored in Firestore. Any price change requires editing the HTML file. Future improvement: move prices to a Firestore settings document.

### WhatsApp Phone Number is Hardcoded
The supervisor's WhatsApp number for stock alerts is embedded in `saveStockAndShowStartShift()`. Search for `wa.me/` in the file to locate and update it.

### All Data is Public Within the Firebase Project
The Firestore path `artifacts/{appId}/public/data/{collection}` uses a `public` segment. Firebase Security Rules for this project likely allow open read/write to this path (common in canvas/embed environments). For production hardening, Firestore Security Rules should be reviewed and tightened to prevent unauthorised external writes.

### Anonymous Authentication
The app signs in with `signInAnonymously()`. Each browser session gets a unique `userId`. This `userId` is recorded in audit logs and referenced throughout, but it is not tied to any named user — it is purely a device identifier for audit trail purposes.

### The `open_flow_state` localStorage Key
The code references `localStorage.removeItem('open_flow_state')` in `confirmStartShift()`. This key is a vestigial reference from an earlier version that tracked pre-shift wizard state. It is cleaned up on shift start but no longer actively written.

### iOS Scroll Fix
A CSS rule forces all inputs, selects, and textareas to `font-size: 16px !important` on screens ≤768px. This prevents iOS Safari from auto-zooming when a form field is focused, which would break scrolling within modals.

### Session Resume Logic (Priority Order)
When the app loads and finds a stored passcode, it determines the active session in this order:
1. Check `localStorage.getItem('sw_current_session_id')` — if found and the Firestore document has `status: "OPEN"`, offer to resume
2. Fallback: query Firestore for any document in `sessions` with `status: "OPEN"` — use the first one found

---

## 18. Deployment

### How to Deploy

The system is a **single static HTML file**. No server-side code, no build process.

**Options:**
1. **Direct file access** — open `SWOMS2.5.html` in any modern browser (Chrome recommended). Works over `file://` protocol.
2. **Static hosting** — upload to any web server, GitHub Pages, Netlify, Vercel, or Firebase Hosting. The file works from any URL.
3. **Tablet / kiosk** — save the file locally on the device and open in Chrome or Edge. The Firebase connection requires internet.

### Requirements

| Requirement | Detail |
|---|---|
| Internet connection | Required at all times (Firebase Firestore + CDN libraries) |
| Browser | Any modern browser (Chrome, Edge, Firefox, Safari). Chrome recommended for best PDF output |
| Firebase project | `stopwash-dashboard-001` must be active and billing-enabled |
| Firebase Auth | Anonymous auth must be enabled in the Firebase Console |
| Firestore | Database must be provisioned; security rules must allow reads/writes to `artifacts/{appId}/public/data/**` |

### How to Update the System

1. Open the current production file (`SWOMS2.5.html`) in a code editor (VS Code recommended)
2. Make changes
3. Save as the next version (e.g. `SWOMS2.6.html`)
4. Test in browser — enter passcode `5252` to test supervisor flow, `6225` for HR, `0706` for accounts
5. Replace the file on the hosting platform or distribute the updated file to devices

### Changing the Firebase Project

To point the system at a different Firebase project (e.g. for a staging environment):
1. Locate the `firebaseConfig` object at around line 3525
2. Replace all values with the new project's config
3. Update the `appId` constant at line 2888 to match the new project's document path prefix

---

## 19. Handover Checklist for New Developer

Before taking over, verify the following:

**Access:**
- [ ] You have access to the Firebase Console for project `stopwash-dashboard-001`
- [ ] You can log into `console.firebase.google.com` and view the Firestore database
- [ ] You know all three system passcodes: `5252` (supervisor), `6225` (HR), `0706` (accounts)

**Understanding the Codebase:**
- [ ] You have opened `SWOMS2.5.html` in VS Code and can navigate the file
- [ ] You understand that all application logic is inside the single `<script type="module">` block starting at line 2876
- [ ] You can find a function by searching for `window.functionName = ` or `function functionName(`
- [ ] You understand that `window.*` functions are used to make module-scoped JS callable from HTML `onclick=""` attributes

**Firebase:**
- [ ] You understand the Firestore data path convention: `artifacts/stopwash-dashboard-001/public/data/{collection}`
- [ ] You can browse the Firestore collections listed in Section 5
- [ ] You have reviewed the Firebase Security Rules and understand who can read/write data

**Common Tasks:**
- [ ] To change service prices → search for `calculateTotal()` in the JS block and update the price constants
- [ ] To change the supervisor WhatsApp number → search for `wa.me/` and update the phone number
- [ ] To change passcodes → update `SUPERVISOR_PASSCODE`, `HR_PASSCODE`, `ACCOUNTS_PASSCODE` constants at lines 2883–2885
- [ ] To add a new employee → use the Employee Management modal (HR role → Staff → Management → Manage Employees)
- [ ] To add a new incentive rule → use Incentive Rules modal (HR role → Staff → Management → Incentive Rules)
- [ ] To run payroll → use Run Payroll modal (HR role → Staff → Management → Run Payroll) and select the month/year

**Testing:**
- [ ] Test the full shift flow: passcode → stock check → start shift → add 2-3 orders → record expense → end shift
- [ ] Test HR flow: passcode `6225` → employee management → payroll → audit trail
- [ ] Test on a mobile device / tablet — check that the card-style order list renders correctly and modals scroll properly

**Known things to watch out for:**
- [ ] The file path in `check_page.js` and `debug_elements.js` points to a Mac path — update if you need to use those scripts
- [ ] `fix_swoms.py` has already been applied to `SWOMS2.0.html` — do not re-run it
- [ ] All prices are hardcoded — price changes require editing the HTML
- [ ] Attendance is no longer linked to bonus calculations (removed in v2.5)
