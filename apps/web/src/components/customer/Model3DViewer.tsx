'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Box,
  Eye,
  Maximize2,
  Camera,
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCcw,
  X,
  Smartphone,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import {
  detectArCapabilities,
  ArResolution,
  getPlatformDetails,
} from '../../utils/arDetection';

// ============================================================
// Model3DViewer — Cross-Platform 3D GLB Viewer + Android-Only AR
// - iPhone / iOS: Full interactive 3D GLB viewer, NO AR.
// - Android: Full interactive 3D GLB viewer + Android AR using the exact same GLB.
// - Desktop: Full interactive 3D GLB viewer, NO AR or QR fallback.
// ============================================================

let mvImportState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
let mvImportPromise: Promise<void> | null = null;

function isModelViewerDefined(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof customElements !== 'undefined' &&
    Boolean(customElements.get('model-viewer'))
  );
}

function ensureModelViewerLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }

  if (isModelViewerDefined()) {
    mvImportState = 'ready';
    return Promise.resolve();
  }

  if (mvImportState === 'error') {
    mvImportState = 'idle';
    mvImportPromise = null;
  }

  if (mvImportState === 'ready') {
    return Promise.resolve();
  }

  if (mvImportState === 'loading' && mvImportPromise) {
    return mvImportPromise;
  }

  mvImportState = 'loading';
  mvImportPromise = (async () => {
    try {
      await import('@google/model-viewer');

      if (typeof customElements !== 'undefined' && !customElements.get('model-viewer')) {
        await Promise.race([
          customElements.whenDefined('model-viewer'),
          new Promise((_, reject) =>
            setTimeout(
              () => reject(new Error('Timeout waiting for <model-viewer> custom element definition')),
              15000
            )
          ),
        ]);
      }

      mvImportState = 'ready';
      console.info('[Model3DViewer] <model-viewer> custom element ready');
    } catch (err) {
      mvImportState = 'error';
      mvImportPromise = null;
      console.error('[Model3DViewer] Failed to load @google/model-viewer:', err);
      throw err;
    }
  })();

  return mvImportPromise;
}

type ModelViewerElement = HTMLElement & {
  canActivateAR?: boolean;
  activateAR?: () => Promise<void> | void;
  loaded?: boolean;
  modelIsVisible?: boolean;
  dismissPoster?: () => void;
  cameraOrbit?: string;
  minCameraOrbit?: string;
  maxCameraOrbit?: string;
  cameraTarget?: string;
  fieldOfView?: string;
  jumpCameraToGoal?: () => void;
  zoom?: (keyPresses: number) => void;
  getDimensions?: () => { x: number; y: number; z: number };
  getBoundingBoxCenter?: () => { x: number; y: number; z: number };
  removeAttribute: (qualifiedName: string) => void;
};

interface ComputedFraming {
  orbit: string;
  target: string;
  fov: string;
  minOrbit: string;
  maxOrbit: string;
}

interface Model3DViewerProps {
  modelUrl: string;
  iosModelUrl?: string | null;
  previewImage?: string | null;
  name: string;
  scale?: number;
  widthCm?: number | null;
  heightCm?: number | null;
  depthCm?: number | null;
  portionLabel?: string | null;
  fixedArScale?: boolean;
  isSample?: boolean;
  onEvent?: (eventType: string) => void;
  compact?: boolean;
  defaultMode?: 'preview' | '3d';
}

const ctrlBtn: React.CSSProperties = {
  width: 36,
  height: 36,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(0,0,0,0.72)',
  backdropFilter: 'blur(10px)',
  color: '#fff',
  cursor: 'pointer',
  transition: 'all 0.2s ease',
};

const STALL_TIMEOUT_MS = 45000;

