import { useCallback, useEffect, useRef, useState } from 'react';
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from '@astryxdesign/core/Layout';
import { Theme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core';
import { defaultThemeSlug, themes } from '../astryx-themes';
import { ArSceneManager } from './ar/arSceneManager';
import {
  CameraFeedController,
  createSampleTestFrame,
  decodeImageFile,
  type CameraFacingMode,
} from './ar/cameraFeed';
import { detectCapabilities, type RuntimeCapabilities } from './ar/capabilities';
import { loadGlbFromFile, loadGlbFromUrl, wrapDepthObject } from './assets/assetAdapter';
import { exportSceneAsset, type ExportResult } from './assets/assetExporter';
import {
  buildDepthObject,
  DEFAULT_DEPTH_MESH_OPTIONS,
  type DepthGeometryMode,
} from './geometry/depthToMesh';
import { MultiPhotoCaptureSession, type CaptureMode } from './ar/multiPhotoCapture';
import { DepthClient } from './worker/depthClient';
import type { InferenceBackend } from './worker/depthTypes';
import { PhotogrammetryClient } from './api/photogrammetryClient';
import { ArHudFooter, ArHudHeader } from './ui/ArHud';
import { ControlPanel, type InputSourceMode } from './ui/ControlPanel';
import { ReconstructionStatus, type ReconstructionJob } from './ui/ReconstructionStatus';
import { ShareDialog } from './ui/ShareDialog';

interface LastDepthCapture {
  rgba: Uint8ClampedArray;
  depth: Float32Array | Uint8Array;
  width: number;
  height: number;
  depthWidth: number;
  depthHeight: number;
  label: string;
}

const INITIAL_CAPABILITIES: RuntimeCapabilities = {
  hasCamera: false,
  hasWebGpu: false,
  hasWebXr: false,
  supportsImmersiveAr: false,
  isSecureContext: true,
  isIos: false,
  supportsQuickLook: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);

  const sceneRef = useRef<ArSceneManager | null>(null);
  const cameraRef = useRef<CameraFeedController | null>(null);
  const depthClientRef = useRef<DepthClient | null>(null);
  const lastDepthRef = useRef<LastDepthCapture | null>(null);

  const [capabilities, setCapabilities] = useState<RuntimeCapabilities>(INITIAL_CAPABILITIES);
  const [sourceMode, setSourceMode] = useState<InputSourceMode>('camera');
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isLiveStreaming, setIsLiveStreaming] = useState(true);
  const [isXrActive, setIsXrActive] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [modelReady, setModelReady] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [modelStatusText, setModelStatusText] = useState('Initializing depth model…');
  const [backend, setBackend] = useState<InferenceBackend | null>(null);
  const [inferenceMs, setInferenceMs] = useState<number | null>(null);
  const [hasAsset, setHasAsset] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [geometryMode, setGeometryMode] = useState<DepthGeometryMode>(
    DEFAULT_DEPTH_MESH_OPTIONS.mode
  );
  const [depthScale, setDepthScale] = useState(DEFAULT_DEPTH_MESH_OPTIONS.depthScale);
  const [edgeCullThreshold, setEdgeCullThreshold] = useState(
    DEFAULT_DEPTH_MESH_OPTIONS.edgeCullThreshold
  );
  const [nearCutoff, setNearCutoff] = useState(DEFAULT_DEPTH_MESH_OPTIONS.nearCutoff);
  const [objectScale, setObjectScale] = useState(1.0);
  const [objectYawDeg, setObjectYawDeg] = useState(0);

  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [exportData, setExportData] = useState<ExportResult | null>(null);
  const [isSharedViewer, setIsSharedViewer] = useState(false);

  const [photoCaptureMode, setPhotoCaptureMode] = useState<CaptureMode>('manual');
  const [photoSession, setPhotoSession] = useState<MultiPhotoCaptureSession | null>(null);
  const [isPhotoSessionActive, setIsPhotoSessionActive] = useState(false);
  const [photoFrameCount, setPhotoFrameCount] = useState(0);
  const frames = photoSession?.getFrames() ?? [];
  const autoCaptureTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const AUTO_CAPTURE_TARGET = 15;
  const photogrammetryApi = ((import.meta.env.VITE_PHOTOGRAMMETRY_API as string | undefined) ?? '').trim();
  const normalizeApiBase = (raw: string) =>
    raw.trim().replace(/\/api\/process\/?$/, '').replace(/\/+$/, '');
  const defaultWebhookUrl = normalizeApiBase(photogrammetryApi);
  const [webhookOverride, setWebhookOverride] = useState('');
  const effectiveWebhookUrl = normalizeApiBase(webhookOverride) || defaultWebhookUrl;
  const [isWebhookSubmitting, setIsWebhookSubmitting] = useState(false);

  const [reconstructionJob, setReconstructionJob] = useState<ReconstructionJob | null>(null);
  const [reconstructionPreset, setReconstructionPreset] = useState<'fast' | 'balanced' | 'high'>('balanced');
  const [reconstructionMode, setReconstructionMode] = useState<'sparse' | 'full'>('full');
  const [featureType, setFeatureType] = useState<'sift' | 'akaze' | 'both'>('sift');
  const [guidedMatching, setGuidedMatching] = useState(false);
  const [texturing, setTexturing] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const rebuildFromLastCapture = useCallback(
    (capture: LastDepthCapture | null) => {
      if (!capture || !sceneRef.current) return;
      const obj = buildDepthObject(capture.rgba, capture.depth, capture.width, capture.height, {
        mode: geometryMode,
        depthScale,
        edgeCullThreshold,
        nearCutoff,
        depthWidth: capture.depthWidth,
        depthHeight: capture.depthHeight,
        targetWidthMeters: DEFAULT_DEPTH_MESH_OPTIONS.targetWidthMeters,
        fovDeg: DEFAULT_DEPTH_MESH_OPTIONS.fovDeg,
      });
      const asset = wrapDepthObject(obj, capture.label);
      sceneRef.current.setAsset(asset);
      setHasAsset(true);
    },
    [depthScale, edgeCullThreshold, geometryMode, nearCutoff]
  );

  // Rebuild geometry immediately when depth sliders or mesh/points mode change.
  const rebuildRef = useRef(rebuildFromLastCapture);
  rebuildRef.current = rebuildFromLastCapture;

  useEffect(() => {
    if (sourceMode !== 'glb' && lastDepthRef.current) {
      rebuildFromLastCapture(lastDepthRef.current);
    }
  }, [rebuildFromLastCapture, sourceMode]);

  useEffect(() => {
    sceneRef.current?.setTransform(objectScale, objectYawDeg);
  }, [objectScale, objectYawDeg]);

  // Initialize capabilities, Three.js ARSceneManager, CameraFeedController, and DepthClient.
  useEffect(() => {
    let cancelled = false;
    void detectCapabilities().then((caps) => {
      if (!cancelled) setCapabilities(caps);
    });

    // Check for shared asset query parameters
    const params = new URLSearchParams(window.location.search);
    const assetId = params.get('asset');
    const modelUrl = params.get('model');
    const isSharedLaunch = Boolean(assetId || modelUrl);

    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new ArSceneManager(canvas, {
      onXrStateChange: (active) => {
        setIsXrActive(active);
        if (active) {
          setIsLiveStreaming(false);
          setIsDrawerOpen(false);
        }
      },
      onError: (msg) => setErrorMessage(msg),
    });
    sceneRef.current = scene;

    const cameraFeed = new CameraFeedController();
    cameraRef.current = cameraFeed;

    const client = new DepthClient({
      onProgress: (progress, statusText) => {
        setModelProgress(progress);
        setModelStatusText(statusText);
      },
      onReady: (resolvedBackend) => {
        setBackend(resolvedBackend);
        setModelReady(true);
        setModelProgress(100);
        setModelStatusText('Depth model ready');

        // Run initial sample frame only when not opening a shared QR model.
        if (!isSharedLaunch) {
          const sample = createSampleTestFrame();
          client.submitFrame({
            rgbaBuffer: sample.rgbaBuffer,
            width: sample.width,
            height: sample.height,
          });
        }
      },
      onResult: (result, rgbaSnapshot, width, height) => {
        setBackend(result.backend);
        setInferenceMs(result.durationMs);
        const capture: LastDepthCapture = {
          rgba: rgbaSnapshot,
          depth: result.depth,
          width,
          height,
          depthWidth: result.depthWidth,
          depthHeight: result.depthHeight,
          label: 'Depth Capture',
        };
        lastDepthRef.current = capture;
        rebuildRef.current(capture);
      },
      onError: (msg) => {
        setErrorMessage(msg);
      },
    });
    depthClientRef.current = client;

    if (assetId) {
      setIsSharedViewer(true);
      setSourceMode('glb');
      void loadGlbFromUrl(`api/share/${assetId}.glb`, `Shared Asset ${assetId}`)
        .then((asset) => {
          if (!cancelled && sceneRef.current) {
            sceneRef.current.setAsset(asset);
            setHasAsset(true);
          }
        })
        .catch((error) => {
          if (!cancelled) {
            setErrorMessage(
              error instanceof Error ? error.message : 'Failed to load shared asset'
            );
          }
        });
    } else if (modelUrl) {
      setIsSharedViewer(true);
      setSourceMode('glb');
      void loadGlbFromUrl(modelUrl, 'Shared Model')
        .then((asset) => {
          if (!cancelled && sceneRef.current) {
            sceneRef.current.setAsset(asset);
            setHasAsset(true);
          }
        })
        .catch((error) => {
          if (!cancelled) {
            setErrorMessage(
              error instanceof Error ? error.message : 'Failed to load model from URL'
            );
          }
        });
    } else {
      client.preload();
    }

    return () => {
      cancelled = true;
      if (autoCaptureTimerRef.current) {
        clearInterval(autoCaptureTimerRef.current);
        autoCaptureTimerRef.current = null;
      }
      client.dispose();
      cameraFeed.stop();
      scene.dispose();
      depthClientRef.current = null;
      cameraRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  // Pump live camera frames into DepthClient while in live camera streaming mode.
  useEffect(() => {
    if (
      sourceMode !== 'camera' ||
      !isCameraActive ||
      !isLiveStreaming ||
      !modelReady ||
      isXrActive
    ) {
      return;
    }

    const timerId = window.setInterval(() => {
      const frame = cameraRef.current?.captureCurrentFrame();
      if (frame && depthClientRef.current) {
        depthClientRef.current.submitFrame({
          rgbaBuffer: frame.rgbaBuffer,
          width: frame.width,
          height: frame.height,
        });
      }
    }, 180);

    return () => window.clearInterval(timerId);
  }, [isCameraActive, isLiveStreaming, isXrActive, modelReady, sourceMode]);

  const stopLiveCamera = useCallback(() => {
    cameraRef.current?.stop();
    sceneRef.current?.setVideoBackdrop(null);
    setIsCameraActive(false);
  }, []);

  const startLiveCamera = useCallback(
    async (preferredFacing: CameraFacingMode) => {
      try {
        setErrorMessage(null);
        const video = await cameraRef.current?.start(preferredFacing);
        if (video && sceneRef.current) {
          sceneRef.current.setVideoBackdrop(video);
          setIsCameraActive(true);
        }
      } catch (error) {
        setIsCameraActive(false);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Camera permission denied or unavailable.'
        );
      }
    },
    []
  );

  // Phone-first: auto-start live camera on mount when a camera is available.
  useEffect(() => {
    if (
      isSharedViewer ||
      !capabilities.hasCamera ||
      sourceMode !== 'camera' ||
      isCameraActive ||
      !modelReady ||
      isXrActive
    ) {
      return;
    }
    void startLiveCamera(facingMode);
  }, [isSharedViewer, capabilities.hasCamera, sourceMode, isCameraActive, modelReady, isXrActive, facingMode, startLiveCamera]);

  const handleSelectSourceMode = useCallback(
    (nextMode: InputSourceMode) => {
      setErrorMessage(null);
      setIsSharedViewer(false);
      setSourceMode(nextMode);
      if (!modelReady) {
        depthClientRef.current?.preload();
      }

      if (nextMode === 'camera') {
        setIsLiveStreaming(true);
        void startLiveCamera(facingMode);
      } else {
        stopLiveCamera();
        if (nextMode === 'sample' && modelReady && depthClientRef.current) {
          const sample = createSampleTestFrame();
          depthClientRef.current.submitFrame({
            rgbaBuffer: sample.rgbaBuffer,
            width: sample.width,
            height: sample.height,
          });
        }
      }
    },
    [facingMode, modelReady, startLiveCamera, stopLiveCamera]
  );

  const handleToggleFacingMode = useCallback(() => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (sourceMode === 'camera') {
      void startLiveCamera(nextFacing);
    }
  }, [facingMode, sourceMode, startLiveCamera]);

  const handleCaptureSnapshot = useCallback(() => {
    if (isLiveStreaming) {
      setIsLiveStreaming(false);
      return;
    }
    const frame = cameraRef.current?.captureCurrentFrame();
    if (frame && depthClientRef.current) {
      depthClientRef.current.submitFrame({
        rgbaBuffer: frame.rgbaBuffer,
        width: frame.width,
        height: frame.height,
      });
    }
  }, [isLiveStreaming]);

  const handleImageFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      try {
        setErrorMessage(null);
        stopLiveCamera();
        setSourceMode('image');
        const decoded = await decodeImageFile(file);
        depthClientRef.current?.submitFrame({
          rgbaBuffer: decoded.rgbaBuffer,
          width: decoded.width,
          height: decoded.height,
        });
        setIsDrawerOpen(false);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to process image.'
        );
      }
    },
    [stopLiveCamera]
  );

  const handleGlbFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !sceneRef.current) return;

      try {
        setErrorMessage(null);
        stopLiveCamera();
        setSourceMode('glb');
        const asset = await loadGlbFromFile(file);
        sceneRef.current.setAsset(asset);
        setHasAsset(true);
        setIsDrawerOpen(false);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to load .glb model.'
        );
      }
    },
    [stopLiveCamera]
  );

  const handleToggleXr = useCallback(async () => {
    if (!sceneRef.current || !overlayRef.current) return;
    if (isXrActive) {
      await sceneRef.current.exitWebXr();
      return;
    }

    stopLiveCamera();
    try {
      setErrorMessage(null);
      await sceneRef.current.enterWebXr(overlayRef.current);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not start WebXR immersive-ar session.'
      );
    }
  }, [isXrActive, stopLiveCamera]);

  const handleResetPlacement = useCallback(() => {
    setObjectScale(1.0);
    setObjectYawDeg(0);
    sceneRef.current?.resetPlacement();
  }, []);

  const handleOpenShare = useCallback(async () => {
    if (!sceneRef.current || !hasAsset) return;

    try {
      setErrorMessage(null);
      const asset = sceneRef.current.getAsset();
      if (!asset) return;

      const result = await exportSceneAsset(asset, lastDepthRef.current ?? undefined);
      setExportData(result);
      setIsShareDialogOpen(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to export asset'
      );
    }
  }, [hasAsset]);

  const handleStartPhotoSession = useCallback(() => {
    const session = new MultiPhotoCaptureSession({
      mode: photoCaptureMode,
      onFrameCaptured: (count) => setPhotoFrameCount(count),
    });
    session.start();
    setPhotoSession(session);
    setIsPhotoSessionActive(true);
  }, [photoCaptureMode]);

  const handleStopPhotoSession = useCallback(() => {
    photoSession?.stop();
    setIsPhotoSessionActive(false);
  }, [photoSession]);

  const handleCapturePhotoFrame = useCallback(() => {
    const video = cameraRef.current?.getVideoElement();
    if (video && photoSession) {
      photoSession.captureFrame(video);
    }
  }, [photoSession]);

  const handleCancelAutoCapture = useCallback(() => {
    if (autoCaptureTimerRef.current) {
      clearInterval(autoCaptureTimerRef.current);
      autoCaptureTimerRef.current = null;
    }
    setIsPhotoSessionActive(false);
    photoSession?.stop();
  }, [photoSession]);

  const handleAutoCaptureSequence = useCallback(async () => {
    if (!cameraRef.current) return;
    setErrorMessage(null);

    if (autoCaptureTimerRef.current) {
      handleCancelAutoCapture();
      return;
    }

    if (!isCameraActive) {
      await startLiveCamera(facingMode);
      if (!isCameraActive) return;
    }

    photoSession?.reset();
    setPhotoFrameCount(0);

    const session = new MultiPhotoCaptureSession({ mode: 'auto' });
    session.start();
    setPhotoSession(session);
    setIsPhotoSessionActive(true);

    let captured = 0;
    const id = setInterval(() => {
      const video = cameraRef.current?.getVideoElement();
      if (video) {
        session.captureFrame(video);
        captured++;
        setPhotoFrameCount(captured);
      }
      if (captured >= AUTO_CAPTURE_TARGET) {
        clearInterval(id);
        autoCaptureTimerRef.current = null;
        setIsPhotoSessionActive(false);
      }
    }, 1000);
    autoCaptureTimerRef.current = id;
  }, [isCameraActive, facingMode, startLiveCamera, handleCancelAutoCapture]);

  const handleExportPhotoPack = useCallback(() => {
    if (!photoSession) return;
    const blob = photoSession.exportPhotoPack();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `photo-pack-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }, [photoSession]);

  const handleResetPhotoSession = useCallback(() => {
    photoSession?.reset();
    setPhotoFrameCount(0);
  }, [photoSession]);

  const handleRemoveFrame = useCallback(
    (index: number) => {
      if (!photoSession) return;
      photoSession.removeFrame(index);
      setPhotoFrameCount(photoSession.getFrameCount());
    },
    [photoSession]
  );

  const handleSubmitToWebhook = useCallback(async () => {
    if (!photoSession) return;
    if (!effectiveWebhookUrl) {
      setErrorMessage('No backend URL configured. Set VITE_PHOTOGRAMMETRY_API or override it in Advanced.');
      return;
    }
    if (photoFrameCount < 3) {
      setErrorMessage(`Capture at least 3 photos before submitting (currently ${photoFrameCount}).`);
      return;
    }
    if (photoFrameCount < 15) {
      setErrorMessage(
        `Warning: only ${photoFrameCount} photos captured. 15+ photos are recommended for a good reconstruction. Proceeding anyway.`
      );
      // Non-blocking warning; continue below
    }

    try {
      setIsWebhookSubmitting(true);
      setErrorMessage(null);
      setReconstructionJob(null);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      abortControllerRef.current = new AbortController();

      const photoPack = photoSession.exportPhotoPack();
      const client = new PhotogrammetryClient(effectiveWebhookUrl);
      const { jobId } = await client.submitPhotoPack(photoPack, {
        preset: reconstructionPreset,
        mode: reconstructionMode,
        featureType,
        guidedMatching,
        texturing,
      });

      setReconstructionJob({
        id: jobId,
        status: 'processing',
        progress: 0,
        frameCount: photoFrameCount,
        preset: reconstructionPreset,
        mode: reconstructionMode,
        featureType,
        guidedMatching,
        texturing,
      });

      void client
        .pollUntilComplete(
          jobId,
          (status) => {
            setReconstructionJob(status);
            if (status.status === 'completed' && status.glbUrl) {
              void loadGlbFromUrl(status.glbUrl, '3D Reconstruction')
                .then((asset) => {
                  if (sceneRef.current) {
                    sceneRef.current.setAsset(asset);
                    setHasAsset(true);
                    setSourceMode('glb');
                    setIsDrawerOpen(false);
                  }
                })
                .catch((loadError) => {
                  setErrorMessage(
                    loadError instanceof Error ? loadError.message : 'Failed to load reconstructed model'
                  );
                });
            } else if (status.status === 'failed') {
              setErrorMessage(status.error ?? 'Reconstruction failed');
            }
          },
          abortControllerRef.current.signal
        )
        .catch((err) => {
          if (err instanceof Error && err.message === 'Polling aborted') return;
          setErrorMessage(err instanceof Error ? err.message : 'Status polling failed');
          setIsWebhookSubmitting(false);
        });

      setIsWebhookSubmitting(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to submit to webhook');
      setIsWebhookSubmitting(false);
    }
  }, [photoSession, photoFrameCount, effectiveWebhookUrl, reconstructionPreset, reconstructionMode, featureType, guidedMatching, texturing]);

  return (
    <Theme theme={themes[defaultThemeSlug]} mode="dark">
      <canvas ref={canvasRef} className="ar-viewport-canvas" />

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="ar-hidden-input"
        onChange={handleImageFileSelected}
      />
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf"
        className="ar-hidden-input"
        onChange={handleGlbFileSelected}
      />

      <VStack ref={overlayRef} className="ar-overlay-root" width="100%" height="100%">
        <Layout
          height="fill"
          padding={3}
          header={
            <LayoutHeader role="banner">
              <ArHudHeader
                sourceMode={sourceMode}
                onSelectSourceMode={handleSelectSourceMode}
                backend={backend}
                modelReady={modelReady}
                modelProgress={modelProgress}
                modelStatusText={modelStatusText}
                inferenceMs={inferenceMs}
                isXrActive={isXrActive}
                capabilities={capabilities}
                errorMessage={errorMessage}
                onDismissError={() => setErrorMessage(null)}
                onOpenControls={() => setIsDrawerOpen(true)}
                onOpenShare={handleOpenShare}
                isSharedViewer={isSharedViewer}
              />
            </LayoutHeader>
          }
          content={<LayoutContent role="main" isScrollable={false} />}
          footer={
            <LayoutFooter role="contentinfo">
              <ArHudFooter
                sourceMode={sourceMode}
                isLiveStreaming={isLiveStreaming}
                isXrActive={isXrActive}
                hasAsset={hasAsset}
                modelReady={modelReady}
                capabilities={capabilities}
                onCaptureSnapshot={handleCaptureSnapshot}
                onToggleXr={() => void handleToggleXr()}
                isAutoCapturing={isPhotoSessionActive}
                onAutoCapture={handleAutoCaptureSequence}
                photoFrameCount={photoFrameCount}
                webhookUrl={effectiveWebhookUrl}
                isWebhookSubmitting={isWebhookSubmitting}
                onSubmitToWebhook={handleSubmitToWebhook}
              />
            </LayoutFooter>
          }
        />

        <ControlPanel
          isOpen={isDrawerOpen}
          onOpenChange={setIsDrawerOpen}
          geometryMode={geometryMode}
          onGeometryModeChange={setGeometryMode}
          isLiveStreaming={isLiveStreaming}
          onLiveStreamingChange={setIsLiveStreaming}
          isCameraActive={isCameraActive}
          facingMode={facingMode}
          onToggleFacingMode={handleToggleFacingMode}
          depthScale={depthScale}
          onDepthScaleChange={setDepthScale}
          edgeCullThreshold={edgeCullThreshold}
          onEdgeCullThresholdChange={setEdgeCullThreshold}
          nearCutoff={nearCutoff}
          onNearCutoffChange={setNearCutoff}
          objectScale={objectScale}
          onObjectScaleChange={setObjectScale}
          objectYawDeg={objectYawDeg}
          onObjectYawDegChange={setObjectYawDeg}
          onUploadImageClick={() => imageInputRef.current?.click()}
          onUploadGlbClick={() => glbInputRef.current?.click()}
          onResetPlacement={handleResetPlacement}
          isDepthDisabled={sourceMode === 'glb'}
          photoCaptureMode={photoCaptureMode}
          onPhotoCaptureModeChange={setPhotoCaptureMode}
          isPhotoSessionActive={isPhotoSessionActive}
          photoFrameCount={photoFrameCount}
          frames={frames}
          onRemoveFrame={handleRemoveFrame}
          onStartPhotoSession={handleStartPhotoSession}
          onStopPhotoSession={handleStopPhotoSession}
          onCapturePhotoFrame={handleCapturePhotoFrame}
          onExportPhotoPack={handleExportPhotoPack}
          onResetPhotoSession={handleResetPhotoSession}
          webhookUrl={effectiveWebhookUrl}
          defaultWebhookUrl={defaultWebhookUrl}
          webhookOverride={webhookOverride}
          onWebhookOverrideChange={setWebhookOverride}
          onSubmitToWebhook={handleSubmitToWebhook}
          isWebhookSubmitting={isWebhookSubmitting}
          preset={reconstructionPreset}
          onPresetChange={setReconstructionPreset}
          reconstructionMode={reconstructionMode}
          onReconstructionModeChange={setReconstructionMode}
          featureType={featureType}
          onFeatureTypeChange={setFeatureType}
          guidedMatching={guidedMatching}
          onGuidedMatchingChange={setGuidedMatching}
          texturing={texturing}
          onTexturingChange={setTexturing}
        />

        {reconstructionJob && (
          <ReconstructionStatus
            job={reconstructionJob}
            onLoadModel={(glbUrl) => {
              void loadGlbFromUrl(glbUrl, '3D Reconstruction').then((asset) => {
                if (sceneRef.current) {
                  sceneRef.current.setAsset(asset);
                  setHasAsset(true);
                  setSourceMode('glb');
                }
              });
            }}
            onDismiss={() => {
              setReconstructionJob(null);
              if (abortControllerRef.current) abortControllerRef.current.abort();
            }}
          />
        )}

        <ShareDialog
          isOpen={isShareDialogOpen}
          onOpenChange={setIsShareDialogOpen}
          exportData={exportData}
          supportsQuickLook={capabilities.supportsQuickLook}
        />
      </VStack>
    </Theme>
  );
}
