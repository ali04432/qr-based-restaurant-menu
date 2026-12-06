const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('  TableTap 3D Food Viewer Integration Test Suite');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

let passedTests = 0;
let totalTests = 0;

function test(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✅ PASS: ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(err);
  }
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// ── Test 1: Verify all replacement & retained GLB models individually + SHA-256 integrity
const exactReplacementModels = [
  { name: 'wagyu_beef_steak.glb', expectedBytes: 83109000 },
  { name: 'braised_lamb_shank.glb', expectedBytes: 114748644 },
  { name: 'pan_seared_salmon.glb', expectedBytes: 71536404 },
];

exactReplacementModels.forEach((m) => {
  test(`Replacement GLB "${m.name}" matches original size (${m.expectedBytes} B) & SHA-256 across api/web`, () => {
    const origPath = path.join('apps', 'api', 'public', 'models', 'originals', m.name);
    const apiPath = path.join('apps', 'api', 'public', 'models', m.name);
    const webPath = path.join('apps', 'web', 'public', 'models', m.name);
    assert(fs.existsSync(origPath), `Missing original: ${origPath}`);
    assert(fs.existsSync(apiPath), `Missing api model: ${apiPath}`);
    assert(fs.existsSync(webPath), `Missing web model: ${webPath}`);

    const origBuf = fs.readFileSync(origPath);
    const apiBuf = fs.readFileSync(apiPath);
    const webBuf = fs.readFileSync(webPath);

    assert.strictEqual(origBuf.length, m.expectedBytes, `Original size mismatch: ${origBuf.length}`);
    assert.strictEqual(apiBuf.length, m.expectedBytes, `API size mismatch: ${apiBuf.length}`);
    assert.strictEqual(webBuf.length, m.expectedBytes, `Web size mismatch: ${webBuf.length}`);

    const origHash = sha256(origPath);
    assert.strictEqual(sha256(apiPath), origHash, 'API SHA-256 mismatch');
    assert.strictEqual(sha256(webPath), origHash, 'Web SHA-256 mismatch');

    const magic = apiBuf.toString('utf8', 0, 4);
    const ver = apiBuf.readUInt32LE(4);
    const declaredLen = apiBuf.readUInt32LE(8);
    assert.strictEqual(magic, 'glTF', `Invalid magic header: ${magic}`);
    assert.strictEqual(ver, 2, `Invalid version: ${ver}`);
    assert.strictEqual(declaredLen, apiBuf.length, `Length mismatch: declared ${declaredLen} vs actual ${apiBuf.length}`);
  });
});

const models = [
  { name: 'avocado.glb', expectedMinSize: 8000000 },
  { name: 'silver_sapoon_burger.glb', expectedMinSize: 800000 },
];

models.forEach((m) => {
  test(`Retained GLB model "${m.name}" exists and is valid glTF 2.0 binary`, () => {
    const apiPath = path.join('apps', 'api', 'public', 'models', m.name);
    const webPath = path.join('apps', 'web', 'public', 'models', m.name);
    assert(fs.existsSync(apiPath), `File must exist in api: ${apiPath}`);
    assert(fs.existsSync(webPath), `File must exist in web: ${webPath}`);

    const buf = fs.readFileSync(apiPath);
    assert(buf.length >= m.expectedMinSize, `File size too small: ${buf.length}`);
    const magic = buf.toString('utf8', 0, 4);
    const ver = buf.readUInt32LE(4);
    const declaredLen = buf.readUInt32LE(8);
    assert.strictEqual(magic, 'glTF', `Invalid magic header: ${magic}`);
    assert.strictEqual(ver, 2, `Invalid version: ${ver}`);
    assert.strictEqual(declaredLen, buf.length, `Length mismatch: declared ${declaredLen} vs actual ${buf.length}`);
  });
});

// ── Test 2: Verify Express static model serving configuration
test('Express app configures static model serving with correct headers and dual routes', () => {
  const appSrc = fs.readFileSync('apps/api/src/app.ts', 'utf8');
  assert(appSrc.includes("app.use('/models', express.static"), 'Must mount /models');
  assert(appSrc.includes("app.use('/api/models', express.static"), 'Must mount /api/models');
  assert(appSrc.includes('model/gltf-binary'), 'Must set glb MIME type');
  assert(appSrc.includes('Access-Control-Allow-Origin'), 'Must set CORS header');
  assert(appSrc.includes('Cross-Origin-Resource-Policy'), 'Must set CORP header');
});

