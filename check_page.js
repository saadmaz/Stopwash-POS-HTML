const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', err => console.log('PAGE ERROR:', err));
    
    console.log("--- SWOMS2.0.html ---");
    try {
        await page.goto('file:///Users/thalalizzath/Downloads/Stopwash%20System/SWOMS2.0.html');
        await page.waitForTimeout(2000); // 2 sec for JS to run
    } catch(e) {
        console.error(e);
    }
    
    console.log("--- SWOMS1.9.html ---");
    try {
        await page.goto('file:///Users/thalalizzath/Downloads/Stopwash%20System/SWOMS1.9.html');
        await page.waitForTimeout(2000);
    } catch(e) {
        console.error(e);
    }

    await browser.close();
})();
