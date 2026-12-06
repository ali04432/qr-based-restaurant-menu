/**
 * Cross-Platform AR Capability Detection System
 * Evaluates hardware, OS, browser, WebGL, WebRTC, and AR features
 * dynamically without relying purely on User-Agent sniffing.
 */

export type OperatingSystem = 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'other';
export type BrowserName = 'safari' | 'chrome' | 'firefox' | 'samsung' | 'edge' | 'other';
export type ArMode = 'scene-viewer' | 'quick-look' | 'marker-webar' | '3d-fallback';

export interface PlatformDetails {
  os: OperatingSystem;
  browser: BrowserName;
  isMobile: boolean;
  isTablet: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isDesktop: boolean;
  userAgent: string;
}

export interface ArCapabilities {
  webgl: boolean;
  webgl2: boolean;
  webrtc: boolean;
  cameraAvailable: boolean;
  cameraPermission: 'prompt' | 'granted' | 'denied' | 'unsupported';
  quickLook: boolean;
  sceneViewer: boolean;
  webxrAr: boolean;
  markerAr: boolean;
}

export interface ArResolution {
  platform: PlatformDetails;
  capabilities: ArCapabilities;
  recommendedMode: ArMode;
  availableModes: ArMode[];
  reason: string;
}

/**
 * Detect platform and browser details safely (SSR-compatible).
 */
export function getPlatformDetails(): PlatformDetails {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      os: 'other',
      browser: 'other',
      isMobile: false,
      isTablet: false,
      isIOS: false,
      isAndroid: false,
      isDesktop: true,
      userAgent: '',
    };
  }

  const ua = navigator.userAgent || '';
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || '';

  // iPad on iOS 13+ reports 'MacIntel' with touch points > 1
  const isIPad =
    /iPad/.test(ua) ||
    (platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);

  const isIPhone = /iPhone|iPod/.test(ua);
  const isIOS = isIPhone || isIPad;
  const isAndroid = /Android/.test(ua);
  const isMobile = isIPhone || (isAndroid && /Mobile/.test(ua));
  const isTablet = isIPad || (isAndroid && !/Mobile/.test(ua));
  const isDesktop = !isMobile && !isTablet;

  let os: OperatingSystem = 'other';
  if (isIOS) os = 'ios';
  else if (isAndroid) os = 'android';
  else if (/Mac/.test(platform) || /Macintosh/.test(ua)) os = 'macos';
  else if (/Win/.test(platform) || /Windows/.test(ua)) os = 'windows';
  else if (/Linux/.test(platform) || /Linux/.test(ua)) os = 'linux';

  let browser: BrowserName = 'other';
  if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
  else if (/Edg/i.test(ua)) browser = 'edge';
  else if (/CriOS|Chrome/i.test(ua) && !/Edge|Edg|OPR/i.test(ua)) browser = 'chrome';
  else if (/Safari/i.test(ua) && !/Chrome|CriOS|Android/i.test(ua)) browser = 'safari';

  return {
    os,
    browser,
    isMobile,
    isTablet,
    isIOS,
    isAndroid,
    isDesktop,
    userAgent: ua,
  };
}

/**
 * Test WebGL and WebGL2 hardware context creation.
 */
export function checkWebGLSupport(): { webgl: boolean; webgl2: boolean } {
  if (typeof window === 'undefined') return { webgl: false, webgl2: false };
  try {
    const canvas = document.createElement('canvas');
    const gl2 = !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
    const gl1 = !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
    return { webgl: gl1 || gl2, webgl2: gl2 };
  } catch {
    return { webgl: false, webgl2: false };
  }
}

/**
 * Check if WebRTC getUserMedia is available in the current browser context.
 */
export function checkWebRtcSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
}

/**
 * Check Apple Quick Look support.
 * Disabled intentionally: AR is restricted to supported Android devices only.
 * iPhone/iOS devices use the full interactive 3D GLB viewer without AR.
 */
export function checkQuickLookSupport(_isIOS: boolean): boolean {
  return false;
}

/**
 * Asynchronously query camera permission without prompting the user.
 */
export async function queryCameraPermission(): Promise<'prompt' | 'granted' | 'denied' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return 'unsupported';
  }

  try {
    const status = await navigator.permissions.query({ name: 'camera' as any });
    return status.state;
  } catch {
    return 'unsupported';
  }
}

/**
 * Check if video input devices exist on the system.
 */
export async function checkCameraAvailability(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return false;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((d) => d.kind === 'videoinput');
  } catch {
    return false;
  }
}

/**
 * Check WebXR immersive-ar session support.
 */
export async function checkWebXrArSupport(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !('xr' in navigator) ||
    typeof (navigator as any).xr?.isSessionSupported !== 'function'
  ) {
    return false;
  }

  try {
    return await (navigator as any).xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

/**
 * Comprehensive cross-platform 3D/AR capability evaluation.
 * - Android: Interactive 3D viewer + Android-only AR (Scene Viewer / WebXR) using the original GLB.
 * - iPhone / iOS: Full interactive 3D GLB viewer, NO AR.
 * - Desktop: Full interactive 3D GLB viewer, NO AR button or QR fallback.
 */
export async function detectArCapabilities(options?: {
  modelUrl?: string;
  iosModelUrl?: string | null;
}): Promise<ArResolution> {
  const platform = getPlatformDetails();
  const { webgl, webgl2 } = checkWebGLSupport();
  const webrtc = checkWebRtcSupport();
  const cameraPermission = await queryCameraPermission();
  const cameraAvailable = await checkCameraAvailability();
  const webxrAr = platform.isAndroid ? await checkWebXrArSupport() : false;

  // Android-only AR: Scene Viewer or WebXR using the exact same original GLB
  const sceneViewer = platform.isAndroid && Boolean(options?.modelUrl);
  const androidArSupported = platform.isAndroid && (sceneViewer || webxrAr);

  const availableModes: ArMode[] = [];

  if (androidArSupported) {
    availableModes.push('scene-viewer');
  }

  // Interactive 3D GLB viewer is enabled across iPhone, Android, and Desktop
  if (webgl) {
    availableModes.push('3d-fallback');
  }

  let recommendedMode: ArMode = '3d-fallback';
  let reason = '';

  if (androidArSupported) {
    recommendedMode = 'scene-viewer';
    reason = 'Android device detected with GLB AR support (Scene Viewer / WebXR).';
  } else if (platform.isIOS) {
    recommendedMode = '3d-fallback';
    reason = 'iOS device detected — interactive 3D GLB viewer enabled (AR is Android-only).';
  } else if (platform.isAndroid) {
    recommendedMode = '3d-fallback';
    reason = 'Android AR unavailable for this asset; interactive 3D GLB viewer enabled.';
  } else {
    recommendedMode = '3d-fallback';
    reason = 'Desktop browser detected — interactive 3D GLB viewer enabled (AR is Android-only).';
  }

  const capabilities: ArCapabilities = {
    webgl,
    webgl2,
    webrtc,
    cameraAvailable,
    cameraPermission,
    quickLook: false,
    sceneViewer,
    webxrAr,
    markerAr: false,
  };

  return {
    platform,
    capabilities,
    recommendedMode,
    availableModes,
    reason,
  };
}