// ── Test 3: Verify Next.js rewrites proxy /models/* to backend
test('Next.js config contains rewrite proxy for /models/:path*', () => {
  const nextConfigSrc = fs.readFileSync('apps/web/next.config.js', 'utf8');
  assert(nextConfigSrc.includes("source: '/models/:path*'"), 'Must rewrite /models/:path*');
  assert(nextConfigSrc.includes("destination: `${apiInternal}/models/:path*`"), 'Must point to API internal models');
});

// ── Test 4: Verify Model3DViewer features & controls
const viewerSrc = fs.readFileSync('apps/web/src/components/customer/Model3DViewer.tsx', 'utf8');

test('Model3DViewer configures slow automatic turntable rotation', () => {
  assert(viewerSrc.includes('auto-rotate'), 'Must have auto-rotate attribute');
  assert(viewerSrc.includes('rotation-per-second="25deg"'), 'Must specify slow majestic 25deg/s rotation');
  assert(viewerSrc.includes('auto-rotate-delay="0"'), 'Must start rotation immediately on load');
});

test('Model3DViewer supports mouse drag & mobile touch rotation', () => {
  assert(viewerSrc.includes('camera-controls'), 'Must enable camera controls');
  assert(viewerSrc.includes('touch-action="pan-y"'), 'Must configure touch-action for mobile scrolling and touch rotation');
  assert(viewerSrc.includes('interpolation-decay="150"'), 'Must configure smooth inertial damping');
});

test('Model3DViewer implements bounding-box framing and smooth zoom controls', () => {
  assert(viewerSrc.includes('handleZoomIn'), 'Must implement handleZoomIn');
  assert(viewerSrc.includes('handleZoomOut'), 'Must implement handleZoomOut');
  assert(viewerSrc.includes('mv.zoom(1)'), 'Must call mv.zoom(1) for zoom in');
  assert(viewerSrc.includes('mv.zoom(-1)'), 'Must call mv.zoom(-1) for zoom out');
  assert(viewerSrc.includes('getDimensions'), 'Must compute model dimensions for complete framing');
  assert(viewerSrc.includes('getBoundingBoxCenter'), 'Must center camera target on bounding box center');
  assert(viewerSrc.includes('minCameraOrbit'), 'Must guard min camera distance');
  assert(viewerSrc.includes('maxCameraOrbit'), 'Must guard max camera distance');
});

test('Model3DViewer provides a reset camera/view control', () => {
  assert(viewerSrc.includes('handleResetView'), 'Must implement handleResetView');
  assert(viewerSrc.includes('frameCompleteModel(mv, true)'), 'Must reset camera to complete bounding framing');
  assert(viewerSrc.includes('jumpCameraToGoal'), 'Must jump camera to default goal');
  assert(viewerSrc.includes('RotateCcw'), 'Must display RotateCcw icon in control bar');
});

test('Model3DViewer enforces Android-only AR and disables iOS Quick Look / Desktop AR', () => {
  assert(viewerSrc.includes("isAndroid ? 'webxr scene-viewer' : undefined"), 'Must enable WebXR/Scene Viewer only on Android');
  assert(!viewerSrc.includes('quick-look'), 'Must NOT configure quick-look on model-viewer');
  assert(!viewerSrc.includes('ios-src'), 'Must NOT configure ios-src on model-viewer');
  const arDetSrc = fs.readFileSync('apps/web/src/utils/arDetection.ts', 'utf8');
  assert(arDetSrc.includes('quickLook: false'), 'Must disable Quick Look in arDetection');
  assert(arDetSrc.includes('markerAr: false'), 'Must disable Marker/QR AR fallback in arDetection');
});

test('Model3DViewer configures appropriate lighting, shadows, and color tone-mapping', () => {
  assert(viewerSrc.includes('environment-image="neutral"'), 'Must use neutral studio lighting');
  assert(viewerSrc.includes('shadow-intensity="1.5"'), 'Must configure grounding shadows');
  assert(viewerSrc.includes('shadow-softness="0.75"'), 'Must configure soft shadow edges');
  assert(viewerSrc.includes('exposure="1.05"'), 'Must configure balanced exposure');
  assert(viewerSrc.includes('tone-mapping="commerce"'), 'Must use commerce tone-mapping for realistic food colors');
});

