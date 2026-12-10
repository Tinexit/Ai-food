const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const OUT_DIR = path.resolve(__dirname, '../models/reports/screenshots');
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

async function run() {
  console.log('Launching browser...');
  const browser = await puppeteer.launch({
    headless: 'new',
    defaultViewport: { width: 1366, height: 850, deviceScaleFactor: 2 },
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  
  // 1. Landing Page
  console.log('Navigating to http://localhost:3000 ...');
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1500)));
  
  const landingPath = path.join(OUT_DIR, '01_homepage_upload.png');
  await page.screenshot({ path: landingPath, fullPage: false });
  console.log(`Saved: ${landingPath}`);

  // 2. Open Camera Modal
  console.log('Triggering camera modal...');
  const cameraBtn = await page.evaluateHandle(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.find(b => b.textContent && (b.textContent.includes('Camera') || b.textContent.includes('कैमरा')));
  });

  if (cameraBtn) {
    await cameraBtn.asElement()?.click();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1000)));
    const cameraPath = path.join(OUT_DIR, '02_camera_modal.png');
    await page.screenshot({ path: cameraPath, fullPage: false });
    console.log(`Saved: ${cameraPath}`);

    // Close camera modal (click X button or escape)
    await page.keyboard.press('Escape');
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
  }

  // 3. Upload Fresh Apple
  console.log('Uploading fresh apple...');
  const freshAppleFile = path.resolve(__dirname, '../datasets/processed/classification_split/test/fresh_apple/fresh_apple_0006.jpg');
  const fileInput = await page.$('input[type="file"]');
  if (fileInput) {
    await fileInput.uploadFile(freshAppleFile);
    console.log('File selected, waiting for results dashboard...');
    
    // Wait for result cards to appear
    await page.waitForFunction(() => {
      return document.body.innerText.includes('Apple') || document.body.innerText.includes('सेब') || document.body.innerText.includes('Quality Score');
    }, { timeout: 15000 });

    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 2000)));

    const freshResultsPath = path.join(OUT_DIR, '03_results_fresh_apple.png');
    await page.screenshot({ path: freshResultsPath, fullPage: true });
    console.log(`Saved: ${freshResultsPath}`);

    // Capture Grad-CAM section / closeup
    const gradcamBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.find(b => b.textContent && b.textContent.includes('Grad-CAM Heatmap'));
    });
    if (gradcamBtn) {
      await gradcamBtn.asElement()?.click();
      await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 800)));
    }
    const gradcamPath = path.join(OUT_DIR, '04_gradcam_active_view.png');
    await page.screenshot({ path: gradcamPath, fullPage: true });
    console.log(`Saved: ${gradcamPath}`);

    // Toggle Hindi
    const hiBtn = await page.evaluateHandle(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.find(b => b.textContent && b.textContent.includes('हिन्दी'));
    });
    if (hiBtn) {
      await hiBtn.asElement()?.click();
      await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1000)));
      const hindiPath = path.join(OUT_DIR, '05_hindi_localized_results.png');
      await page.screenshot({ path: hindiPath, fullPage: true });
      console.log(`Saved: ${hindiPath}`);
    }
  }

  // 4. Test Rotten Produce
  console.log('Testing Rotten produce...');
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 1000)));
  const rottenFile = path.resolve(__dirname, '../datasets/processed/classification_split/test/rotten_apple/rotten_apple_0005.jpg');
  const fileInput2 = await page.$('input[type="file"]');
  if (fileInput2) {
    await fileInput2.uploadFile(rottenFile);
    console.log('Rotten file selected, waiting for results...');
    await page.waitForFunction(() => {
      return document.body.innerText.includes('Rotten') || document.body.innerText.includes('सड़ा') || document.body.innerText.includes('Defective') || document.body.innerText.includes('Quality Score');
    }, { timeout: 15000 });

    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 2000)));
    const rottenPath = path.join(OUT_DIR, '06_results_rotten_apple.png');
    await page.screenshot({ path: rottenPath, fullPage: true });
    console.log(`Saved: ${rottenPath}`);
  }

  await browser.close();
  console.log('All screenshots captured successfully!');
}

run().catch(err => {
  console.error('Error during screenshot capture:', err);
  process.exit(1);
});