export default function Model3DViewer({
  modelUrl,
  iosModelUrl,
  previewImage,
  name,
  scale = 1,
  widthCm,
  heightCm,
  depthCm,
  portionLabel,
  fixedArScale = false,
  isSample = false,
  onEvent,
  compact = false,
  defaultMode = 'preview',
}: Model3DViewerProps) {
  const modelViewerRef = useRef<ModelViewerElement | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);
  const framingRef = useRef<ComputedFraming>({
    orbit: '0deg 55deg 135%',
    target: 'auto auto auto',
    fov: '32deg',
    minOrbit: 'auto auto 80%',
    maxOrbit: 'auto auto 300%',
  });
  const pendingArLaunchRef = useRef(false);

  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const modelUrlRef = useRef(modelUrl);
  modelUrlRef.current = modelUrl;

  const [mvLoaded, setMvLoaded] = useState(() => isModelViewerDefined());
  const [modelReady, setModelReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [loadError, setLoadError] = useState(false);
  const [viewMode, setViewMode] = useState<'preview' | '3d'>(defaultMode);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDims, setShowDims] = useState(false);
  const [arAvailable, setArAvailable] = useState(false);
  const [platform, setPlatform] = useState(() => getPlatformDetails());
  const [arResolution, setArResolution] = useState<ArResolution | null>(null);
  const [arUnsupportedNotice, setArUnsupportedNotice] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const isSampleModel =
    isSample ||
    modelUrl?.includes('avocado.glb') ||
    name?.toLowerCase().includes('sample') ||
    portionLabel?.toLowerCase().includes('sample');

  const hasDims = Boolean(widthCm || heightCm || depthCm);
  const dimStr = [widthCm, heightCm, depthCm].filter(Boolean).map(Number).join(' × ');

  // Android-only AR visibility flag
  const isAndroid = platform.isAndroid;
  const showAndroidArButton = isAndroid && arAvailable;

  // Frame the complete 3D food model cleanly within any mobile or desktop viewport
  // without altering original geometry or scale.
  const frameCompleteModel = useCallback((el: ModelViewerElement | null, resetOrbit: boolean) => {
    if (!el || typeof el.getDimensions !== 'function' || typeof el.getBoundingBoxCenter !== 'function') {
      return;
    }

    try {
      const dims = el.getDimensions();
      const center = el.getBoundingBoxCenter();
      if (!dims || (dims.x === 0 && dims.y === 0 && dims.z === 0)) {
        return;
      }

      const radius = Math.sqrt(dims.x * dims.x + dims.y * dims.y + dims.z * dims.z) / 2;
      if (!Number.isFinite(radius) || radius <= 0) {
        return;
      }

      const width = Math.max(el.clientWidth || 400, 200);
      const height = Math.max(el.clientHeight || 320, 200);
      const aspect = width / height;

      const fovDeg = aspect < 1 ? 36 : 30;
      const vHalfRad = (fovDeg * Math.PI) / 360;
      const hHalfRad = Math.atan(Math.tan(vHalfRad) * aspect);

      const distV = radius / Math.sin(vHalfRad);
      const distH = radius / Math.sin(Math.max(hHalfRad, 0.1));
      const framingDist = Math.max(distV, distH) * 1.24;

      const minDist = Math.max(radius * 1.15, framingDist * 0.45);
      const maxDist = Math.max(framingDist * 2.8, radius * 6);

      const targetStr = `${center.x.toFixed(4)}m ${center.y.toFixed(4)}m ${center.z.toFixed(4)}m`;
      const orbitStr = `0deg 55deg ${framingDist.toFixed(3)}m`;
      const minOrbitStr = `auto auto ${minDist.toFixed(3)}m`;
      const maxOrbitStr = `auto auto ${maxDist.toFixed(3)}m`;
      const fovStr = `${fovDeg}deg`;

      framingRef.current = {
        orbit: orbitStr,
        target: targetStr,
        fov: fovStr,
        minOrbit: minOrbitStr,
        maxOrbit: maxOrbitStr,
      };

      el.cameraTarget = targetStr;
      el.fieldOfView = fovStr;
      el.minCameraOrbit = minOrbitStr;
      el.maxCameraOrbit = maxOrbitStr;

      if (resetOrbit) {
        el.cameraOrbit = orbitStr;
        el.jumpCameraToGoal?.();
      }
    } catch (err) {
      console.warn('[Model3DViewer] Unable to calculate bounding framing:', err);
    }
  }, []);

  // Platform & Android-only AR capability detection + lazy @google/model-viewer import
  useEffect(() => {
    const detected = getPlatformDetails();
    setPlatform(detected);
    setArAvailable(false);
    setArUnsupportedNotice(null);

    detectArCapabilities({ modelUrl, iosModelUrl }).then((res) => {
      setArResolution(res);
      if (res.platform.isAndroid && res.availableModes.includes('scene-viewer')) {
        setArAvailable(true);
      } else {
        setArAvailable(false);
      }
    });

    if (typeof window === 'undefined') return;

    if (isModelViewerDefined()) {
      setMvLoaded(true);
      return;
    }

    let cancelled = false;

    ensureModelViewerLoaded()
      .then(() => {
        if (!cancelled) {
          setMvLoaded(true);
          setLoadError(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('[Model3DViewer] Custom element registration failed:', err);
          setLoadError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retryKey, modelUrl, iosModelUrl]);

  const checkAr = useCallback(() => {
    if (!platform.isAndroid) {
      setArAvailable(false);
      return;
    }
    const mv = modelViewerRef.current;
    if (mv && typeof mv.canActivateAR !== 'undefined') {
      if (mv.canActivateAR) {
        setArAvailable(true);
      }
    }
  }, [platform.isAndroid]);

  const checkArRef = useRef(checkAr);
  checkArRef.current = checkAr;

  // Camera view controls
  const handleResetView = useCallback(() => {
    const mv = modelViewerRef.current;
    if (!mv) return;
    frameCompleteModel(mv, true);
    if (!mv.cameraTarget || mv.cameraTarget === 'auto auto auto') {
      mv.cameraOrbit = framingRef.current.orbit;
      mv.cameraTarget = framingRef.current.target;
      mv.fieldOfView = framingRef.current.fov;
      mv.jumpCameraToGoal?.();
    }
  }, [frameCompleteModel]);

  const handleZoomIn = useCallback(() => {
    const mv = modelViewerRef.current;
    if (mv?.zoom) {
      mv.zoom(1);
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    const mv = modelViewerRef.current;
    if (mv?.zoom) {
      mv.zoom(-1);
    }
  }, []);

  // Re-frame cleanly on viewport resize / orientation change
  useEffect(() => {
    if (!modelReady || !modelViewerRef.current || typeof ResizeObserver === 'undefined') {
      return;
    }

    const el = modelViewerRef.current;
    const observer = new ResizeObserver(() => {
      frameCompleteModel(el, true);
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [modelReady, isFullscreen, frameCompleteModel]);

  // Attach listeners cleanly and dispose model resources on switch/unmount
  const handleModelViewerRef = useCallback(
    (el: ModelViewerElement | null) => {
      if (cleanupListenersRef.current) {
        cleanupListenersRef.current();
        cleanupListenersRef.current = null;
      }

      modelViewerRef.current = el;

      if (!el) return;

      const currentUrl = modelUrlRef.current;
      if (!currentUrl || !currentUrl.trim()) {
        console.warn('[Model3DViewer] No model URL provided');
        setModelReady(false);
        setLoadError(true);
        return;
      }

      let handled = false;
      let stallTimer: number | null = null;

      const resetStallTimer = () => {
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
        }
        stallTimer = window.setTimeout(() => {
          if (!handled && !el.loaded && !el.modelIsVisible) {
            console.warn('[Model3DViewer] Model load stalled after 45s of inactivity:', currentUrl);
            handled = true;
            setModelReady(false);
            setLoadError(true);
            onEventRef.current?.('ar.model.timeout');
          }
        }, STALL_TIMEOUT_MS);
      };

      const onProgress = (e: Event) => {
        const totalProgress = Number((e as CustomEvent)?.detail?.totalProgress ?? 0);
        if (Number.isFinite(totalProgress)) {
          setLoadProgress(Math.min(100, Math.max(0, Math.round(totalProgress * 100))));
        }
        resetStallTimer();
      };

      const onLoad = () => {
        if (handled) return;
        handled = true;
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
          stallTimer = null;
        }
        setLoadProgress(100);
        console.info('[Model3DViewer] Model loaded successfully:', currentUrl);
        frameCompleteModel(el, true);
        setModelReady(true);
        setLoadError(false);
        checkArRef.current();
        onEventRef.current?.('ar.model.loaded');

        if (pendingArLaunchRef.current && platform.isAndroid) {
          pendingArLaunchRef.current = false;
          if (el.canActivateAR && el.activateAR) {
            try {
              el.activateAR();
              onEventRef.current?.('ar.session.started');
            } catch {
              setArUnsupportedNotice(
                'Native AR is unavailable on this Android browser. You can continue using the full 3D viewer.'
              );
            }
          } else {
            setArUnsupportedNotice(
              'AR View requires Google Play Services for AR or WebXR on Android. Full 3D viewing remains available.'
            );
          }
        }
      };

      const onError = (e: Event) => {
        if (handled) return;
        handled = true;
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
          stallTimer = null;
        }
        pendingArLaunchRef.current = false;
        console.error('[Model3DViewer] Model failed to load:', currentUrl, (e as any)?.detail || e);
        setModelReady(false);
        setLoadError(true);
        onEventRef.current?.('ar.model.error');
      };

      el.addEventListener('progress', onProgress);
      el.addEventListener('load', onLoad);
      el.addEventListener('error', onError);
      resetStallTimer();

      if (el.loaded || el.modelIsVisible) {
        onLoad();
      }

      const interval = window.setInterval(() => {
        if (handled) {
          window.clearInterval(interval);
          return;
        }
        if (el.loaded || el.modelIsVisible) {
          onLoad();
          window.clearInterval(interval);
        }
      }, 250);

      cleanupListenersRef.current = () => {
        handled = true;
        window.clearInterval(interval);
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
        }
        el.removeEventListener('progress', onProgress);
        el.removeEventListener('load', onLoad);
        el.removeEventListener('error', onError);
        try {
          el.removeAttribute('src');
        } catch {
          // Safe cleanup when custom element already disconnected
        }
      };
    },
    [frameCompleteModel, platform.isAndroid]
  );

  useEffect(() => {
    return () => {
      if (cleanupListenersRef.current) {
        cleanupListenersRef.current();
        cleanupListenersRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setViewMode(defaultMode);
    setModelReady(false);
    setLoadProgress(0);
    setLoadError(false);
    setArUnsupportedNotice(null);
    setRetryKey(0);
    pendingArLaunchRef.current = false;
  }, [modelUrl, defaultMode]);

  useEffect(() => {
    if (!mvLoaded || !platform.isAndroid) return;
    checkAr();
    const t = window.setTimeout(checkAr, 1200);
    return () => clearTimeout(t);
  }, [mvLoaded, viewMode, platform.isAndroid, checkAr]);

  // Android-only AR launcher (passes the exact same GLB file used by the 3D viewer)
  const handleLaunchAndroidAr = useCallback(() => {
    if (!platform.isAndroid) {
      return;
    }

    setArUnsupportedNotice(null);
    onEventRef.current?.('ar.viewer.opened');

    if (viewMode !== '3d') {
      pendingArLaunchRef.current = true;
      setViewMode('3d');
      return;
    }

    const mv = modelViewerRef.current;
    if (mv?.canActivateAR && mv?.activateAR) {
      try {
        mv.activateAR();
        onEventRef.current?.('ar.session.started');
        return;
      } catch (err) {
        console.warn('[Model3DViewer] Android AR activation error:', err);
      }
    }

    if (!arResolution?.capabilities.sceneViewer && !arResolution?.capabilities.webxrAr) {
      setArUnsupportedNotice(
        'Native AR is not supported on this Android device or browser. You can continue viewing the full 3D model.'
      );
    } else {
      setArUnsupportedNotice(
        'Google Scene Viewer / WebXR could not start on this browser. Please open in Chrome on a supported Android device.'
      );
    }
  }, [platform.isAndroid, viewMode, arResolution]);

  // Explicit cache-bypass retry only when user retries after error
  const handleRetry = useCallback(() => {
    setLoadError(false);
    setModelReady(false);
    setLoadProgress(0);
    if (mvImportState === 'error') {
      mvImportState = 'idle';
      mvImportPromise = null;
    }
    setRetryKey((k) => k + 1);
  }, []);

  const SampleBadge = () =>
    !isSampleModel ? null : (
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300 backdrop-blur-md shadow-sm">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span>Sample model – not the actual dish</span>
      </div>
    );

  const DimBadge = () =>
    !hasDims ? null : (
      <div className="absolute bottom-3 left-3 z-20 rounded-xl border border-amber-500/30 bg-black/75 px-3 py-2 text-xs font-semibold text-amber-400 backdrop-blur-md shadow-md">
        <div className="text-[10px] uppercase tracking-wider text-amber-500/80">Dish Dimensions</div>
        <div className="font-bold text-white">{dimStr} cm</div>
        {portionLabel && <div className="text-[10px] text-slate-400">{portionLabel}</div>}
      </div>
    );

  const renderModelViewer = (fullH: boolean) => {
    const style: React.CSSProperties = {
      width: '100%',
      height: fullH ? '100%' : undefined,
      aspectRatio: fullH ? undefined : '4/3',
      minHeight: fullH ? undefined : 320,
      backgroundColor: '#07090e',
      display: 'block',
    };

    if (!modelUrl || !modelUrl.trim()) {
      return (
        <div
          style={{
            ...style,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 12,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <AlertTriangle className="h-10 w-10 text-amber-400/80" />
          <div className="text-sm font-semibold text-white">No 3D Model Specified</div>
          <p className="text-xs text-slate-400 max-w-xs">
            A 3D model asset has not been configured for this food item.
          </p>
        </div>
      );
    }

    if (loadError) {
      return (
        <div
          style={{
            ...style,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 12,
            padding: 24,
            textAlign: 'center',
          }}
        >
          <AlertTriangle className="h-10 w-10 text-rose-400/80" />
          <div className="text-sm font-semibold text-white">Failed to load 3D model</div>
          <p className="text-xs text-slate-400 max-w-xs">
            The 3D model file could not be rendered or your connection timed out while downloading.
          </p>
          <button
            onClick={handleRetry}
            className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Loading</span>
          </button>
        </div>
      );
    }

    const effectiveSrc =
      retryKey > 0
        ? `${modelUrl}${modelUrl.includes('?') ? '&' : '?'}retry=${retryKey}`
        : modelUrl;

    return (
      <div className="relative w-full h-full">
        {!modelReady && (
          <div
            style={{
              ...style,
              position: 'absolute',
              inset: 0,
              zIndex: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'column',
              gap: 12,
              padding: 24,
            }}
          >
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-amber-500 border-t-transparent shadow-lg" />
            <span className="text-xs font-semibold text-slate-300">
              {loadProgress > 0 && loadProgress < 100
                ? `Loading 3D Food Model… ${loadProgress}%`
                : 'Loading 3D Food Model…'}
            </span>
            <div className="w-44 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-200"
                style={{ width: `${Math.max(loadProgress, 8)}%` }}
              />
            </div>
          </div>
        )}

        {mvLoaded && (
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore custom web component
          <model-viewer
            key={`${modelUrl}-${retryKey}`}
            ref={handleModelViewerRef}
            src={effectiveSrc}
            alt={`3D realistic model of ${name}`}
            camera-controls
            auto-rotate
            rotation-per-second="25deg"
            auto-rotate-delay="0"
            touch-action="pan-y"
            interaction-prompt="none"
            interpolation-decay="150"
            bounds="tight"
            camera-orbit="0deg 55deg 135%"
            min-camera-orbit="auto auto 80%"
            max-camera-orbit="auto auto 300%"
            environment-image="neutral"
            shadow-intensity="1.5"
            shadow-softness="0.75"
            exposure="1.05"
            tone-mapping="commerce"
            ar={isAndroid ? true : undefined}
            ar-modes={isAndroid ? 'webxr scene-viewer' : undefined}
            ar-scale={fixedArScale ? 'fixed' : 'auto'}
            ar-placement="floor"
            xr-environment={isAndroid ? true : undefined}
            loading="lazy"
            reveal="auto"
            style={style}
            scale={`${scale} ${scale} ${scale}`}
          />
        )}
      </div>
    );
  };

  if (compact) {
    return (
      <button
        onClick={() => {
          setViewMode('3d');
          onEventRef.current?.('view3d.opened');
        }}
        aria-label={`View ${name} in 3D`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-gold)]/30 bg-[var(--accent-gold)]/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)] transition hover:bg-[var(--accent-gold)]/20"
      >
        <Box className="h-3 w-3" />
        <span>3D View</span>
      </button>
    );
  }

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-[9999] flex flex-col bg-slate-950/98">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-bold text-white text-base">{name}</span>
            {isSampleModel && (
              <span className="rounded-full bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                Sample
              </span>
            )}
            {hasDims && <span className="text-xs text-amber-400 font-mono">{dimStr} cm</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleResetView}
              title="Reset camera view"
              aria-label="Reset camera view"
              style={ctrlBtn}
            >
              <RotateCcw size={16} />
            </button>
            <button
              onClick={handleZoomIn}
              title="Zoom in"
              aria-label="Zoom in"
              style={ctrlBtn}
            >
              <ZoomIn size={16} />
            </button>
            <button
              onClick={handleZoomOut}
              title="Zoom out"
              aria-label="Zoom out"
              style={ctrlBtn}
            >
              <ZoomOut size={16} />
            </button>
            {showAndroidArButton && (
              <button
                onClick={handleLaunchAndroidAr}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-400 transition hover:bg-emerald-500/25"
              >
                <Camera className="h-4 w-4" />
                <span>View on My Table (AR)</span>
              </button>
            )}
            <button
              onClick={() => setIsFullscreen(false)}
              aria-label="Close fullscreen"
              className="p-2 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="relative flex-1">
          {renderModelViewer(true)}
          <SampleBadge />
          {hasDims && <DimBadge />}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-[24px] border border-[var(--border-color)] bg-[var(--bg-card)] shadow-xl">
      {/* ── PREVIEW MODE ── */}
      {viewMode === 'preview' && (
        <div className="relative aspect-[4/3] min-h-[300px]">
          {previewImage ? (
            <img src={previewImage} alt={name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950">
              <Box className="h-16 w-16 text-amber-400/40" />
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

          <SampleBadge />
          {hasDims && <DimBadge />}

          <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setViewMode('3d');
                onEventRef.current?.('view3d.opened');
              }}
              aria-label={`View ${name} in 3D (360°)`}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-slate-950/80 px-3.5 py-2.5 text-xs font-bold text-amber-400 backdrop-blur-md shadow-lg transition hover:bg-amber-500/20 hover:border-amber-400"
            >
              <Box className="h-4 w-4 animate-pulse" />
              <span>View in 3D (360°)</span>
            </button>

            {showAndroidArButton && (
              <button
                onClick={handleLaunchAndroidAr}
                aria-label={`View ${name} on My Table in Augmented Reality`}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-2.5 text-xs font-bold text-emerald-300 backdrop-blur-md shadow-lg transition hover:bg-emerald-500/30 hover:border-emerald-400"
              >
                <Camera className="h-4 w-4" />
                <span>View on My Table (AR)</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── 3D INTERACTIVE MODE ── */}
      {viewMode === '3d' && (
        <div className="relative">
          <div className="relative bg-[#07090e]">
            {renderModelViewer(false)}

            <SampleBadge />

            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
              <button
                onClick={handleResetView}
                title="Reset view (camera & zoom)"
                aria-label="Reset 3D view"
                style={ctrlBtn}
              >
                <RotateCcw size={16} />
              </button>
              <button
                onClick={handleZoomIn}
                title="Zoom in"
                aria-label="Zoom in"
                style={ctrlBtn}
              >
                <ZoomIn size={16} />
              </button>
              <button
                onClick={handleZoomOut}
                title="Zoom out"
                aria-label="Zoom out"
                style={ctrlBtn}
              >
                <ZoomOut size={16} />
              </button>
              <button
                onClick={() => setViewMode('preview')}
                title="Switch back to photo"
                aria-label="Back to image"
                style={ctrlBtn}
              >
                <Eye size={16} />
              </button>
              <button
                onClick={() => setIsFullscreen(true)}
                title="Fullscreen view"
                aria-label="Fullscreen"
                style={ctrlBtn}
              >
                <Maximize2 size={16} />
              </button>
              {hasDims && (
                <button
                  onClick={() => setShowDims((v) => !v)}
                  title="Dish dimensions"
                  aria-label="Dish dimensions"
                  style={{
                    ...ctrlBtn,
                    color: showDims ? '#d4af37' : '#fff',
                    borderColor: showDims ? 'rgba(212,175,55,0.5)' : 'rgba(255,255,255,0.18)',
                  }}
                >
                  <Info size={16} />
                </button>
              )}
            </div>

            {showDims && hasDims && (
              <div className="absolute top-12 left-3 right-16 z-30 rounded-xl border border-amber-500/30 bg-black/90 p-3.5 backdrop-blur-md shadow-xl text-left">
                <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold mb-1">
                  Real Physical Dimensions
                </div>
                <div className="text-sm font-extrabold text-white">{dimStr} cm</div>
                {portionLabel && <div className="text-xs text-slate-300 mt-1">{portionLabel}</div>}
                <div className="text-[10px] text-slate-400 mt-2 flex items-center gap-1.5">
                  <RotateCcw className="h-3 w-3" />
                  <span>Drag to rotate 360° • Pinch / Scroll to zoom</span>
                </div>
              </div>
            )}

            {/* Android-Only AR Trigger */}
            {showAndroidArButton && (
              <div className="absolute bottom-3 right-3 z-20 flex items-center">
                <button
                  onClick={handleLaunchAndroidAr}
                  aria-label="View on My Table (AR)"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-black/85 px-4 py-2.5 text-xs font-bold text-emerald-300 backdrop-blur-md shadow-xl transition hover:bg-emerald-500/20"
                >
                  <Camera className="h-4 w-4" />
                  <span>View on My Table (AR)</span>
                </button>
              </div>
            )}

            {hasDims && !showDims && <DimBadge />}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              {showAndroidArButton ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-400 font-medium">
                    AR Ready on Android — drag to rotate 360° or tap "View on My Table (AR)"
                  </span>
                </>
              ) : (
                <>
                  <Smartphone className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="text-slate-400">
                    Drag to rotate 360° • Pinch / Scroll to zoom • Interactive 3D Preview
                  </span>
                </>
              )}
            </div>

            <div className="text-[11px] text-slate-500 font-mono hidden sm:inline">
              360° Interactive Canvas
            </div>
          </div>
        </div>
      )}

      {/* Graceful Android AR Fallback Notice (only shown on Android if AR fails to launch) */}
      {arUnsupportedNotice && isAndroid && (
        <div className="m-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{arUnsupportedNotice}</span>
          <button
            onClick={() => setArUnsupportedNotice(null)}
            className="ml-auto text-amber-300 hover:text-white"
            aria-label="Dismiss AR notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
