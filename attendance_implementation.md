# Attendance Checker & Branded Reports Update

## Overview
Enhanced the Attendance Checker with a professional, branded PDF reporting capability. The reports now follow the Stopwash design language and provide visual indicators for different attendance statuses.

## Features Implemented

### 1. Branded PDF Report
- **Header**: Features a Dark Blue (`#001828`) header block similar to the application's navbar.
- **Typography**: Uses white text for the Report Title and Company Name in the header.
- **Layout**: Clear distinction between the header and the data table.
- **Pagination**: Intelligent page breaks with simplified headers on subsequent pages.

### 2. Color-Coded Status
- **Present**: **Green** (`#16a34a`) - Easy to scan for full attendance.
- **Late**: **Yellow/Orange** (`#ca8a04`) - Highlights issues without being alarmist.
- **Half-Day**: **Orange** (`#ea580c`) - Distinct from Late.
- **Absent**: **Red** (`#dc2626`) - Immediately draws attention to missed shifts.

### 3. Reporting Logic
- **Scope**: Generates report based on the selected Start/End date range in the modal.
- **Data**: Includes Date, Employee Name, and the color-coded Status.
- **Tech**: Utilizes `jsPDF` for client-side generation, ensuring speed and privacy.

## Usage
1. **Access**: Staff > Attendance Checker > View History / Report.
2. **Filter**: Select the desired Date Range.
3. **Generate**: Click the **PDF** button. The downloaded file will now be a professionally styled document ready for management review.