test('Model3DViewer provides loading progress indicator and graceful error recovery', () => {
  assert(viewerSrc.includes('animate-spin rounded-full border-3 border-amber-500'), 'Must show golden spinner');
  assert(viewerSrc.includes('Loading 3D Food Model…'), 'Must show loading label');
  assert(viewerSrc.includes('loadProgress'), 'Must track loading progress');
  assert(viewerSrc.includes('Failed to load 3D model'), 'Must show error message');
  assert(viewerSrc.includes('Retry Loading'), 'Must have retry button');
  assert(viewerSrc.includes('retry=${retryKey}'), 'Must cache-bust modelUrl only on explicit retry');
  assert(viewerSrc.includes('STALL_TIMEOUT_MS'), 'Must guard against stalled loads');
});

test('Model3DViewer preserves sample disclaimer for avocado.glb and not real dishes', () => {
  assert(viewerSrc.includes('modelUrl?.includes(\'avocado.glb\')'), 'Must detect avocado.glb as sample');
  assert(viewerSrc.includes('Sample model – not the actual dish'), 'Must show sample badge');
});

// ── Test 5: Verify multi-item isolation and website integration
const pageSrc = fs.readFileSync('apps/web/src/app/menu/item/[id]/page.tsx', 'utf8');

test('FoodDetailsPage isolates AR assets between dish selections (no model leakage)', () => {
  assert(pageSrc.includes('setArAsset(null)'), 'Must reset arAsset state when loading or switching dishes');
  assert(pageSrc.includes('defaultMode="3d"'), 'Must open directly in interactive 3D mode when model exists');
  assert(pageSrc.includes('3D view coming soon'), 'Must show coming soon fallback for items without 3D models');
});

test('FoodDetailsPage preserves Add to Cart, quantity, and ordering flow', () => {
  assert(pageSrc.includes('handleAddToCart'), 'Must preserve handleAddToCart');
  assert(pageSrc.includes('increaseQuantity'), 'Must preserve quantity increment');
  assert(pageSrc.includes('decreaseQuantity'), 'Must preserve quantity decrement');
  assert(pageSrc.includes('special-instructions'), 'Must preserve customer special instructions');
});

// ── Test 6: Verify mock menu data & presentation-layer mapping safeguards
const mockSrc = fs.readFileSync('apps/web/src/data/mockMenuData.ts', 'utf8');
const menuServiceSrc = fs.readFileSync('apps/web/src/services/menu.service.ts', 'utf8');
const adminArSrc = fs.readFileSync('apps/web/src/app/admin/ar/page.tsx', 'utf8');

test('mockMenuData maps Wagyu Steak, Salmon, and Burger accurately without assigning Food Table Diorama to Lamb Shank', () => {
  assert(mockSrc.includes('/models/wagyu_beef_steak.glb'), 'Must have wagyu model in mock');
  assert(mockSrc.includes('/models/pan_seared_salmon.glb'), 'Must have salmon model in mock');
  assert(mockSrc.includes('/models/silver_sapoon_burger.glb'), 'Must retain burger model in mock');
  assert(!mockSrc.includes('/models/braised_lamb_shank.glb'), 'Must NOT assign Food Table Diorama GLB to Braised Lamb Shank in mockMenuData');
  assert(mockSrc.includes("name: 'Braised Lamb Shank'"), 'Must preserve Braised Lamb Shank menu item for ordering');
});

test('menu.service.ts and FoodDetailsPage suppress mismatched Food Table Diorama presentation on dish pages', () => {
  assert(menuServiceSrc.includes('braised_lamb_shank.glb'), 'menu.service must guard against braided_lamb_shank/Diorama DB mapping');
  assert(pageSrc.includes('braised_lamb_shank.glb'), 'FoodDetailsPage must guard against Diorama presentation on lamb dish');
});

test('Admin AR provides standalone non-orderable Food Table Diorama 3D showcase preview', () => {
  assert(adminArSrc.includes('Food Table Diorama'), 'Admin AR must include Food Table Diorama standalone preview');
  assert(adminArSrc.includes('/models/braised_lamb_shank.glb'), 'Admin AR standalone preview must load exact 114,748,644-byte GLB');
});

test('Next.js config configures 24-hour Cache-Control for /models/:path*', () => {
  const nextConfigSrc = fs.readFileSync('apps/web/next.config.js', 'utf8');
  assert(nextConfigSrc.includes("source: '/models/:path*'"), 'Must configure /models/:path*');
  assert(nextConfigSrc.includes('public, max-age=86400'), 'Must set Cache-Control: public, max-age=86400');
});

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log(`Results: ${passedTests}/${totalTests} tests passed`);
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

if (passedTests !== totalTests) {
  process.exit(1);
}

