
        import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
        import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
        import { getFirestore, doc, addDoc, onSnapshot, collection, query, deleteDoc, updateDoc, setLogLevel, getDoc, setDoc, orderBy, limit, getDocs, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

        // --- Configuration ---
        const SUPERVISOR_PASSCODE = '5252';
        const HR_PASSCODE = '6225';
        const DAILY_TARGET = 15;
        // Global Application State
        const appId = "stopwash-dashboard-001";
        let db, auth;
        let userId = null;
        let currentUserRole = 'EMPLOYEE'; // Default role ('EMPLOYEE' or 'HR')
        let currentSessionId = null;
        let currentOrders = [];
        let searchTerm = '';
        let currentPage = 1;

        const isWeekend = (dateStr) => {
            if (!dateStr) return false;
            const date = new Date(dateStr);
            const day = date.getDay(); // 0 is Sunday, 6 is Saturday
            return (day === 0 || day === 6);
        };
        const itemsPerPage = 10;
        let orderToCompleteData = null;
        let orderToEditData = null;

        let currentRetentionPeriod = 'WEEKLY';

        /**
         * Logic for Customer Retention Dashboard
         * Calculates new vs returning customers based on vehicle history
         */
        window.updateRetentionStats = function (period) {
            currentRetentionPeriod = period;

            // Update UI Tab States
            document.querySelectorAll('.retention-tab').forEach(btn => {
                btn.className = "retention-tab px-3 py-1.5 text-[10px] font-bold rounded-md transition-all text-gray-500 hover:bg-gray-200";
            });
            const activeBtn = document.getElementById(`btn-retention-${period.toLowerCase()}`);
            if (activeBtn) activeBtn.className = "retention-tab px-3 py-1.5 text-[10px] font-bold rounded-md transition-all bg-white shadow text-blue-600";

            // Toggle custom range visibility
            const customRangeEl = document.getElementById('retention-custom-range');
            if (customRangeEl) {
                if (period === 'CUSTOM') {
                    customRangeEl.classList.remove('hidden');
                    // Set sensible defaults if empty
                    const startEl = document.getElementById('retention-start-date');
                    const endEl = document.getElementById('retention-end-date');
                    if (!startEl.value) {
                        const d = new Date();
                        d.setDate(d.getDate() - 30);
                        startEl.value = getSLDate(d);
                    }
                    if (!endEl.value) {
                        endEl.value = getSLDate();
                    }
                } else {
                    customRangeEl.classList.add('hidden');
                }
            }

            calculateRetention();
        }

        window.calculateRetention = function () {
            if (!currentOrders || currentOrders.length === 0) return;

            const now_actual = new Date();
            let startTime = new Date();
            let endTime = new Date(); // Default to now

            switch (currentRetentionPeriod) {
                case 'WEEKLY':
                    startTime.setDate(now_actual.getDate() - 7);
                    startTime.setHours(0, 0, 0, 0);
                    break;
                case 'MONTHLY':
                    startTime.setMonth(now_actual.getMonth() - 1);
                    startTime.setHours(0, 0, 0, 0);
                    break;
                case 'QUARTERLY':
                    startTime.setMonth(now_actual.getMonth() - 3);
                    startTime.setHours(0, 0, 0, 0);
                    break;
                case 'YEARLY':
                    startTime.setFullYear(now_actual.getFullYear() - 1);
                    startTime.setHours(0, 0, 0, 0);
                    break;
                case 'CUSTOM':
                    const s = document.getElementById('retention-start-date').value;
                    const e = document.getElementById('retention-end-date').value;
                    if (!s || !e) return;
                    // Parse as local midnight to midnight
                    startTime = new Date(s + 'T00:00:00');
                    endTime = new Date(e + 'T23:59:59');
                    break;
            }

            // Orders strictly in the target window (Include all valid visits, not just completed)
            const currentPeriodOrders = currentOrders.filter(o => {
                if (!o.orderDate || o.status === 'CANCELLED') return false;
                const d = new Date(o.orderDate);
                return d >= startTime && d <= endTime;
            });

            // Orders strictly BEFORE the target window
            const historicalOrdersInRange = currentOrders.filter(o => {
                if (!o.orderDate || o.status === 'CANCELLED') return false;
                return new Date(o.orderDate) < startTime;
            });

            // Build set of unique plates seen in the past
            const historicPlatesSeen = new Set();
            historicalOrdersInRange.forEach(o => {
                const plate = (o.numberPlate || '').toUpperCase().replace(/\s+/g, '');
                if (plate) historicPlatesSeen.add(plate);
            });

            let returningCount = 0;
            let newCount = 0;
            const uniqueInPeriod = new Set();

            currentPeriodOrders.forEach(o => {
                const plate = (o.numberPlate || '').toUpperCase().replace(/\s+/g, '');
                if (!plate || uniqueInPeriod.has(plate)) return;

                if (historicPlatesSeen.has(plate)) {
                    returningCount++;
                } else {
                    newCount++;
                }
                uniqueInPeriod.add(plate);
            });

            const totalUnique = returningCount + newCount;
            const retRate = totalUnique > 0 ? Math.round((returningCount / totalUnique) * 100) : 0;
            const growthRate = totalUnique > 0 ? Math.round((newCount / totalUnique) * 100) : 0;

            // Update UI elements
            const updateText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            const updateBar = (id, pct) => {
                const el = document.getElementById(id);
                if (el) el.style.width = `${pct}%`;
            };

            updateText('returning-count-display', returningCount);
            updateText('new-count-display', newCount);
            updateText('retention-percentage', `${retRate}%`);
            updateText('growth-percentage', `${growthRate}%`);

            updateBar('returning-progress-bar', retRate);
            updateBar('new-progress-bar', growthRate);

            // Update Human Readable Summary
            const summaryEl = document.getElementById('retention-summary-text');
            if (summaryEl) {
                if (totalUnique === 0) {
                    summaryEl.innerHTML = "No vehicle activity recorded for this period.";
                } else {
                    summaryEl.innerHTML = `Audit identified <span class="text-gray-900 font-bold">${totalUnique}</span> unique customers: <span class="text-green-600 font-black">${newCount}</span> new arrivals and <span class="text-blue-600 font-black">${returningCount}</span> returning records.`;
                }
            }

            const displayLabel = `Analysis Range: ${startTime.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: (currentRetentionPeriod === 'YEARLY' || currentRetentionPeriod === 'CUSTOM') ? 'numeric' : undefined })} — ${endTime.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}`;
            const labelEl = document.getElementById('retention-period-label');
            if (labelEl) labelEl.textContent = displayLabel;
        }

        const PRICES = {
            sizes: {
                BIKE: 500.00,
                SMALL: 750.00,
                MEDIUM: 1000.00,
                LARGE: 1250.00
            },
            addons: {
                WAX: 250.00,
                VACUUM: 250.00
            },
            products: {
                AIR_FRESHENER: 500.00,
                VACUUM: 500.00,
                WIPER_FLUID: 250.00
            }
        };
        const COMPANY = {
            name: 'STOPWASH PVT LTD',
            address1: 'Colombo,',
            address2: 'Sri Lanka',
            email: 'hello@stopwash.lk'
        }

        // Global state for flow control
        let isOpeningMode = false;
        let currentLang = 'en';

        window.getSLDate = function (dateObj = new Date()) {
            try {
                return dateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
            } catch (e) {
                // Fallback if timezone not supported
                const slOffset = 5.5 * 60 * 60 * 1000;
                const slDate = new Date(dateObj.getTime() + slOffset);
                return slDate.toISOString().split('T')[0];
            }
        };

        const TRANSLATIONS = {
            'en': {
                'nav_finance': 'Finance',
                'nav_reports': 'Reports',
                'nav_inventory': 'Inventory',
                'nav_staff': 'Staff',
                'nav_management': 'Management',
                'nav_end_shift': 'End Shift',
                'nav_switch': 'Switch',
                'btn_present': 'Present',
                'btn_absent': 'Absent',
                'btn_late': 'Late',
                'btn_halfday': 'Half-Day',
                'stock_check': 'Daily Stock Check',
                'equip_check': 'Equipment & Utilities Check',
                'btn_next': 'Save & Next',
                'btn_save': 'Save Changes',
                'select_services': 'SELECT SERVICES & PRODUCTS',
                'order_history': 'ORDER HISTORY',
                'nav_hr_attendance': 'Attendance Checker',
                'view_history': 'View History / Report',
                'all_present': 'All Present',
                'record_cash': 'Record Cash Out / Expense',
                'daily_rev_pdf': 'Daily Revenue PDF',
                'comp_orders_csv': 'Completed Orders CSV',
                'request_stock': 'Request Stock',
                'leave_req': 'Leave Requests',
                'manage_emp': 'Manage Employees',
                'run_payroll': 'Run Payroll',
                'incentive_rules': 'Incentive Rules',
                'active_session': 'Active',
                'nav_invoices': 'Invoices',
                'create_invoice': 'Create Invoice'
            },
            'si': {
                'nav_finance': 'මූල්‍ය',
                'nav_reports': 'වාර්තා',
                'nav_inventory': 'තොග',
                'nav_staff': 'කාර්ය මණ්ඩලය',
                'nav_management': 'කළමනාකරණය',
                'nav_end_shift': 'මාරුව අවසන්',
                'nav_switch': 'මාරු වන්න',
                'btn_present': 'පැමිණ ඇත',
                'btn_absent': 'නැත',
                'btn_late': 'ප්‍රමාදයි',
                'btn_halfday': 'අර්ධ දින',
                'stock_check': 'දෛනික තොග පරීක්ෂාව',
                'equip_check': 'උපකරණ පරීක්ෂාව',
                'btn_next': 'සුරකින්න සහ ඊළඟ',
                'btn_save': 'සුරකින්න',
                'select_services': 'සේවාවන් තෝරන්න',
                'order_history': 'ඇණවුම් ඉතිහාසය',
                'nav_hr_attendance': 'පැමිණීමේ සටහන',
                'view_history': 'ඉතිහාසය / වාර්තා',
                'all_present': 'සියලු දෙනා පැමිණ ඇත',
                'record_cash': 'වියදම් සටහන් කරන්න',
                'daily_rev_pdf': 'දෛනික ආදායම් වාර්තාව',
                'comp_orders_csv': 'ඇණවුම් ලේඛනය (CSV)',
                'request_stock': 'තොග ඇණවුම් කරන්න',
                'leave_req': 'නිවාඩු ඉල්ලීම්',
                'manage_emp': 'සේවක කළමනාකරණය',
                'run_payroll': 'වැටුප් ලේඛනය',
                'incentive_rules': 'දිරිදීමනා නීති',
                'active_session': 'සක්‍රියයි',
                'nav_invoices': 'ඉන්වොයිසි',
                'create_invoice': 'ඉන්වොයිසි සාදන්න'
            },
            'ta': {
                'nav_finance': 'நிதி',
                'nav_reports': 'அறிக்கைகள்',
                'nav_inventory': 'இருப்பு',
                'nav_staff': 'ஊழியர்கள்',
                'nav_management': 'மேலாண்மை',
                'nav_end_shift': 'ஷிப்ட் முடிவு',
                'nav_switch': 'மாற்றவும்',
                'btn_present': 'வருகை',
                'btn_absent': 'இல்லை',
                'btn_late': 'தாமதம்',
                'btn_halfday': 'அரை நாள்',
                'stock_check': 'தினசரி இருப்புச் சரிபார்ப்பு',
                'equip_check': 'உபகரணங்கள் சரிபார்ப்பு',
                'btn_next': 'சேமித்து அடுத்து',
                'btn_save': 'சேமிக்கவும்',
                'select_services': 'சேவைகளைத் தேர்ந்தெடுக்கவும்',
                'order_history': 'ஆர்டர் வரலாறு',
                'nav_hr_attendance': 'வருகை சரிபார்ப்பு',
                'view_history': 'வரலாறு / அறிக்கை',
                'all_present': 'அனைவரும் வருகை',
                'record_cash': 'செலவுப்பதிவு',
                'daily_rev_pdf': 'வருமான அறிக்கை PDF',
                'comp_orders_csv': 'ஆர்டர் பட்டியல் CSV',
                'request_stock': 'இருப்பு கோரிக்கை',
                'leave_req': 'விடுமுறை கோரிக்கைகள்',
                'manage_emp': 'ஊழியர் மேலாண்மை',
                'run_payroll': 'ஊதிய பட்டியல்',
                'incentive_rules': 'ஊக்கத்தொகை விதிகள்',
                'active_session': 'செயலில்',
                'nav_invoices': 'இன்வாய்ஸ்கள்',
                'create_invoice': 'இன்வாய்ஸ் உருவாக்கு'
            }
        };

        window.changeLanguage = function (lang) {
            currentLang = lang;
            localStorage.setItem('sw_lang', lang);

            // Update Active Class
            document.querySelectorAll('.lang-btn').forEach(btn => btn.classList.remove('active'));
            document.getElementById(`lang-${lang}`).classList.add('active');

            // Apply Translations
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                if (TRANSLATIONS[lang][key]) {
                    el.textContent = TRANSLATIONS[lang][key];
                }
            });
        };

        // Initialize Language on Load
        setInterval(() => {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-US', {
                hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit',
                timeZone: 'Asia/Colombo'
            });
            const clockEl = document.getElementById('attendance-real-time-clock');
            if (clockEl) clockEl.textContent = timeStr;
        }, 1000);

        // Initialize Language on Load
        let LAST_CHECKED_DATE = getSLDate();

        setTimeout(() => {
            const savedLang = localStorage.getItem('sw_lang') || 'en';
            window.changeLanguage(savedLang);

            // Auto-Reset Check: If date changes, refresh attendance picker if it's today
            setInterval(() => {
                const currentToday = getSLDate();
                if (currentToday !== LAST_CHECKED_DATE) {
                    LAST_CHECKED_DATE = currentToday;
                    const dateInput = document.getElementById('attendance-date');
                    if (dateInput && !isOpeningMode) {
                        // If we're on "Today" view, update it
                        const displayLabel = document.getElementById('display-attendance-date');
                        if (displayLabel && displayLabel.textContent === "Today") {
                            dateInput.value = currentToday;
                            loadAttendanceForDate();
                        }
                    }
                }
            }, 60000); // Check every minute
        }, 500);

        // Global Firebase variables
        let app;


        // --- Firebase Configuration (HARDCODED) ---
        // REPLACE THE FOLLOWING 3 LINES WITH THE HARDCODED CONFIG:
        const firebaseConfig = {
            apiKey: "AIzaSyBPe3t4j9QbwHXwWw07q-7m2k0eFQ4fG2g",
            authDomain: "stopwash-dashboard-001.firebaseapp.com",
            projectId: "stopwash-dashboard-001",
            storageBucket: "stopwash-dashboard-001.firebasestorage.app",
            messagingSenderId: "449182674276",
            appId: "1:449182674276:web:0690a2051e0d4c4fc6de71",
            measurementId: "G-5MN5RVTD4X"
        };
        const initialAuthToken = null;


        // DOM Elements
        const mainAppContent = document.getElementById('main-app-content');
        const passcodeModal = document.getElementById('passcode-modal');
        const stockCheckerModal = document.getElementById('stock-checker-modal');
        const passcodeError = document.getElementById('passcode-error');
        const passcodeInput = document.getElementById('passcode-input');
        const loadingMessage = document.getElementById('loading-message');
        const ordersList = document.getElementById('orders-list');
        const userIdDisplay = document.getElementById('user-id-display');
        const addOrderBtn = document.getElementById('add-order-btn');
        const orderTimestampInput = document.getElementById('order-timestamp');
        const calculatedPriceDisplay = document.getElementById('calculated-price-display');
        const calculatedPriceInput = document.getElementById('calculated-price');
        const addonsSummary = document.getElementById('addons-summary');
        const downloadPdfBtn = document.getElementById('download-pdf-btn');
        const downloadCsvBtn = document.getElementById('download-csv-btn');
        const dailyTargetText = document.getElementById('daily-target-text');
        const dailyTargetProgressBar = document.getElementById('daily-target-progress-bar');

        // --- Authorization Functions ---

        /**
         * Attempts to log in using the entered passcode.
         */
        window.attemptPasscodeLogin = function () {
            const enteredCode = passcodeInput.value.trim();
            passcodeError.textContent = '';

            if (enteredCode === SUPERVISOR_PASSCODE) {
                currentUserRole = 'EMPLOYEE';
                sessionStorage.setItem('swPasscode', enteredCode);
                updateUIVisibilityByRole();

                // Check for recovery state (robust against mobile reloads)
                try {
                    const recoveryJson = localStorage.getItem('open_flow_state');
                    if (recoveryJson) {
                        const state = JSON.parse(recoveryJson);
                        // Check if recovery is from TODAY
                        if (state.stage === 'stock' && state.date === getSLDate()) {
                            console.log("Recovering opening flow: Skipping Attendance");
                            showStockChecker();
                            return;
                        }
                    }
                } catch (e) { console.error("Recovery check failed", e); }

                // Sequence: Attendance -> Stock/Equipment -> Opening Balance
                showOpeningAttendance();
            } else if (enteredCode === HR_PASSCODE) {
                currentUserRole = 'HR';
                sessionStorage.setItem('swPasscode', enteredCode);
                updateUIVisibilityByRole();
                showMainApp();
            } else {
                passcodeError.textContent = 'Invalid Passcode. Access Denied.';
                passcodeInput.value = '';
                passcodeInput.focus();
            }
        }

        window.updateUIVisibilityByRole = function () {
            const hrMenu = document.getElementById('hr-menu-container');
            const mobileHrMenu = document.getElementById('mobile-hr-container');
            const endShiftBtn = document.getElementById('menu-end-shift');
            const sessionInfo = document.getElementById('session-info-display');
            const historyMenu = document.getElementById('menu-history');

            if (hrMenu) {
                if (currentUserRole === 'HR') {
                    hrMenu.classList.remove('hidden');
                    if (mobileHrMenu) mobileHrMenu.classList.remove('hidden');
                    // Show Retention Dashboard
                    const retentionDash = document.getElementById('customer-retention-dashboard');
                    if (retentionDash) retentionDash.classList.remove('hidden');
                } else {
                    hrMenu.classList.add('hidden');
                    if (mobileHrMenu) mobileHrMenu.classList.add('hidden');
                    // Hide Retention Dashboard
                    const retentionDash = document.getElementById('customer-retention-dashboard');
                    if (retentionDash) retentionDash.classList.add('hidden');
                }
            }

            // Hide/Show session operations for HR
            if (currentUserRole === 'HR') {
                if (endShiftBtn) endShiftBtn.classList.add('hidden');
                if (sessionInfo) sessionInfo.classList.add('hidden');
                if (historyMenu) historyMenu.classList.remove('hidden');
            } else {
                // Employee view: Show end shift if session active (handled by showMainApp usually)
                // But ensure history is hidden if it was previously shown
                if (historyMenu) historyMenu.classList.add('hidden');
            }
        }

        window.logoutUser = function () {
            if (confirm("Switch user? This will reload the application.")) {
                sessionStorage.removeItem('swPasscode');
                location.reload();
            }
        }

        /**
         * Hides the passcode modal and shows the main application content.
         */
        /**
         * Hides the passcode modal and shows the main application content.
         */
        window.showMainApp = function () {
            console.log("Showing Main App. Session ID:", window.currentSessionId || currentSessionId);
            updateUIVisibilityByRole();
            passcodeModal.classList.add('hidden');
            mainAppContent.classList.remove('hidden');

            // Focus on the main input field for immediate use
            const numberPlateInput = document.getElementById('number-plate');
            if (numberPlateInput) numberPlateInput.focus();

            // Unhide Menu Items (if session active)
            const sid = window.currentSessionId || currentSessionId;
            if (sid) {
                const sessionInfo = document.getElementById('session-info-display');
                if (sessionInfo) sessionInfo.classList.remove('hidden');

                const menuEndShift = document.getElementById('menu-end-shift');
                if (menuEndShift) menuEndShift.classList.remove('hidden');

                const menuHistory = document.getElementById('menu-history');
                if (menuHistory) menuHistory.classList.remove('hidden');
            }

            // Start listening for orders only after successful login
            startOrderListener();
            startStockListener();
            populateDatalists(); // Initial population on show
        }

        // --- Stock Checker Functions ---

        window.selectStock = function (item, status) {
            const input = document.getElementById(`stock-${item}`);
            if (input) input.value = status;

            const btnHigh = document.getElementById(`btn-${item}-high`);
            const btnLow = document.getElementById(`btn-${item}-low`);

            const baseClass = "flex-1 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-all duration-200";

            if (status === 'HIGH') {
                btnHigh.className = `${baseClass} border-green-500 bg-green-100 text-green-700 font-bold shadow-sm`;
                btnLow.className = `${baseClass} border-gray-200 bg-white text-gray-500 hover:bg-gray-50`;
            } else {
                btnHigh.className = `${baseClass} border-gray-200 bg-white text-gray-500 hover:bg-gray-50`;
                btnLow.className = `${baseClass} border-red-500 bg-red-100 text-red-700 font-bold shadow-sm`;
            }
        }

        /**
         * Hides passcode modal, shows stock checker, and fetches current levels.
         */
        let stockModalMode = 'INITIAL'; // 'INITIAL' or 'REQUEST'

        window.showOpeningAttendance = function () {
            isOpeningMode = true;
            // Clear any stale recovery state when starting fresh
            localStorage.removeItem('open_flow_state');

            const today = getSLDate();
            const dateInput = document.getElementById('attendance-date');

            if (dateInput) {
                dateInput.value = today;
            }

            // Hide navigation for opening flow
            const nav = document.getElementById('attendance-nav-container');
            const dateNav = document.getElementById('attendance-date-nav');
            const quick = document.getElementById('quick-date-selector');
            const historyBtn = document.getElementById('attendance-view-history-btn');
            const closeBtn = document.getElementById('close-attendance-modal-btn');
            const saveBtn = document.getElementById('attendance-save-btn');

            if (dateNav) dateNav.classList.add('hidden');
            if (quick) quick.classList.add('hidden');
            if (historyBtn) historyBtn.classList.add('hidden');
            if (closeBtn) closeBtn.classList.add('hidden');

            if (saveBtn) {
                const key = 'btn_next';
                saveBtn.textContent = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang][key]) ? TRANSLATIONS[currentLang][key] : 'Save Attendance & Next';
            }

            document.getElementById('hr-attendance-modal').classList.remove('hidden');
            loadAttendanceForDate();
        }

        async function showStockChecker(mode = 'INITIAL') {
            stockModalMode = mode;
            passcodeModal.classList.add('hidden');
            stockCheckerModal.classList.remove('hidden');

            const title = document.getElementById('stock-modal-title');
            const desc = document.getElementById('stock-modal-desc');
            const closeBtn = document.getElementById('close-stock-modal-btn');
            const saveBtn = document.getElementById('save-stock-btn');

            if (mode === 'REQUEST') {
                title.textContent = 'Request Cleaning Stock';
                desc.textContent = 'Select the items you would like to request via WhatsApp.';
                saveBtn.textContent = 'Send WhatsApp Request';
                closeBtn.classList.remove('hidden');
            } else {
                title.textContent = 'Daily Stock Check';
                desc.textContent = 'Please update the current stock levels before starting the day.';
                saveBtn.textContent = 'Save & Continue';
                closeBtn.classList.add('hidden');
            }

            await fetchAndDisplayStockLevels();
        }

        /**
         * Fetches stock levels from Firestore and populates the input fields.
         */
        async function fetchAndDisplayStockLevels() {
            try {
                const stockDocRef = doc(db, `artifacts/${appId}/public/data/settings/stockLevels`);
                const docSnap = await getDoc(stockDocRef);

                if (docSnap.exists()) {
                    const stockData = docSnap.data();
                    const getStatus = (val) => (val === 'LOW' ? 'LOW' : 'HIGH');
                    selectStock('shampoo', getStatus(stockData.shampoo));
                    selectStock('tyre-shine', getStatus(stockData.tyreShine));
                    selectStock('glass-cleaner', getStatus(stockData.glassCleaner));
                    selectStock('air-freshener', getStatus(stockData.airFreshener));
                    selectStock('wiper-fluid', getStatus(stockData.wiperFluid));
                } else {
                    console.log("No stock document found. Displaying defaults (0).");
                    // Initialize defaults
                    ['shampoo', 'tyre-shine', 'glass-cleaner', 'air-freshener', 'wiper-fluid'].forEach(item => selectStock(item, 'HIGH'));
                }
            } catch (error) {
                console.error("Error fetching stock levels:", error);
            }
        }

        /**
         * Saves the current stock levels to Firestore and proceeds to the main app.
         */
        window.saveStockAndContinue = async function () {
            const stockData = {
                shampoo: document.getElementById('stock-shampoo').value,
                tyreShine: document.getElementById('stock-tyre-shine').value,
                glassCleaner: document.getElementById('stock-glass-cleaner').value,
                airFreshener: document.getElementById('stock-air-freshener').value,
                wiperFluid: document.getElementById('stock-wiper-fluid').value,
                lastUpdated: new Date().toISOString()
            };

            // WhatsApp Notification for Low Stock
            const lowStockItems = [];
            if (stockData.shampoo === 'LOW') lowStockItems.push('Shampoo');
            if (stockData.tyreShine === 'LOW') lowStockItems.push('Tyre Shine');
            if (stockData.glassCleaner === 'LOW') lowStockItems.push('Glass Cleaner');
            if (stockData.airFreshener === 'LOW') lowStockItems.push('Air Freshener');
            if (stockData.wiperFluid === 'LOW') lowStockItems.push('Wiper Fluid');

            if (lowStockItems.length > 0) {
                const phoneNumber = '94767885404';
                const now = new Date();
                const dateTimeStr = now.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: true });
                const message = `*LOW STOCK ALERT - ${dateTimeStr}*\n${lowStockItems.map(item => '• ' + item).join('\n')}\n\nPlease arrange for restocking.`;
                const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
                window.open(whatsappUrl, '_blank');
            }

            // Proceed to main app immediately to prevent blocking
            stockCheckerModal.classList.add('hidden');
            showMainApp();

            try {
                const stockDocRef = doc(db, `artifacts/${appId}/public/data/settings/stockLevels`);
                await setDoc(stockDocRef, stockData, { merge: true });
            } catch (error) {
                console.error("Error saving stock levels:", error);
            }
        }

        /**
         * Returns a date string in YYYY-MM-DD format from an ISO string.
         * Uses local time for conversion.
         * @param {string} isoString - The ISO date string (e.g., "2023-12-25T10:30:00.000Z")
         * @returns {string|null} The date in YYYY-MM-DD format, or null if input is invalid.
         */
        function getFormattedDate(isoString) {
            if (!isoString) return null;
            const date = new Date(isoString);
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        }

        /**
         * Returns today's date as a YYYY-MM-DD string (local time).
         * @returns {string} Today's date in YYYY-MM-DD format.
         */
        function getTodayFormattedDate() {
            return getFormattedDate(new Date().toISOString());
        }
        // --- Helper Functions (No changes needed, kept for completeness) ---

        function formatOrderDate(isoString) {
            if (!isoString) return 'N/A';
            try {
                const date = new Date(isoString);
                const options = { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' };
                return date.toLocaleString(undefined, options);
            } catch (e) {
                return isoString;
            }
        }

        function formatShortDate(isoString) {
            if (!isoString) return 'N/A';
            try {
                const date = new Date(isoString);
                const day = String(date.getDate()).padStart(2, '0');
                const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
                const month = months[date.getMonth()];
                return `${day}-${month}`;
            } catch (e) {
                return 'N/A';
            }
        }

        function formatShortTime(isoString) {
            if (!isoString) return 'N/A';
            try {
                const date = new Date(isoString);
                const hours = String(date.getHours()).padStart(2, '0');
                const minutes = String(date.getMinutes()).padStart(2, '0');
                return `${hours}:${minutes}`;
            } catch (e) {
                return 'N/A';
            }
        }

        function formatLKR(price) {
            const priceValue = parseFloat(price || 0);
            const displayPrice = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 }).format(priceValue);
            return `LKR ${displayPrice}`;
        }

        function calculateBreakdown(order) {
            const items = [];
            let subtotal = 0;
            const basePrice = PRICES.sizes[order.vehicleSize] || 0;
            if (basePrice > 0) {
                items.push({
                    description: `${order.vehicleSize} Full Wash`,
                    price: basePrice,
                    quantity: 1,
                    total: basePrice
                });
                subtotal += basePrice;
            }
            if (order.selectedAddOns && order.selectedAddOns.length > 0) {
                order.selectedAddOns.forEach(addonName => {
                    let addonPrice = 0;
                    if (addonName === 'Wax') {
                        addonPrice = PRICES.addons.WAX;
                    } else if (addonName === 'Vacuum (Add-on)') {
                        addonPrice = PRICES.addons.VACUUM;
                    }
                    if (addonPrice > 0) {
                        items.push({
                            description: `${addonName} Service`,
                            price: addonPrice,
                            quantity: 1,
                            total: addonPrice
                        });
                        subtotal += addonPrice;
                    }
                });
            }

            if (order.selectedProducts) {
                order.selectedProducts.forEach(product => {
                    let name, qty;
                    if (typeof product === 'string') {
                        name = product;
                        qty = 1;
                    } else {
                        name = product.name;
                        qty = product.qty;
                    }

                    let price = 0;
                    if (name === 'Air Freshener') price = PRICES.products.AIR_FRESHENER;
                    else if (name === 'Int. Vacuum (Product)') price = PRICES.products.VACUUM;
                    else if (name === 'Wiper Fluid') price = PRICES.products.WIPER_FLUID;

                    if (price > 0) {
                        items.push({ description: name, price: price, quantity: qty, total: price * qty });
                        subtotal += price * qty;
                    }
                });
            }
            return { items, calculatedTotal: subtotal };
        }


        // --- Modal Control Functions (Rest of the application logic remains the same) ---

        const addonsModal = document.getElementById('addons-modal');
        const addonsModalContent = document.getElementById('addons-modal-content');

        window.toggleAddonsModal = function (show) {
            if (show) {
                addonsModal.classList.remove('hidden');
                setTimeout(() => {
                    addonsModal.classList.add('modal-enter-active');
                    addonsModalContent.classList.add('modal-content-enter-active');
                }, 10);
            } else {
                addonsModal.classList.remove('modal-enter-active');
                addonsModalContent.classList.remove('modal-content-enter-active');
                setTimeout(() => {
                    addonsModal.classList.add('hidden');
                }, 300);
            }
        }

        window.handleSizeSelection = function () {
            window.calculateTotal();
            window.toggleAddonsModal(true);
        }

        const paymentModal = document.getElementById('payment-modal');
        const paymentModalContent = document.getElementById('payment-modal-content');
        const paymentCalculatedDisplay = document.getElementById('payment-calculated-display');
        const finalPaidPriceInput = document.getElementById('final-paid-price');

        window.togglePaymentModal = function (show) {
            if (show) {
                paymentModal.classList.remove('hidden');
                setTimeout(() => {
                    paymentModal.classList.add('modal-enter-active');
                    paymentModalContent.classList.add('modal-content-enter-active');
                }, 10);
            } else {
                paymentModal.classList.remove('modal-enter-active');
                paymentModalContent.classList.remove('modal-content-enter-active');
                setTimeout(() => {
                    paymentModal.classList.add('hidden');
                }, 300);
                orderToCompleteData = null; // Clear the stored order data
            }
        }

        window.showPaymentModal = function (orderId, calculatedAmount) {
            orderToCompleteData = currentOrders.find(o => o.id === orderId);

            if (!orderToCompleteData) {
                console.error("Order data not found for payment modal.");
                return;
            }
            paymentCalculatedDisplay.textContent = formatLKR(calculatedAmount);
            finalPaidPriceInput.value = calculatedAmount.toFixed(2);
            togglePaymentModal(true);
        }

        const editOrderModal = document.getElementById('edit-order-modal');
        const editOrderModalContent = document.getElementById('edit-order-modal-content');

        window.toggleEditModal = function (show) {
            if (show) {
                editOrderModal.classList.remove('hidden');
                setTimeout(() => {
                    editOrderModal.classList.add('modal-enter-active');
                    editOrderModalContent.classList.add('modal-content-enter-active');
                }, 10);
            } else {
                editOrderModal.classList.remove('modal-enter-active');
                editOrderModalContent.classList.remove('modal-content-enter-active');
                setTimeout(() => {
                    editOrderModal.classList.add('hidden');
                }, 300);
                orderToEditData = null; // Clear stored data on close
            }
        }

        window.showEditModal = function (orderId) {
            orderToEditData = currentOrders.find(o => o.id === orderId);
            if (!orderToEditData) {
                console.error("Order data not found for editing.");
                return;
            }

            // Populate general fields
            document.getElementById('edit-order-id').value = orderToEditData.id;
            document.getElementById('edit-customer-name').value = orderToEditData.customerName !== 'N/A' ? orderToEditData.customerName : '';
            document.getElementById('edit-customer-phone').value = orderToEditData.customerPhone !== 'N/A' ? orderToEditData.customerPhone : '';
            document.getElementById('edit-number-plate').value = orderToEditData.numberPlate;

            // Populate vehicle size
            document.querySelectorAll('input[name="edit-vehicle-size"]').forEach(radio => {
                radio.checked = radio.value === orderToEditData.vehicleSize;
            });

            // Populate add-ons
            const addons = orderToEditData.selectedAddOns || [];
            document.getElementById('edit-addon-wax').checked = addons.includes('Wax Service');
            document.getElementById('edit-addon-vacuum').checked = addons.includes('Vacuum (Add-on)');

            // Populate products
            const products = orderToEditData.selectedProducts || []; // Array of strings or objects

            // Helper to find product in array
            const findProd = (name) => products.find(p => (typeof p === 'string' ? p === name : p.name === name));

            const af = findProd('Air Freshener');
            document.getElementById('edit-product-air-freshener').checked = !!af;
            document.getElementById('edit-qty-product-air-freshener').value = (af && typeof af !== 'string') ? af.qty : 1;

            const wf = findProd('Wiper Fluid');
            document.getElementById('edit-product-wiper-fluid').checked = !!wf;
            document.getElementById('edit-qty-product-wiper-fluid').value = (wf && typeof wf !== 'string') ? wf.qty : 1;

            const vac = findProd('Int. Vacuum (Product)');
            document.getElementById('edit-product-vacuum').checked = !!vac;
            document.getElementById('edit-qty-product-vacuum').value = (vac && typeof vac !== 'string') ? vac.qty : 1;

            // Handle payment section visibility and population
            const paymentSection = document.getElementById('edit-payment-section');
            if (orderToEditData.status === 'COMPLETED') {
                paymentSection.classList.remove('hidden');
                const finalPrice = orderToEditData.finalPaidPrice !== undefined ? orderToEditData.finalPaidPrice : orderToEditData.calculatedPrice;
                document.getElementById('edit-final-paid-price').value = parseFloat(finalPrice).toFixed(2);

                document.querySelectorAll('input[name="edit-payment-method"]').forEach(radio => {
                    radio.checked = radio.value === orderToEditData.paymentMethod;
                });
            } else {
                paymentSection.classList.add('hidden');
            }

            calculateEditTotal(); // Calculate total on modal open
            toggleEditModal(true);
        }

        /**
         * Calculates and displays the total price within the Edit Order modal.
         */
        window.calculateEditTotal = function () {
            let total = 0;
            const selectedSizeRadio = document.querySelector('input[name="edit-vehicle-size"]:checked');
            if (selectedSizeRadio) {
                total += PRICES.sizes[selectedSizeRadio.value] || 0;
            }

            if (document.getElementById('edit-addon-wax').checked) {
                total += PRICES.addons.WAX;
            }
            if (document.getElementById('edit-addon-vacuum').checked) {
                total += PRICES.addons.VACUUM;
            }

            if (document.getElementById('edit-product-air-freshener').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-air-freshener').value) || 1;
                total += PRICES.products.AIR_FRESHENER * qty;
            }
            if (document.getElementById('edit-product-wiper-fluid').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-wiper-fluid').value) || 1;
                total += PRICES.products.WIPER_FLUID * qty;
            }
            if (document.getElementById('edit-product-vacuum').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-vacuum').value) || 1;
                total += PRICES.products.VACUUM * qty;
            }

            const editCalculatedPriceDisplay = document.getElementById('edit-calculated-price-display');
            if (editCalculatedPriceDisplay) {
                editCalculatedPriceDisplay.textContent = formatLKR(total);
            }

            // Automatically update the final paid price input as well
            const editFinalPaidPriceInput = document.getElementById('edit-final-paid-price');
            if (editFinalPaidPriceInput) {
                editFinalPaidPriceInput.value = total.toFixed(2);
            }
        }


        window.finalizePaymentAndCompletion = async function () {
            if (!orderToCompleteData) {
                console.error("No order data selected for completion.");
                return;
            }

            const selectedPaymentMethod = document.querySelector('input[name="payment-method"]:checked');
            const paymentMethod = selectedPaymentMethod ? selectedPaymentMethod.value : 'CASH';
            const finalPaidPriceValue = parseFloat(finalPaidPriceInput.value);
            const calculatedPrice = orderToCompleteData.calculatedPrice;

            if (isNaN(finalPaidPriceValue) || finalPaidPriceValue < 0) {
                console.error("Please enter a valid Final Paid Amount (must be zero or positive).");
                return;
            }

            try {
                const now = new Date();
                const todayFormattedStr = getTodayFormattedDate();

                const completedOrdersToday = currentOrders.filter(order => {
                    return order.status === 'COMPLETED' && getFormattedDate(order.completedAt) === todayFormattedStr;
                });

                const sequenceNumber = String(completedOrdersToday.length + 1).padStart(3, '0');

                const day = String(now.getDate()).padStart(2, '0');
                const month = String(now.getMonth() + 1).padStart(2, '0');
                const datePrefix = `${day}${month}`;
                const newInvoiceNumber = `${datePrefix}${sequenceNumber}`;

                const orderDocRef = doc(db, `artifacts/${appId}/public/data/orders`, orderToCompleteData.id);
                await updateDoc(orderDocRef, {
                    status: 'COMPLETED',
                    paymentMethod: paymentMethod,
                    completedAt: now.toISOString(),
                    invoiceNumber: newInvoiceNumber,
                    finalPaidPrice: finalPaidPriceValue,
                    discountAmount: calculatedPrice - finalPaidPriceValue
                });
                console.log(`Order ${orderToCompleteData.id} marked as completed with invoice number: ${newInvoiceNumber}, Final Paid: ${finalPaidPriceValue}`);
                togglePaymentModal(false);
            } catch (error) {
                console.error("Error finalizing payment and completion: ", error);
            }
        }

        window.calculateTotal = function () {
            let total = 0.00;
            let addonsCount = 0;

            const selectedSizeRadio = document.querySelector('input[name="vehicle-size"]:checked');
            let selectedSizeKey = null;

            if (selectedSizeRadio) {
                selectedSizeKey = selectedSizeRadio.value;
                total += PRICES.sizes[selectedSizeKey] || 0;
            }

            if (document.getElementById('modal-addon-wax').checked) {
                total += PRICES.addons.WAX;
                addonsCount++;
            }
            if (document.getElementById('modal-addon-vacuum').checked) {
                total += PRICES.addons.VACUUM;
                addonsCount++;
            }

            if (document.getElementById('product-air-freshener').checked) {
                const qty = parseInt(document.getElementById('qty-product-air-freshener').value) || 1;
                total += PRICES.products.AIR_FRESHENER * qty;
            }
            if (document.getElementById('product-wiper-fluid').checked) {
                const qty = parseInt(document.getElementById('qty-product-wiper-fluid').value) || 1;
                total += PRICES.products.WIPER_FLUID * qty;
            }
            if (document.getElementById('product-vacuum').checked) {
                const qty = parseInt(document.getElementById('qty-product-vacuum').value) || 1;
                total += PRICES.products.VACUUM * qty;
            }

            addonsSummary.textContent = `${addonsCount} selected`;

            const formattedTotal = total.toFixed(2);
            calculatedPriceDisplay.textContent = formatLKR(total);
            calculatedPriceInput.value = formattedTotal;

            const numberPlate = document.getElementById('number-plate').value.trim();
            const airFreshenerSelected = document.getElementById('product-air-freshener').checked;
            const wiperFluidSelected = document.getElementById('product-wiper-fluid').checked;
            const vacuumSelected = document.getElementById('product-vacuum').checked;
            const isReadyToSubmit = (selectedSizeKey || airFreshenerSelected || wiperFluidSelected || vacuumSelected) && numberPlate && userId;

            addOrderBtn.disabled = !isReadyToSubmit;
        }

        // 3. Main initialization function - MODIFIED to only proceed after passcode check
        async function initializeAppAndAuth() {
            try {
                if (!firebaseConfig || !firebaseConfig.projectId) {
                    console.error("Firebase config is missing or invalid.", firebaseConfig);
                    throw new Error("Firebase configuration is not provided. Please ensure the '__firebase_config' variable is correctly set.");
                }

                setLogLevel('Debug');
                app = initializeApp(firebaseConfig);
                db = getFirestore(app);
                auth = getAuth(app);

                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }

                onAuthStateChanged(auth, async (user) => {
                    if (user) {
                        userId = user.uid;
                        // Pre-load persistent invoice branding as soon as user is authenticated
                        loadInvoiceSettings();
                        if (userIdDisplay) userIdDisplay.textContent = userId;
                        addOrderBtn.disabled = false;
                        if (loadingMessage) loadingMessage.textContent = 'Checking for active sessions...';

                        const storedPasscode = sessionStorage.getItem('swPasscode');

                        try {
                            // Check for an active session
                            const sessionsRef = collection(db, `artifacts/${appId}/public/data/sessions`);
                            const q = query(sessionsRef, where('status', '==', 'OPEN'), limit(1));
                            const querySnapshot = await getDocs(q);

                            if (!querySnapshot.empty) {
                                const sessionDoc = querySnapshot.docs[0];
                                currentSessionId = sessionDoc.id;
                                console.log("Active session found:", currentSessionId);

                                if (storedPasscode) {
                                    currentUserRole = storedPasscode === HR_PASSCODE ? 'HR' : 'EMPLOYEE';
                                    showMainApp();
                                } else {
                                    // If session is OPEN but no passcode in storage, explicit login is required.
                                    passcodeModal.classList.remove('hidden');
                                    passcodeInput.focus();
                                }
                            } else {
                                // No active session
                                if (storedPasscode) {
                                    currentUserRole = storedPasscode === HR_PASSCODE ? 'HR' : 'EMPLOYEE';
                                    if (currentUserRole === 'HR') {
                                        showMainApp();
                                    } else {
                                        showStockChecker();
                                    }
                                } else {
                                    passcodeModal.classList.remove('hidden');
                                    passcodeInput.focus();
                                }
                            }
                        } catch (err) {
                            console.error("Error checking session:", err);
                            passcodeModal.classList.remove('hidden');
                            passcodeInput.focus();
                        }

                    } else {
                        userId = 'N/A';
                        if (userIdDisplay) userIdDisplay.textContent = 'Not Signed In';
                        addOrderBtn.disabled = true;
                        if (loadingMessage) loadingMessage.textContent = 'Please sign in to view orders.';
                        ordersList.innerHTML = '';
                    }
                    calculateTotal();
                });

                calculateTotal();
                populateDatalists();
                initializeEventListeners();

            } catch (error) {
                console.error("Firebase initialization or authentication failed:", error);
                if (loadingMessage) loadingMessage.textContent = `Error: ${error.message}`;
                passcodeModal.classList.add('hidden');
                mainAppContent.classList.remove('hidden');
                ordersList.innerHTML = `<tr><td colspan="6" class="px-6 py-4 text-center text-red-500 font-bold">${error.message}</td></tr>`;

            }
        }

        function initializeEventListeners() {
            document.getElementById('passcode-input').addEventListener('keyup', (event) => {
                if (event.key === 'Enter') {
                    attemptPasscodeLogin();
                }
            });
            document.getElementById('access-system-btn').addEventListener('click', attemptPasscodeLogin);

            // Stock Checker Modal
            document.getElementById('btn-shampoo-high').addEventListener('click', () => selectStock('shampoo', 'HIGH'));
            document.getElementById('btn-shampoo-low').addEventListener('click', () => selectStock('shampoo', 'LOW'));
            document.getElementById('btn-tyre-shine-high').addEventListener('click', () => selectStock('tyre-shine', 'HIGH'));
            document.getElementById('btn-tyre-shine-low').addEventListener('click', () => selectStock('tyre-shine', 'LOW'));
            document.getElementById('btn-glass-cleaner-high').addEventListener('click', () => selectStock('glass-cleaner', 'HIGH'));
            document.getElementById('btn-glass-cleaner-low').addEventListener('click', () => selectStock('glass-cleaner', 'LOW'));
            document.getElementById('btn-air-freshener-high').addEventListener('click', () => selectStock('air-freshener', 'HIGH'));
            document.getElementById('btn-air-freshener-low').addEventListener('click', () => selectStock('air-freshener', 'LOW'));
            document.getElementById('btn-wiper-fluid-high').addEventListener('click', () => selectStock('wiper-fluid', 'HIGH'));
            document.getElementById('btn-wiper-fluid-low').addEventListener('click', () => selectStock('wiper-fluid', 'LOW'));
            // Equipment Checker (Integrated in Stock Modal)
            document.getElementById('btn-vacuum-ok').addEventListener('click', () => selectEquip('vacuum', 'WORKING'));
            document.getElementById('btn-vacuum-fault').addEventListener('click', () => selectEquip('vacuum', 'FAULTY'));
            document.getElementById('btn-pressure-ok').addEventListener('click', () => selectEquip('pressure', 'WORKING'));
            document.getElementById('btn-pressure-fault').addEventListener('click', () => selectEquip('pressure', 'FAULTY'));
            document.getElementById('btn-mitts-ok').addEventListener('click', () => selectEquip('mitts', 'CLEAN'));
            document.getElementById('btn-mitts-low').addEventListener('click', () => selectEquip('mitts', 'LOW'));
            document.getElementById('btn-utils-ok').addEventListener('click', () => selectEquip('utilities', 'STABLE'));
            document.getElementById('btn-utils-issue').addEventListener('click', () => selectEquip('utilities', 'ISSUE'));

            document.getElementById('mark-all-stock-high-btn').addEventListener('click', markAllStockHigh);
            document.getElementById('save-stock-btn').addEventListener('click', saveStockAndShowStartShift);
            document.getElementById('close-stock-modal-btn').addEventListener('click', () => {
                document.getElementById('stock-checker-modal').classList.add('hidden');
            });

            // Start Shift Modal
            document.getElementById('denom-5000').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-1000').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-500').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-100').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-50').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-20').addEventListener('input', calculateOpeningBalance);
            document.getElementById('denom-coins').addEventListener('input', calculateOpeningBalance);
            document.getElementById('start-shift-btn').addEventListener('click', confirmStartShift);

            // End Shift Modal
            document.getElementById('es-actual-cash').addEventListener('input', calculateVariance);
            document.getElementById('cancel-end-shift-btn').addEventListener('click', () => toggleEndShiftModal(false));
            document.getElementById('finalize-close-shift-btn').addEventListener('click', finalizeCloseShift);

            // History Modal
            document.getElementById('clear-history-btn').addEventListener('click', clearAllHistory);
            document.getElementById('close-history-modal-btn').addEventListener('click', () => toggleHistoryModal(false));

            // Edit Session Modal
            document.getElementById('cancel-edit-session-btn').addEventListener('click', () => document.getElementById('edit-session-modal').classList.add('hidden'));
            document.getElementById('save-session-changes-btn').addEventListener('click', saveSessionChanges);

            // Cash Out Modal
            document.getElementById('close-cash-out-modal-btn').addEventListener('click', () => document.getElementById('cash-out-modal').classList.add('hidden'));
            document.getElementById('btn-type-expense').addEventListener('click', () => setCashOutType('EXPENSE'));
            document.getElementById('btn-type-deposit').addEventListener('click', () => setCashOutType('DEPOSIT'));
            document.getElementById('co-amount').addEventListener('input', validateCashOut);
            document.getElementById('co-paid-to').addEventListener('input', validateCashOut);
            document.getElementById('co-category').addEventListener('change', validateCashOut);
            document.querySelectorAll('.co-denom').forEach(el => el.addEventListener('input', calculateCashOutDenoms));
            document.getElementById('cancel-cash-out-btn').addEventListener('click', () => document.getElementById('cash-out-modal').classList.add('hidden'));
            document.getElementById('btn-save-cash-out').addEventListener('click', saveCashOut);

            // HR & Staff Modals
            document.getElementById('close-employee-modal-btn').addEventListener('click', () => document.getElementById('hr-employee-modal').classList.add('hidden'));
            document.getElementById('leave-employee-id').addEventListener('change', () => {
                const eid = document.getElementById('leave-employee-id').value;
                const placeholder = document.getElementById('leave-history-placeholder');
                const table = document.getElementById('leave-staff-table');

                if (eid) {
                    placeholder.classList.add('hidden');
                    table.classList.remove('hidden');
                    loadLeaveRequests(); // Refresh to filter
                } else {
                    placeholder.classList.remove('hidden');
                    table.classList.add('hidden');
                }
            });

            document.getElementById('close-leave-modal-btn').addEventListener('click', () => document.getElementById('hr-leave-modal').classList.add('hidden'));
            document.getElementById('close-payroll-modal-btn').addEventListener('click', () => document.getElementById('hr-payroll-modal').classList.add('hidden'));

            document.getElementById('save-employee-btn').addEventListener('click', saveEmployee);
            document.getElementById('cancel-employee-edit-btn').addEventListener('click', clearEmployeeForm);
            document.getElementById('submit-leave-btn').addEventListener('click', submitLeaveRequest);
            document.getElementById('payroll-month').addEventListener('change', loadPayrollDashboard);
            document.getElementById('process-all-payroll-btn').addEventListener('click', processAllPayroll);

            // Main Menu & Mobile Toggle
            const mobilePanel = document.getElementById('mobile-nav-panel');
            document.getElementById('mobile-menu-toggle').addEventListener('click', () => {
                mobilePanel.classList.toggle('hidden');
            });

            const setupMobileLink = (mobId, deskId) => {
                const mobEl = document.getElementById(mobId);
                if (mobEl) {
                    mobEl.addEventListener('click', (e) => {
                        e.preventDefault();
                        document.getElementById(deskId).click();
                        mobilePanel.classList.add('hidden');
                    });
                }
            };

            setupMobileLink('mobile-cash-out-link', 'cash-out-link');
            setupMobileLink('mobile-menu-pdf-report', 'menu-pdf-report');
            setupMobileLink('mobile-menu-csv-export', 'menu-csv-export');
            setupMobileLink('mobile-stock-check-link', 'stock-check-link');
            setupMobileLink('mobile-menu-hr-employees', 'menu-hr-employees');
            setupMobileLink('mobile-menu-hr-leaves', 'menu-hr-leaves');
            setupMobileLink('mobile-menu-hr-payroll', 'menu-hr-payroll');
            setupMobileLink('mobile-menu-hr-incentive-rules', 'menu-hr-incentive-rules');

            document.getElementById('cash-out-link').addEventListener('click', (event) => {
                event.preventDefault();
                showCashOutModal();
            });
            document.getElementById('menu-end-shift').addEventListener('click', (event) => {
                event.preventDefault();
                showEndShiftModal();
            });
            document.getElementById('menu-history').addEventListener('click', (event) => {
                event.preventDefault();
                showHistoryModal();
            });
            document.getElementById('export-reports-link').addEventListener('click', (event) => {
                event.preventDefault();
                alert('Export reports coming soon');
            });
            document.getElementById('stock-check-link').addEventListener('click', (event) => {
                event.preventDefault();
                showStockChecker('REQUEST');
            });

            // HR & Staff Menu
            document.getElementById('menu-hr-employees').addEventListener('click', (event) => {
                event.preventDefault();
                showEmployeeModal();
            });
            document.getElementById('menu-hr-leaves').addEventListener('click', (event) => {
                event.preventDefault();
                showLeaveModal();
            });
            document.getElementById('menu-hr-payroll').addEventListener('click', (event) => {
                event.preventDefault();
                showPayrollModal();
            });
            document.getElementById('menu-hr-incentive-rules').addEventListener('click', (event) => {
                event.preventDefault();
                showIncentiveRulesModal();
            });

            // Tri-directional Autofill Listeners with Auto-Clear Logic
            const plateInput = document.getElementById('number-plate');
            const phoneInput = document.getElementById('customer-phone');
            const nameInput = document.getElementById('customer-name');

            // Generic listener to break the autofill link if user manually edits a field
            [plateInput, phoneInput, nameInput].forEach(input => {
                input.addEventListener('input', (e) => {
                    // If this was a manual event (not programmatic), clear its 'autofilledBy' status
                    if (e.isTrusted || !e.detail || !e.detail.isAutofill) {
                        delete input.dataset.autofilledBy;
                    }
                });
            });

            nameInput.addEventListener('input', () => {
                const nameValue = nameInput.value.trim();
                if (nameValue.length >= 3) {
                    const matched = lookUpName(nameValue);
                    if (matched) {
                        if (matched.phone) setAutofillValue('customer-phone', matched.phone, 'customer-name');
                        if (matched.plate) setAutofillValue('number-plate', matched.plate, 'customer-name');
                    } else {
                        clearAutofilledBy('customer-name');
                    }
                } else {
                    clearAutofilledBy('customer-name');
                }
                calculateTotal();
            });

            phoneInput.addEventListener('input', () => {
                const phoneValue = phoneInput.value.trim();
                if (phoneValue.length >= 7) {
                    const matched = lookUpPhone(phoneValue);
                    if (matched) {
                        if (matched.name) setAutofillValue('customer-name', matched.name, 'customer-phone');
                        if (matched.plate) setAutofillValue('number-plate', matched.plate, 'customer-phone');
                    } else {
                        clearAutofilledBy('customer-phone');
                    }
                } else {
                    clearAutofilledBy('customer-phone');
                }
                calculateTotal();
            });

            plateInput.addEventListener('input', () => {
                const plateValue = plateInput.value.trim().toUpperCase();
                populateDatalists(); // Ensure updated datalist

                const matched = lookUpPlate(plateValue);
                if (matched) {
                    if (matched.name) setAutofillValue('customer-name', matched.name, 'number-plate');
                    if (matched.phone) setAutofillValue('customer-phone', matched.phone, 'number-plate');
                } else {
                    clearAutofilledBy('number-plate');
                }
                calculateTotal();
            });
            document.getElementById('size-bike').addEventListener('change', handleSizeSelection);
            document.getElementById('size-small').addEventListener('change', handleSizeSelection);
            document.getElementById('size-medium').addEventListener('change', handleSizeSelection);
            document.getElementById('size-large').addEventListener('change', handleSizeSelection);
            document.getElementById('product-air-freshener').addEventListener('change', calculateTotal);
            document.getElementById('qty-product-air-freshener').addEventListener('input', calculateTotal);
            document.getElementById('product-wiper-fluid').addEventListener('change', calculateTotal);
            document.getElementById('qty-product-wiper-fluid').addEventListener('input', calculateTotal);
            document.getElementById('product-vacuum').addEventListener('change', calculateTotal);
            document.getElementById('qty-product-vacuum').addEventListener('input', calculateTotal);
            document.getElementById('change-addons-btn').addEventListener('click', () => toggleAddonsModal(true));
            document.getElementById('clear-order-form-btn').addEventListener('click', clearOrderForm);
            document.getElementById('add-order-btn').addEventListener('click', addOrder);

            // Reports Menu
            document.getElementById('menu-pdf-report').addEventListener('click', (event) => {
                event.preventDefault();
                exportOrdersToPDF();
            });
            document.getElementById('menu-csv-export').addEventListener('click', (event) => {
                event.preventDefault();
                exportCompletedOrdersToCSV();
            });
            document.getElementById('menu-history').addEventListener('click', (event) => {
                event.preventDefault();
                showHistoryModal();
            });

            // Add-ons Modal
            document.getElementById('modal-addon-wax').addEventListener('change', calculateTotal);
            document.getElementById('modal-addon-vacuum').addEventListener('change', calculateTotal);
            document.getElementById('confirm-addons-btn').addEventListener('click', () => toggleAddonsModal(false));

            // Payment Modal
            document.getElementById('finalize-payment-btn').addEventListener('click', finalizePaymentAndCompletion);
            document.getElementById('cancel-payment-btn').addEventListener('click', () => togglePaymentModal(false));

            document.getElementById('save-rule-btn').addEventListener('click', saveIncentiveRule);
            document.getElementById('cancel-rule-edit-btn').addEventListener('click', clearRuleForm);
            document.getElementById('close-incentive-rules-modal-btn').addEventListener('click', () => {
                document.getElementById('hr-incentive-rules-modal').classList.add('hidden');
            });

            // Order List Search
            document.getElementById('order-search').addEventListener('input', (e) => {
                searchTerm = e.target.value.trim();
                currentPage = 1; // Reset to page 1 on search
                renderOrders();
            });

            // Edit Order Modal Listeners
            document.getElementById('save-order-changes-btn').addEventListener('click', saveOrderChanges);
            document.getElementById('cancel-edit-order-btn').addEventListener('click', () => toggleEditModal(false));

            // Edit Modal Price Recalculation Listeners
            ['edit-addon-wax', 'edit-addon-vacuum', 'edit-product-air-freshener', 'edit-product-wiper-fluid', 'edit-product-vacuum'].forEach(id => {
                document.getElementById(id).addEventListener('change', calculateEditTotal);
            });
            ['edit-qty-product-air-freshener', 'edit-qty-product-wiper-fluid', 'edit-qty-product-vacuum'].forEach(id => {
                document.getElementById(id).addEventListener('input', calculateEditTotal);
            });
            document.querySelectorAll('input[name="edit-vehicle-size"]').forEach(radio => {
                radio.addEventListener('change', calculateEditTotal);
            });
        }

        /**
         * Clears all inputs in the new order form and recalculates the total.
         */
        window.clearOrderForm = function () {
            const plateInput = document.getElementById('number-plate');
            const phoneInput = document.getElementById('customer-phone');
            const nameInput = document.getElementById('customer-name');

            plateInput.value = '';
            phoneInput.value = '';
            nameInput.value = '';

            // Reset autofill state
            delete plateInput.dataset.autofilledBy;
            delete phoneInput.dataset.autofilledBy;
            delete nameInput.dataset.autofilledBy;

            const selectedSizeElement = document.querySelector('input[name="vehicle-size"]:checked');
            if (selectedSizeElement) selectedSizeElement.checked = false;

            document.getElementById('modal-addon-wax').checked = false;
            document.getElementById('modal-addon-vacuum').checked = false;
            document.getElementById('product-air-freshener').checked = false;
            document.getElementById('product-wiper-fluid').checked = false;
            document.getElementById('product-vacuum').checked = false;

            // Reset quantities
            document.getElementById('qty-product-air-freshener').value = 1;
            document.getElementById('qty-product-wiper-fluid').value = 1;
            document.getElementById('qty-product-vacuum').value = 1;

            window.calculateTotal();
        }

        // --- NEW: Session Management Functions ---

        window.markAllStockHigh = function () {
            ['shampoo', 'tyre-shine', 'glass-cleaner', 'air-freshener', 'wiper-fluid'].forEach(item => {
                const input = document.getElementById(`stock-${item}`);
                if (input) input.value = 'HIGH';

                const btnHigh = document.getElementById(`btn-${item}-high`);
                const btnLow = document.getElementById(`btn-${item}-low`);
                const baseClass = "flex-1 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-all duration-200";

                if (btnHigh && btnLow) {
                    btnHigh.className = `${baseClass} border-green-500 bg-green-100 text-green-700 font-bold shadow-sm`;
                    btnLow.className = `${baseClass} border-gray-200 bg-white text-gray-500 hover:bg-gray-50`;
                }
            });
        }

        window.selectEquip = function (device, status) {
            const input = document.getElementById(`equip-${device}`);
            if (input) input.value = status;

            // Mapping device names to their prefix used in HTML IDs
            const prefixMap = {
                'vacuum': 'vacuum',
                'pressure': 'pressure',
                'mitts': 'mitts',
                'utilities': 'utils'
            };
            const prefix = prefixMap[device] || device;

            // Reset all buttons for this device
            const devMap = {
                'vacuum': ['ok', 'fault'],
                'pressure': ['ok', 'fault'],
                'mitts': ['ok', 'low'],
                'utilities': ['ok', 'issue']
            };

            const suffixes = devMap[device];
            suffixes.forEach(s => {
                const btn = document.getElementById(`btn-${prefix}-${s}`);
                if (btn) {
                    btn.className = "flex-1 py-1.5 text-xs font-medium rounded border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 transition-colors";
                }
            });

            // Calculate active button ID
            let btnId = '';
            if (device === 'vacuum' || device === 'pressure') btnId = status === 'WORKING' ? `btn-${prefix}-ok` : `btn-${prefix}-fault`;
            else if (device === 'mitts') btnId = status === 'CLEAN' ? `btn-${prefix}-ok` : `btn-${prefix}-low`;
            else if (device === 'utilities') btnId = status === 'STABLE' ? `btn-${prefix}-ok` : `btn-${prefix}-issue`;

            const btn = document.getElementById(btnId);
            if (btn) {
                btn.className = "flex-1 py-1.5 text-xs font-bold rounded border border-blue-500 bg-blue-100 text-blue-700 shadow-sm transition-all scale-105";
            }
        }


        window.calculateOpeningBalance = function () {
            const d5000 = (parseInt(document.getElementById('denom-5000').value) || 0) * 5000;
            const d1000 = (parseInt(document.getElementById('denom-1000').value) || 0) * 1000;
            const d500 = (parseInt(document.getElementById('denom-500').value) || 0) * 500;
            const d100 = (parseInt(document.getElementById('denom-100').value) || 0) * 100;
            const d50 = (parseInt(document.getElementById('denom-50').value) || 0) * 50;
            const d20 = (parseInt(document.getElementById('denom-20').value) || 0) * 20;
            const coins = parseInt(document.getElementById('denom-coins').value) || 0;

            document.getElementById('total-5000').textContent = d5000;
            document.getElementById('total-1000').textContent = d1000;
            document.getElementById('total-500').textContent = d500;
            document.getElementById('total-100').textContent = d100;
            document.getElementById('total-50').textContent = d50;
            document.getElementById('total-20').textContent = d20;
            document.getElementById('total-coins').textContent = coins;

            const total = d5000 + d1000 + d500 + d100 + d50 + d20 + coins;
            document.getElementById('display-opening-total').textContent = formatLKR(total);
            document.getElementById('opening-cash-total').value = total;
        }

        window.saveStockAndShowStartShift = async function () {
            const stockData = {
                shampoo: document.getElementById('stock-shampoo').value,
                tyreShine: document.getElementById('stock-tyre-shine').value,
                glassCleaner: document.getElementById('stock-glass-cleaner').value,
                airFreshener: document.getElementById('stock-air-freshener').value,
                wiperFluid: document.getElementById('stock-wiper-fluid').value,
                // Equipment
                vacuum: document.getElementById('equip-vacuum').value,
                pressureGun: document.getElementById('equip-pressure').value,
                mitts: document.getElementById('equip-mitts').value,
                utilities: document.getElementById('equip-utilities').value,
                lastUpdated: new Date().toISOString()
            };

            // WhatsApp Notification for Low Stock / Requests
            const lowStockItems = [];
            if (stockData.shampoo === 'LOW') lowStockItems.push('Shampoo');
            if (stockData.tyreShine === 'LOW') lowStockItems.push('Tyre Shine');
            if (stockData.glassCleaner === 'LOW') lowStockItems.push('Glass Cleaner');
            if (stockData.airFreshener === 'LOW') lowStockItems.push('Air Freshener');
            if (stockData.wiperFluid === 'LOW') lowStockItems.push('Wiper Fluid');

            if (lowStockItems.length > 0) {
                const phoneNumber = '94767885404';
                const now = new Date();
                const dateTimeStr = now.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: true });

                let messageHeader = `*LOW STOCK ALERT - ${dateTimeStr}*`;
                let messageFooter = `Please arrange for restocking.`;

                if (stockModalMode === 'REQUEST') {
                    messageHeader = `*STOCK REQUEST - ${dateTimeStr}*`;
                    messageFooter = `Requested by staff: ${userId || 'N/A'}`;
                }

                const message = `${messageHeader}\n${lowStockItems.map(item => '• ' + item).join('\n')}\n\n${messageFooter}`;
                const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
                window.open(whatsappUrl, '_blank');
            } else if (stockModalMode === 'REQUEST') {
                alert('Please select at least one item as "Running Low" to send a request.');
                return;
            }

            // Save to Firestore (Only if initial/daily check to track inventory, or always if you want to log requests)
            try {
                const stockDocRef = doc(db, `artifacts/${appId}/public/data/settings/stockLevels`);
                await setDoc(stockDocRef, stockData, { merge: true });
            } catch (error) {
                console.error("Error saving stock levels:", error);
            }

            // Transition or Close
            document.getElementById('stock-checker-modal').classList.add('hidden');

            if (stockModalMode === 'INITIAL') {
                // Skip the equipment modal and go directly to start shift
                window.updateStaffDropdowns();
                document.getElementById('start-shift-modal').classList.remove('hidden');

                // Also check if we should notify about faulty equipment
                const brokenItems = [];
                if (stockData.vacuum === 'FAULTY') brokenItems.push('Vacuum Cleaner');
                if (stockData.pressureGun === 'FAULTY') brokenItems.push('Pressure Gun');
                if (stockData.mitts === 'FAULTY') brokenItems.push('Mitts / Microfibers');
                if (stockData.utilities === 'FAULTY') brokenItems.push('Utilities (Power/Water)');

                if (brokenItems.length > 0) {
                    const phoneNumber = '94767885404';
                    const now = new Date();
                    const dateTimeStr = now.toLocaleString('en-US', {
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: 'numeric', minute: 'numeric', hour12: true
                    });

                    const message = `*⚠️ EQUIPMENT FAILURE ALERT - ${dateTimeStr}*\n\n` +
                        `The following equipment has been marked as *FAULTY* during the daily check:\n` +
                        `${brokenItems.map(item => '❌ ' + item).join('\n')}\n\n` +
                        `Please arrange for urgent repairs.`;

                    const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
                    window.open(whatsappUrl, '_blank');
                }
            }
        }

        // DEPRECATED: Old equipment check logic removed.
        window.saveEquipAndShowStartShift = async function () {
            document.getElementById('equipment-checker-modal').classList.add('hidden');
            document.getElementById('start-shift-modal').classList.remove('hidden');
        }

        window.confirmStartShift = async function () {
            const staffName = document.getElementById('start-staff-name').value.trim();
            const openingBalance = parseFloat(document.getElementById('opening-cash-total').value) || 0;

            if (!staffName) {
                alert("Please enter staff member name.");
                return;
            }

            try {
                const sessionDoc = await addDoc(collection(db, `artifacts/${appId}/public/data/sessions`), {
                    startTime: new Date().toISOString(),
                    openingBalance: openingBalance,
                    staffName: staffName,
                    status: 'OPEN',
                    denominations: {
                        d5000: document.getElementById('denom-5000').value || 0,
                        d1000: document.getElementById('denom-1000').value || 0,
                        d500: document.getElementById('denom-500').value || 0,
                        d100: document.getElementById('denom-100').value || 0,
                        d50: document.getElementById('denom-50').value || 0,
                        d20: document.getElementById('denom-20').value || 0,
                        coins: document.getElementById('denom-coins').value || 0
                    }
                });

                currentSessionId = sessionDoc.id;
                document.getElementById('start-shift-modal').classList.add('hidden');

                // Clear recovery state on successful start
                localStorage.removeItem('open_flow_state');

                // Show Main App
                const mainApp = document.getElementById('main-app-content');
                mainApp.classList.remove('hidden');

                const sessionInfo = document.getElementById('session-info-display');
                if (sessionInfo) sessionInfo.classList.remove('hidden');

                const menuEndShift = document.getElementById('menu-end-shift');
                if (menuEndShift) menuEndShift.classList.remove('hidden');

                const menuHistory = document.getElementById('menu-history');
                if (menuHistory) menuHistory.classList.remove('hidden');

                // Initialize Listeners
                startOrderListener();
                startStockListener();

            } catch (e) {
                console.error("Error starting session", e);
                alert("Error starting session. Check console.");
            }
        }

        window.toggleEndShiftModal = function (show) {
            const modal = document.getElementById('end-shift-modal');
            if (show) modal.classList.remove('hidden');
            else modal.classList.add('hidden');
        }

        window.calculateVariance = function () {
            const actual = parseFloat(document.getElementById('es-actual-cash').value) || 0;
            const expected = parseFloat(document.getElementById('es-expected-val').value) || 0;
            const variance = actual - expected;

            const display = document.getElementById('es-variance-display');
            const box = document.getElementById('es-variance-box');
            const label = document.getElementById('es-variance-label');

            display.textContent = formatLKR(variance);

            box.className = 'p-3 rounded-lg border text-center mb-4 transition-colors';

            if (Math.abs(variance) < 1) {
                box.classList.add('bg-green-100', 'border-green-300', 'text-green-800');
                label.textContent = 'Matched';
            } else if (variance < 0) {
                box.classList.add('bg-red-100', 'border-red-300', 'text-red-800');
                label.textContent = 'Shortage';
            } else {
                box.classList.add('bg-yellow-100', 'border-yellow-300', 'text-yellow-800');
                label.textContent = 'Overage';
            }
        }

        window.showEndShiftModal = async function () {
            if (!currentSessionId) {
                alert("No active session found.");
                return;
            }

            try {
                // Fetch session to get opening balance
                const sessionDoc = await getDoc(doc(db, `artifacts/${appId}/public/data/sessions`, currentSessionId));
                if (!sessionDoc.exists()) {
                    alert("Session data missing.");
                    return;
                }
                const sessionData = sessionDoc.data();
                const startTime = new Date(sessionData.startTime);

                // Fetch Expenses & Deposits
                const expensesSnapshot = await getDocs(query(collection(db, `artifacts/${appId}/public/data/expenses`), where('sessionId', '==', currentSessionId)));
                let totalExpenses = 0;
                let totalDeposits = 0;

                expensesSnapshot.forEach(doc => {
                    const data = doc.data();
                    if (data.type === 'EXPENSE') totalExpenses += data.amount;
                    else if (data.type === 'DEPOSIT') totalDeposits += data.amount;
                });

                // Calculate Sales for this session
                const sessionOrders = currentOrders.filter(o => {
                    if (o.status !== 'COMPLETED') return false;
                    if (!o.completedAt) return false;
                    return new Date(o.completedAt) >= startTime;
                });

                const cashSales = sessionOrders
                    .filter(o => o.paymentMethod === 'CASH')
                    .reduce((sum, o) => sum + (o.finalPaidPrice !== undefined ? o.finalPaidPrice : o.calculatedPrice), 0);

                const cardSales = sessionOrders
                    .filter(o => o.paymentMethod === 'CARD')
                    .reduce((sum, o) => sum + (o.finalPaidPrice !== undefined ? o.finalPaidPrice : o.calculatedPrice), 0);

                const expectedCash = sessionData.openingBalance + cashSales - totalExpenses - totalDeposits;

                // Update UI - Inject Expense Rows if not present
                const summaryContainer = document.querySelector('#end-shift-modal .space-y-4');
                // clear previous expense rows to avoid duplicates if re-opened
                const existingExpenseRows = summaryContainer.querySelectorAll('.expense-row-summary');
                existingExpenseRows.forEach(row => row.remove());

                // Find where to insert (before the expected cash box)
                const expectedCashBox = summaryContainer.lastElementChild;

                if (totalExpenses > 0) {
                    const div = document.createElement('div');
                    div.className = 'flex justify-between items-center p-3 bg-orange-50 rounded-lg border border-orange-100 expense-row-summary';
                    div.innerHTML = `<span class="text-gray-600 font-medium">- Expenses</span><span class="font-bold text-orange-600">${formatLKR(totalExpenses)}</span>`;
                    summaryContainer.insertBefore(div, expectedCashBox);
                }
                if (totalDeposits > 0) {
                    const div = document.createElement('div');
                    div.className = 'flex justify-between items-center p-3 bg-red-50 rounded-lg border border-red-100 expense-row-summary';
                    div.innerHTML = `<span class="text-gray-600 font-medium">- Deposits/Drops</span><span class="font-bold text-red-600">${formatLKR(totalDeposits)}</span>`;
                    summaryContainer.insertBefore(div, expectedCashBox);
                }

                document.getElementById('es-opening').textContent = formatLKR(sessionData.openingBalance);
                document.getElementById('es-cash-sales').textContent = formatLKR(cashSales);
                document.getElementById('es-card-sales').textContent = formatLKR(cardSales);
                document.getElementById('es-expected').textContent = formatLKR(expectedCash);
                document.getElementById('es-expected-val').value = expectedCash;
                document.getElementById('es-vehicle-count').value = sessionOrders.length;

                // Reset Inputs
                document.getElementById('es-actual-cash').value = '';
                document.getElementById('es-notes').value = '';
                document.getElementById('es-variance-display').textContent = 'LKR 0.00';
                document.getElementById('es-variance-box').className = 'p-3 rounded-lg border text-center mb-4 transition-colors bg-gray-50';

                toggleEndShiftModal(true);

            } catch (e) {
                console.error("Error preparing end shift:", e);
                alert("Error loading session data.");
            }
        }

        window.finalizeCloseShift = async function () {
            const actualCash = parseFloat(document.getElementById('es-actual-cash').value);
            const expectedCash = parseFloat(document.getElementById('es-expected-val').value);
            const notes = document.getElementById('es-notes').value;

            if (isNaN(actualCash)) {
                alert("Please enter the actual cash amount counted.");
                return;
            }

            const variance = actualCash - expectedCash;

            // Supervisor Override Check for Large Variance
            if (Math.abs(variance) > 1000) {
                const code = prompt("Large Variance Detected! Enter Supervisor Passcode to confirm:");
                if (code !== SUPERVISOR_PASSCODE) {
                    alert("Invalid Passcode. Cannot close shift.");
                    return;
                }
            }

            if (!confirm("Are you sure you want to CLOSE this shift? This action cannot be undone.")) return;

            try {
                await updateDoc(doc(db, `artifacts/${appId}/public/data/sessions`, currentSessionId), {
                    endTime: new Date().toISOString(),
                    closingBalance: actualCash,
                    expectedBalance: expectedCash,
                    variance: variance,
                    cashSales: parseFloat(document.getElementById('es-cash-sales').textContent.replace(/[^0-9.-]+/g, "")),
                    cardSales: parseFloat(document.getElementById('es-card-sales').textContent.replace(/[^0-9.-]+/g, "")),
                    vehicleCount: parseInt(document.getElementById('es-vehicle-count').value) || 0,
                    closingNotes: notes,
                    status: 'CLOSED'
                });

                // Generate PDF Report before reloading
                await generateReconciliationPDF(currentSessionId, actualCash, expectedCash, variance, notes);

                alert("Shift Closed Successfully. Report Downloading...");
                sessionStorage.removeItem('swPasscode');
                setTimeout(() => location.reload(), 2000);

            } catch (e) {
                console.error("Error closing shift:", e);
                alert("Error closing shift.");
            }
        }

        window.toggleHistoryModal = function (show) {
            const modal = document.getElementById('history-modal');
            if (show) {
                modal.classList.remove('hidden');
                loadSessionHistory();
            } else {
                modal.classList.add('hidden');
            }
        }

        // --- NEW: HR & STAFF MANAGEMENT FUNCTIONS ---

        /**
         * Generic HR Passcode verification helper.
         * @returns {boolean} True if authorized.
         */
        window.checkHRAuth = function () {
            // If already HR, just return true
            if (currentUserRole === 'HR') return true;

            const code = prompt("Enter HR (6225) Passcode to unlock full access:");
            if (code === HR_PASSCODE) {
                currentUserRole = 'HR';
                updateUIVisibilityByRole();
                alert("Full HR Access Unlocked.");
                return true;
            }
            alert("Unauthorized access denied.");
            return false;
        }

        /* --- 1. Employee Management --- */

        window.showEmployeeModal = function () {
            if (!checkHRAuth()) return;
            document.getElementById('hr-employee-modal').classList.remove('hidden');
            loadIncentiveRulesDropdown(); // Refresh dropdown
            loadEmployeeList();
        }

        window.loadIncentiveRulesDropdown = async function () {
            const dropdown = document.getElementById('employee-incentive-rule');
            if (!dropdown) return;

            try {
                const rulesRef = collection(db, `artifacts/${appId}/public/data/incentiveRules`);
                const q = query(rulesRef, orderBy('name', 'asc'));
                const snapshot = await getDocs(q);

                let html = '<option value="">No Rule (No Bonus)</option>';
                snapshot.forEach(doc => {
                    html += `<option value="${doc.id}">${doc.data().name}</option>`;
                });
                dropdown.innerHTML = html;
            } catch (e) { console.error("Error loading rules dropdown:", e); }
        }

        window.loadEmployeeList = async function () {
            const listBody = document.getElementById('employee-list-body');
            listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center">Loading staff...</td></tr>';

            try {
                const employeesRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const q = query(employeesRef, orderBy('name', 'asc'));
                const snapshot = await getDocs(q);

                if (snapshot.empty) {
                    listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-gray-500">No employees found.</td></tr>';
                    return;
                }

                // Fetch deductions for current month to show in list
                const now = new Date();
                const currentMonth = now.getMonth();
                const currentYear = now.getFullYear();
                const dedRef = collection(db, `artifacts/${appId}/public/data/deductions`);
                const dedSnap = await getDocs(dedRef);
                const empDeductions = {};
                dedSnap.forEach(dSnap => {
                    const d = dSnap.data();
                    const dDate = new Date(d.date);
                    if (dDate.getMonth() === currentMonth && dDate.getFullYear() === currentYear) {
                        empDeductions[d.employeeId] = (empDeductions[d.employeeId] || 0) + (parseFloat(d.amount) || 0);
                    }
                });

                let html = '';
                snapshot.forEach(docSnap => {
                    const data = docSnap.data();
                    const displayName = data.name || "N/A";
                    const displaySalary = formatLKR(data.baseSalary);

                    // Recurring
                    const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    const isExempt = (data.exemptMonths || []).includes(nowKey);

                    const recDed = isExempt ? 0 : (parseFloat(data.recurringDeduction) || 0);
                    const recAdd = isExempt ? 0 : (parseFloat(data.recurringAddition) || 0);

                    const oneOffDeduction = (empDeductions[docSnap.id] || 0);
                    const totalDeduction = oneOffDeduction + recDed;

                    const basicNet = (parseFloat(data.baseSalary) || 0) + recAdd - totalDeduction;
                    const displayDeduction = totalDeduction > 0 ? `<span class="text-red-500 font-bold">-${formatLKR(totalDeduction)}</span>` : `-`;
                    const displayNet = formatLKR(Math.max(0, basicNet));

                    html += `
                        <tr class="hover:bg-gray-50 transition">
                            <td class="px-3 py-3">
                                <div class="font-bold text-gray-800">${displayName}</div>
                                ${data.employeeCode ? `<div class="text-[10px] text-gray-500">${data.employeeCode}</div>` : ''}
                            </td>
                            <td class="px-3 py-3 text-right font-bold text-gray-700">
                                ${displaySalary}
                                ${recAdd > 0 ? `<div class="text-[9px] text-green-500">+${formatLKR(recAdd)} (Rec)</div>` : ''}
                            </td>
                            <td class="px-3 py-3 text-right">
                                ${displayDeduction}
                                ${isExempt ? `<div class="text-[9px] text-orange-500 italic">Paused</div>` : ''}
                            </td>
                            <td class="px-3 py-3 text-right font-bold text-blue-600">${displayNet}</td>
                            <td class="px-3 py-3 text-center">
                                <button onclick="editEmployee('${docSnap.id}')" class="text-blue-500 hover:text-blue-700 mx-1">Edit</button>
                                <button onclick="deleteEmployee('${docSnap.id}')" class="text-red-500 hover:text-red-700 mx-1">Delete</button>
                            </td>
                        </tr>
                    `;
                });
                listBody.innerHTML = html;

                updateStaffDropdowns();
            } catch (e) {
                console.error("Error loading employees:", e);
                listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-red-500">Error loading data.</td></tr>';
            }
        }

        window.saveEmployee = async function () {
            const id = document.getElementById('edit-employee-id').value;
            const code = document.getElementById('employee-code').value.trim();
            const name = document.getElementById('employee-name').value.trim();
            const phone = document.getElementById('employee-phone').value.trim();
            const role = document.getElementById('employee-role').value;
            const salary = parseFloat(document.getElementById('employee-salary').value) || 0;
            const recurringDed = parseFloat(document.getElementById('employee-recurring-deduction').value) || 0;
            const recurringAdd = parseFloat(document.getElementById('employee-recurring-addition').value) || 0;
            const skipRecurring = document.getElementById('employee-skip-recurring').checked;
            const ruleId = document.getElementById('employee-incentive-rule').value;

            if (!name || !phone || !salary || !code) {
                alert("Please fill in all mandatory fields (Code, Name, Phone, Salary).");
                return;
            }

            const btn = document.getElementById('save-employee-btn');
            btn.disabled = true;
            btn.textContent = "Saving...";

            try {
                const empData = {
                    employeeCode: code,
                    name: name,
                    phone: phone,
                    role: role,
                    baseSalary: salary,
                    recurringDeduction: recurringDed,
                    recurringAddition: recurringAdd,
                    incentiveRuleId: ruleId,
                    updatedAt: new Date().toISOString()
                };

                // Handle Exemption Array
                const now = new Date();
                const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

                if (id) {
                    const docRef = doc(db, `artifacts/${appId}/public/data/employees`, id);
                    const existingDoc = await getDoc(docRef);
                    let exemptMonths = existingDoc.exists() ? (existingDoc.data().exemptMonths || []) : [];

                    if (skipRecurring) {
                        if (!exemptMonths.includes(nowKey)) exemptMonths.push(nowKey);
                    } else {
                        exemptMonths = exemptMonths.filter(m => m !== nowKey);
                    }
                    empData.exemptMonths = exemptMonths;

                    await updateDoc(docRef, empData);
                } else {
                    empData.createdAt = new Date().toISOString();
                    empData.exemptMonths = skipRecurring ? [nowKey] : [];
                    await addDoc(collection(db, `artifacts/${appId}/public/data/employees`), empData);
                }

                alert("Employee saved successfully.");
                clearEmployeeForm();
                loadEmployeeList();
            } catch (e) {
                console.error("Error saving employee:", e);
                alert("Failed to save employee record.");
            } finally {
                btn.disabled = false;
                btn.textContent = "Save Employee";
            }
        }

        window.editEmployee = async function (id) {
            try {
                const docSnap = await getDoc(doc(db, `artifacts/${appId}/public/data/employees`, id));
                if (!docSnap.exists()) return;
                const data = docSnap.data();

                document.getElementById('edit-employee-id').value = id;
                document.getElementById('employee-code').value = data.employeeCode || '';
                document.getElementById('employee-name').value = data.name || '';
                document.getElementById('employee-phone').value = data.phone || '';
                document.getElementById('employee-role').value = data.role || 'Washer';
                document.getElementById('employee-salary').value = data.baseSalary || 0;
                document.getElementById('employee-recurring-deduction').value = data.recurringDeduction || 0;
                document.getElementById('employee-recurring-addition').value = data.recurringAddition || 0;

                const now = new Date();
                const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                document.getElementById('employee-skip-recurring').checked = (data.exemptMonths || []).includes(nowKey);

                document.getElementById('employee-incentive-rule').value = data.incentiveRuleId || '';

                document.getElementById('employee-form-title').textContent = "Edit Employee";
                document.getElementById('cancel-employee-edit-btn').classList.remove('hidden');
                document.getElementById('save-employee-btn').textContent = "Update Employee";

                // Show Manage Buttons
                document.getElementById('employee-manage-actions').classList.remove('hidden');
            } catch (e) {
                console.error(e);
            }
        }

        window.showDeductionsModal = function () {
            const empId = document.getElementById('edit-employee-id').value;
            const empName = document.getElementById('employee-name').value;
            if (!empId) return;

            document.getElementById('deductions-emp-name').textContent = "Employee: " + empName;
            document.getElementById('hr-deductions-modal').classList.remove('hidden');
            loadCurrentEmployeeDeductions(empId);
        }

        window.closeDeductionsModal = function () {
            document.getElementById('hr-deductions-modal').classList.add('hidden');
        }

        window.showBonusAdjModal = function () {
            const empId = document.getElementById('edit-employee-id').value;
            const empName = document.getElementById('employee-name').value;
            if (!empId) return;

            document.getElementById('bonus-adj-emp-name').textContent = "Employee: " + empName;
            document.getElementById('hr-bonus-adj-modal').classList.remove('hidden');
            loadCurrentEmployeeBonusAdjustments(empId);
        }

        window.closeBonusAdjModal = function () {
            document.getElementById('hr-bonus-adj-modal').classList.add('hidden');
        }


        window.clearEmployeeForm = function () {
            document.getElementById('edit-employee-id').value = '';
            document.getElementById('employee-code').value = '';
            document.getElementById('employee-name').value = '';
            document.getElementById('employee-phone').value = '';
            document.getElementById('employee-role').value = 'Washer';
            document.getElementById('employee-salary').value = '';
            document.getElementById('employee-recurring-deduction').value = '0';
            document.getElementById('employee-recurring-addition').value = '0';
            document.getElementById('employee-skip-recurring').checked = false;
            document.getElementById('employee-incentive-rule').value = '';
            document.getElementById('employee-form-title').textContent = 'Add New Employee';
            document.getElementById('cancel-employee-edit-btn').classList.add('hidden');
            document.getElementById('save-employee-btn').textContent = "Save Employee";

            // Hide Manage Buttons
            document.getElementById('employee-manage-actions').classList.add('hidden');

            // Clear Modal Inputs
            if (document.getElementById('emp-deduction-date')) document.getElementById('emp-deduction-date').value = '';
            if (document.getElementById('emp-bonus-adj-date')) document.getElementById('emp-bonus-adj-date').value = '';
        }

        window.deleteEmployee = async function (id) {
            if (!confirm("Are you sure you want to delete this employee? This will also remove them from payroll suggestions.")) return;
            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/employees`, id));
                loadEmployeeList();
            } catch (e) {
                console.error(e);
                alert("Error deleting employee.");
            }
        }

        /* --- 1.5 Incentive Rules Management --- */

        window.showIncentiveRulesModal = function () {
            if (!checkHRAuth()) return;
            document.getElementById('hr-incentive-rules-modal').classList.remove('hidden');
            clearRuleForm();
            loadIncentiveRules();
        }

        window.addIncentiveTier = function (type, target = '', bonus = '') {
            const container = document.getElementById(type + '-tiers-container');
            const div = document.createElement('div');
            div.className = 'grid grid-cols-7 gap-1 items-center bg-white p-1 rounded border border-gray-100 tier-row';
            div.dataset.type = type;
            div.innerHTML = `
                <div class="col-span-3">
                    <input type="number" class="tier-target w-full p-1 border rounded text-xs" placeholder="Cars" value="${target}">
                </div>
                <div class="col-span-3">
                    <input type="number" class="tier-bonus w-full p-1 border rounded text-xs" placeholder="Bonus" value="${bonus}">
                </div>
                <div class="col-span-1 text-center">
                    <button type="button" onclick="this.parentElement.parentElement.remove()" class="text-red-500 font-bold hover:text-red-700 transition">×</button>
                </div>
            `;
            container.appendChild(div);
        }

        window.saveIncentiveRule = async function () {
            const ruleId = document.getElementById('edit-rule-id').value;
            const name = document.getElementById('rule-name').value.trim();

            const weekdayTiers = [];
            document.querySelectorAll('#weekday-tiers-container .tier-row').forEach(row => {
                const target = parseInt(row.querySelector('.tier-target').value);
                const bonus = parseFloat(row.querySelector('.tier-bonus').value);
                if (!isNaN(target) && !isNaN(bonus)) {
                    weekdayTiers.push({ target, bonus });
                }
            });

            const weekendTiers = [];
            document.querySelectorAll('#weekend-tiers-container .tier-row').forEach(row => {
                const target = parseInt(row.querySelector('.tier-target').value);
                const bonus = parseFloat(row.querySelector('.tier-bonus').value);
                if (!isNaN(target) && !isNaN(bonus)) {
                    weekendTiers.push({ target, bonus });
                }
            });

            if (!name) {
                alert("Please enter a rule name.");
                return;
            }

            try {
                const payload = {
                    name,
                    weekdayTiers: weekdayTiers.sort((a, b) => a.target - b.target),
                    weekendTiers: weekendTiers.sort((a, b) => a.target - b.target),
                    updatedAt: new Date().toISOString()
                };

                const rulesRef = collection(db, `artifacts/${appId}/public/data/incentiveRules`);
                if (ruleId) {
                    await updateDoc(doc(rulesRef, ruleId), payload);
                } else {
                    await addDoc(rulesRef, payload);
                }
                alert("Rule saved successfully.");
                clearRuleForm();
                loadIncentiveRules();
                loadIncentiveRulesDropdown(); // Refresh dropdown in employee form
            } catch (e) {
                console.error(e);
                alert("Error saving rule.");
            }
        }

        window.loadIncentiveRules = async function () {
            const listBody = document.getElementById('incentive-rules-list-body');
            listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center">Loading rules...</td></tr>';

            try {
                const rulesRef = collection(db, `artifacts/${appId}/public/data/incentiveRules`);
                const q = query(rulesRef, orderBy('name', 'asc'));
                const snapshot = await getDocs(q);

                let html = '';
                snapshot.forEach(docSnap => {
                    const d = docSnap.data();
                    const wdayTiers = (d.weekdayTiers || []).map(t => `${t.target}+: ${formatLKR(t.bonus)}`).join(', ') || 'None';
                    const wendTiers = (d.weekendTiers || []).map(t => `${t.target}+: ${formatLKR(t.bonus)}`).join(', ') || 'None';
                    html += `
                        <tr class="hover:bg-gray-50 border-b">
                            <td class="px-3 py-3 font-bold text-sm">${d.name}</td>
                            <td class="px-3 py-3 text-right text-[10px] text-blue-700">${wdayTiers}</td>
                            <td class="px-3 py-3 text-right text-[10px] text-indigo-700">${wendTiers}</td>
                            <td class="px-3 py-3 text-center">
                                <button onclick="editIncentiveRule('${docSnap.id}')" class="text-blue-500 hover:text-blue-700 mx-1">Edit</button>
                                <button onclick="deleteIncentiveRule('${docSnap.id}')" class="text-red-500 hover:text-red-700 mx-1">Delete</button>
                            </td>
                        </tr>
                    `;
                });
                listBody.innerHTML = html || '<tr><td colspan="4" class="py-4 text-center text-gray-500">No rules defined.</td></tr>';
            } catch (e) { console.error(e); }
        }

        window.editIncentiveRule = async function (id) {
            try {
                const docSnap = await getDoc(doc(db, `artifacts/${appId}/public/data/incentiveRules`, id));
                if (!docSnap.exists()) return;
                const d = docSnap.data();

                document.getElementById('edit-rule-id').value = id;
                document.getElementById('rule-name').value = d.name;

                document.getElementById('weekday-tiers-container').innerHTML = '';
                document.getElementById('weekend-tiers-container').innerHTML = '';

                if (d.weekdayTiers) {
                    d.weekdayTiers.forEach(t => addIncentiveTier('weekday', t.target, t.bonus));
                } else if (d.weekdayTarget) {
                    addIncentiveTier('weekday', d.weekdayTarget, d.weekdayBonus);
                }

                if (d.weekendTiers) {
                    d.weekendTiers.forEach(t => addIncentiveTier('weekend', t.target, t.bonus));
                } else if (d.weekendTarget) {
                    addIncentiveTier('weekend', d.weekendTarget, d.weekendBonus);
                }

                document.getElementById('rule-form-title').textContent = 'Edit Rule';
                document.getElementById('cancel-rule-edit-btn').classList.remove('hidden');
                document.getElementById('save-rule-btn').textContent = "Update Rule";
            } catch (e) { console.error(e); }
        }

        window.deleteIncentiveRule = async function (id) {
            if (!confirm("Are you sure you want to delete this rule? This may affect payroll calculations.")) return;
            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/incentiveRules`, id));
                loadIncentiveRules();
                loadIncentiveRulesDropdown(); // Refresh dropdown in employee form
            } catch (e) { console.error(e); }
        }

        window.clearRuleForm = function () {
            document.getElementById('edit-rule-id').value = '';
            document.getElementById('rule-name').value = '';
            document.getElementById('weekday-tiers-container').innerHTML = '';
            document.getElementById('weekend-tiers-container').innerHTML = '';
            document.getElementById('rule-form-title').textContent = 'Add New Rule';
            document.getElementById('cancel-rule-edit-btn').classList.add('hidden');
            document.getElementById('save-rule-btn').textContent = "Save Rule";
            // Add two empty tiers by default
            addIncentiveTier('weekday');
            addIncentiveTier('weekend');
        }

        /* --- 2. Leave Management --- */

        window.showLeaveModal = function () {
            const modal = document.getElementById('hr-leave-modal');
            const badge = document.getElementById('leave-role-badge');
            const adminDash = document.getElementById('leave-admin-dashboard');
            const staffDash = document.getElementById('leave-staff-history');

            modal.classList.remove('hidden');

            if (currentUserRole === 'HR') {
                badge.textContent = 'Admin Mode';
                badge.className = 'text-[10px] font-bold uppercase py-0.5 px-2 rounded-full inline-block bg-red-100 text-red-700';
                adminDash.classList.remove('hidden');
                staffDash.classList.add('hidden');
            } else {
                badge.textContent = 'Staff Mode';
                badge.className = 'text-[10px] font-bold uppercase py-0.5 px-2 rounded-full inline-block bg-blue-100 text-blue-700';
                adminDash.classList.add('hidden');
                staffDash.classList.remove('hidden');

                // Reset staff view
                document.getElementById('leave-employee-id').value = '';
                document.getElementById('leave-history-placeholder').classList.remove('hidden');
                document.getElementById('leave-staff-table').classList.add('hidden');
            }

            loadLeaveEmployees();
            loadLeaveRequests();
        }

        window.loadLeaveEmployees = async function () {
            const dropdown = document.getElementById('leave-employee-id');
            dropdown.innerHTML = '<option value="">Select Staff...</option>';
            try {
                const employeesRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const q = query(employeesRef, orderBy('name', 'asc'));
                const snapshot = await getDocs(q);
                snapshot.forEach(doc => {
                    const opt = document.createElement('option');
                    opt.value = doc.id;
                    opt.dataset.name = doc.data().name;
                    opt.textContent = doc.data().name;
                    dropdown.appendChild(opt);
                });
            } catch (e) { console.error(e); }
        }

        window.submitLeaveRequest = async function () {
            const empId = document.getElementById('leave-employee-id').value;
            const name = document.getElementById('leave-employee-id').options[document.getElementById('leave-employee-id').selectedIndex].dataset.name;
            const start = document.getElementById('leave-start-date').value;
            const end = document.getElementById('leave-end-date').value;
            const reason = document.getElementById('leave-reason').value.trim();

            if (!empId || !start || !end || !reason) {
                alert("Please fill in all leave request details.");
                return;
            }

            try {
                await addDoc(collection(db, `artifacts/${appId}/public/data/leaves`), {
                    employeeId: empId,
                    employeeName: name,
                    startDate: start,
                    endDate: end,
                    reason: reason,
                    status: 'PENDING',
                    createdAt: new Date().toISOString()
                });
                alert("Leave request submitted successfully.");
                document.getElementById('leave-reason').value = '';
                loadLeaveRequests();
            } catch (e) {
                console.error(e);
                alert("Failed to submit request.");
            }
        }

        window.loadLeaveRequests = async function () {
            const adminBody = document.getElementById('leave-list-body');
            const staffBody = document.getElementById('leave-history-body');
            const selectedEmployeeId = document.getElementById('leave-employee-id').value;

            if (adminBody) adminBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center">Loading...</td></tr>';

            try {
                const leavesRef = collection(db, `artifacts/${appId}/public/data/leaves`);
                const q = query(leavesRef, orderBy('createdAt', 'desc'), limit(100));

                const snapshot = await getDocs(q);
                const empRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const empSnap = await getDocs(empRef);
                const empMap = {};
                empSnap.forEach(e => empMap[e.id] = e.data());

                let adminHtml = '';
                let staffHtml = '';

                snapshot.forEach(docSnap => {
                    const data = docSnap.data();
                    const empData = empMap[data.employeeId] || {};
                    const statusClass = data.status === 'APPROVED' ? 'text-green-600' : (data.status === 'REJECTED' ? 'text-red-600' : 'text-orange-500');
                    const displayName = data.employeeName || (empData.name || "N/A");

                    // Admin Dashboard HTML
                    adminHtml += `
                            <tr class="hover:bg-gray-50 border-b">
                                <td class="px-3 py-3">
                                    <div class="font-bold text-gray-800">${displayName}</div>
                                    <div class="text-[10px] uppercase font-bold ${statusClass}">${data.status}</div>
                                </td>
                                <td class="px-3 py-3 text-xs text-gray-600">${formatShortDate(data.startDate)} to ${formatShortDate(data.endDate)}</td>
                                <td class="px-3 py-3 text-xs text-gray-500 italic max-w-[150px] truncate" title="${data.reason}">${data.reason}</td>
                                <td class="px-3 py-3 text-center">
                                    <div class="flex items-center justify-center gap-1">
                                        ${data.status === 'PENDING' ? `
                                            <button onclick="processLeave('${docSnap.id}', 'APPROVED')" class="text-[10px] bg-green-100 text-green-700 px-2 py-1 rounded font-bold hover:bg-green-200">Approve</button>
                                            <button onclick="processLeave('${docSnap.id}', 'REJECTED')" class="text-[10px] bg-red-100 text-red-700 px-2 py-1 rounded font-bold hover:bg-red-200">Reject</button>
                                        ` : `<span class="text-[10px] text-gray-400 font-bold">PROCESSED</span>`}
                                        
                                        <button onclick="deleteLeaveRequest('${docSnap.id}')" 
                                            class="p-1 text-red-400 hover:text-red-600 transition-colors" title="Delete Request">
                                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                                            </svg>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;

                    // Staff Personal View (Only if ID matches)
                    if (selectedEmployeeId && data.employeeId === selectedEmployeeId) {
                        staffHtml += `
                                <tr class="hover:bg-gray-50 border-b">
                                    <td class="px-3 py-3 text-xs font-bold text-gray-700">${formatShortDate(data.startDate)} to ${formatShortDate(data.endDate)}</td>
                                    <td class="px-3 py-3">
                                        <span class="text-[10px] font-bold uppercase ${statusClass}">${data.status}</span>
                                    </td>
                                    <td class="px-3 py-3 text-xs text-gray-500 italic">${data.reason}</td>
                                </tr>
                            `;
                    }
                });

                if (adminBody) adminBody.innerHTML = adminHtml || '<tr><td colspan="4" class="py-4 text-center text-gray-500">No requests found.</td></tr>';
                if (staffBody) {
                    staffBody.innerHTML = staffHtml || '<tr><td colspan="3" class="py-10 text-center text-gray-400 italic">You have no leave history yet.</td></tr>';
                }
            } catch (e) {
                console.error("Error loading leave requests:", e);
                if (adminBody) adminBody.innerHTML = `<tr><td colspan="4" class="py-4 text-center text-red-500">Error: ${e.message}</td></tr>`;
            }
        }

        window.processLeave = async function (leaveId, newStatus) {
            if (!checkHRAuth()) return;
            try {
                await updateDoc(doc(db, `artifacts/${appId}/public/data/leaves`, leaveId), {
                    status: newStatus,
                    processedAt: new Date().toISOString()
                });
            } catch (e) {
                console.error(e);
                alert("Error processing leave.");
            }
        }

        window.deleteLeaveRequest = async function (leaveId) {
            if (!checkHRAuth()) return;
            if (!confirm("Are you sure you want to permanently delete this leave request? This cannot be undone.")) return;

            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/leaves`, leaveId));
                alert("Request Deleted Successfully.");
            } catch (e) {
                console.error(e);
                alert("Error deleting request.");
            }
        }

        window.updateStaffDropdowns = async function () {
            const startStaffNameInput = document.getElementById('start-staff-name');
            if (!startStaffNameInput) return;

            try {
                const employeesRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const q = query(employeesRef, orderBy('name', 'asc'));
                const snapshot = await getDocs(q);

                let options = '<option value="">Select Opening Staff...</option>';
                snapshot.forEach(doc => {
                    options += `<option value="${doc.data().name}">${doc.data().name}</option>`;
                });

                // Convert text input to select if not already
                if (startStaffNameInput.tagName !== 'SELECT') {
                    const select = document.createElement('select');
                    select.id = startStaffNameInput.id;
                    select.className = startStaffNameInput.className;
                    select.innerHTML = options;
                    startStaffNameInput.parentNode.replaceChild(select, startStaffNameInput);
                } else {
                    startStaffNameInput.innerHTML = options;
                }
            } catch (e) { console.error(e); }
        }

        let currentPayrollRecords = [];

        window.showPayrollModal = function () {
            if (!checkHRAuth()) return;

            const now = new Date();
            const monthSelect = document.getElementById('payroll-month');
            if (monthSelect) monthSelect.value = now.getMonth();

            document.getElementById('hr-payroll-modal').classList.remove('hidden');
            loadPayrollDashboard();
        }

        window.loadPayrollDashboard = async function () {
            const listBody = document.getElementById('payroll-list-body');
            const monthSelect = document.getElementById('payroll-month');
            if (!monthSelect) return;

            const month = parseInt(monthSelect.value);
            const yearSelect = document.getElementById('payroll-year');
            const year = yearSelect ? parseInt(yearSelect.value) : new Date().getFullYear();

            const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
            document.getElementById('payroll-period-display').textContent = `Month: ${monthNames[month]} ${year}`;

            listBody.innerHTML = '<tr><td colspan="6" class="py-4 text-center">Calculating payroll...</td></tr>';

            console.log(`--- Payroll Calculation Started for ${monthNames[month]} ${year} ---`);

            try {
                // 1. Fetch Rules
                const rulesRef = collection(db, `artifacts/${appId}/public/data/incentiveRules`);
                const rulesSnap = await getDocs(rulesRef);
                const rulesMap = {};
                rulesSnap.forEach(r => rulesMap[r.id] = r.data());

                // 2. Fetch Employees
                const employeesRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const empSnapshot = await getDocs(employeesRef);
                const employees = [];
                empSnapshot.forEach(docSnap => employees.push({ id: docSnap.id, ...docSnap.data() }));
                console.log(`Found ${employees.length} employees`);

                // 3. Fetch ALL Orders for the period (to get true "System Daily Records")
                // Fetching all for the month and filtering in JS is more robust against date storage formats
                const ordersRef = collection(db, `artifacts/${appId}/public/data/orders`);
                const orderSnapshot = await getDocs(ordersRef);

                const shopDailyTotals = {};
                orderSnapshot.forEach(docSnap => {
                    const order = docSnap.data();
                    if (order.status === 'COMPLETED') {
                        const dateRef = order.completedAt || order.orderDate;
                        if (dateRef) {
                            const parts = dateRef.split('-'); // Handles YYYY-MM-DD or ISO
                            if (parts.length >= 2) {
                                const dYear = parseInt(parts[0]);
                                const dMonth = parseInt(parts[1]) - 1;
                                if (dMonth === month && dYear === year) {
                                    // Get day part, handles both "05" and "05T..."
                                    const dDay = parseInt(parts[2].substring(0, 2));
                                    const dayKey = `${dYear}-${(dMonth + 1).toString().padStart(2, '0')}-${dDay.toString().padStart(2, '0')}`;
                                    shopDailyTotals[dayKey] = (shopDailyTotals[dayKey] || 0) + 1;
                                }
                            }
                        }
                    }
                });
                console.log("System Daily Records (Completed Orders):", shopDailyTotals);

                // 4. Pre-calculate the full date list for the month
                const daysInMonth = new Date(year, month + 1, 0).getDate();
                const calendarDays = [];
                for (let i = 1; i <= daysInMonth; i++) {
                    const d = new Date(year, month, i);
                    calendarDays.push({
                        date: d.toISOString(),
                        dayKey: `${year}-${(month + 1).toString().padStart(2, '0')}-${i.toString().padStart(2, '0')}`,
                        isWeekend: (d.getDay() === 0 || d.getDay() === 6)
                    });
                }

                // 5. Fetch Deductions for the month
                const deductionsRef = collection(db, `artifacts/${appId}/public/data/deductions`);
                const deductionsSnap = await getDocs(deductionsRef);
                const monthlyDeductions = {};
                const deduBreakdownMap = {};

                deductionsSnap.forEach(dSnap => {
                    const d = dSnap.data();
                    if (!d.date) return;

                    const parts = d.date.split('-'); // YYYY-MM-DD
                    if (parts.length >= 3) {
                        const dYear = parseInt(parts[0]);
                        const dMonth = parseInt(parts[1]) - 1; // 0-indexed
                        if (dMonth === month && dYear === year) {
                            const empId = d.employeeId;
                            const amount = parseFloat(d.amount) || 0;

                            if (!monthlyDeductions[empId]) monthlyDeductions[empId] = 0;
                            monthlyDeductions[empId] += amount;

                            if (!deduBreakdownMap[empId]) deduBreakdownMap[empId] = [];
                            deduBreakdownMap[empId].push({
                                date: d.date,
                                reason: d.reason || 'Manual Deduction',
                                amount: amount
                            });
                        }
                    }
                });

                // 6. Fetch Bonus Adjustments for the month
                const adjRef = collection(db, `artifacts/${appId}/public/data/bonusAdjustments`);
                const adjSnap = await getDocs(adjRef);
                const monthlyBonusAdj = {};

                adjSnap.forEach(dSnap => {
                    const d = dSnap.data();
                    if (!d.date) return;

                    const parts = d.date.split('-');
                    if (parts.length >= 3) {
                        const dYear = parseInt(parts[0]);
                        const dMonth = parseInt(parts[1]) - 1;
                        if (dMonth === month && dYear === year) {
                            const empId = d.employeeId;
                            if (!monthlyBonusAdj[empId]) monthlyBonusAdj[empId] = 0;
                            monthlyBonusAdj[empId] += parseFloat(d.amount) || 0;
                        }
                    }
                });

                // 7. Fetch Attendance for the month
                const attendanceRef = collection(db, `artifacts/${appId}/public/data/attendance`);
                const attendanceSnap = await getDocs(attendanceRef);
                const empDailyStatus = {}; // { empId: { dateStr: status } }

                attendanceSnap.forEach(dSnap => {
                    const d = dSnap.data();
                    if (!d.date) return;

                    const parts = d.date.split('-');
                    if (parts.length >= 3) {
                        const dYear = parseInt(parts[0]);
                        const dMonth = parseInt(parts[1]) - 1;
                        if (dMonth === month && dYear === year) {
                            const empId = d.employeeId;
                            const dDay = parseInt(parts[2].substring(0, 2));
                            const dateStr = `${dYear}-${(dMonth + 1).toString().padStart(2, '0')}-${dDay.toString().padStart(2, '0')}`;

                            if (!empDailyStatus[empId]) empDailyStatus[empId] = {};
                            empDailyStatus[empId][dateStr] = d.status;
                        }
                    }
                });

                let html = '';
                let grandTotal = 0;
                currentPayrollRecords = [];

                employees.forEach(emp => {
                    const rule = rulesMap[emp.incentiveRuleId];
                    let totalBonus = 0;
                    const breakdown = [];

                    if (rule) {
                        console.log(`Processing incentives for ${emp.name} using rule: ${rule.name}`);

                        calendarDays.forEach(day => {
                            const tiers = day.isWeekend ? (rule.weekendTiers || []) : (rule.weekdayTiers || []);

                            // Legacy support
                            let effectiveTiers = [...tiers];
                            if (effectiveTiers.length === 0) {
                                const legacyTarget = day.isWeekend ? rule.weekendTarget : rule.weekdayTarget;
                                const legacyBonus = day.isWeekend ? rule.weekendBonus : rule.weekdayBonus;
                                if (legacyTarget && legacyBonus) effectiveTiers = [{ target: parseInt(legacyTarget), bonus: parseFloat(legacyBonus) }];
                            }

                            // Sort tiers to find highest applicable
                            effectiveTiers.sort((a, b) => parseInt(a.target) - parseInt(b.target));

                            const dailyShopCount = shopDailyTotals[day.dayKey] || 0;
                            let earnedBonus = 0;
                            let metTarget = 0;

                            effectiveTiers.forEach(tier => {
                                if (dailyShopCount >= parseInt(tier.target)) {
                                    earnedBonus = parseFloat(tier.bonus);
                                    metTarget = parseInt(tier.target);
                                }
                            });

                            // CHECK ATTENDANCE FOR THIS DAY
                            const status = (empDailyStatus[emp.id] || {})[day.dayKey];
                            let attMultiplier = 0;
                            if (status === 'Present' || status === 'Late') attMultiplier = 1.0;
                            else if (status === 'Half-Day') attMultiplier = 0.5;

                            if (earnedBonus > 0 && attMultiplier > 0) {
                                const finalDailyBonus = earnedBonus * attMultiplier;
                                totalBonus += finalDailyBonus;
                                breakdown.push({
                                    date: day.date,
                                    count: dailyShopCount,
                                    tier: metTarget,
                                    bonus: finalDailyBonus,
                                    attStatus: status,
                                    multiplier: attMultiplier,
                                    isShopTotal: true
                                });
                            }
                        });
                    } else {
                        console.log(`No rule for ${emp.name} - Skipping bonus.`);
                    }

                    // CALCULATE RECURRING
                    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
                    const isExempt = (emp.exemptMonths || []).includes(monthKey);
                    const recDed = isExempt ? 0 : (parseFloat(emp.recurringDeduction) || 0);
                    const recAdd = isExempt ? 0 : (parseFloat(emp.recurringAddition) || 0);

                    const empBaseSalary = parseFloat(emp.baseSalary) || 0;
                    const oneOffDeduction = (monthlyDeductions[emp.id] || 0);
                    const totalDeduction = oneOffDeduction + recDed;

                    const deduBreakdown = [...(deduBreakdownMap[emp.id] || [])];
                    if (recDed > 0) {
                        deduBreakdown.push({
                            date: 'Monthly',
                            reason: 'Recurring Deduction',
                            amount: recDed
                        });
                    }

                    const empBonusAdjTotal = monthlyBonusAdj[emp.id] || 0;
                    const netPay = empBaseSalary + totalBonus + empBonusAdjTotal + recAdd - totalDeduction;
                    grandTotal += netPay;

                    currentPayrollRecords.push({
                        id: emp.id,
                        name: emp.name,
                        role: emp.role,
                        baseSalary: empBaseSalary,
                        bonus: totalBonus,
                        deductions: totalDeduction,
                        deduBreakdown: deduBreakdown,
                        recurringAddition: recAdd,
                        bonusAdj: empBonusAdjTotal,
                        breakdown: breakdown
                    });

                    const displayName = emp.name || "N/A";
                    const displayBase = formatLKR(empBaseSalary);

                    let displayBonus = `+ ${formatLKR(0)}`;
                    if (totalBonus > 0) {
                        displayBonus = `<button onclick="showBonusBreakdown('${emp.id}')" class="text-green-600 font-bold hover:underline">+ ${formatLKR(totalBonus)}</button>`;
                    }
                    if (recAdd > 0) {
                        displayBonus += `<div class="text-[10px] text-green-500 font-bold mt-1">Allowance: +${formatLKR(recAdd)}</div>`;
                    }
                    if (isExempt) {
                        displayBonus += `<div class="text-[9px] text-orange-500 italic mt-1">Adjustments Paused</div>`;
                    }

                    const displayDeductions = totalDeduction > 0 ? `<button onclick="showDeductionsBreakdown('${emp.id}')" class="text-red-500 font-bold hover:underline">- ${formatLKR(totalDeduction)}</button>` : `- ${formatLKR(0)}`;
                    const displayNet = formatLKR(netPay);

                    html += `
                        <tr class="hover:bg-gray-50 border-b">
                            <td class="px-3 py-3">
                                <div class="font-bold text-gray-800">${displayName}</div>
                                <div class="text-[10px] text-gray-500 uppercase">${emp.role}</div>
                            </td>
                            <td class="px-3 py-3 text-right text-gray-700 font-medium">${displayBase}</td>
                            <td class="px-3 py-3 text-right">${displayDeductions}</td>
                            <td class="px-3 py-3 text-right">
                                ${displayBonus}
                                ${empBonusAdjTotal !== 0 ? `<div class="text-[10px] ${empBonusAdjTotal > 0 ? 'text-green-600' : 'text-red-500'} font-bold">Adj: ${empBonusAdjTotal > 0 ? '+' : ''}${formatLKR(empBonusAdjTotal)}</div>` : ''}
                            </td>
                            <td class="px-3 py-3 text-right font-bold text-blue-700">${displayNet}</td>
                            <td class="px-3 py-3 text-center">
                                <div class="flex gap-1 justify-center">
                                    <button onclick="generateSalarySlip('${emp.id}', ${month}, ${year}, ${empBaseSalary}, ${totalBonus}, ${totalDeduction}, ${empBonusAdjTotal}, ${recAdd})" 
                                             class="text-[10px] bg-blue-100 text-blue-700 px-2 py-1 rounded font-bold hover:bg-blue-200">
                                        Slip
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                });

                listBody.innerHTML = html || '<tr><td colspan="6" class="py-4 text-center text-gray-500">No employees found.</td></tr>';
                document.getElementById('payroll-grand-total').textContent = formatLKR(grandTotal);

                updateStaffDropdowns();
            } catch (e) {
                console.error("Payroll Error:", e);
                listBody.innerHTML = '<tr><td colspan="6" class="py-4 text-center text-red-500">Error calculating payroll. Check console for details.</td></tr>';
            }
        }

        window.showBonusBreakdown = function (empId) {
            const record = currentPayrollRecords.find(r => r.id === empId);
            if (!record) return;

            document.getElementById('breakdown-emp-info').textContent = `${record.name} | ${record.role}`;
            const listBody = document.getElementById('breakdown-list-body');
            listBody.innerHTML = '';

            record.breakdown.sort((a, b) => {
                if (a.date === 'Attendance') return 1;
                if (b.date === 'Attendance') return -1;
                return new Date(a.date) - new Date(b.date);
            }).forEach(item => {
                const dateDisplay = item.date === 'Attendance' ? '<span class="font-bold text-blue-600">ATTENDANCE</span>' : formatShortDate(item.date);
                const tr = document.createElement('tr');
                tr.className = 'hover:bg-gray-50 border-b';
                tr.innerHTML = `
                    <td class="px-3 py-2 text-xs font-medium text-gray-700">${dateDisplay}</td>
                    <td class="px-3 py-2 text-center text-xs text-gray-600">${item.count} ${item.isShopTotal ? '<span class="text-[10px] text-blue-500 font-bold">(Total)</span>' : ''}</td>
                    <td class="px-3 py-3 text-right text-xs text-gray-400">
                        ${item.attStatus ? `<span class="text-[9px] font-bold ${item.multiplier < 1 ? 'text-orange-500' : 'text-gray-400'}">${item.attStatus}${item.multiplier < 1 ? ' (50%)' : ''}</span>` : ''}
                        ${item.tier ? item.tier + '+ Tier' : '-'}
                    </td>
                    <td class="px-3 py-2 text-right text-xs font-bold text-green-700">${formatLKR(item.bonus)}</td>
                `;
                listBody.appendChild(tr);
            });

            document.getElementById('breakdown-total-bonus').textContent = formatLKR(record.bonus);
            document.getElementById('hr-payroll-breakdown-modal').classList.remove('hidden');
        }

        window.showDeductionsBreakdown = function (empId) {
            const record = currentPayrollRecords.find(r => r.id === empId);
            if (!record) return;

            document.getElementById('deduction-breakdown-emp-info').textContent = `${record.name} | ${record.role}`;
            const listBody = document.getElementById('deduction-breakdown-list-body');
            listBody.innerHTML = '';

            if (record.deduBreakdown && record.deduBreakdown.length > 0) {
                record.deduBreakdown.forEach(item => {
                    const tr = document.createElement('tr');
                    tr.className = 'hover:bg-gray-50 border-b';
                    tr.innerHTML = `
                        <td class="px-3 py-3 text-xs font-medium text-gray-700">${item.date === 'Monthly' ? '<span class="text-blue-600 font-bold">RECURRING</span>' : formatShortDate(item.date)}</td>
                        <td class="px-3 py-3 text-xs text-gray-600">${item.reason}</td>
                        <td class="px-3 py-3 text-right text-xs font-bold text-red-600">${formatLKR(item.amount)}</td>
                    `;
                    listBody.appendChild(tr);
                });
            } else {
                listBody.innerHTML = '<tr><td colspan="3" class="py-4 text-center text-gray-500">No deductions for this period.</td></tr>';
            }

            document.getElementById('breakdown-total-deductions').textContent = formatLKR(record.deductions);
            document.getElementById('hr-payroll-deduction-modal').classList.remove('hidden');
        }

        window.generateSalarySlip = async function (empId, month, year, base, bonus, totalDed, bonusAdj = 0, recurringAdd = 0) {
            try {
                if (!window.jspdf || !window.jspdf.jsPDF) {
                    alert("PDF Library (jsPDF) is missing. Check your connection and reload.");
                    return;
                }
                const { jsPDF } = window.jspdf;
                const pdfDoc = new jsPDF();

                // Get Employee Details
                const empDoc = await getDoc(doc(db, `artifacts/${appId}/public/data/employees`, empId));
                if (!empDoc.exists()) {
                    alert("Error: Employee record does not exist.");
                    return;
                }
                const emp = empDoc.data();

                const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
                const period = `${monthNames[month]} ${year}`;

                // Header
                pdfDoc.setFillColor(0, 24, 40); // Dark Blue
                pdfDoc.rect(0, 0, 210, 40, 'F');
                pdfDoc.setTextColor(255, 255, 255);
                pdfDoc.setFontSize(22);
                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.text("SALARY SLIP", 105, 20, null, null, "center");
                pdfDoc.setFontSize(10);
                pdfDoc.text(COMPANY.name, 105, 28, null, null, "center");
                pdfDoc.text(`${COMPANY.address1} ${COMPANY.address2}`, 105, 33, null, null, "center");

                // Employee Info Box
                pdfDoc.setTextColor(0, 0, 0);
                pdfDoc.setDrawColor(200, 200, 200);
                pdfDoc.roundedRect(15, 50, 180, 35, 2, 2, 'S');

                pdfDoc.setFontSize(9);
                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.text("EMPLOYEE DETAILS", 20, 56);
                pdfDoc.setFont("helvetica", "normal");
                pdfDoc.text(`Name: ${emp.name}`, 20, 63);
                pdfDoc.text(`Role: ${emp.role}`, 20, 68);
                pdfDoc.text(`Employee ID: ${empId.substring(0, 8).toUpperCase()}`, 20, 73);

                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.text("PAYROLL PERIOD", 130, 56);
                pdfDoc.setFont("helvetica", "normal");
                pdfDoc.text(`Month: ${period}`, 130, 63);
                pdfDoc.text(`Date of Issue: ${formatShortDate(new Date().toISOString())}`, 130, 68);

                // Earnings Table
                const startY = 95;
                pdfDoc.setFillColor(245, 247, 250);
                pdfDoc.rect(15, startY, 180, 10, 'F');
                pdfDoc.rect(15, startY, 180, 10, 'S');

                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.text("DESCRIPTION", 20, startY + 6.5);
                pdfDoc.text("AMOUNT (LKR)", 180, startY + 6.5, null, null, "right");

                const rows = [
                    { label: "Basic Monthly Salary", val: base },
                    { label: "Performance Incentives", val: bonus },
                    { label: "Monthly Allowances / Additions", val: recurringAdd },
                    { label: "Bonus Adjustments", val: bonusAdj },
                    { label: "Salary Deductions", val: -totalDed, isDeduction: true }
                ];

                let curY = startY + 10;
                rows.forEach(row => {
                    pdfDoc.rect(15, curY, 180, 10, 'S');
                    pdfDoc.setFont("helvetica", row.isDeduction ? "bold" : "normal");
                    if (row.isDeduction) pdfDoc.setTextColor(200, 0, 0); else pdfDoc.setTextColor(0, 0, 0);

                    pdfDoc.text(row.label, 20, curY + 6.5);
                    const valText = row.val < 0 ? `(${formatLKR(Math.abs(row.val)).replace('LKR ', '')})` : formatLKR(row.val).replace('LKR ', '');
                    pdfDoc.text(valText, 180, curY + 6.5, null, null, "right");
                    curY += 10;
                    pdfDoc.setTextColor(0, 0, 0); // Reset
                });

                // Total
                pdfDoc.setFillColor(235, 245, 255);
                pdfDoc.rect(15, curY, 180, 12, 'F');
                pdfDoc.rect(15, curY, 180, 12, 'S');
                pdfDoc.setFontSize(11);
                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.text("NET SALARY PAYABLE", 20, curY + 8);
                pdfDoc.text(formatLKR(base + bonus + bonusAdj + recurringAdd - totalDed), 180, curY + 8, null, null, "right");

                // Performance Bonus Breakdown (Optional Section)
                const record = currentPayrollRecords.find(r => r.id === empId);
                if (record && record.breakdown && record.breakdown.length > 0) {
                    curY += 25;
                    pdfDoc.setFontSize(10);
                    pdfDoc.setFont("helvetica", "bold");
                    pdfDoc.setTextColor(0, 50, 100);
                    pdfDoc.text("INCENTIVE BREAKDOWN (DAILY ACHIEVEMENTS)", 15, curY);

                    curY += 5;
                    pdfDoc.setDrawColor(230, 230, 230);
                    pdfDoc.line(15, curY, 195, curY);

                    curY += 6;
                    pdfDoc.setFontSize(7);
                    pdfDoc.setTextColor(100, 100, 100);
                    pdfDoc.text("DATE", 20, curY);
                    pdfDoc.text("SHOP CARS", 70, curY, null, null, "center");
                    pdfDoc.text("TIER MET", 120, curY, null, null, "center");
                    pdfDoc.text("BONUS EARNED", 180, curY, null, null, "right");

                    pdfDoc.setFont("helvetica", "normal");
                    pdfDoc.setTextColor(0, 0, 0);

                    record.breakdown.sort((a, b) => new Date(a.date) - new Date(b.date)).forEach(item => {
                        curY += 5;
                        if (curY > 270) { // Page break check
                            pdfDoc.addPage();
                            curY = 20;
                        }
                        pdfDoc.text(formatShortDate(item.date), 20, curY);
                        pdfDoc.text(`${item.count} Cars`, 70, curY, null, null, "center");
                        pdfDoc.text(`${item.tier}+ Tier`, 120, curY, null, null, "center");
                        pdfDoc.text(formatLKR(item.bonus).replace('LKR ', ''), 180, curY, null, null, "right");
                    });
                }

                // Signatures
                curY += 60;
                pdfDoc.setDrawColor(150, 150, 150);
                pdfDoc.line(20, curY, 80, curY);
                pdfDoc.line(130, curY, 190, curY);
                pdfDoc.setFontSize(8);
                pdfDoc.text("Employer Signature", 50, curY + 5, null, null, "center");
                pdfDoc.text("Employee Signature", 160, curY + 5, null, null, "center");

                // Footer
                pdfDoc.setTextColor(150, 150, 150);
                pdfDoc.text("Computer generated document. No signature required if stamped.", 105, 285, null, null, "center");

                pdfDoc.save(`SalarySlip_${emp.name.replace(/\s+/g, '_')}_${period.replace(/\s+/g, '_')}.pdf`);
            } catch (error) {
                console.error("Salary Slip Download Error:", error);
                alert("An error occurred while generating the PDF: " + error.message);
            }
        }

        window.processAllPayroll = function () {
            alert("This feature will batch generate all slips and mark them as paid in the system. Processing...");
            // Batch implementation would follow similar logic as single download but looped.
            loadPayrollDashboard();
        }

        window.showHistoryModal = function () {
            toggleHistoryModal(true);
        }

        window.editSession = async function (sessionId) {
            const code = prompt("Enter Supervisor Passcode to Edit History:");
            if (code !== SUPERVISOR_PASSCODE) {
                alert("Access Denied.");
                return;
            }

            try {
                const docSnap = await getDoc(doc(db, `artifacts/${appId}/public/data/sessions`, sessionId));
                if (!docSnap.exists()) return;
                const data = docSnap.data();

                document.getElementById('edit-session-id').value = sessionId;
                document.getElementById('edit-session-notes').value = data.closingNotes || '';
                document.getElementById('edit-session-variance').value = data.variance || 0;

                document.getElementById('edit-session-modal').classList.remove('hidden');
            } catch (e) {
                console.error(e);
                alert("Error fetching session details.");
            }
        }

        window.saveSessionChanges = async function () {
            const sessionId = document.getElementById('edit-session-id').value;
            const notes = document.getElementById('edit-session-notes').value;
            const variance = parseFloat(document.getElementById('edit-session-variance').value) || 0;

            try {
                await updateDoc(doc(db, `artifacts/${appId}/public/data/sessions`, sessionId), {
                    closingNotes: notes,
                    variance: variance
                });
                document.getElementById('edit-session-modal').classList.add('hidden');
                alert("Session Updated Successfully.");
            } catch (e) {
                console.error(e);
                alert("Error saving changes.");
            }
        }

        window.clearAllHistory = async function () {
            const code = prompt("⚠️ WARNING: This will DELETE ALL sessions (including open ones)!\n\nEnter Supervisor Passcode to confirm:");
            if (code !== SUPERVISOR_PASSCODE) {
                alert("Access Denied. Invalid passcode.");
                return;
            }

            const confirmDelete = confirm("Are you ABSOLUTELY SURE you want to delete ALL session records?\n\nThis includes OPEN sessions and CANNOT be undone!");
            if (!confirmDelete) return;

            try {
                // Fetch ALL sessions (no status filter)
                const sessionsRef = collection(db, `artifacts/${appId}/public/data/sessions`);
                const snapshot = await getDocs(sessionsRef);

                if (snapshot.empty) {
                    alert("No sessions found to delete.");
                    return;
                }

                // Delete each session
                const deletePromises = [];
                snapshot.forEach(docSnapshot => {
                    deletePromises.push(deleteDoc(doc(db, `artifacts/${appId}/public/data/sessions`, docSnapshot.id)));
                });

                await Promise.all(deletePromises);

                // Clear current session ID if it was deleted
                currentSessionId = null;

                alert(`Successfully deleted ${deletePromises.length} session record(s).\n\nPage will reload.`);

                // Reload page to reset state
                setTimeout(() => location.reload(), 1000);

            } catch (e) {
                console.error("Error clearing history:", e);
                alert("Failed to clear history. Check console for details.");
            }
        }

        window.deleteSession = async function (sessionId) {
            const code = prompt("Enter Supervisor Passcode to delete this session:");
            if (code !== SUPERVISOR_PASSCODE) {
                alert("Access Denied. Invalid passcode.");
                return;
            }

            if (!confirm("Delete this session permanently?\n\nThis action cannot be undone.")) {
                return;
            }

            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/sessions`, sessionId));

                // If deleting current session, clear it
                if (currentSessionId === sessionId) {
                    currentSessionId = null;
                    alert("Session deleted. Page will reload.");
                    setTimeout(() => location.reload(), 1000);
                } else {
                    alert("Session deleted successfully.");
                    loadSessionHistory();
                }

            } catch (e) {
                console.error("Error deleting session:", e);
                alert("Failed to delete session. Check console.");
            }
        }

        // --- NEW: Cash Out / Petty Cash Management ---

        const CASH_OUT_CATEGORIES = {
            EXPENSE: ['Cleaning supplies', 'Equipment repairs', 'Utilities top-up', 'Staff meals', 'Transport/delivery', 'Tips to helpers', 'Miscellaneous'],
            DEPOSIT: ['Bank Deposit', 'Owner Withdrawal', 'Safe Drop']
        };

        window.showCashOutModal = function () {
            console.log("showCashOutModal called, currentSessionId:", currentSessionId);
            if (!currentSessionId) {
                alert("Please start a daily session first.");
                return;
            }
            // Reset Form & Edit State
            document.getElementById('edit-expense-id').value = '';
            document.getElementById('edit-indicator').classList.add('hidden');
            document.getElementById('co-amount').value = '';
            document.getElementById('co-paid-to').value = '';
            document.getElementById('co-desc').value = '';
            document.getElementById('btn-save-cash-out').textContent = "Save Transaction";

            // Set Default State
            window.setCashOutType('EXPENSE');

            document.getElementById('cash-out-modal').classList.remove('hidden');
            document.getElementById('co-amount').focus();

            loadRecentExpenses();
        }

        window.loadRecentExpenses = async function () {
            const body = document.getElementById('recent-expenses-body');
            body.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-gray-400 italic">Loading...</td></tr>';

            try {
                const expensesRef = collection(db, `artifacts/${appId}/public/data/expenses`);
                const q = query(expensesRef, where('sessionId', '==', currentSessionId));
                const snapshot = await getDocs(q);

                const expenses = [];
                snapshot.forEach(docSnap => {
                    expenses.push({ id: docSnap.id, ...docSnap.data() });
                });

                // Sort by createdAt desc locally (to avoid missing index error in Firestore)
                expenses.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

                let html = '';
                expenses.forEach(data => {
                    html += `
                        <tr class="hover:bg-gray-50">
                            <td class="px-3 py-2 text-[10px] font-bold ${data.type === 'EXPENSE' ? 'text-red-500' : 'text-green-500'}">${data.type}</td>
                            <td class="px-3 py-2">${data.category}</td>
                            <td class="px-3 py-2 text-right font-bold">${formatLKR(data.amount)}</td>
                            <td class="px-3 py-2 text-center">
                                <div class="flex items-center justify-center gap-2">
                                    <button onclick="editExpense('${data.id}')" class="text-blue-600 hover:text-blue-800 font-bold">Edit</button>
                                    <button onclick="deleteExpense('${data.id}')" class="text-red-600 hover:text-red-800 font-bold">Delete</button>
                                </div>
                            </td>
                        </tr>
                    `;
                });
                body.innerHTML = html || '<tr><td colspan="4" class="py-4 text-center text-gray-400 italic">No transactions found for this session.</td></tr>';
            } catch (e) {
                console.error("Error loading expenses:", e);
                body.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-red-400 italic">Error loading data.</td></tr>';
            }
        }

        window.editExpense = async function (id) {
            try {
                const docSnap = await getDoc(doc(db, `artifacts/${appId}/public/data/expenses`, id));
                if (!docSnap.exists()) return;
                const data = docSnap.data();

                // Populate Form
                document.getElementById('edit-expense-id').value = id;
                document.getElementById('edit-indicator').classList.remove('hidden');
                document.getElementById('co-amount').value = data.amount;
                document.getElementById('co-paid-to').value = data.paidTo;
                document.getElementById('co-desc').value = data.description || '';

                // Handle Type & Category
                window.setCashOutType(data.type);
                document.getElementById('co-category').value = data.category;

                // Denominations removed from this section

                // Update Button
                const btn = document.getElementById('btn-save-cash-out');
                btn.textContent = "Update Transaction";
                btn.className = "px-4 py-2 bg-amber-600 text-white font-bold rounded shadow-md hover:bg-amber-700";

                document.getElementById('co-amount').focus();
            } catch (e) {
                console.error("Error fetching expense:", e);
                alert("Error loading transaction for edit.");
            }
        }

        window.deleteExpense = async function (id) {
            if (!confirm("Are you sure you want to delete this transaction permanently?")) return;

            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/expenses`, id));
                alert("Transaction Deleted successfully.");
                loadRecentExpenses();

                // If we were editing this specific expense, reset the form
                if (document.getElementById('edit-expense-id').value === id) {
                    document.getElementById('edit-expense-id').value = '';
                    document.getElementById('edit-indicator').classList.add('hidden');
                    document.getElementById('btn-save-cash-out').textContent = "Save Transaction";
                    document.getElementById('co-amount').value = '';
                    document.getElementById('co-paid-to').value = '';
                    document.getElementById('co-desc').value = '';
                    document.querySelectorAll('.co-denom').forEach(el => el.value = '');
                    document.getElementById('co-denom-total').textContent = '0.00';
                    window.validateCashOut();
                }
            } catch (e) {
                console.error("Error deleting expense:", e);
                alert("Failed to delete transaction.");
            }
        }

        window.setCashOutType = function (type) {
            document.getElementById('cash-out-type').value = type;

            // Update Toggle UI
            const btnExp = document.getElementById('btn-type-expense');
            const btnDep = document.getElementById('btn-type-deposit');
            const activeClass = "bg-white shadow text-gray-800";
            const inactiveClass = "text-gray-500 hover:bg-gray-200";

            if (type === 'EXPENSE') {
                btnExp.className = `flex-1 py-2 rounded-md font-bold text-sm transition-all ${activeClass}`;
                btnDep.className = `flex-1 py-2 rounded-md font-bold text-sm transition-all ${inactiveClass}`;
                document.getElementById('lbl-co-paid-to').textContent = "Paid To";
            } else {
                btnExp.className = `flex-1 py-2 rounded-md font-bold text-sm transition-all ${inactiveClass}`;
                btnDep.className = `flex-1 py-2 rounded-md font-bold text-sm transition-all ${activeClass}`;
                document.getElementById('lbl-co-paid-to').textContent = "Deposited By / Handed To";
            }

            // Populate Categories
            const catSelect = document.getElementById('co-category');
            catSelect.innerHTML = '';
            CASH_OUT_CATEGORIES[type].forEach(cat => {
                const opt = document.createElement('option');
                opt.value = cat;
                opt.textContent = cat;
                catSelect.appendChild(opt);
            });

            window.validateCashOut();
        }

        window.calculateCashOutDenoms = function () {
            // No longer used in cash-out-modal
            return 0;
        }

        window.validateCashOut = function () {
            const amount = parseFloat(document.getElementById('co-amount').value) || 0;
            const saveBtn = document.getElementById('btn-save-cash-out');

            let isValid = true;

            if (amount <= 0) isValid = false;
            const paidTo = document.getElementById('co-paid-to').value.trim();
            if (!paidTo) isValid = false;

            if (isValid) {
                saveBtn.disabled = false;
                const editId = document.getElementById('edit-expense-id').value;
                if (editId) {
                    saveBtn.className = "px-4 py-2 bg-amber-600 text-white font-bold rounded shadow-md hover:bg-amber-700 cursor-pointer";
                } else {
                    saveBtn.className = "px-4 py-2 bg-blue-600 text-white font-bold rounded shadow-md hover:bg-blue-700 cursor-pointer";
                }
            } else {
                saveBtn.disabled = true;
                saveBtn.className = "px-4 py-2 bg-gray-400 text-white font-bold rounded shadow-md cursor-not-allowed";
            }
        }

        window.saveCashOut = async function () {
            const editId = document.getElementById('edit-expense-id').value;
            const amount = parseFloat(document.getElementById('co-amount').value);
            const type = document.getElementById('cash-out-type').value;
            const category = document.getElementById('co-category').value;
            const paidTo = document.getElementById('co-paid-to').value;
            const desc = document.getElementById('co-desc').value;

            const btn = document.getElementById('btn-save-cash-out');
            const originalText = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Saving...";

            try {
                const expenseData = {
                    sessionId: currentSessionId,
                    type: type,
                    amount: amount,
                    category: category,
                    paidTo: paidTo,
                    description: desc,
                    updatedAt: new Date().toISOString(),
                    updatedBy: userId
                };

                if (editId) {
                    await updateDoc(doc(db, `artifacts/${appId}/public/data/expenses`, editId), expenseData);
                    alert("Transaction Updated Successfully.");
                } else {
                    expenseData.createdAt = new Date().toISOString();
                    expenseData.createdBy = userId;
                    await addDoc(collection(db, `artifacts/${appId}/public/data/expenses`), expenseData);
                    alert("Transaction Saved Successfully.");
                }

                // Reset Form & UI state
                document.getElementById('edit-expense-id').value = '';
                document.getElementById('edit-indicator').classList.add('hidden');
                document.getElementById('btn-save-cash-out').textContent = "Save Transaction";

                // Clear inputs
                document.getElementById('co-amount').value = '';
                document.getElementById('co-paid-to').value = '';
                document.getElementById('co-desc').value = '';

                // Refresh list and re-validate
                loadRecentExpenses();
                window.validateCashOut();

            } catch (e) {
                console.error("Error saving cash out:", e);
                alert("Failed to save transaction.");
            } finally {
                btn.disabled = false;
                btn.textContent = originalText;
            }
        }

        async function generateReconciliationPDF(sessionId, actual, expected, variance, notes) {
            const { jsPDF } = window.jspdf;
            const pdfDoc = new jsPDF();

            // Fetch Expenses for this session to include in PDF
            let expenses = [];
            let totalExpenses = 0;
            let totalDeposits = 0;
            try {
                const expensesSnapshot = await getDocs(query(collection(db, `artifacts/${appId}/public/data/expenses`), where('sessionId', '==', sessionId)));
                expensesSnapshot.forEach(doc => {
                    const data = doc.data();
                    expenses.push(data);
                    if (data.type === 'EXPENSE') totalExpenses += data.amount;
                    else if (data.type === 'DEPOSIT') totalDeposits += data.amount;
                });
            } catch (e) {
                console.error("Error fetching expenses for PDF:", e);
            }

            const now = new Date();
            const dateStr = now.toLocaleDateString();
            const timeStr = now.toLocaleTimeString();

            // Header Background
            pdfDoc.setFillColor(30, 64, 175); // Blue-800
            pdfDoc.rect(0, 0, 210, 30, 'F');
            pdfDoc.setTextColor(255, 255, 255);
            pdfDoc.setFontSize(22);
            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.text("Daily Reconciliation Report", 105, 20, null, null, "center");

            // Meta Info
            pdfDoc.setTextColor(60, 60, 60);
            pdfDoc.setFontSize(10);
            pdfDoc.setFont("helvetica", "normal");
            pdfDoc.text(`Generated: ${dateStr} ${timeStr}`, 15, 40);
            pdfDoc.text(`Staff Member:`, 150, 40);
            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.text(document.getElementById('start-staff-name').value, 175, 40);

            pdfDoc.setFont("helvetica", "normal");
            pdfDoc.text(`Session ID:`, 15, 46);
            pdfDoc.setFont("helvetica", "mono");
            pdfDoc.setFontSize(9);
            pdfDoc.text(sessionId, 35, 46);

            // Financial Table
            const startY = 60;
            pdfDoc.setDrawColor(200, 200, 200);
            pdfDoc.setFillColor(245, 247, 250); // Light Gray-Blue
            pdfDoc.rect(15, startY, 180, 10, 'F');
            pdfDoc.rect(15, startY, 180, 10, 'S');

            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.setFontSize(10);
            pdfDoc.setTextColor(30, 58, 138); // Blue-900
            pdfDoc.text("ITEM", 20, startY + 6.5);
            pdfDoc.text("AMOUNT (LKR)", 160, startY + 6.5, null, null, "right");

            const items = [
                { label: "Opening Cash Balance", value: parseFloat(document.getElementById('es-opening').textContent.replace(/[^0-9.-]+/g, "")) },
                { label: "Total Cash Sales", value: parseFloat(document.getElementById('es-cash-sales').textContent.replace(/[^0-9.-]+/g, "")) },
            ];

            if (totalExpenses > 0) {
                items.push({ label: "Less: Operational Expenses", value: -totalExpenses, isDeduction: true });
            }
            if (totalDeposits > 0) {
                items.push({ label: "Less: Cash Deposits/Drops", value: -totalDeposits, isDeduction: true });
            }

            items.push({ label: "Expected Cash in Drawer", value: expected, isBold: true });
            items.push({ label: "Actual Cash Counted", value: actual, isBold: true });

            let currentY = startY + 10;
            items.forEach((item, index) => {
                const h = 10;
                pdfDoc.setFont("helvetica", item.isBold ? "bold" : "normal");

                if (item.isDeduction) pdfDoc.setTextColor(220, 38, 38); // Red for deductions
                else pdfDoc.setTextColor(0, 0, 0);

                pdfDoc.rect(15, currentY, 180, h, 'S');
                pdfDoc.text(item.label, 20, currentY + 6.5);

                // Align right
                let valStr = formatLKR(Math.abs(item.value)).replace('LKR ', '');
                if (item.isDeduction) valStr = `(${valStr})`;

                pdfDoc.text(valStr, 180, currentY + 6.5, null, null, "right");

                currentY += h;
            });

            // Detailed Expense Breakdown
            if (expenses.length > 0) {
                currentY += 10;
                pdfDoc.setFontSize(12);
                pdfDoc.setFont("helvetica", "bold");
                pdfDoc.setTextColor(30, 58, 138);
                pdfDoc.text("Expense & Deposit Details:", 15, currentY);
                currentY += 5;

                // Headers
                pdfDoc.setFontSize(9);
                pdfDoc.setFillColor(240, 240, 240);
                pdfDoc.rect(15, currentY, 180, 8, 'F');
                pdfDoc.text("Type", 20, currentY + 5.5);
                pdfDoc.text("Category", 45, currentY + 5.5);
                pdfDoc.text("Paid To/By", 90, currentY + 5.5);
                pdfDoc.text("Amount", 180, currentY + 5.5, null, null, "right");
                currentY += 8;

                pdfDoc.setFont("helvetica", "normal");
                expenses.forEach(exp => {
                    pdfDoc.text(exp.type === 'EXPENSE' ? 'EXP' : 'DEP', 20, currentY + 5.5);
                    pdfDoc.text(exp.category, 45, currentY + 5.5);
                    pdfDoc.text(exp.paidTo.substring(0, 25), 90, currentY + 5.5);
                    pdfDoc.text(formatLKR(exp.amount).replace('LKR ', ''), 180, currentY + 5.5, null, null, "right");
                    pdfDoc.rect(15, currentY, 180, 8, 'S');
                    currentY += 8;
                });
            }

            // Variance Section
            currentY += 10;
            pdfDoc.setFontSize(14);
            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.text("Variance Analysis:", 15, currentY);

            currentY += 8;
            pdfDoc.roundedRect(15, currentY, 180, 25, 3, 3, 'S');

            let statusText = "MATCHED";
            let statusColor = [22, 163, 74]; // Green
            if (variance < 0) {
                statusText = "SHORTAGE";
                statusColor = [220, 38, 38]; // Red
            } else if (variance > 0) {
                statusText = "OVERAGE";
                statusColor = [202, 138, 4]; // Yellow
            }

            pdfDoc.setFillColor(...statusColor);
            pdfDoc.roundedRect(20, currentY + 5, 40, 15, 2, 2, 'F');
            pdfDoc.setTextColor(255, 255, 255);
            pdfDoc.setFontSize(10);
            pdfDoc.text(statusText, 40, currentY + 13.5, null, null, "center");

            pdfDoc.setTextColor(0, 0, 0);
            pdfDoc.setFontSize(16);
            pdfDoc.text(`LKR ${formatLKR(variance).replace('LKR ', '')}`, 180, currentY + 12, null, null, "right");

            // Notes
            currentY += 35;
            pdfDoc.setFontSize(12);
            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.text("Staff Notes / Explanation:", 15, currentY);

            pdfDoc.setFont("helvetica", "normal");
            pdfDoc.setFontSize(10);
            const notesText = notes || "No notes provided.";
            const splitNotes = pdfDoc.splitTextToSize(notesText, 180);
            pdfDoc.text(splitNotes, 15, currentY + 8);

            // Footer
            pdfDoc.setFontSize(8);
            pdfDoc.setTextColor(150, 150, 150);
            pdfDoc.text("StopWash Vehicle Management System - Internal Document", 105, 285, null, null, "center");

            pdfDoc.save(`Reconciliation_${dateStr.replace(/\//g, "-")}.pdf`);
        }

        async function loadSessionHistory() {
            const list = document.getElementById('history-list');
            list.innerHTML = '<tr><td colspan="8" class="text-center py-4">Loading...</td></tr>';

            try {
                const sessionsRef = collection(db, `artifacts/${appId}/public/data/sessions`);
                const q = query(sessionsRef, orderBy('startTime', 'desc'), limit(50));

                const snapshot = await getDocs(q);
                if (snapshot.empty) {
                    list.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-gray-500">No session history found.</td></tr>';
                    return;
                }

                let html = '';
                snapshot.forEach(doc => {
                    const data = doc.data();
                    const dateStr = formatShortDate(data.startTime);
                    const timeStr = formatShortTime(data.startTime);

                    // Handle unclosed sessions
                    const isClosed = data.status === 'CLOSED';
                    const closingBal = isClosed ? formatLKR(data.closingBalance) : '-';
                    const variance = isClosed ? (data.variance || 0) : 0;
                    const varianceDisplay = isClosed ? formatLKR(variance) : '-';

                    let varColor = 'text-gray-500';
                    if (isClosed) {
                        if (variance < -10) varColor = 'text-red-600 font-bold';
                        else if (variance > 10) varColor = 'text-yellow-600 font-bold';
                        else varColor = 'text-green-600 font-bold';
                    }

                    html += `
                            <tr class="hover:bg-gray-50 transition">
                                <td class="px-3 py-3 whitespace-nowrap text-gray-900">
                                    <div class="font-medium">${dateStr}</div>
                                    <div class="text-xs text-gray-500">${timeStr}</div>
                                </td>
                                <td class="px-3 py-3 whitespace-nowrap text-gray-700">${data.staffName || 'N/A'}</td>
                                <td class="px-3 py-3 whitespace-nowrap text-right text-gray-600">${formatLKR(data.openingBalance)}</td>
                                <td class="px-3 py-3 whitespace-nowrap text-right text-blue-600">${isClosed ? formatLKR(data.cashSales) : '-'}</td>
                                <td class="px-3 py-3 whitespace-nowrap text-right text-gray-900 font-medium">${closingBal}</td>
                                <td class="px-3 py-3 whitespace-nowrap text-right ${varColor}">${varianceDisplay}</td>
                                <td class="px-3 py-3 text-xs text-gray-500 truncate max-w-xs" title="${data.closingNotes || ''}">${data.closingNotes || '-'}</td>
                                <td class="px-3 py-3 text-center">
                                    <div class="flex items-center justify-center gap-2">
                                        ${isClosed ? `<button onclick="editSession('${doc.id}')" class="text-blue-600 hover:text-blue-900 font-bold text-xs uppercase border border-blue-200 px-2 py-1 rounded bg-blue-50">Edit</button>` : '<span class="text-green-600 text-xs font-bold bg-green-100 px-2 py-1 rounded">OPEN</span>'}
                                        <button onclick="deleteSession('${doc.id}')" class="text-red-600 hover:text-red-900 text-xs px-2 py-1 rounded hover:bg-red-50" title="Delete Session">🗑️</button>
                                    </div>
                                </td>
                            </tr>
                        `;
                });
                list.innerHTML = html;
            } catch (e) {
                console.error("Error loading history:", e);
                list.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-red-500">Error loading history: ${e.message}</td></tr>`;
            }
        }

        // 4. Firestore Listener (Only called after successful passcode login)
        function startOrderListener() {
            const ordersCollectionRef = collection(db, `artifacts/${appId}/public/data/orders`);
            const q = query(ordersCollectionRef);

            onSnapshot(q, (snapshot) => {
                const orders = [];
                const historicalPlates = new Set();
                const historicalPhones = new Set();
                const historicalNames = new Set();
                const historicalData = {}; // normPlate -> {name, phone, displayPlate}
                const historicalPhoneMap = {}; // phone -> {name, plate}
                const historicalNameMap = {}; // name -> {phone, plate}

                snapshot.forEach(doc => {
                    const data = doc.data();
                    orders.push({ id: doc.id, ...data });

                    const name = data.customerName !== 'N/A' ? data.customerName : '';
                    const phone = data.customerPhone !== 'N/A' ? data.customerPhone : '';
                    const plate = data.numberPlate ? data.numberPlate.toUpperCase() : '';

                    // Harvest history for autofill
                    if (plate) {
                        const normPlate = plate.replace(/\s+/g, '');
                        if (!historicalData[normPlate]) {
                            historicalPlates.add(plate); // Keep only one format in suggestions
                            historicalData[normPlate] = {
                                name: name,
                                phone: phone,
                                displayPlate: plate
                            };
                        }
                    }
                    if (phone) {
                        historicalPhones.add(phone);
                        if (!historicalPhoneMap[phone]) {
                            historicalPhoneMap[phone] = {
                                name: name,
                                plate: plate
                            };
                        }
                    }
                    if (name) {
                        historicalNames.add(name);
                        if (!historicalNameMap[name]) {
                            historicalNameMap[name] = {
                                phone: phone,
                                plate: plate
                            };
                        }
                    }
                });

                // Update datalists with cloud data + local data
                updateDatalistsFromCloud(historicalPlates, historicalPhones, historicalNames, historicalData, historicalPhoneMap, historicalNameMap);

                orders.sort((a, b) => {
                    if (a.status === 'QUEUED' && b.status !== 'QUEUED') return -1;
                    if (a.status !== 'QUEUED' && b.status === 'QUEUED') return 1;
                    return new Date(b.orderDate) - new Date(a.orderDate);
                });

                currentOrders = orders;
                renderOrders();
            }, (error) => {
                console.error("Error fetching orders:", error);
                loadingMessage.textContent = 'Error loading data.';
            });
        }

        function startStockListener() {
            const stockDocRef = doc(db, `artifacts/${appId}/public/data/settings/stockLevels`);
            onSnapshot(stockDocRef, (doc) => {
                if (doc.exists()) {
                    const data = doc.data();
                    const lowItems = [];
                    if (data.shampoo === 'LOW') lowItems.push('Shampoo');
                    if (data.tyreShine === 'LOW') lowItems.push('Tyre Shine');
                    if (data.glassCleaner === 'LOW') lowItems.push('Glass Cleaner');
                    if (data.airFreshener === 'LOW') lowItems.push('Air Freshener');
                    if (data.wiperFluid === 'LOW') lowItems.push('Wiper Fluid');

                    const warningContainer = document.getElementById('stock-warning-container');
                    const warningText = document.getElementById('stock-warning-text');

                    if (warningContainer && warningText) {
                        if (lowItems.length > 0) {
                            warningContainer.classList.remove('hidden');
                            warningText.textContent = `Running Low: ${lowItems.join(', ')}`;
                        } else {
                            warningContainer.classList.add('hidden');
                        }
                    }
                }
            });
        }

        // 5. Render the list of orders with Filtering and Pagination
        function renderOrders() {
            ordersList.innerHTML = '';
            loadingMessage.classList.add('hidden');

            const todayFormattedStr = getTodayFormattedDate();

            // 1. Calculate Dashboard Stats (Still based on all orders)
            const todayCompletedAll = currentOrders.filter(order => {
                if (order.status !== 'COMPLETED') return false;
                if (!order.completedAt) return false;
                return getFormattedDate(order.completedAt) === todayFormattedStr;
            });

            const completedCount = todayCompletedAll.length;
            const progressPercentage = Math.min((completedCount / DAILY_TARGET) * 100, 100);
            dailyTargetText.textContent = `${completedCount} / ${DAILY_TARGET} Vehicles`;
            dailyTargetProgressBar.style.width = `${progressPercentage}%`;

            // Trigger Retention Calculation (Updates the widgets if they are visible)
            if (window.calculateRetention && currentUserRole === 'HR') {
                window.calculateRetention();
            }

            // UI feedback for progress
            const colorClasses = {
                bar: ['bg-green-500', 'bg-orange-500', 'bg-red-500'],
                text: ['text-green-600', 'text-orange-600', 'text-red-600']
            };
            dailyTargetProgressBar.classList.remove(...colorClasses.bar);
            dailyTargetText.classList.remove(...colorClasses.text);

            if (completedCount < 5) {
                dailyTargetProgressBar.classList.add('bg-red-500');
                dailyTargetText.classList.add('text-red-600');
            } else if (completedCount < 10) {
                dailyTargetProgressBar.classList.add('bg-orange-500');
                dailyTargetText.classList.add('text-orange-600');
            } else {
                dailyTargetProgressBar.classList.add('bg-green-500');
                dailyTargetText.classList.add('text-green-600');
            }

            // 2. Apply Search Filter
            let filteredOrders = currentOrders;
            if (searchTerm) {
                const s = searchTerm.toLowerCase();
                filteredOrders = currentOrders.filter(o =>
                    (o.numberPlate && o.numberPlate.toLowerCase().includes(s)) ||
                    (o.customerName && o.customerName.toLowerCase().includes(s)) ||
                    (o.customerPhone && o.customerPhone.toLowerCase().includes(s))
                );
            }

            // 3. Apply Pagination
            const totalItems = filteredOrders.length;
            const totalPages = Math.ceil(totalItems / itemsPerPage);
            if (currentPage > totalPages) currentPage = Math.max(1, totalPages);

            const startIdx = (currentPage - 1) * itemsPerPage;
            const endIdx = startIdx + itemsPerPage;
            const pagedOrders = filteredOrders.slice(startIdx, endIdx);

            // Update Pagination Info UI
            document.getElementById('pagination-info').textContent =
                totalItems > 0
                    ? `Showing ${startIdx + 1} to ${Math.min(endIdx, totalItems)} of ${totalItems} entries`
                    : `Showing 0 to 0 of 0 entries`;

            document.getElementById('prev-page').disabled = (currentPage === 1);
            document.getElementById('next-page').disabled = (currentPage === totalPages || totalPages === 0);

            renderPageNumbers(totalPages);

            if (pagedOrders.length === 0) {
                ordersList.innerHTML = `<tr><td colspan="6" class="px-6 py-4 text-center text-gray-500">No matching orders found.</td></tr>`;
                return;
            }

            pagedOrders.forEach(order => {
                const row = document.createElement('tr');
                row.className = 'order-row hover:bg-blue-50 transition duration-100';

                const isQueued = order.status === 'QUEUED';
                const displayPriceValue = isQueued
                    ? order.calculatedPrice
                    : (order.finalPaidPrice !== undefined ? order.finalPaidPrice : order.calculatedPrice);

                const priceDifference = (order.calculatedPrice || 0) - (order.finalPaidPrice || order.calculatedPrice || 0);

                const orderSourceDate = isQueued ? order.orderDate : (order.completedAt || order.orderDate);
                const shortDate = formatShortDate(orderSourceDate);
                const shortTime = formatShortTime(order.orderDate);

                const sizeDisplay = order.vehicleSize ? `<span class="font-bold text-blue-700">${order.vehicleSize} Wash</span>` : '';
                const addonsDisplay = (order.selectedAddOns || []).join(', ');
                const productsDisplay = (order.selectedProducts || []).map(p => {
                    if (typeof p === 'string') return p;
                    return `${p.name} <span class="text-xs font-bold text-gray-500">x${p.qty}</span>`;
                }).join(', ');

                const editIcon = `
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M17.414 2.586a2 2 0 00-2.828 0L7 10.172V13h2.828l7.586-7.586a2 2 0 000-2.828z" />
                        <path fill-rule="evenodd" d="M2 6a2 2 0 012-2h4a1 1 0 010 2H4v10h10v-4a1 1 0 112 0v4a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" clip-rule="evenodd" />
                    </svg>`;
                const deleteIcon = `
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm4 0a1 1 0 012 0v6a1 1 0 11-2 0V8z" clip-rule="evenodd" />
                    </svg>`;

                const servicesString = [sizeDisplay, addonsDisplay, productsDisplay].filter(Boolean).join(' + ');

                let priceDisplay = formatLKR(displayPriceValue);
                if (!isQueued && Math.abs(priceDifference) > 0.01) {
                    priceDisplay += `<span class="text-xs text-red-500 block">(${formatLKR(priceDifference)} Discount)</span>`;
                }

                const phoneDisplay = order.customerPhone && order.customerPhone !== 'N/A'
                    ? `<span class="text-xs font-mono text-gray-500 block">Tel: ${order.customerPhone}</span>`
                    : '';

                let statusDisplay, paymentInfo, mainActionButton;

                if (isQueued) {
                    statusDisplay = `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">QUEUED</span>`;
                    paymentInfo = `<span class="text-xs text-gray-500 block">Awaiting Payment</span>`;
                    mainActionButton = `
                        <button class="w-full py-1.5 bg-green-500 text-white text-xs font-semibold rounded-lg hover:bg-green-600 transition duration-150 mt-2" onclick="showPaymentModal('${order.id}', ${order.calculatedPrice})">
                            Mark Complete & Pay
                        </button>
                    `;
                } else {
                    statusDisplay = `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">COMPLETED</span>`;
                    paymentInfo = `<span class="text-xs font-semibold text-gray-700 mt-1 block">Paid by: ${order.paymentMethod || 'N/A'}</span>`;
                    mainActionButton = `
                        <button class="w-full py-1.5 bg-blue-500 text-white text-xs font-semibold rounded-lg hover:bg-blue-600 transition duration-150 mt-2" onclick="generateInvoicePDF('${order.id}')">
                            View Invoice
                        </button>
                        <span class="text-xs text-gray-500 block mt-1">Invoice: #${order.invoiceNumber || 'N/A'}</span>
                    `;
                }

                row.innerHTML = `
                    <td class="px-3 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">${shortDate}</td>
                    <td class="px-3 py-4 whitespace-nowrap text-sm text-blue-600 font-mono">${shortTime}</td>
                    <td class="px-3 py-4 text-sm font-medium text-gray-900">
                        <span class="font-bold block">${order.numberPlate || 'N/A'}</span>
                        <span class="text-xs font-medium text-gray-600">${order.customerName || 'Unknown'}</span>
                        ${phoneDisplay}
                    </td>
                    <td class="px-3 py-4 text-sm text-gray-600">${servicesString}</td>
                    <td class="px-3 py-4 whitespace-nowrap text-sm font-bold text-green-700">${priceDisplay}</td>
                    <td class="px-3 py-4 whitespace-nowrap text-xs text-center">
                        <div class="flex items-center justify-center space-x-2">
                            ${statusDisplay}
                            <button onclick="showEditModal('${order.id}')" class="p-2 text-gray-400 hover:text-blue-600 rounded-full focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500" title="Edit Order">${editIcon}</button>
                            <button onclick="deleteOrder('${order.id}')" class="p-2 text-gray-400 hover:text-red-600 rounded-full focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500" title="Delete Order">${deleteIcon}</button>
                        </div>
                        ${paymentInfo}${mainActionButton}
                    </td>
                `;
                ordersList.appendChild(row);
            });
        }

        // --- Helper Functions for Search & Pagination ---
        window.changePage = function (delta) {
            currentPage += delta;
            renderOrders();
        }

        window.goToPage = function (pageNum) {
            currentPage = pageNum;
            renderOrders();
        }

        function renderPageNumbers(totalPages) {
            const container = document.getElementById('page-numbers');
            container.innerHTML = '';

            if (totalPages <= 1) return;

            // Simplified pagination: showing current, first, last, and neighbors
            for (let i = 1; i <= totalPages; i++) {
                if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
                    const btn = document.createElement('button');
                    btn.textContent = i;
                    btn.onclick = () => goToPage(i);
                    btn.className = `px-3 py-1 text-sm rounded ${i === currentPage ? 'bg-blue-600 text-white font-bold' : 'hover:bg-gray-100 text-gray-600'}`;
                    container.appendChild(btn);
                } else if (i === currentPage - 2 || i === currentPage + 2) {
                    const dots = document.createElement('span');
                    dots.textContent = '...';
                    dots.className = 'px-2 text-gray-400';
                    container.appendChild(dots);
                }
            }
        }

        // Update saveOrderChanges to perform the Firestore update
        window.saveOrderChanges = async function () {
            const orderId = document.getElementById('edit-order-id').value;
            if (!orderId || !orderToEditData) {
                console.error("No Order ID or data found to save changes.");
                return;
            }

            // --- 1. Recalculate Base Price ---
            let newCalculatedTotal = 0;
            const selectedSizeRadio = document.querySelector('input[name="edit-vehicle-size"]:checked');
            const newVehicleSize = selectedSizeRadio ? selectedSizeRadio.value : null;
            if (newVehicleSize) {
                newCalculatedTotal += PRICES.sizes[newVehicleSize] || 0;
            }

            const newSelectedAddOns = [];
            if (document.getElementById('edit-addon-wax').checked) {
                newCalculatedTotal += PRICES.addons.WAX;
                newSelectedAddOns.push('Wax Service');
            }
            if (document.getElementById('edit-addon-vacuum').checked) {
                newCalculatedTotal += PRICES.addons.VACUUM;
                newSelectedAddOns.push('Vacuum (Add-on)');
            }

            const newSelectedProducts = [];
            if (document.getElementById('edit-product-air-freshener').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-air-freshener').value) || 1;
                newCalculatedTotal += PRICES.products.AIR_FRESHENER * qty;
                newSelectedProducts.push({ name: 'Air Freshener', qty });
            }
            if (document.getElementById('edit-product-wiper-fluid').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-wiper-fluid').value) || 1;
                newCalculatedTotal += PRICES.products.WIPER_FLUID * qty;
                newSelectedProducts.push({ name: 'Wiper Fluid', qty });
            }
            if (document.getElementById('edit-product-vacuum').checked) {
                const qty = parseInt(document.getElementById('edit-qty-product-vacuum').value) || 1;
                newCalculatedTotal += PRICES.products.VACUUM * qty;
                newSelectedProducts.push({ name: 'Int. Vacuum (Product)', qty });
            }

            // --- 2. Prepare Update Payload ---
            const updatePayload = {
                customerName: document.getElementById('edit-customer-name').value.trim() || 'N/A',
                customerPhone: document.getElementById('edit-customer-phone').value.trim() || 'N/A',
                numberPlate: document.getElementById('edit-number-plate').value.trim().toUpperCase(),
                vehicleSize: newVehicleSize,
                selectedAddOns: newSelectedAddOns,
                selectedProducts: newSelectedProducts,
                calculatedPrice: newCalculatedTotal
            };

            // --- 3. Handle Completed Order Fields ---
            if (orderToEditData.status === 'COMPLETED') {
                const finalPaidPriceValue = parseFloat(document.getElementById('edit-final-paid-price').value);
                const selectedPaymentMethod = document.querySelector('input[name="edit-payment-method"]:checked');

                if (!isNaN(finalPaidPriceValue) && finalPaidPriceValue >= 0) {
                    updatePayload.finalPaidPrice = finalPaidPriceValue;
                    updatePayload.discountAmount = newCalculatedTotal - finalPaidPriceValue;
                }
                if (selectedPaymentMethod) {
                    updatePayload.paymentMethod = selectedPaymentMethod.value;
                }
            }

            // --- 4. Perform Firestore Update ---
            try {
                const orderDocRef = doc(db, `artifacts/${appId}/public/data/orders`, orderId);
                await updateDoc(orderDocRef, updatePayload);
                console.log(`Successfully updated order ${orderId}`);
                toggleEditModal(false);
            } catch (error) {
                console.error("Error updating order:", error);
                // Optionally, show an error message to the user here
            }
        }


        // --- Auto-Remember Logic ---
        const RECENT_DATA_KEY = 'stopwash_recent_customers';

        function getRecentData() {
            try {
                return JSON.parse(localStorage.getItem(RECENT_DATA_KEY)) || {};
            } catch (e) {
                return {};
            }
        }

        window.saveToRecentData = function (plate, name, phone) {
            if (!plate) return;
            const data = getRecentData();
            data[plate.toUpperCase()] = {
                name: name || '',
                phone: phone || ''
            };
            localStorage.setItem(RECENT_DATA_KEY, JSON.stringify(data));
            console.log("Data saved for:", plate);
            populateDatalists();
        }

        window.populateDatalists = function () {
            const localData = getRecentData();
            const plateList = document.getElementById('recent-plates');
            const phoneList = document.getElementById('recent-phones');
            const nameList = document.getElementById('recent-names');

            if (!plateList || !phoneList || !nameList) return;

            const uniquePlatesMap = new Map(); // normalized -> display
            const allPhones = new Set();
            const allNames = new Set();

            // Process Local Data
            for (const plate in localData) {
                const norm = plate.replace(/\s+/g, '').toUpperCase();
                if (!uniquePlatesMap.has(norm)) uniquePlatesMap.set(norm, plate);
                if (localData[plate].phone) allPhones.add(localData[plate].phone);
                if (localData[plate].name) allNames.add(localData[plate].name);
            }

            // Merge with global window-level cloud harvest if available
            if (window._cloudHistory) {
                for (const norm in window._cloudHistory) {
                    if (!uniquePlatesMap.has(norm)) {
                        uniquePlatesMap.set(norm, window._cloudHistory[norm].displayPlate);
                    }
                }
            }
            if (window._cloudPhones) window._cloudPhones.forEach(p => allPhones.add(p));
            if (window._cloudNames) window._cloudNames.forEach(n => allNames.add(n));

            plateList.innerHTML = '';
            phoneList.innerHTML = '';
            nameList.innerHTML = '';

            console.log("Populating datalists with deduplicated items:", uniquePlatesMap.size, "plates,", allPhones.size, "phones, and", allNames.size, "names.");

            uniquePlatesMap.forEach((displayPlate) => {
                const opt = document.createElement('option');
                opt.value = displayPlate;
                plateList.appendChild(opt);
            });

            allPhones.forEach(phone => {
                const opt = document.createElement('option');
                opt.value = phone;
                phoneList.appendChild(opt);
            });

            allNames.forEach(name => {
                const opt = document.createElement('option');
                opt.value = name;
                nameList.appendChild(opt);
            });
        }

        // Helper to update datalists whenever Firestore data arrives
        function updateDatalistsFromCloud(platesSet, phonesSet, namesSet, historyMap, phoneMap, nameMap) {
            window._cloudPlates = platesSet;
            window._cloudPhones = phonesSet;
            window._cloudNames = namesSet;
            window._cloudHistory = historyMap; // normPlate -> {name, phone, displayPlate}
            window._cloudPhoneHistory = phoneMap; // phone -> {name, plate}
            window._cloudNameHistory = nameMap; // name -> {phone, plate}
            populateDatalists();
        }

        function lookUpName(name) {
            if (window._cloudNameHistory && window._cloudNameHistory[name]) {
                return window._cloudNameHistory[name];
            }
            // Fallback to local data search by name
            const localData = getRecentData();
            for (const plate in localData) {
                if (localData[plate].name === name) {
                    return {
                        phone: localData[plate].phone,
                        plate: plate
                    };
                }
            }
            return null;
        }

        function lookUpPhone(phone) {
            if (window._cloudPhoneHistory && window._cloudPhoneHistory[phone]) {
                return window._cloudPhoneHistory[phone];
            }
            // Fallback to local data search by phone
            const localData = getRecentData();
            for (const plate in localData) {
                if (localData[plate].phone === phone) {
                    return {
                        name: localData[plate].name,
                        plate: plate
                    };
                }
            }
            return null;
        }

        function lookUpPlate(plate) {
            const plateNorm = plate.replace(/\s+/g, '').toUpperCase();
            // Check cloud history first (it's more authoritative)
            if (window._cloudHistory && window._cloudHistory[plateNorm]) {
                const data = window._cloudHistory[plateNorm];
                return {
                    name: data.name,
                    phone: data.phone,
                    // If the user typed it differently, maybe we should fill the 'official' plate?
                    // But usually we just fill name/phone.
                    plate: data.displayPlate
                };
            }
            // Fallback to local data (normalize keys for comparison)
            const localData = getRecentData();
            for (const key in localData) {
                if (key.replace(/\s+/g, '').toUpperCase() === plateNorm) {
                    return {
                        ...localData[key],
                        plate: key
                    };
                }
            }
            return null;
        }

        // --- Autofill State Management Helpers ---

        /**
         * Safely sets a field's value and marks it as autofilled.
         * Only overwrites if the field is empty or was already autofilled by the SAME trigger.
         */
        function setAutofillValue(targetId, value, triggerId) {
            const target = document.getElementById(targetId);
            if (!target || !value) return;

            // Only fill if empty OR if we currently "own" this field's data
            if (!target.value || target.dataset.autofilledBy === triggerId) {
                target.value = value;
                target.dataset.autofilledBy = triggerId;
            }
        }

        /**
         * Clears all fields that were previously autofilled by the specified trigger.
         */
        function clearAutofilledBy(triggerId) {
            ['number-plate', 'customer-phone', 'customer-name'].forEach(id => {
                const el = document.getElementById(id);
                if (el && el.dataset.autofilledBy === triggerId) {
                    el.value = '';
                    delete el.dataset.autofilledBy;
                }
            });
        }

        // 6. Function to add an order (MODIFIED to save recent data)
        window.addOrder = async function () {
            const customerName = document.getElementById('customer-name').value.trim();
            const customerPhone = document.getElementById('customer-phone').value.trim();
            const numberPlate = document.getElementById('number-plate').value.trim().toUpperCase();
            const calculatedPrice = document.getElementById('calculated-price').value;

            const selectedSizeElement = document.querySelector('input[name="vehicle-size"]:checked');
            const vehicleSize = selectedSizeElement ? selectedSizeElement.value : null;

            const selectedAddOns = [];
            if (document.getElementById('modal-addon-wax').checked) selectedAddOns.push('Wax Service');
            if (document.getElementById('modal-addon-vacuum').checked) selectedAddOns.push('Vacuum (Add-on)');

            const selectedProducts = [];
            if (document.getElementById('product-air-freshener').checked) {
                const qty = parseInt(document.getElementById('qty-product-air-freshener').value) || 1;
                selectedProducts.push({ name: 'Air Freshener', qty });
            }
            if (document.getElementById('product-wiper-fluid').checked) {
                const qty = parseInt(document.getElementById('qty-product-wiper-fluid').value) || 1;
                selectedProducts.push({ name: 'Wiper Fluid', qty });
            }
            if (document.getElementById('product-vacuum').checked) {
                const qty = parseInt(document.getElementById('qty-product-vacuum').value) || 1;
                selectedProducts.push({ name: 'Int. Vacuum (Product)', qty });
            }

            if (!numberPlate || (!vehicleSize && selectedProducts.length === 0)) {
                console.error('Validation Error: Number Plate is mandatory, and at least one service or product must be selected.');
                return;
            }

            try {
                // Save to auto-remember cache
                saveToRecentData(numberPlate, customerName, customerPhone);

                const ordersCollectionRef = collection(db, `artifacts/${appId}/public/data/orders`);

                const now = new Date();
                const orderDate = now.toISOString();

                await addDoc(ordersCollectionRef, {
                    customerName: customerName || 'N/A',
                    customerPhone: customerPhone || 'N/A',
                    numberPlate,
                    vehicleSize,
                    selectedAddOns,
                    selectedProducts,
                    calculatedPrice: parseFloat(calculatedPrice),
                    orderDate,
                    status: 'QUEUED',
                    paymentMethod: 'N/A',
                    createdBy: userId,
                    createdAt: new Date().toISOString()
                });

                clearOrderForm();
            } catch (error) {
                console.error("Error adding document: ", error);
            }
        }

        // 7. Function to delete an order (No changes)
        window.deleteOrder = async function (orderId) {
            const orderToDelete = currentOrders.find(o => o.id === orderId);
            const plateNumber = orderToDelete ? orderToDelete.numberPlate : 'this order';
            if (!confirm(`Are you sure you want to permanently delete the order for vehicle ${plateNumber}? This action cannot be undone.`)) {
                return; // User cancelled the action
            }

            try {
                const orderDocRef = doc(db, `artifacts/${appId}/public/data/orders`, orderId);
                await deleteDoc(orderDocRef);
            } catch (error) {
                console.error("Error removing document: ", error);
            }
        }

        // 8. Function to filter completed orders and export as CSV (No changes)
        window.exportCompletedOrdersToCSV = function () {
            const completedOrders = currentOrders.filter(order => order.status === 'COMPLETED');

            if (completedOrders.length === 0) {
                console.warn("No completed orders to export yet.");
                return;
            }

            const headers = ["DATE (DD-MM)", "TIME IN (HH:MM)", "NUMBER PLATE", "CUSTOMER NAME", "CUSTOMER PHONE", "SERVICES", "CALCULATED PRICE (LKR)", "FINAL PAID PRICE (LKR)", "DISCOUNT (LKR)", "PAYMENT METHOD", "INVOICE NUMBER"];

            const csvRows = completedOrders.map(order => {
                const recordDate = order.completedAt || order.orderDate;
                const date = formatShortDate(recordDate);
                const timeIn = formatShortTime(order.orderDate);

                const customerInfo = `"${order.customerName || 'N/A'}"`;
                const customerPhone = `"${order.customerPhone || 'N/A'}"`; // This was duplicated, but it's fine.
                const numberPlate = `"${order.numberPlate || 'N/A'}"`;

                const washService = order.vehicleSize ? [`${order.vehicleSize} Wash`] : [];
                const productList = (order.selectedProducts || []).map(p => typeof p === 'string' ? p : `${p.name} (x${p.qty})`);
                const serviceList = [...washService, ...(order.selectedAddOns || []), ...productList].filter(Boolean).join(' + ');
                const services = `"${serviceList}"`;

                const calculatedPrice = (order.calculatedPrice || 0).toFixed(2);
                const finalPaidPrice = (order.finalPaidPrice !== undefined ? order.finalPaidPrice : order.calculatedPrice || 0).toFixed(2);
                const discountAmount = (order.discountAmount || 0).toFixed(2);
                const paymentMethod = order.paymentMethod || 'N/A';
                const invoiceNumber = order.invoiceNumber || 'N/A';

                return [date, timeIn, numberPlate, customerInfo, customerPhone, services, calculatedPrice, finalPaidPrice, discountAmount, paymentMethod, invoiceNumber].join(',');
            });

            const csvContent = [
                headers.join(','),
                ...csvRows
            ].join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            const fileName = `Master_Service_Completed_Orders_${new Date().toISOString().slice(0, 10)}.csv`;
            link.setAttribute('download', fileName);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        };

        // 9. Function to filter today's completed orders and export as PDF (Refactored to Text-Based)
        window.exportOrdersToPDF = function () {
            const todayFilterStr = getTodayFormattedDate();
            const todayDisplayStr = new Date().toLocaleDateString('en-US');

            const todayCompletedOrders = currentOrders.filter(order => {
                if (order.status !== 'COMPLETED') return false;
                if (!order.completedAt) return false;
                const completedDate = getFormattedDate(order.completedAt);
                return completedDate === todayFilterStr;
            });

            if (todayCompletedOrders.length === 0) {
                alert("No completed orders today to generate a report.");
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF('p', 'mm', 'a4');
            const pageWidth = doc.internal.pageSize.getWidth();

            // Header
            doc.setFillColor(29, 78, 216); // Blue-700
            doc.rect(0, 0, pageWidth, 40, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(22);
            doc.setFont("helvetica", "bold");
            doc.text(COMPANY.name, 15, 20);
            doc.setFontSize(14);
            doc.text("Daily Service Revenue Report", 15, 32);
            doc.setFontSize(10);
            doc.text(`Date: ${todayDisplayStr}`, pageWidth - 15, 32, { align: 'right' });

            // Table Header
            let currentY = 50;
            doc.setFillColor(239, 246, 255); // Blue-50
            doc.rect(10, currentY, pageWidth - 20, 10, 'F');
            doc.setTextColor(29, 78, 216);
            doc.setFontSize(9);
            doc.text("TIME", 15, currentY + 7);
            doc.text("PLATE & CUSTOMER", 35, currentY + 7);
            doc.text("SERVICE & ADD-ONS", 95, currentY + 7);
            doc.text("PAYMENT", 155, currentY + 7);
            doc.text("AMOUNT (LKR)", pageWidth - 15, currentY + 7, { align: 'right' });

            currentY += 10;
            doc.setTextColor(31, 41, 55); // Gray-800
            doc.setFont("helvetica", "normal");

            let cashRevenue = 0;
            let cardRevenue = 0;

            todayCompletedOrders.forEach((order, index) => {
                const timeIn = formatShortTime(order.orderDate);
                const plateText = order.numberPlate || 'N/A';
                const customerText = order.customerName && order.customerName !== 'N/A' ? order.customerName : '';

                const washService = order.vehicleSize ? [`${order.vehicleSize} Wash`] : [];
                const productList = (order.selectedProducts || []).map(p => typeof p === 'string' ? p : `${p.name} (x${p.qty})`);
                const servicesString = [...washService, ...(order.selectedAddOns || []), ...productList].filter(Boolean).join(' + ');

                const paidPrice = order.finalPaidPrice !== undefined ? order.finalPaidPrice : order.calculatedPrice || 0;
                const displayPrice = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 }).format(paidPrice);

                doc.setFontSize(8);
                const splitServices = doc.splitTextToSize(servicesString, 55);

                // Calculate dynamic row height
                const lineCount = splitServices.length;
                const rowHeight = Math.max(12, (lineCount * 4) + 6);

                // Add new page if needed (before drawing the row)
                if (currentY + rowHeight > 275) {
                    doc.addPage();
                    currentY = 20;
                }

                // Alternating background
                if (index % 2 === 0) {
                    doc.setFillColor(249, 250, 251); // Gray-50
                    doc.rect(10, currentY, pageWidth - 20, rowHeight, 'F');
                }

                doc.setFontSize(8);
                doc.setFont("helvetica", "normal");
                doc.text(timeIn, 15, currentY + 7);

                doc.setFont("helvetica", "bold");
                doc.text(plateText, 35, currentY + 5);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(7);
                doc.text(customerText, 35, currentY + 9);

                doc.setFontSize(8);
                doc.text(splitServices, 95, currentY + 5);

                doc.text(order.paymentMethod || 'N/A', 155, currentY + 7);
                doc.setFont("helvetica", "bold");
                doc.text(displayPrice, pageWidth - 15, currentY + 7, { align: 'right' });

                if (order.paymentMethod === 'CASH') cashRevenue += paidPrice;
                else if (order.paymentMethod === 'CARD') cardRevenue += paidPrice;

                currentY += rowHeight;
            });

            // Summary (Robust spacing to prevent overlap)
            currentY += 15;
            if (currentY > 260) {
                doc.addPage();
                currentY = 20;
            }

            doc.setDrawColor(229, 231, 235);
            doc.line(10, currentY, pageWidth - 10, currentY);
            currentY += 10;

            const labelX = pageWidth - 130; // Moved even further left to prevent overlap
            const valueX = pageWidth - 15;

            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text(`Completed Orders Today:`, labelX, currentY);
            doc.setFont("helvetica", "bold");
            doc.text(`${todayCompletedOrders.length}`, valueX, currentY, { align: 'right' });

            currentY += 8;
            doc.setFont("helvetica", "normal");
            doc.text(`Card Revenue:`, labelX, currentY);
            doc.text(`${formatLKR(cardRevenue)}`, valueX, currentY, { align: 'right' });

            currentY += 8;
            doc.setFont("helvetica", "normal");
            doc.text(`Cash Revenue:`, labelX, currentY);
            doc.text(`${formatLKR(cashRevenue)}`, valueX, currentY, { align: 'right' });

            currentY += 15;
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold"); // Make label bold for emphasis
            doc.setTextColor(29, 78, 216);
            doc.text(`GRAND TOTAL REVENUE:`, labelX, currentY);
            doc.text(`${formatLKR(cashRevenue + cardRevenue)}`, valueX, currentY, { align: 'right' });

            const fileName = `Daily_Revenue_Report_${todayFilterStr}.pdf`;
            doc.save(fileName);
        };


        // 10. Function to generate a detailed invoice PDF for a specific completed order (No changes)
        window.generateInvoicePDF = function (orderId) {
            const order = currentOrders.find(o => o.id === orderId);

            if (!order || order.status !== 'COMPLETED') {
                console.error("Order not found or is not completed. Cannot generate invoice.");
                return;
            }

            if (!order.invoiceNumber) {
                console.warn("Invoice number is missing. Please re-mark order as complete to generate a number.");
                const fallbackDate = formatShortDate(order.completedAt).replace(/-/g, '');
                const fallbackSequence = order.id.slice(-3).toUpperCase();
                order.invoiceNumber = `${fallbackDate}${fallbackSequence}`;
            }

            const { items, calculatedTotal } = calculateBreakdown(order);
            const finalPaidPrice = order.finalPaidPrice !== undefined ? order.finalPaidPrice : calculatedTotal;
            const discountAmount = order.discountAmount || 0;
            const invoiceNumber = order.invoiceNumber;
            const completedDate = formatOrderDate(order.completedAt);

            const invoiceContent = document.createElement('div');
            invoiceContent.style.width = '794px';
            invoiceContent.style.padding = '40px';
            invoiceContent.style.backgroundColor = '#ffffff';
            invoiceContent.style.fontFamily = 'Inter, sans-serif';

            let invoiceHTML = `
                <div style="color: #1f2937;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 4px solid #1D4ED8; padding-bottom: 15px; margin-bottom: 30px;">
                        <div>
                            <h1 style="font-size: 30px; font-weight: bold; color: #1D4ED8;">${COMPANY.name} INVOICE</h1>
                            <p style="font-size: 12px; margin-top: 5px;">THANK YOU FOR YOUR BUSINESS!</p>
                        </div>
                        <div style="text-align: right;">
                            <p style="font-size: 18px; font-weight: bold;">INVOICE NO: #${invoiceNumber}</p>
                            <p style="font-size: 14px; margin-top: 5px;">Date Issued: ${formatShortDate(new Date().toISOString())}</p>
                            <p style="font-size: 14px;">Date Completed: ${formatShortDate(order.completedAt)}</p>
                        </div>
                    </div>

                    <div style="display: flex; justify-content: space-between; margin-bottom: 40px; font-size: 12px;">
                        <div>
                            <h3 style="font-size: 14px; font-weight: bold; margin-bottom: 5px;">BILLED BY:</h3>
                            <p style="font-weight: 600;">${COMPANY.name}</p>
                            <p>${COMPANY.address1}</p>
                            <p>${COMPANY.address2}</p>
                            <p>${COMPANY.address3}</p>
                            <p>Email: ${COMPANY.email}</p>
                        </div>
                        <div style="text-align: right;">
                            <h3 style="font-size: 14px; font-weight: bold; margin-bottom: 5px;">BILLED TO:</h3>
                            <p style="font-weight: 600;">${order.customerName && order.customerName !== 'N/A' ? order.customerName : 'N/A'}</p>
                            <p>Vehicle Plate: ${order.numberPlate || 'N/A'}</p>
                            <p>Phone: ${order.customerPhone && order.customerPhone !== 'N/A' ? order.customerPhone : 'N/A'}</p>
                            <p style="margin-top: 10px; font-weight: bold; color: #1D4ED8;">Payment Method: ${order.paymentMethod || 'N/A'}</p>
                        </div>
                    </div>

                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 40px; font-size: 12px;">
                        <thead>
                            <tr style="background-color: #EFF6FF; color: #1D4ED8; border: 1px solid #DBEAFE;">
                                <th style="padding: 10px; text-align: left; width: 60%;">Description</th>
                                <th style="padding: 10px; text-align: right; width: 10%;">Qty</th>
                                <th style="padding: 10px; text-align: right; width: 15%;">Unit Price (LKR)</th>
                                <th style="padding: 10px; text-align: right; width: 15%;">Total (LKR)</th>
                            </tr>
                        </thead>
                        <tbody>
            `;

            items.forEach((item, index) => {
                const itemRowStyle = index % 2 === 0 ? 'background-color: #f9fafb;' : 'background-color: #ffffff;';
                invoiceHTML += `
                    <tr style="border-bottom: 1px solid #e5e7eb; ${itemRowStyle}">
                        <td style="padding: 10px; text-align: left;">${item.description}</td>
                        <td style="padding: 10px; text-align: right;">${item.quantity}</td>
                        <td style="padding: 10px; text-align: right;">${item.price.toFixed(2)}</td>
                        <td style="padding: 10px; text-align: right; font-weight: 600;">${item.total.toFixed(2)}</td>
                    </tr>
                `;
            });

            invoiceHTML += `
                        </tbody>
                    </table>

                    <div style="display: flex; justify-content: flex-end;">
                        <div style="width: 300px;">
                            <div style="border-top: 2px solid #e5e7eb; padding-top: 10px;">
                                <p style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 5px;">
                                    <span>Calculated Subtotal:</span>
                                    <span style="font-weight: 600;">${formatLKR(calculatedTotal)}</span>
                                </p>
                                ${discountAmount > 0.01 ? `
                                <p style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 15px; color: #EF4444;">
                                    <span>Discount Applied:</span>
                                    <span style="font-weight: 600;">${formatLKR(discountAmount)}</span>
                                </p>
                                ` : `
                                <p style="display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 15px; color: #10B981;">
                                    <span>Discount Applied:</span>
                                    <span style="font-weight: 600;">LKR 0.00</span>
                                </p>
                                `}
                            </div>
                            
                            <div style="background-color: #DBEAFE; border: 2px solid #3B82F6; padding: 15px; border-radius: 8px;">
                                <p style="display: flex; justify-content: space-between; font-size: 18px; font-weight: bold; color: #1D4ED8;">
                                    <span>FINAL PAID AMOUNT:</span>
                                    <span>${formatLKR(finalPaidPrice)}</span>
                                </p>
                                <p style="font-size: 12px; margin-top: 5px; text-align: right;">(Paid via ${order.paymentMethod || 'N/A'})</p>
                            </div>
                        </div>
                    </div>
                    
                    <div style="margin-top: 60px; text-align: center; border-top: 1px solid #e5e7eb; padding-top: 20px; font-size: 12px; color: #6b7280;">
                        <p style="font-weight: bold; margin-bottom: 5px;">${COMPANY.name}</p>
                        <p>This is a computer-generated invoice and may not require a signature.</p>
                        <p>Order ID: ${order.id}</p>
                    </div>
                </div>
            `;

            invoiceContent.innerHTML = invoiceHTML;

            invoiceContent.style.position = 'absolute';
            invoiceContent.style.left = '0';
            invoiceContent.style.top = '0';
            invoiceContent.style.zIndex = '-9999';
            document.body.appendChild(invoiceContent);

            html2canvas(invoiceContent, { scale: 2, useCORS: true }).then(canvas => {
                const imgData = canvas.toDataURL('image/jpeg', 0.7); // Use JPEG with quality 0.7

                const { jsPDF } = window.jspdf;
                const pdf = new jsPDF('p', 'mm', 'a4');
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pdfHeight = pdf.internal.pageSize.getHeight();

                const imgProps = pdf.getImageProperties(imgData);
                const imgWidth = pdfWidth - 20;
                const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

                pdf.addImage(imgData, 'JPEG', 10, 10, imgWidth, imgHeight);

                const fileName = `Invoice_${order.numberPlate.replace(/\s/g, '_')}_${invoiceNumber}.pdf`;
                pdf.save(fileName);

                document.body.removeChild(invoiceContent);
            });
        };

        // --- INTEGRATED DEDUCTIONS FUNCTIONS (Inside Employee Management) ---
        window.loadCurrentEmployeeDeductions = async function (empId) {
            const listBody = document.getElementById('emp-deductions-list-body');
            if (!empId) {
                listBody.innerHTML = '';
                return;
            }

            listBody.innerHTML = '<tr><td colspan="4" class="py-2 text-center text-gray-400 italic">Loading...</td></tr>';

            try {
                const q = query(collection(db, `artifacts/${appId}/public/data/deductions`),
                    where('employeeId', '==', empId),
                    limit(100));
                const snap = await getDocs(q);

                let deductions = [];
                snap.forEach(docSnap => {
                    const data = docSnap.data();
                    // Basic sanity check on data
                    if (data) {
                        deductions.push({ id: docSnap.id, ...data });
                    }
                });

                // Sort in-memory by date (newest first)
                deductions.sort((a, b) => {
                    const dateA = a.date ? new Date(a.date).getTime() : 0;
                    const dateB = b.date ? new Date(b.date).getTime() : 0;
                    return dateB - dateA;
                });

                let html = '';
                if (deductions.length === 0) {
                    html = '<tr><td colspan="4" class="py-6 text-center text-gray-400 italic bg-gray-50/50">No deductions recorded for this employee.</td></tr>';
                } else {
                    deductions.forEach(d => {
                        const dateStr = d.date ? formatShortDate(d.date) : "N/A";
                        const categoryStr = d.category || "General";
                        const amountStr = formatLKR(d.amount || 0);

                        html += `
                            <tr class="hover:bg-red-50/50 border-b border-gray-100 transition-colors">
                                <td class="px-2 py-2 text-gray-600">${dateStr}</td>
                                <td class="px-2 py-2 font-medium text-gray-800">${categoryStr}</td>
                                <td class="px-2 py-2 text-right font-bold text-red-600">${amountStr}</td>
                                <td class="px-2 py-2 text-center">
                                    <button onclick="deleteDeductionFromCurrent('${d.id}', '${empId}')" 
                                            class="p-1 text-red-300 hover:text-red-600 hover:bg-red-100 rounded transition-all"
                                            title="Delete record">
                                        <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                        </svg>
                                    </button>
                                </td>
                            </tr>
                        `;
                    });
                }
                listBody.innerHTML = html;
            } catch (err) {
                console.error("Error loading deductions:", err);
                listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-red-500 italic bg-red-50">Unable to load deductions.</td></tr>';
            }
        };

        window.addDeductionToCurrentEmployee = async function () {
            const empId = document.getElementById('edit-employee-id').value;
            const category = document.getElementById('emp-deduction-category').value;
            const amount = parseFloat(document.getElementById('emp-deduction-amount').value);
            const dateInput = document.getElementById('emp-deduction-date').value;
            const date = dateInput || getSLDate();

            if (!empId) {
                alert("Please select and edit an employee first.");
                return;
            }
            if (!dateInput) {
                alert("Please select a date for the deduction.");
                return;
            }

            if (isNaN(amount) || amount <= 0) {
                alert("Please enter a valid Amount.");
                return;
            }

            try {
                await addDoc(collection(db, `artifacts/${appId}/public/data/deductions`), {
                    employeeId: empId,
                    category: category,
                    amount: amount,
                    date: date,
                    createdAt: new Date().toISOString()
                });

                document.getElementById('emp-deduction-amount').value = '';
                loadCurrentEmployeeDeductions(empId);
                loadEmployeeList(); // Refresh main table
                // Also update the main payroll if it's currently open
                if (typeof loadPayrollDashboard === 'function') {
                    const dashboard = document.getElementById('hr-payroll-modal');
                    if (dashboard && !dashboard.classList.contains('hidden')) {
                        loadPayrollDashboard();
                    }
                }
            } catch (err) {
                console.error("Error adding deduction:", err);
            }
        };

        window.deleteDeductionFromCurrent = async function (id, empId) {
            if (!confirm("Are you sure you want to delete this deduction record?")) return;
            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/deductions`, id));
                loadCurrentEmployeeDeductions(empId);
                loadEmployeeList(); // Refresh main table
                if (typeof loadPayrollDashboard === 'function') {
                    const dashboard = document.getElementById('hr-payroll-modal');
                    if (dashboard && !dashboard.classList.contains('hidden')) {
                        loadPayrollDashboard();
                    }
                }
            } catch (err) {
                console.error("Error deleting deduction:", err);
            }
        };

        // --- BONUS ADJUSTMENTS FUNCTIONS ---
        window.loadCurrentEmployeeBonusAdjustments = async function (empId) {
            const listBody = document.getElementById('emp-bonus-adj-list-body');
            if (!empId) {
                listBody.innerHTML = '';
                return;
            }

            listBody.innerHTML = '<tr><td colspan="4" class="py-2 text-center text-gray-400 italic">Loading...</td></tr>';

            try {
                const q = query(collection(db, `artifacts/${appId}/public/data/bonusAdjustments`),
                    where('employeeId', '==', empId),
                    limit(100));
                const snap = await getDocs(q);

                let adj = [];
                snap.forEach(docSnap => {
                    const data = docSnap.data();
                    if (data) {
                        adj.push({ id: docSnap.id, ...data });
                    }
                });

                adj.sort((a, b) => {
                    const dateA = a.date ? new Date(a.date).getTime() : 0;
                    const dateB = b.date ? new Date(b.date).getTime() : 0;
                    return dateB - dateA;
                });

                let html = '';
                if (adj.length === 0) {
                    html = '<tr><td colspan="4" class="py-6 text-center text-gray-400 italic bg-gray-50/50">No adjustments recorded.</td></tr>';
                } else {
                    adj.forEach(d => {
                        const dateStr = d.date ? formatShortDate(d.date) : "N/A";
                        const reasonStr = d.reason || "General";
                        const amount = parseFloat(d.amount) || 0;
                        const amountStr = formatLKR(amount);
                        const amountClass = amount >= 0 ? "text-green-600" : "text-red-500";

                        html += `
                            <tr class="hover:bg-green-50/50 border-b border-gray-100 transition-colors">
                                <td class="px-2 py-2 text-gray-600">${dateStr}</td>
                                <td class="px-2 py-2 font-medium text-gray-800">${reasonStr}</td>
                                <td class="px-2 py-2 text-right font-bold ${amountClass}">${amountStr}</td>
                                <td class="px-2 py-2 text-center">
                                    <button onclick="deleteBonusAdjustmentFromCurrent('${d.id}', '${empId}')" 
                                            class="p-1 text-red-300 hover:text-red-600 hover:bg-red-100 rounded transition-all"
                                            title="Delete record">
                                        <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                        </svg>
                                    </button>
                                </td>
                            </tr>
                        `;
                    });
                }
                listBody.innerHTML = html;
            } catch (err) {
                console.error("Error loading bonus adjustments:", err);
                listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-red-500 italic bg-red-50">Unable to load data.</td></tr>';
            }
        };

        window.addBonusAdjToCurrentEmployee = async function () {
            const empId = document.getElementById('edit-employee-id').value;
            const reason = document.getElementById('emp-bonus-adj-reason').value.trim();
            const amount = parseFloat(document.getElementById('emp-bonus-adj-amount').value);
            const dateInput = document.getElementById('emp-bonus-adj-date').value;
            const date = dateInput || getSLDate();

            if (!empId) {
                alert("Please select and edit an employee first.");
                return;
            }
            if (!dateInput) {
                alert("Please select a date for the adjustment.");
                return;
            }
            if (!reason) {
                alert("Please enter a reason.");
                return;
            }
            if (isNaN(amount) || amount === 0) {
                alert("Please enter a valid Amount.");
                return;
            }

            try {
                await addDoc(collection(db, `artifacts/${appId}/public/data/bonusAdjustments`), {
                    employeeId: empId,
                    reason: reason,
                    amount: amount,
                    date: date,
                    createdAt: new Date().toISOString()
                });

                document.getElementById('emp-bonus-adj-reason').value = '';
                document.getElementById('emp-bonus-adj-amount').value = '';
                // document.getElementById('emp-bonus-adj-date').value = ''; // Optional: Clear date or keep for subsequent entries? Keeping it is usually better UX.
                loadCurrentEmployeeBonusAdjustments(empId);

                if (typeof loadPayrollDashboard === 'function') {
                    const dashboard = document.getElementById('hr-payroll-modal');
                    if (dashboard && !dashboard.classList.contains('hidden')) {
                        loadPayrollDashboard();
                    }
                }
            } catch (err) {
                console.error("Error adding bonus adjustment:", err);
            }
        };

        window.deleteBonusAdjustmentFromCurrent = async function (id, empId) {
            if (!confirm("Are you sure you want to delete this adjustment?")) return;
            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/bonusAdjustments`, id));
                loadCurrentEmployeeBonusAdjustments(empId);

                if (typeof loadPayrollDashboard === 'function') {
                    const dashboard = document.getElementById('hr-payroll-modal');
                    if (dashboard && !dashboard.classList.contains('hidden')) {
                        loadPayrollDashboard();
                    }
                }
            } catch (err) {
                console.error("Error deleting adjustment:", err);
            }
        };

        // --- ATTENDANCE FUNCTIONS ---
        window.showAttendanceModal = function () {
            // we dont need to lock the attendance checker for the supervisor view
            document.getElementById('hr-attendance-modal').classList.remove('hidden');
            // Set default date to today
            document.getElementById('attendance-date').value = getSLDate();
            loadAttendanceForDate();
            // renderQuickDateSelector is called inside loadAttendanceForDate already
        }

        window.closeAttendanceModal = function () {
            document.getElementById('hr-attendance-modal').classList.add('hidden');
        }

        // Add event listener for close button if likely missing from global scope or cleaner here
        document.getElementById('close-attendance-modal-btn').addEventListener('click', window.closeAttendanceModal);


        let isLoadingAttendance = false;
        window.loadAttendanceForDate = async function () {
            if (isLoadingAttendance) return;
            const dateStr = document.getElementById('attendance-date').value;
            if (!dateStr) return;

            // Update UI components
            renderQuickDateSelector();
            const todayStr = getSLDate();
            const displayDateLabel = document.getElementById('display-attendance-date');
            if (displayDateLabel) {
                if (dateStr === todayStr) {
                    displayDateLabel.textContent = "Today";
                    displayDateLabel.className = "text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1";
                } else {
                    const d = new Date(dateStr);
                    // Use Sri Lanka formatting
                    displayDateLabel.textContent = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'Asia/Colombo' });
                    displayDateLabel.className = "text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1";
                }
            }

            // Show/Hide Reset Button based on role and existence of records
            const resetBtn = document.getElementById('attendance-reset-btn');
            if (resetBtn) {
                if (currentUserRole === 'HR') {
                    resetBtn.classList.remove('hidden');
                } else {
                    resetBtn.classList.add('hidden');
                }
            }

            const listBody = document.getElementById('attendance-list-body');
            listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-gray-400 italic">Loading employees and attendance...</td></tr>';

            try {
                isLoadingAttendance = true;
                // 1. Fetch Employees
                const empRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const empSnap = await getDocs(empRef);

                // Deduplicate by Name to prevent doubling up in UI
                let employees = [];
                const seenNames = new Set();
                empSnap.forEach(doc => {
                    const data = doc.data();
                    const nameKey = (data.name || '').trim().toLowerCase();
                    if (!seenNames.has(nameKey)) {
                        employees.push({ id: doc.id, ...data });
                        seenNames.add(nameKey);
                    }
                });

                // 2. Fetch Existing Attendance for this Date
                // Note: Ideally query by date. Since date is YYYY-MM-DD string, we can query.
                const attRef = collection(db, `artifacts/${appId}/public/data/attendance`);
                const q = query(attRef, where('date', '==', dateStr));
                const attSnap = await getDocs(q);
                const attendanceMap = {};
                attSnap.forEach(doc => {
                    attendanceMap[doc.data().employeeId] = doc.data();
                });

                listBody.innerHTML = '';

                if (employees.length === 0) {
                    listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-gray-400">No employees found.</td></tr>';
                    return;
                }

                // If no records at all for this day, hide reset button anyway
                if (Object.keys(attendanceMap).length === 0 && resetBtn) resetBtn.classList.add('hidden');

                employees.forEach(emp => {
                    if (emp.role === 'Manager') return; // detailed in logic if managers need attendance? usually yes but maybe not bonus. 
                    // Assuming all employees for now.

                    const existing = attendanceMap[emp.id];
                    const status = existing ? existing.status : ''; // Present, Late, Half-Day, Absent

                    // Row
                    const tr = document.createElement('tr');
                    tr.className = "hover:bg-gray-50 border-b";
                    tr.innerHTML = `
                        <td class="px-4 py-3 font-medium text-gray-800">
                            ${emp.name}
                            <input type="hidden" name="emp_id" value="${emp.id}">
                        </td>
                        <td class="px-4 py-3 text-center">
                            <!-- Display Mode (Status Badge + Edit Icon) -->
                            <div id="att-display-${emp.id}" class="${status ? 'flex' : 'hidden'} items-center justify-center gap-3 animate-in fade-in duration-300">
                                <span class="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${window.getAttendanceBadgeClass(status)}">
                                    ${status}
                                </span>
                                <button onclick="window.toggleAttendanceEdit('${emp.id}')" 
                                    class="p-1.5 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors group" title="Change Status">
                                    <svg class="w-4 h-4 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                    </svg>
                                </button>
                            </div>

                            <!-- Edit Mode (Radio Buttons) -->
                            <div id="att-edit-${emp.id}" class="${status ? 'hidden' : 'flex'} justify-center gap-4 animate-in slide-in-from-bottom-1 duration-200">
                                <label class="inline-flex items-center cursor-pointer group">
                                    <input type="radio" name="status_${emp.id}" value="Present" class="form-radio text-green-600 w-4 h-4" ${status === 'Present' ? 'checked' : ''}>
                                    <span class="ml-1.5 text-xs font-bold text-gray-600 group-hover:text-green-600 transition-colors">Present</span>
                                </label>
                                <label class="inline-flex items-center cursor-pointer group">
                                    <input type="radio" name="status_${emp.id}" value="Late" class="form-radio text-yellow-600 w-4 h-4" ${status === 'Late' ? 'checked' : ''}>
                                    <span class="ml-1.5 text-xs font-bold text-gray-600 group-hover:text-yellow-600 transition-colors">Late</span>
                                </label>
                                <label class="inline-flex items-center cursor-pointer group">
                                    <input type="radio" name="status_${emp.id}" value="Half-Day" class="form-radio text-orange-600 w-4 h-4" ${status === 'Half-Day' ? 'checked' : ''}>
                                    <span class="ml-1.5 text-xs font-bold text-gray-600 group-hover:text-orange-600 transition-colors">Half-Day</span>
                                </label>
                                <label class="inline-flex items-center cursor-pointer group">
                                    <input type="radio" name="status_${emp.id}" value="Absent" class="form-radio text-red-600 w-4 h-4" ${status === 'Absent' ? 'checked' : ''}>
                                    <span class="ml-1.5 text-xs font-bold text-gray-600 group-hover:text-red-600 transition-colors">Absent</span>
                                </label>
                            </div>
                        </td>
                     `;
                    listBody.appendChild(tr);
                });

            } catch (e) {
                console.error("Error loading attendance:", e);
                listBody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-red-500">Error loading data.</td></tr>';
            } finally {
                isLoadingAttendance = false;
            }
        }

        window.toggleAttendanceEdit = function (empId) {
            const displayDiv = document.getElementById(`att-display-${empId}`);
            const editDiv = document.getElementById(`att-edit-${empId}`);
            if (displayDiv && editDiv) {
                displayDiv.classList.add('hidden');
                displayDiv.classList.remove('flex');
                editDiv.classList.remove('hidden');
                editDiv.classList.add('flex');
            }
        };

        window.getAttendanceBadgeClass = function (status) {
            switch (status) {
                case 'Present': return 'bg-green-100 text-green-700 border border-green-200';
                case 'Late': return 'bg-yellow-100 text-yellow-700 border border-yellow-200';
                case 'Half-Day': return 'bg-orange-100 text-orange-700 border border-orange-200';
                case 'Absent': return 'bg-red-100 text-red-700 border border-red-200';
                default: return 'bg-gray-100 text-gray-700 border border-gray-200';
            }
        };

        window.renderQuickDateSelector = function () {
            const container = document.getElementById('quick-date-selector');
            if (!container) return;
            container.innerHTML = '';

            const currentDateStr = document.getElementById('attendance-date').value;
            const today = new Date();

            // Show 7 previous days + today (total 8)
            for (let i = 0; i < 8; i++) {
                const date = new Date();
                date.setDate(today.getDate() - i);
                const dateStr = getSLDate(date);
                const isActive = (dateStr === currentDateStr);

                const shortDay = date.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNum = date.getDate();

                const pill = document.createElement('button');
                pill.onclick = () => {
                    document.getElementById('attendance-date').value = dateStr;
                    loadAttendanceForDate();
                };

                pill.className = `flex flex-col items-center justify-center min-w-[52px] h-[52px] rounded-xl transition-all duration-200 ${isActive
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-200 scale-110 z-10 font-bold'
                    : 'bg-white border border-gray-100 text-gray-400 opacity-60 hover:opacity-100 hover:border-blue-300 hover:text-blue-500 hover:scale-105'
                    }`;

                pill.innerHTML = `
                    <span class="text-[9px] uppercase leading-none mb-1">${shortDay}</span>
                    <span class="text-sm font-black leading-none">${dayNum}</span>
                `;
                container.appendChild(pill);
            }
        };

        window.changeAttendanceDate = function (delta) {
            const dateInput = document.getElementById('attendance-date');
            const d = new Date(dateInput.value);
            d.setDate(d.getDate() + delta);
            dateInput.value = getSLDate(d);
            loadAttendanceForDate();
        };


        window.markAllAttendance = function (status) {
            const radios = document.querySelectorAll(`input[type="radio"][value="${status}"]`);
            radios.forEach(r => r.checked = true);

            // Show all edit sections when marking all
            const empInputs = document.querySelectorAll('input[name="emp_id"]');
            empInputs.forEach(input => window.toggleAttendanceEdit(input.value));
        }

        let isSavingAttendance = false;
        window.saveAttendance = async function () {
            if (isSavingAttendance) return;

            const dateStr = document.getElementById('attendance-date').value;
            if (!dateStr) { alert("Please select a date."); return; }

            isSavingAttendance = true;
            const saveBtn = document.getElementById('attendance-save-btn');
            const originalBtnText = saveBtn ? saveBtn.textContent : '';
            if (saveBtn) saveBtn.textContent = 'Saving...';

            const empInputs = document.querySelectorAll('input[name="emp_id"]');
            if (empInputs.length === 0) return;

            const batch = []; // We will do individual writes or batch if possible. Firestore JS SDK has writeBatch.
            // But simplify with parallel promises or simple loop for now as specific batch syntax might tricky without checking imports.
            // We have `addDoc` and `updateDoc`. 
            // Better to Delete existing for this date and Re-add? Or Update?
            // Querying each document to update is slow.
            // Using `setDoc` with a custom ID (date_empId) is best for idempotency.

            // Checking if we have setDoc imported? Usually yes or we can check. 
            // If not, we'll query and update/add. 
            // Code uses `addDoc`, `updateDoc`, `doc`, `collection`. `setDoc` is likely available if `updateDoc` is.
            // If not, I'll rely on the existing pattern.
            // Actually, checking previous code `updateDoc` is used.
            // I will assume `setDoc` is available or I will try to use `addDoc` after deleting old (suboptimal).
            // Let's use `setDoc` if I can, but checking imports from top of file might be hard as it's not shown.
            // The file uses `import { ... }` ? No, it seems to rely on global firebase object or bundled script.
            // "window.editEmployee" uses `await updateDoc(doc(db, ...))`.
            // I will use `setDoc` and `doc` to create a deterministic ID: `attendance_${dateStr}_${empId}`.

            // Wait, I need to know if `setDoc` is available.
            // I'll assume `setDoc` is available in the scope since `updateDoc` is. 
            // If not, I'll encounter an error. 
            // To be safe, I'll use a query to check existence.

            const promises = [];

            empInputs.forEach(input => {
                const empId = input.value;

                // Find selected status
                const statusRadio = document.querySelector(`input[name="status_${empId}"]:checked`);
                const status = statusRadio ? statusRadio.value : null;

                if (status) {
                    const recordId = `${dateStr}_${empId}`;
                    // Construct data
                    const data = {
                        date: dateStr,
                        employeeId: empId,
                        status: status,
                        updatedAt: new Date().toISOString()
                    };

                    // Use setDoc with a deterministic ID for absolute reliability
                    const p = setDoc(doc(db, `artifacts/${appId}/public/data/attendance`, recordId), data);
                    promises.push(p);
                }
            });

            try {
                await Promise.all(promises);

                // If the history modal is currently visible, refresh it
                const historyModal = document.getElementById('hr-attendance-history-modal');
                if (historyModal && !historyModal.classList.contains('hidden')) {
                    loadAttendanceHistory();
                }

                alert("Attendance saved successfully!");
                loadAttendanceForDate(); // Refresh view to show status badges

                if (isOpeningMode) {
                    // Persist state before download to handle mobile reloads
                    // Store Date to ensure we don't skip attendance tomorrow
                    localStorage.setItem('open_flow_state', JSON.stringify({
                        stage: 'stock',
                        date: dateStr
                    }));

                    document.getElementById('hr-attendance-modal').classList.add('hidden');

                    // Reset UI for regular use
                    document.getElementById('attendance-date-nav').classList.remove('hidden');
                    document.getElementById('quick-date-selector').classList.remove('hidden');
                    document.getElementById('attendance-view-history-btn').classList.remove('hidden');
                    document.getElementById('close-attendance-modal-btn').classList.remove('hidden');

                    const saveBtn = document.getElementById('attendance-save-btn');
                    if (saveBtn) {
                        const key = 'btn_save';
                        saveBtn.textContent = (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang][key]) ? TRANSLATIONS[currentLang][key] : 'Save Changes';
                    }

                    isOpeningMode = false;
                    showStockChecker();

                    // Download last to minimize interruption
                    await window.generateDailyAttendanceReport(dateStr);
                }

            } catch (e) {
                console.error("Error saving attendance:", e);
                alert("Failed to save attendance.");
            } finally {
                isSavingAttendance = false;
                if (saveBtn) saveBtn.textContent = originalBtnText;
            }
        }

        window.generateDailyAttendanceReport = async function (dateStr) {
            try {
                if (!window.jspdf || !window.jspdf.jsPDF) {
                    alert("PDF Library missing.");
                    return;
                }
                const { jsPDF } = window.jspdf;
                const pdf = new jsPDF();

                // Fetch Data
                const empRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const empSnap = await getDocs(empRef);
                const attRef = collection(db, `artifacts/${appId}/public/data/attendance`);
                const q = query(attRef, where('date', '==', dateStr));
                const attSnap = await getDocs(q);

                const attendanceMap = {};
                attSnap.forEach(doc => attendanceMap[doc.data().employeeId] = doc.data().status);

                // PDF Layout
                const now = new Date();
                const genTime = now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit' });

                pdf.setFillColor(0, 32, 64);
                pdf.rect(0, 0, 210, 45, 'F');
                pdf.setTextColor(255, 255, 255);
                pdf.setFontSize(22);
                pdf.text("DAILY ATTENDANCE REPORT", 105, 20, null, null, "center");
                pdf.setFontSize(10);
                pdf.text(`${COMPANY.name}`, 105, 30, null, null, "center");
                pdf.text(`Date: ${dateStr} | Time: ${genTime}`, 105, 38, null, null, "center");

                pdf.setTextColor(0, 0, 0);
                pdf.setFontSize(10);
                pdf.setFont("helvetica", "bold");
                pdf.text("Employee Name", 15, 60);
                pdf.text("Status", 150, 60);
                pdf.line(15, 62, 195, 62);

                let y = 70;
                pdf.setFont("helvetica", "normal");

                empSnap.forEach(doc => {
                    const emp = doc.data();
                    if (emp.role === 'Manager') return;

                    const status = attendanceMap[doc.id] || "Absent";

                    pdf.text(emp.name, 15, y);

                    if (status === 'Present') pdf.setTextColor(0, 150, 0);
                    else if (status === 'Late') pdf.setTextColor(200, 150, 0);
                    else if (status === 'Half-Day') pdf.setTextColor(0, 0, 200);
                    else pdf.setTextColor(200, 0, 0);

                    pdf.text(status, 150, y);
                    pdf.setTextColor(0, 0, 0);

                    y += 10;
                    if (y > 270) { pdf.addPage(); y = 20; }
                });

                // Format filename: Attendance Report - 6th Feb 2026
                const dateObj = new Date(dateStr);
                const day = dateObj.getDate();
                const month = dateObj.toLocaleString('en-US', { month: 'short' });
                const year = dateObj.getFullYear();

                const daySuffix = (d) => {
                    if (d > 3 && d < 21) return 'th';
                    switch (d % 10) {
                        case 1: return "st";
                        case 2: return "nd";
                        case 3: return "rd";
                        default: return "th";
                    }
                };

                const formattedFilename = `Attendance Report - ${day}${daySuffix(day)} ${month} ${year}`;

                // Optimized download for mobile to prevent auto-opening
                const blob = pdf.output('blob');
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `${formattedFilename}.pdf`;
                link.target = '_blank'; // Prevent taking over current tab
                link.style.display = 'none';
                document.body.appendChild(link);
                link.click();

                setTimeout(() => {
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                }, 100);
            } catch (e) {
                console.error("PDF Error:", e);
                alert("Failed to generate report.");
            }
        }

        // --- ATTENDANCE HISTORY FUNCTIONS ---
        window.showAttendanceHistoryModal = function () {
            document.getElementById('hr-attendance-history-modal').classList.remove('hidden');
            // Set defaults: First day of current month to Today
            const today = new Date();
            const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
            document.getElementById('history-start-date').value = getSLDate(firstDay);
            document.getElementById('history-end-date').value = getSLDate(today);

            // Auto-load history for the current month
            loadAttendanceHistory();
        }

        let currentHistoryData = [];

        window.loadAttendanceHistory = async function () {
            const startStr = document.getElementById('history-start-date').value;
            const endStr = document.getElementById('history-end-date').value;
            const tbody = document.getElementById('attendance-history-body');

            if (!startStr || !endStr) { alert("Select date range."); return; }

            tbody.innerHTML = '<tr><td colspan="3" class="px-4 py-4 text-center">Loading...</td></tr>';

            try {
                // Fetch all employees for name mapping
                const empRef = collection(db, `artifacts/${appId}/public/data/employees`);
                const empSnap = await getDocs(empRef);
                const empMap = {};
                empSnap.forEach(doc => empMap[doc.id] = doc.data().name);

                // Fetch Attendance
                // Since Firestore range queries on strings (YYYY-MM-DD) are valid:
                const attRef = collection(db, `artifacts/${appId}/public/data/attendance`);
                const q = query(attRef, where('date', '>=', startStr), where('date', '<=', endStr));
                const snap = await getDocs(q);

                const attendanceTracker = {}; // Key: date_empId to deduplicate
                snap.forEach(doc => {
                    const data = doc.data();
                    const key = `${data.date}_${data.employeeId}`;
                    // Only keep the most recently updated one if duplicates exist
                    if (!attendanceTracker[key] || (data.updatedAt > (attendanceTracker[key].updatedAt || ''))) {
                        attendanceTracker[key] = {
                            date: data.date,
                            employeeName: empMap[data.employeeId] || 'Unknown',
                            status: data.status,
                            updatedAt: data.updatedAt || ''
                        };
                    }
                });

                currentHistoryData = Object.values(attendanceTracker);

                // Group by Date
                const grouped = {};
                currentHistoryData.forEach(row => {
                    if (!grouped[row.date]) {
                        grouped[row.date] = {
                            present: 0, late: 0, absent: 0, halfday: 0,
                            total: 0,
                            details: []
                        };
                    }
                    grouped[row.date].total++;
                    if (row.status === 'Present') grouped[row.date].present++;
                    if (row.status === 'Late') grouped[row.date].late++;
                    if (row.status === 'Absent') grouped[row.date].absent++;
                    if (row.status === 'Half-Day') grouped[row.date].halfday++;
                    grouped[row.date].details.push(row);
                });

                const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

                if (sortedDates.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="3" class="px-4 py-4 text-center">No records found for this period.</td></tr>';
                    return;
                }

                let html = '';
                sortedDates.forEach(date => {
                    const g = grouped[date];

                    // Create Detail List
                    const detailsHtml = g.details.map(d => {
                        let color = 'text-gray-500';
                        if (d.status === 'Present') color = 'text-green-600 font-bold';
                        else if (d.status === 'Late') color = 'text-yellow-600 font-bold';
                        else if (d.status === 'Absent') color = 'text-red-500 font-bold';

                        const timeStr = d.updatedAt ? new Date(d.updatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Colombo' }) : '--:--';

                        return `<div class="flex justify-between items-center py-1 border-b last:border-0 border-gray-50 text-[11px]">
                            <div class="flex flex-col">
                                <span class="text-gray-700 font-medium">${d.employeeName}</span>
                                <span class="text-[8px] text-gray-400">Marked at ${timeStr}</span>
                            </div>
                            <span class="text-[10px] uppercase font-black ${color}">${d.status}</span>
                        </div>`;
                    }).join('');

                    html += `
                        <tr class="bg-white border-b hover:bg-slate-50 transition-colors cursor-pointer" onclick="toggleDateDetails('${date}')">
                            <td class="px-4 py-3 font-bold text-gray-800">${formatShortDate(date)}</td>
                            <td class="px-4 py-3">
                                <div class="flex gap-1.5">
                                    <div class="flex flex-col items-center px-1.5 py-0.5 bg-green-50 border border-green-200 rounded min-w-[30px]">
                                        <span class="text-[7px] text-green-600 font-black uppercase leading-none">P</span>
                                        <span class="text-xs font-black text-green-700 leading-none">${g.present}</span>
                                    </div>
                                    <div class="flex flex-col items-center px-1.5 py-0.5 bg-yellow-50 border border-yellow-200 rounded min-w-[30px]">
                                        <span class="text-[7px] text-yellow-600 font-black uppercase leading-none">L</span>
                                        <span class="text-xs font-black text-yellow-700 leading-none">${g.late}</span>
                                    </div>
                                    <div class="flex flex-col items-center px-1.5 py-0.5 bg-red-50 border border-red-200 rounded min-w-[30px]">
                                        <span class="text-[7px] text-red-600 font-black uppercase leading-none">A</span>
                                        <span class="text-xs font-black text-red-700 leading-none">${g.absent}</span>
                                    </div>
                                </div>
                            </td>
                            <td class="px-4 py-3 text-center">
                                <div class="flex justify-center gap-2" onclick="event.stopPropagation()">
                                    <button onclick="viewAttendanceForDate('${date}')" class="text-blue-600 hover:bg-blue-100 p-1 rounded transition-colors" title="Edit Data">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                                    </button>
                                </div>
                            </td>
                        </tr>
                        <tr id="details-${date}" class="hidden bg-gray-50/50">
                            <td colspan="3" class="px-8 py-3 animate-in slide-in-from-top-1 duration-200">
                                <div class="bg-white rounded-lg border border-gray-200 shadow-sm p-3 max-w-sm">
                                    <h5 class="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-2 border-b pb-1">Employee Status List</h5>
                                    ${detailsHtml}
                                </div>
                            </td>
                        </tr>
                     `;
                });
                tbody.innerHTML = html;

            } catch (e) {
                console.error("History Error:", e);
                tbody.innerHTML = '<tr><td colspan="3" class="px-4 py-4 text-center text-red-500">Error loading data.</td></tr>';
            }
        }

        window.viewAttendanceForDate = function (dateStr) {
            document.getElementById('attendance-date').value = dateStr;
            document.getElementById('hr-attendance-history-modal').classList.add('hidden');
            loadAttendanceForDate();
        }

        window.toggleDateDetails = function (date) {
            const el = document.getElementById(`details-${date}`);
            if (el) el.classList.toggle('hidden');
        }

        window.resetAttendanceForDate = async function (specificDate = null) {
            const dateStr = specificDate || document.getElementById('attendance-date').value;
            if (!dateStr) return;

            if (!confirm(`Are you sure you want to PERMANENTLY CLEAR all attendance records for ${formatShortDate(dateStr)}? This cannot be undone.`)) return;

            try {
                const attRef = collection(db, `artifacts/${appId}/public/data/attendance`);
                const q = query(attRef, where('date', '==', dateStr));
                const snap = await getDocs(q);

                if (snap.empty) {
                    alert("No records found for this date.");
                    return;
                }

                const deletePromises = [];
                snap.forEach(docSnap => {
                    deletePromises.push(deleteDoc(doc(db, `artifacts/${appId}/public/data/attendance`, docSnap.id)));
                });

                await Promise.all(deletePromises);
                alert(`Attendance for ${dateStr} has been cleared.`);

                // Refresh views
                loadAttendanceForDate();
                const historyModal = document.getElementById('hr-attendance-history-modal');
                if (historyModal && !historyModal.classList.contains('hidden')) {
                    loadAttendanceHistory();
                }

            } catch (e) {
                console.error("Reset Error:", e);
                alert("Failed to reset attendance.");
            }
        }

        window.exportAttendanceHistoryPDF = function () {
            if (currentHistoryData.length === 0) { alert("No data to export. Load history first."); return; }

            if (!window.jspdf || !window.jspdf.jsPDF) {
                alert("PDF Library missing.");
                return;
            }
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            const startStr = document.getElementById('history-start-date').value;
            const endStr = document.getElementById('history-end-date').value;

            // --- BRANDED HEADER ---
            doc.setFillColor(0, 24, 40); // Dark Blue #001828
            doc.rect(0, 0, 210, 35, 'F');

            doc.setTextColor(255, 255, 255);
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.text("ATTENDANCE RANGE REPORT", 14, 20);

            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text(`${COMPANY.name}`, 14, 28);
            doc.text(`Period: ${startStr} to ${endStr}`, 200, 28, null, null, "right");

            let y = 50;

            // Group by Date for PDF
            const grouped = {};
            currentHistoryData.forEach(row => {
                if (!grouped[row.date]) grouped[row.date] = [];
                grouped[row.date].push(row);
            });
            const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

            sortedDates.forEach(date => {
                const dayRecords = grouped[date];

                // --- DATE SECTION HEADER ---
                if (y > 250) { doc.addPage(); y = 20; }

                doc.setFillColor(240, 240, 240);
                doc.rect(14, y - 6, 182, 8, 'F');
                doc.setTextColor(0, 32, 64);
                doc.setFont("helvetica", "bold");
                doc.setFontSize(11);
                doc.text(formatShortDate(date).toUpperCase(), 16, y);

                // Short Summary on the right of header
                const p = dayRecords.filter(r => r.status === 'Present').length;
                const l = dayRecords.filter(r => r.status === 'Late').length;
                const a = dayRecords.filter(r => r.status === 'Absent').length;
                doc.setFontSize(8);
                doc.text(`P: ${p} | L: ${l} | A: ${a}`, 190, y, null, null, "right");

                y += 10;
                doc.setFontSize(9);
                doc.setFont("helvetica", "normal");

                dayRecords.forEach(r => {
                    if (y > 280) { doc.addPage(); y = 20; }
                    doc.setTextColor(50, 50, 50);
                    doc.text(r.employeeName, 20, y);

                    // Format Timestamp
                    let timeText = "-";
                    if (r.updatedAt) {
                        try {
                            const dateObj = new Date(r.updatedAt);
                            timeText = dateObj.toLocaleTimeString('en-US', {
                                hour: '2-digit', minute: '2-digit', hour12: true,
                                timeZone: 'Asia/Colombo'
                            });
                        } catch (e) { }
                    }
                    doc.setFontSize(7);
                    doc.setTextColor(150, 150, 150);
                    doc.text(`at ${timeText}`, 100, y);
                    doc.setFontSize(9);

                    if (r.status === 'Present') doc.setTextColor(0, 150, 0);
                    else if (r.status === 'Late') doc.setTextColor(200, 150, 0);
                    else doc.setTextColor(200, 0, 0);

                    doc.text(r.status, 150, y);
                    doc.line(20, y + 2, 190, y + 2);
                    y += 8;
                });

                y += 5; // Space between dates
            });

            const filename = `Attendance_Summary_${startStr}_${endStr}.pdf`;
            const blob = doc.output('blob');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            link.target = '_blank'; // Prevent taking over current tab
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();

            setTimeout(() => {
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
            }, 100);
        };

        // Menu Event Listeners
        document.addEventListener('DOMContentLoaded', () => {
            const desktopMenu = document.getElementById('menu-hr-attendance');
            if (desktopMenu) desktopMenu.addEventListener('click', (e) => { e.preventDefault(); showAttendanceModal(); });

            const mobileMenu = document.getElementById('mobile-menu-hr-attendance');
            if (mobileMenu) mobileMenu.addEventListener('click', (e) => { e.preventDefault(); showAttendanceModal(); });

            const desktopReport = document.getElementById('menu-attendance-report');
            if (desktopReport) desktopReport.addEventListener('click', (e) => { e.preventDefault(); showAttendanceHistoryModal(); });

            const mobileReport = document.getElementById('mobile-menu-attendance-report');
            if (mobileReport) mobileReport.addEventListener('click', (e) => { e.preventDefault(); showAttendanceHistoryModal(); });

            // Setup Year Select for Payroll
            const yearSelect = document.getElementById('payroll-year');
            if (yearSelect) {
                const currentYear = new Date().getFullYear();
                for (let y = currentYear - 1; y <= currentYear + 1; y++) {
                    const opt = document.createElement('option');
                    opt.value = y;
                    opt.textContent = y;
                    if (y === currentYear) opt.selected = true;
                    yearSelect.appendChild(opt);
                }
                yearSelect.addEventListener('change', loadPayrollDashboard);
            }
            const monthSelect = document.getElementById('payroll-month');
            if (monthSelect) monthSelect.addEventListener('change', loadPayrollDashboard);

            // Invoice Menu Listeners
            const desktopInvoice = document.getElementById('menu-hr-invoices');
            if (desktopInvoice) desktopInvoice.addEventListener('click', (e) => { e.preventDefault(); showInvoiceModal(); });

            const mobileInvoice = document.getElementById('mobile-menu-hr-invoices');
            if (mobileInvoice) mobileInvoice.addEventListener('click', (e) => { e.preventDefault(); showInvoiceModal(); });
        });

        // --- INVOICE MANAGEMENT FUNCTIONS ---
        let invoiceSettings = {
            logo: null,
            bankDetails: "Bank: Commercial Bank\nAccount: 123456789\nBranch: Katubedda\nHolder: STOPWASH PVT LTD"
        };
        let savedCustomers = [];

        window.showInvoiceModal = async function () {
            document.getElementById('hr-invoice-modal').classList.remove('hidden');
            await loadInvoiceSettings();
            await loadInvoiceCustomers();
            resetInvoiceForm();
        };

        window.closeInvoiceModal = function () {
            document.getElementById('hr-invoice-modal').classList.add('hidden');
        };

        window.loadInvoiceSettings = async function () {
            try {
                const docRef = doc(db, `artifacts/${appId}/public/data/invoice_settings`, 'global');
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    invoiceSettings = docSnap.data();

                    // Invoice numbering logic (starts 55100)
                    if (!invoiceSettings.nextNumber) invoiceSettings.nextNumber = 55100;

                    // Update preview and textarea if modal is open/visible
                    const preview = document.getElementById('inv-sett-logo-preview');
                    if (preview && invoiceSettings.logo) {
                        preview.innerHTML = `<img src="${invoiceSettings.logo}" class="w-full h-full object-contain">`;
                    }
                } else {
                    invoiceSettings.nextNumber = 55100;
                }
            } catch (e) {
                console.error("Error loading invoice settings:", e);
                invoiceSettings.nextNumber = 55100;
            }
        };

        window.switchInvoiceTab = function (tab) {
            const formView = document.getElementById('invoice-form-view');
            const historyView = document.getElementById('invoice-history-view');
            const formActions = document.getElementById('invoice-form-actions');
            const tabForm = document.getElementById('tab-inv-form');
            const tabHistory = document.getElementById('tab-inv-history');

            if (tab === 'form') {
                formView.classList.remove('hidden');
                historyView.classList.add('hidden');
                formActions.classList.remove('hidden');
                tabForm.className = "px-6 py-2 text-sm font-bold border-b-2 border-blue-600 text-blue-600 transition-all";
                tabHistory.className = "px-6 py-2 text-sm font-bold text-gray-500 hover:text-blue-600 transition-all border-b-2 border-transparent";
            } else {
                formView.classList.add('hidden');
                historyView.classList.remove('hidden');
                formActions.classList.add('hidden');
                tabHistory.className = "px-6 py-2 text-sm font-bold border-b-2 border-blue-600 text-blue-600 transition-all";
                tabForm.className = "px-6 py-2 text-sm font-bold text-gray-500 hover:text-blue-600 transition-all border-b-2 border-transparent";
                loadInvoiceHistory();
            }
        };

        window.loadInvoiceHistory = async function () {
            const body = document.getElementById('invoice-history-body');
            body.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-gray-400">Loading history...</td></tr>';
            try {
                const q = query(collection(db, `artifacts/${appId}/public/data/invoice_history`), orderBy('createdAt', 'desc'));
                const snapshot = await getDocs(q);
                const history = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                if (history.length === 0) {
                    body.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-gray-400">No invoices generated yet.</td></tr>';
                    return;
                }

                body.innerHTML = history.map(inv => `
                    <tr class="hover:bg-blue-50 transition-colors">
                        <td class="p-4 font-bold text-blue-600">#${inv.number}</td>
                        <td class="p-4">
                            <div class="font-bold text-gray-800">${inv.customerName}</div>
                            <div class="text-[10px] text-gray-400 truncate w-32">${inv.customerAddress}</div>
                        </td>
                        <td class="p-4 text-xs text-gray-600">${inv.date}</td>
                        <td class="p-4 text-right font-black">LKR ${inv.total.toLocaleString()}.00</td>
                        <td class="p-4 text-center">
                            <span class="px-2 py-1 rounded text-[9px] font-black ${inv.isPaid ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}">
                                ${inv.isPaid ? 'PAID' : 'UNPAID'}
                            </span>
                        </td>
                        <td class="p-4">
                                <button onclick="reEditInvoice('${inv.id}')" class="p-1.5 bg-white border rounded shadow-sm text-blue-600 hover:bg-blue-50" title="Edit & Regenerate">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                                </button>
                                <button onclick="toggleInvoicePaidStatus('${inv.id}', ${inv.isPaid})" 
                                    class="p-1.5 border rounded shadow-sm text-white transition-all ${inv.isPaid ? 'bg-orange-500 border-orange-600 hover:bg-orange-600' : 'bg-green-500 border-green-600 hover:bg-green-600'}" 
                                    title="${inv.isPaid ? 'Mark as Unpaid' : 'Mark as Paid'}">
                                    ${inv.isPaid ? `
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                                    ` : `
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                                    `}
                                </button>
                                <button onclick="deleteInvoice('${inv.id}')" class="p-1.5 bg-red-50 border border-red-200 rounded shadow-sm text-red-600 hover:bg-red-100" title="Delete Invoice">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                </button>
                            </div>
                        </td>
                    </tr>
                `).join('');
            } catch (e) {
                console.error("Error loading history:", e);
                body.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-red-500 font-bold">Failed to load history.</td></tr>';
            }
        };

        window.reEditInvoice = async function (id) {
            try {
                const docSnap = await getDoc(doc(db, `artifacts/${appId}/public/data/invoice_history`, id));
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    switchInvoiceTab('form');

                    document.getElementById('inv-cust-name').value = data.customerName;
                    document.getElementById('inv-cust-address').value = data.customerAddress;
                    document.getElementById('inv-date').value = data.date;
                    document.getElementById('inv-number').value = data.number;
                    document.getElementById('inv-discount').value = data.discount || 0;
                    setInvStatus(data.isPaid);

                    const tbody = document.getElementById('invoice-items-body');
                    tbody.innerHTML = '';
                    data.items.forEach(item => {
                        const tr = document.createElement('tr');
                        tr.className = "border-b hover:bg-gray-50";
                        tr.innerHTML = `
                            <td class="p-2"><input type="text" class="inv-item-desc w-full p-2 border rounded text-sm" value="${item.desc}"></td>
                            <td class="p-2"><input type="number" class="inv-item-qty w-full p-2 border rounded text-sm text-center" value="${item.qty}" oninput="calculateInvoiceTotal()"></td>
                            <td class="p-2"><input type="number" class="inv-item-price w-full p-2 border rounded text-sm text-right" value="${item.price}" oninput="calculateInvoiceTotal()"></td>
                            <td class="p-2 text-right font-bold text-sm inv-item-total">${(item.qty * item.price).toLocaleString()}.00</td>
                            <td class="p-2 text-center text-red-500 cursor-pointer" onclick="this.parentElement.remove(); calculateInvoiceTotal();">&times;</td>
                        `;
                        tbody.appendChild(tr);
                    });
                    calculateInvoiceTotal();
                }
            } catch (e) { console.error("Edit failed", e); }
        };

        window.toggleInvoicePaidStatus = async function (id, currentStatus) {
            try {
                const newStatus = !currentStatus;
                await updateDoc(doc(db, `artifacts/${appId}/public/data/invoice_history`, id), { isPaid: newStatus });
                alert(`Invoice marked as ${newStatus ? 'PAID' : 'UNPAID'}.`);
                loadInvoiceHistory();
            } catch (e) {
                console.error("Update failed:", e);
                alert("Status update failed. Check console.");
            }
        };

        window.deleteInvoice = async function (id) {
            if (!confirm("Are you sure you want to delete this invoice permanently?")) return;
            try {
                await deleteDoc(doc(db, `artifacts/${appId}/public/data/invoice_history`, id));
                alert("Invoice deleted successfully.");
                loadInvoiceHistory();
            } catch (e) {
                console.error("Delete failed:", e);
                alert("Failed to delete invoice.");
            }
        };

        window.setInvStatus = function (isPaid) {
            const btnPaid = document.getElementById('btn-inv-paid');
            const btnUnpaid = document.getElementById('btn-inv-unpaid');
            const val = document.getElementById('inv-status-val');

            val.value = isPaid ? "true" : "false";

            if (isPaid) {
                btnPaid.className = "flex-1 py-1.5 rounded-lg text-[10px] font-black border transition-all bg-green-50 border-green-200 text-green-600 shadow-sm";
                btnUnpaid.className = "flex-1 py-1.5 rounded-lg text-[10px] font-black border transition-all bg-white border-gray-200 text-gray-400";
            } else {
                btnUnpaid.className = "flex-1 py-1.5 rounded-lg text-[10px] font-black border transition-all bg-red-50 border-red-200 text-red-600 shadow-sm";
                btnPaid.className = "flex-1 py-1.5 rounded-lg text-[10px] font-black border transition-all bg-white border-gray-200 text-gray-400";
            }
        };

        window.loadInvoiceCustomers = async function () {
            try {
                const q = query(collection(db, `artifacts/${appId}/public/data/invoice_customers`), orderBy('name', 'asc'));
                const snapshot = await getDocs(q);
                savedCustomers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                const datalist = document.getElementById('inv-customers-list');
                if (datalist) {
                    datalist.innerHTML = savedCustomers.map(c => `<option value="${c.name}">`).join('');
                }
            } catch (e) {
                console.error("Error loading invoice customers:", e);
            }
        };

        window.autoFillCustomerInfo = function () {
            const nameEl = document.getElementById('inv-cust-name');
            const name = nameEl.value;
            const customer = savedCustomers.find(c => c.name === name);
            if (customer) {
                document.getElementById('inv-cust-address').value = customer.address || '';
            }
        };

        window.saveInvoiceSettings = async function () {
            const bankDetails = document.getElementById('inv-sett-bank').value;
            const logoFile = document.getElementById('inv-sett-logo').files[0];

            let logoBase64 = invoiceSettings.logo;

            if (logoFile) {
                logoBase64 = await fileToBase64(logoFile);
            }

            const data = {
                logo: logoBase64,
                bankDetails: bankDetails
            };

            try {
                await setDoc(doc(db, `artifacts/${appId}/public/data/invoice_settings`, 'global'), data);
                invoiceSettings = data;

                // Immediate update of the UI
                const preview = document.getElementById('inv-sett-logo-preview');
                if (preview && invoiceSettings.logo) {
                    preview.innerHTML = `<img src="${invoiceSettings.logo}" class="w-full h-full object-contain">`;
                }

                alert("Branding settings saved to database!");
                document.getElementById('invoice-settings-view').classList.add('hidden');
            } catch (e) {
                console.error("Error saving invoice settings:", e);
                alert("Failed to save settings.");
            }
        };

        function fileToBase64(file) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.readAsDataURL(file);
                reader.onload = () => resolve(reader.result);
                reader.onerror = error => reject(error);
            });
        }

        window.resetInvoiceForm = function () {
            document.getElementById('inv-cust-name').value = '';
            document.getElementById('inv-cust-address').value = '';
            document.getElementById('inv-date').value = getSLDate();
            document.getElementById('inv-number').value = invoiceSettings.nextNumber || 55100;
            document.getElementById('inv-discount').value = '0';
            setInvStatus(false);
            document.getElementById('invoice-items-body').innerHTML = '';
            addInvoiceRow(); // Add one initial empty row
        };

        window.addInvoiceRow = function () {
            const tbody = document.getElementById('invoice-items-body');
            const tr = document.createElement('tr');
            tr.className = "border-b hover:bg-gray-50";
            tr.innerHTML = `
                <td class="p-2"><input type="text" class="inv-item-desc w-full p-2 border rounded text-sm" placeholder="Service description..."></td>
                <td class="p-2"><input type="number" class="inv-item-qty w-full p-2 border rounded text-sm text-center" value="1" oninput="calculateInvoiceTotal()"></td>
                <td class="p-2"><input type="number" class="inv-item-price w-full p-2 border rounded text-sm text-right" value="0" oninput="calculateInvoiceTotal()"></td>
                <td class="p-2 text-right font-bold text-sm inv-item-total">0.00</td>
                <td class="p-2 text-center text-red-500 cursor-pointer" onclick="this.parentElement.remove(); calculateInvoiceTotal();">&times;</td>
            `;
            tbody.appendChild(tr);
        };

        window.calculateInvoiceTotal = function () {
            let subtotal = 0;
            const rows = document.querySelectorAll('#invoice-items-body tr');
            rows.forEach(row => {
                const qty = parseFloat(row.querySelector('.inv-item-qty').value) || 0;
                const price = parseFloat(row.querySelector('.inv-item-price').value) || 0;
                const total = qty * price;
                row.querySelector('.inv-item-total').textContent = total.toLocaleString() + '.00';
                subtotal += total;
            });

            const discount = parseFloat(document.getElementById('inv-discount').value) || 0;
            const grandTotal = subtotal - discount;

            const subtotalEl = document.getElementById('inv-subtotal');
            if (subtotalEl) subtotalEl.textContent = subtotal.toLocaleString() + '.00';
            document.getElementById('inv-grand-total').textContent = 'LKR ' + Math.max(0, grandTotal).toLocaleString() + '.00';
        };

        async function saveCustomerIfNeeded(name, address) {
            if (!name) return;
            const existing = savedCustomers.find(c => c.name === name);
            try {
                if (existing) {
                    if (existing.address !== address) {
                        await updateDoc(doc(db, `artifacts/${appId}/public/data/invoice_customers`, existing.id), { address });
                    }
                } else {
                    await addDoc(collection(db, `artifacts/${appId}/public/data/invoice_customers`), { name, address });
                }
            } catch (e) { console.error("Error saving customer info:", e); }
        }

        window.generateCustomInvoicePDF = async function () {
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: 'a4',
                compress: true
            });

            const custName = document.getElementById('inv-cust-name').value;
            const custAddress = document.getElementById('inv-cust-address').value;
            const invDate = document.getElementById('inv-date').value;
            const invNumber = document.getElementById('inv-number').value;
            const isPaid = document.getElementById('inv-status-val').value === "true";
            const discount = parseFloat(document.getElementById('inv-discount').value) || 0;

            // Aggregate items and total
            const items = [];
            let subtotal = 0;
            const rows = document.querySelectorAll('#invoice-items-body tr');
            rows.forEach(row => {
                const desc = row.querySelector('.inv-item-desc').value;
                const qty = parseFloat(row.querySelector('.inv-item-qty').value) || 0;
                const price = parseFloat(row.querySelector('.inv-item-price').value) || 0;
                if (desc) {
                    items.push({ desc, qty, price });
                    subtotal += (qty * price);
                }
            });
            const grandTotal = subtotal - discount;

            // Save to History
            try {
                await addDoc(collection(db, `artifacts/${appId}/public/data/invoice_history`), {
                    number: invNumber,
                    customerName: custName,
                    customerAddress: custAddress,
                    date: invDate,
                    items: items,
                    subtotal: subtotal,
                    discount: discount,
                    total: grandTotal,
                    isPaid: isPaid,
                    createdAt: serverTimestamp()
                });

                // Only increment if we used the current expected number
                if (invNumber == (invoiceSettings.nextNumber || 55100)) {
                    invoiceSettings.nextNumber = parseInt(invNumber) + 1;
                    await setDoc(doc(db, `artifacts/${appId}/public/data/invoice_settings`, 'global'), invoiceSettings);
                }

                // Refresh history view if it was already open or for next view
                if (typeof loadInvoiceHistory === 'function') loadInvoiceHistory();
            } catch (e) {
                console.error("History save failed:", e);
                alert("Error saving invoice history. Check console.");
            }

            // Save customer details for next time
            await saveCustomerIfNeeded(custName, custAddress);

            // High Fidelity Styling - Vector Based
            const accentColor = [0, 48, 96];

            // Header Background
            pdf.setFillColor(...accentColor);
            pdf.rect(0, 0, 210, 45, 'F');

            // Logo with shadowing effect (subtle)
            if (invoiceSettings.logo) {
                try {
                    pdf.setFillColor(255, 255, 255);
                    pdf.roundedRect(12, 8, 30, 30, 3, 3, 'F');
                    pdf.addImage(invoiceSettings.logo, 'PNG', 15, 11, 24, 24);
                } catch (e) { console.error("Logo error", e); }
            }

            // Status Badge rendered later in main content area

            // Company Info (Right Aligned)
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(22);
            pdf.setFont("helvetica", "bold");
            pdf.text(COMPANY.name, 195, 18, { align: "right" });

            pdf.setFontSize(9);
            pdf.setFont("helvetica", "normal");
            pdf.text(COMPANY.address1, 195, 26, { align: "right" });
            pdf.text(COMPANY.address2 + " " + COMPANY.address3, 195, 30, { align: "right" });
            pdf.setFont("helvetica", "bold");
            pdf.text(COMPANY.email, 195, 36, { align: "right" });

            // Main Content Area
            pdf.setTextColor(...accentColor);
            pdf.setFontSize(40);
            pdf.setFont("helvetica", "bold");
            pdf.text("INVOICE", 15, 75);

            // Status Badge next to "INVOICE"
            const statusLabel = isPaid ? "PAID" : "UNPAID";
            const badgeColor = isPaid ? [40, 180, 40] : [200, 40, 40];
            const invoiceTextWidth = pdf.getTextWidth("INVOICE");
            const badgeX = 15 + invoiceTextWidth + 8; // Offset from text end
            const badgeY = 62; // Aligned near top of text height
            const badgeWidth = pdf.getTextWidth(statusLabel) + 10;
            const badgeHeight = 8;

            pdf.setFillColor(...badgeColor);
            pdf.roundedRect(badgeX, badgeY, badgeWidth, badgeHeight, 1.5, 1.5, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(14);
            pdf.text(statusLabel, badgeX + badgeWidth / 2, badgeY + badgeHeight / 2 + 2, { align: "center" });

            // Invoice Meta (Floating Box Design)
            pdf.setDrawColor(230, 230, 230);
            pdf.setLineWidth(0.5);
            pdf.line(160, 60, 195, 60);

            pdf.setFontSize(10);
            pdf.setTextColor(120, 120, 120);
            pdf.setFont("helvetica", "normal");
            pdf.text("Invoice Number", 195, 68, { align: "right" });
            pdf.setTextColor(40, 40, 40);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(14);
            pdf.text(invNumber, 195, 75, { align: "right" });

            pdf.setFontSize(10);
            pdf.setTextColor(120, 120, 120);
            pdf.setFont("helvetica", "normal");
            pdf.text("Date of Issue", 195, 85, { align: "right" });
            pdf.setTextColor(40, 40, 40);
            pdf.setFont("helvetica", "bold");
            pdf.text(invDate, 195, 90, { align: "right" });

            // Bill To Section
            pdf.setTextColor(...accentColor);
            pdf.setFontSize(12);
            pdf.setFont("helvetica", "bold");
            pdf.text("BILL TO:", 15, 105);

            pdf.setDrawColor(...accentColor);
            pdf.setLineWidth(0.8);
            pdf.line(15, 107, 35, 107);

            pdf.setTextColor(60, 60, 60);
            pdf.setFontSize(14);
            pdf.setFont("helvetica", "bold");
            pdf.text(custName || "Valued Customer", 15, 117);

            pdf.setFontSize(10);
            pdf.setFont("helvetica", "normal");
            pdf.setTextColor(100, 100, 100);
            const addrLines = pdf.splitTextToSize(custAddress || "No address provided", 80);
            pdf.text(addrLines, 15, 124);

            // TABLE SECTION
            let y = 145;
            // Header
            pdf.setFillColor(...accentColor);
            pdf.rect(15, y, 180, 10, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(10);
            pdf.setFont("helvetica", "bold");
            pdf.text("DESCRIPTION", 20, y + 6.5);
            pdf.text("QTY", 125, y + 6.5, { align: "center" });
            pdf.text("UNIT PRICE", 155, y + 6.5, { align: "right" });
            pdf.text("AMOUNT", 190, y + 6.5, { align: "right" });

            y += 10;
            pdf.setTextColor(40, 40, 40);
            pdf.setFont("helvetica", "normal");
            // PDF items loop
            rows.forEach((row, index) => {
                const desc = row.querySelector('.inv-item-desc').value;
                const qty = parseFloat(row.querySelector('.inv-item-qty').value) || 0;
                const price = parseFloat(row.querySelector('.inv-item-price').value) || 0;
                const total = qty * price;

                // Alternate row background for readability
                if (index % 2 === 0) {
                    pdf.setFillColor(250, 252, 255);
                    pdf.rect(15, y, 180, 10, 'F');
                }

                pdf.text(desc || "-", 20, y + 6.5);
                pdf.text(qty.toString(), 125, y + 6.5, { align: "center" });
                pdf.text(price.toLocaleString() + ".00", 155, y + 6.5, { align: "right" });
                pdf.text(total.toLocaleString() + ".00", 190, y + 6.5, { align: "right" });

                pdf.setDrawColor(240, 240, 240);
                pdf.setLineWidth(0.1);
                pdf.line(15, y + 10, 195, y + 10);

                y += 10;
                if (y > 250) { pdf.addPage(); y = 20; }
            });

            // Summary Section
            y += 5;
            pdf.setDrawColor(...accentColor);
            pdf.setLineWidth(0.5);
            pdf.line(130, y, 195, y);

            y += 8;
            pdf.setFontSize(10);
            pdf.setFont("helvetica", "normal");
            pdf.setTextColor(120, 120, 120);
            pdf.text("SUBTOTAL:", 130, y);
            pdf.setTextColor(40, 40, 40);
            pdf.text("LKR " + subtotal.toLocaleString() + ".00", 195, y, { align: "right" });

            if (discount > 0) {
                y += 6;
                pdf.setTextColor(120, 120, 120);
                pdf.text("DISCOUNT:", 130, y);
                pdf.setTextColor(200, 40, 40);
                pdf.text("- LKR " + discount.toLocaleString() + ".00", 195, y, { align: "right" });
            }

            y += 8;
            pdf.setFontSize(11);
            pdf.setFont("helvetica", "bold");
            pdf.setTextColor(120, 120, 120);
            pdf.text("GRAND TOTAL:", 115, y);

            pdf.setTextColor(...accentColor);
            pdf.setFontSize(18);
            pdf.text("LKR " + Math.max(0, grandTotal).toLocaleString() + ".00", 195, y, { align: "right" });

            // Payment & Bank Details
            y += 25;
            if (y > 230) { pdf.addPage(); y = 30; }

            // Decorative Box for Bank Details
            pdf.setFillColor(245, 248, 255);
            pdf.roundedRect(15, y, 100, 35, 2, 2, 'F');

            pdf.setTextColor(...accentColor);
            pdf.setFontSize(10);
            pdf.setFont("helvetica", "bold");
            pdf.text("PAYMENT INFORMATION", 20, y + 8);

            pdf.setTextColor(80, 80, 80);
            pdf.setFontSize(9);
            pdf.setFont("helvetica", "normal");
            const bankLines = pdf.splitTextToSize(invoiceSettings.bankDetails || "Contact administrator for bank details.", 90);
            pdf.text(bankLines, 20, y + 15);

            // Notes / Terms
            // Removed as per request

            // Signature Area
            // Removed as per request

            // Footer Branding
            pdf.setFillColor(...accentColor);
            pdf.rect(0, 287, 210, 10, 'F');
            pdf.setTextColor(255, 255, 255);
            pdf.setFontSize(8);
            pdf.text("Powered by Stopwash Management System • www.stopwash.lk", 105, 293, { align: "center" });

            // File Naming: CLIENT NAME X STOPWASH - Invoice - Date
            const formattedDateFilename = getFormattedDateForFilename(invDate);
            const fileName = `${(custName || 'CLIENT').toUpperCase()} X STOPWASH - Invoice - ${formattedDateFilename}.pdf`;
            pdf.save(fileName);
        };

        function getFormattedDateForFilename(dateStr) {
            try {
                const date = new Date(dateStr);
                const day = date.getDate();
                const month = date.toLocaleString('en-US', { month: 'short' });
                const year = date.getFullYear();

                const getOrdinal = (n) => {
                    const s = ["th", "st", "nd", "rd"];
                    const v = n % 100;
                    return n + (s[(v - 20) % 10] || s[v] || s[0]);
                };

                return `${getOrdinal(day)} ${month} ${year}`;
            } catch (e) {
                return dateStr;
            }
        }

        window.toggleInvoiceSettings = function () {
            const el = document.getElementById('invoice-settings-view');
            el.classList.toggle('hidden');
            if (!el.classList.contains('hidden')) {
                document.getElementById('inv-sett-bank').value = invoiceSettings.bankDetails || "";
            }
        };

        initializeAppAndAuth();
    