# Stopwash Vehicle Management System (SWOMS) - Feature Summary

The **Stopwash Vehicle Management System** is a comprehensive, cloud-integrated operational dashboard designed to manage daily vehicle wash operations, staff performance, financial reconciliation, and customer loyalty.

---

## 1. Security & Access Control
*   **Tiered Passcode Access**: Dual-level security with **Supervisor** and **HR** passcodes.
*   **Session Persistence**: Remembers active shifts. If the browser is refreshed during a shift, it automatically returns to the main dashboard without requiring a passcode.
*   **Role-Based UI**: Automatically hides sensitive Management/HR features from the standard operator view while keeping operational tools accessible.

## 2. Dynamic Shift Routine
*   **Pre-Shift Stock Check**: Forces a check of critical items (Shampoo, Tyre Shine, etc.) before the shift starts.
*   **Automated Stock Alerts**: If items are "Running Low," the system generates a pre-formatted WhatsApp message and sends it directly to the supervisor.
*   **Equipment Health Check**: Verifies the status of pressure washers. If equipment is marked as **BROKEN**, an instant **⚠️ Equipment Failure Alert** is sent via WhatsApp with a timestamp.
*   **Cash Reconciliation**: Includes a denomination counter for opening and closing cash to track every rupee in the drawer.

## 3. Order & Service Management
*   **Intelligent Order Form**: Quickly capture vehicle numbers, customer names, and phone numbers with auto-complete suggestions.
*   **Tiered Service Pricing**: Handles different vehicle sizes (Bike, Small/Car, Medium/SUV, Large/Van) with automated price calculations.
*   **Add-ons & Products**: Supports optional services (Wax, Vacuum) and physical products (Air Freshener, Wiper Fluid) with quantity tracking.
*   **Payment Flexibility**: Supports Cash and Card payments. Includes a "Final Paid Amount" field to handle discounts or manual price overrides.
*   **Live Queue**: A real-time table of pending and completed orders with search and pagination.

## 4. Staff & Payroll Management
*   **Employee Directory**: Manage employee codes, roles, and profiles.
*   **Smart Attendance Checker**: 
    *   Logs daily status: **Present, Late, Half-Day, Absent**.
    *   Visual status badges with a "one-click edit" interface for a clean UI.
*   **Tiered Incentive Rules**: Create complex bonus sets (e.g., "Weekday Tier: 15+ cars = 500 LKR", "Weekend Tier: 20+ cars = 750 LKR").
*   **Attendance-Linked Payroll**:
    *   Automatically calculates monthly bonuses based on daily shop totals.
    *   **Logic Safeguard**: Bonuses are weighted by attendance (100% for Present, 50% for Half-Day, 0% for Absent).
*   **Financial Adjustments**: Supports monthly recurring deductions, one-off deductions, and bonus adjustments.
*   **Salary Slip Generation**: Generates professional branded PDF salary slips with detailed bonus breakdowns for every employee.

## 5. Customer Retention & Analytics
*   **Loyalty Tracking**: Automatically identifies if a vehicle number has visited before.
*   **Analytics Dashboard**: Visual progress bars showing "New vs. Returning" customers.
*   **Variable Ranges**: Analyze retention rates over Weekly, Monthly, Quarterly, Yearly, or Custom date ranges.
*   **Management Insights**: Brief, actionable summaries of customer growth and loyalty trends.

## 6. Administrative Tools
*   **Expense Tracker**: Record cash-outs, shop expenses, and bank deposits directly from the dashboard.
*   **Leave Management**: 
    *   Staff can submit leave requests with reasons.
    *   HR has an Approval Dashboard to manage/approve/reject requests.
*   **Reporting Suite**: 
    *   **Daily Revenue PDF**: Branded report of the day's earnings.
    *   **CSV Data Export**: Export order history for advanced Excel analysis.
    *   **Attendance PDF**: Monthly attendance summaries for compliance and records.

## 7. Technical Architecture
*   **Cloud Hosted**: Powered by Google Firebase (Firestore) for real-time data sync across multiple devices.
*   **Responsive Design**: Built with Tailwind CSS to ensure the system works perfectly on Tablets, Mobiles, and Desktop PCs.
*   **Offline Awareness**: Designed to handle session states gracefully.

## 8. Standardized Accounting & Financial Digitization
*   **Daily Cash Tracking & Shift Handover**:
    *   Supports multiple shifts per day with unique identifiers.
    *   Standardized opening/closing with mandatory denomination breakdown.
    *   Digital countersigning for shift handovers between managers.
    *   Automated expected cash calculation considering sales, expenses, and deposits.
*   **Revenue & Sales Reporting**:
    *   Granular revenue tracking per service type and shift.
    *   Real-time variance detection with mandatory written explanations for high discrepancies.
*   **Expenses & Petty Cash Management**:
    *   Categorized expense logging with unique category codes.
    *   Managerial approval workflow for all cash-outs.
    *   Petty cash float management and reconciliation logs.
*   **Payroll & Staff Wages**:
    *   Attendance-linked wage calculations.
    *   Detailed monthly payroll summaries including bonuses and deductions.
*   **Immutable Audit Trail**:
    *   Every financial transaction and system action is logged.
    *   Includes timestamp, user, action type (Create/Edit/Approve/Delete), and before/after values for edits.
*   **Financial Controls**:
    *   No hard deletion of records; corrections only via adjustment entries with reasons.
    *   Duplicate entry flagging for risk mitigation.
    *   Standardized reporting with timestamps and user identifiers.

---
*Last Updated: March 2026*
