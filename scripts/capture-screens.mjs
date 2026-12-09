import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9222;
const SCREENSHOT_DIR = path.resolve('screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('🚀 Launching Headless Chrome for High-Res UI Screen Captures...');

  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--window-size=1920,1080',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--allow-running-insecure-content',
    '--hide-scrollbars',
    'http://localhost:3000/index.html'
  ], { stdio: 'ignore' });

  // Wait for Chrome remote debugging to be ready
  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json`);
      const tabs = await res.json();
      if (tabs && tabs.length > 0 && tabs[0].webSocketDebuggerUrl) {
        wsUrl = tabs[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) {
      // Chrome still starting up
    }
    await sleep(400);
  }

  if (!wsUrl) {
    console.error('❌ Could not connect to Chrome DevTools Protocol on port', PORT);
    chromeProc.kill();
    process.exit(1);
  }

  console.log('🔗 Connected to Chrome DevTools Protocol:', wsUrl);

  const ws = new WebSocket(wsUrl);
  let msgId = 1;
  const pendingRequests = new Map();

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pendingRequests.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pendingRequests.has(data.id)) {
      const { resolve, reject } = pendingRequests.get(data.id);
      pendingRequests.delete(data.id);
      if (data.error) {
        reject(data.error);
      } else {
        resolve(data.result);
      }
    }
  };

  await new Promise((resolve) => {
    ws.onopen = resolve;
  });

  await sendCommand('Page.enable');
  await sendCommand('Runtime.enable');

  async function evaluate(expression) {
    const result = await sendCommand('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    return result.result?.value;
  }

  async function captureScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', {
      format: 'png',
      quality: 100,
      fromSurface: true
    });
    const filePath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
    console.log(`📸 Saved screenshot: ${filename} (${(fs.statSync(filePath).size / 1024).toFixed(1)} KB)`);
    return filePath;
  }

  try {
    // 1. Wait for landing page to render
    console.log('⏳ Waiting for 3D Earth landing page & WebGL...');
    await sleep(3500);

    // Capture 1: Landing Page
    await captureScreenshot('01_landing_page_3d_earth.png');

    // 2. Click "Explore Map" to transition into 3D GIS Map
    console.log('🗺️ Transitioning to 3D Cadastral Map View...');
    await evaluate(`
      const btnSkip = document.getElementById('btn-skip-to-map');
      if (btnSkip) btnSkip.click();
    `);
    // Wait for MapLibre tiles and layers to load
    await sleep(4000);

    // Capture 2: Main 3D Cadastral Map
    await captureScreenshot('02_cadastral_map_main_workspace.png');

    // 3. Select a cadastral parcel to open Parcel Inspector Drawer
    console.log('📋 Inspecting Cadastral Parcel (Tata Steel / ULPIN)...');
    await evaluate(`
      if (window.cadastralData && window.cadastralData.features.length > 0) {
        window.selectParcel(window.cadastralData.features[0].id);
      }
    `);
    await sleep(1500);

    // Capture 3: Parcel Inspector Drawer
    await captureScreenshot('03_parcel_inspector_drawer.png');

    // 4. Close inspector and open ULPIN Minting Modal
    console.log('🏛️ Opening DoLR ULPIN Generation & Minting Modal...');
    await evaluate(`
      document.getElementById('parcel-inspector')?.classList.add('closed');
      const btnMint = document.getElementById('btn-mint-ulpin');
      if (btnMint) btnMint.click();
    `);
    await sleep(1500);

    // Capture 4: ULPIN Minting Modal
    await captureScreenshot('04_ulpin_minting_modal.png');

    // 5. Close Modal and trigger Pan-India Location Inspector
    console.log('📍 Opening Pan-India Reverse Geocoding Location Inspector...');
    await evaluate(`
      document.getElementById('registry-modal')?.classList.add('hidden');
      document.getElementById('mint-panel')?.classList.add('hidden');
      if (typeof window.inspectLocation === 'function') {
        window.inspectLocation({
          lng: 77.2090,
          lat: 28.6139,
          point: { x: 500, y: 400 }
        });
      }
    `);
    await sleep(2000);

    // Capture 5: Location Inspector
    await captureScreenshot('05_pan_india_location_inspector.png');

    // 6. Open Cadastral Registry Directory Table
    console.log('📊 Opening ULPIN Registry Directory Table...');
    await evaluate(`
      document.getElementById('location-inspector')?.classList.add('closed');
      const btnReg = document.getElementById('btn-view-registry');
      if (btnReg) btnReg.click();
    `);
    await sleep(1500);

    // Capture 6: Registry Table
    await captureScreenshot('06_cadastral_registry_table.png');

    console.log('✅ All UI screenshots successfully captured in ./screenshots/ directory!');
  } catch (err) {
    console.error('Error during capture:', err);
  } finally {
    ws.close();
    chromeProc.kill();
  }
}

main();

