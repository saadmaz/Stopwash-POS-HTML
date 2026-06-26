const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', err => console.log('PAGE ERROR:', err));
    
    console.log("--- Checking SWOMS2.0.html elements ---");
    try {
        await page.goto('file:///Users/thalalizzath/Downloads/Stopwash%20System/SWOMS2.0.html');
        const elements = await page.evaluate(() => {
            return {
                'main-app-content': !!document.getElementById('main-app-content'),
                'passcode-modal': !!document.getElementById('passcode-modal'),
                'stock-checker-modal': !!document.getElementById('stock-checker-modal'),
                'menu-hr-management': !!document.getElementById('menu-hr-management'),
                'hr-menu-container': !!document.getElementById('hr-menu-container'),
                'mobile-hr-container': !!document.getElementById('mobile-hr-container'),
            };
        });
        console.log("Elements present:", elements);
    } catch(e) {
        console.error(e);
    }

    await browser.close();
})();
