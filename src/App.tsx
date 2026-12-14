import { useCallback, useEffect, useRef, useState } from 'react';
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from '@astryxdesign/core/Layout';
import { Theme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core';
import { defaultThemeSlug, themes } from '../astryx-themes';
import { ArSceneManager } from './ar/arSceneManager';
import { CameraFeedController, type CameraFacingMode } from './ar/cameraFeed';
import { detectCapabilities, type RuntimeCapabilities } from './ar/capabilities';
import { loadGlbFromFile, loadGlbFromUrl } from './assets/assetAdapter';
import { exportSceneAsset, type ExportResult } from './assets/assetExporter';
import { MultiPhotoCaptureSession, type CaptureMode } from './ar/multiPhotoCapture';
import { PhotogrammetryClient } from './api/photogrammetryClient';
import { ArHudFooter, ArHudHeader } from './ui/ArHud';
import { ControlPanel } from './ui/ControlPanel';
import { ReconstructionStatus, type ReconstructionJob } from './ui/ReconstructionStatus';
import { ShareDialog } from './ui/ShareDialog';

const INITIAL_CAPABILITIES: RuntimeCapabilities = {
  hasCamera: false,
  hasWebGpu: false,
  hasWebXr: false,
  supportsImmersiveAr: false,
  isSecureContext: true,
  isIos: false,
  supportsQuickLook: false,
};

function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/api\/process\/?$/, '').replace(/\/+$/, '');
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const photosInputRef = useRef<HTMLInputElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);

  const sceneRef = useRef<ArSceneManager | null>(null);
  const cameraRef = useRef<CameraFeedController | null>(null);

  const [capabilities, setCapabilities] = useState<RuntimeCapabilities>(INITIAL_CAPABILITIES);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isXrActive, setIsXrActive] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [hasAsset, setHasAsset] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
  const defaultWebhookUrl = normalizeApiBase(photogrammetryApi);
  const [webhookOverride, setWebhookOverride] = useState('');
  const effectiveWebhookUrl = normalizeApiBase(webhookOverride) || defaultWebhookUrl;
  const [isWebhookSubmitting, setIsWebhookSubmitting] = useState(false);

  const [reconstructionJob, setReconstructionJob] = useState<ReconstructionJob | null>(null);
  const [reconstructionPreset, setReconstructionPreset] = useState<'fast' | 'balanced' | 'high'>('balanced');
  const [reconstructionMode, setReconstructionMode] = useState<'sparse' | 'full'>('full');
  const [featureType, setFeatureType] = useState<'sift' | 'akaze' | 'both'>('sift');
  const [guidedMatching, setGuidedMatching] = useState(false);
  const [texturing, setTexturing] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    sceneRef.current?.setTransform(objectScale, objectYawDeg);
  }, [objectScale, objectYawDeg]);

  // Initialize capabilities, Three.js ARSceneManager, CameraFeedController, and shared-asset loader.
  useEffect(() => {
    let cancelled = false;
    void detectCapabilities().then((caps) => {
      if (!cancelled) setCapabilities(caps);
    });

    const params = new URLSearchParams(window.location.search);
    const assetId = params.get('asset');
    const modelUrl = params.get('model');

    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new ArSceneManager(canvas, {
      onXrStateChange: (active) => {
        setIsXrActive(active);
        if (active) {
          setIsDrawerOpen(false);
        }
      },
      onError: (msg) => setErrorMessage(msg),
    });
    sceneRef.current = scene;

    const cameraFeed = new CameraFeedController();
    cameraRef.current = cameraFeed;

    if (assetId) {
      setIsSharedViewer(true);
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
    }

    return () => {
      cancelled = true;
      if (autoCaptureTimerRef.current) {
        clearInterval(autoCaptureTimerRef.current);
        autoCaptureTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      cameraFeed.stop();
      scene.dispose();
      cameraRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  const stopLiveCamera = useCallback(() => {
    cameraRef.current?.stop();
    sceneRef.current?.setVideoBackdrop(null);
    setIsCameraActive(false);
  }, []);

  const startLiveCamera = useCallback(
    async (preferredFacing: CameraFacingMode): Promise<boolean> => {
      try {
        setErrorMessage(null);
        const video = await cameraRef.current?.start(preferredFacing);
        if (video && sceneRef.current) {
          sceneRef.current.setVideoBackdrop(video);
          setIsCameraActive(true);
          return true;
        }
        return false;
      } catch (error) {
        setIsCameraActive(false);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Camera permission denied or unavailable.'
        );
        return false;
      }
    },
    []
  );

  // Auto-start live camera on mount when available and not viewing a shared QR model.
  useEffect(() => {
    if (isSharedViewer || !capabilities.hasCamera || isCameraActive || isXrActive) {
      return;
    }
    void startLiveCamera(facingMode);
  }, [isSharedViewer, capabilities.hasCamera, isCameraActive, isXrActive, facingMode, startLiveCamera]);

  const handleToggleFacingMode = useCallback(() => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    void startLiveCamera(nextFacing);
  }, [facingMode, startLiveCamera]);

  const handleMultiplePhotosSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      event.target.value = '';
      if (!files || files.length === 0) return;

      try {
        setErrorMessage(null);
        const session =
          photoSession ??
          new MultiPhotoCaptureSession({
            mode: 'manual',
            onFrameCaptured: (count) => setPhotoFrameCount(count),
          });
        if (!photoSession) {
          setPhotoSession(session);
        }
        await session.addImageFiles(files);
        setPhotoFrameCount(session.getFrameCount());
        setIsDrawerOpen(true);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to load selected photos.'
        );
      }
    },
    [photoSession]
  );

  const handleGlbFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !sceneRef.current) return;

      try {
        setErrorMessage(null);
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
    []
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

      const result = await exportSceneAsset(asset);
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
      const started = await startLiveCamera(facingMode);
      if (!started) return;
    }

    photoSession?.reset();
    setPhotoFrameCount(0);

    const session = new MultiPhotoCaptureSession({
      mode: 'auto',
      onFrameCaptured: (count) => setPhotoFrameCount(count),
    });
    session.start();
    setPhotoSession(session);
    setIsPhotoSessionActive(true);

    let captured = 0;
    const id = setInterval(() => {
      const video = cameraRef.current?.getVideoElement();
      if (video) {
        session.captureFrame(video);
        captured++;
      }
      if (captured >= AUTO_CAPTURE_TARGET) {
        clearInterval(id);
        autoCaptureTimerRef.current = null;
        session.stop();
        setIsPhotoSessionActive(false);
      }
    }, 1000);
    autoCaptureTimerRef.current = id;
  }, [isCameraActive, facingMode, startLiveCamera, handleCancelAutoCapture, photoSession]);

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
      setErrorMessage('No backend URL configured. Set VITE_PHOTOGRAMMETRY_API or override it in Controls.');
      return;
    }
    if (photoFrameCount < 3) {
      setErrorMessage(`Capture or upload at least 3 photos before submitting (currently ${photoFrameCount}).`);
      return;
    }

    try {
      setIsWebhookSubmitting(true);
      setErrorMessage(
        photoFrameCount < 15
          ? `Note: ${photoFrameCount} photos submitted (15+ recommended for best reconstruction).`
          : null
      );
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
        });

      setIsWebhookSubmitting(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to submit to webhook');
      setIsWebhookSubmitting(false);
    }
  }, [
    photoSession,
    photoFrameCount,
    effectiveWebhookUrl,
    reconstructionPreset,
    reconstructionMode,
    featureType,
    guidedMatching,
    texturing,
  ]);

  return (
    <Theme theme={themes[defaultThemeSlug]} mode="dark">
      <canvas ref={canvasRef} className="ar-viewport-canvas" />

      <input
        ref={photosInputRef}
        type="file"
        accept="image/*"
        multiple
        className="ar-hidden-input"
        onChange={handleMultiplePhotosSelected}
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
                isCameraActive={isCameraActive}
                isXrActive={isXrActive}
                hasAsset={hasAsset}
                errorMessage={errorMessage}
                onDismissError={() => setErrorMessage(null)}
                onOpenControls={() => setIsDrawerOpen(true)}
                onOpenShare={handleOpenShare}
                onUploadPhotosClick={() => photosInputRef.current?.click()}
                isSharedViewer={isSharedViewer}
                isAutoCapturing={isPhotoSessionActive}
                photoFrameCount={photoFrameCount}
              />
            </LayoutHeader>
          }
          content={<LayoutContent role="main" isScrollable={false} />}
          footer={
            <LayoutFooter role="contentinfo">
              <ArHudFooter
                isXrActive={isXrActive}
                hasAsset={hasAsset}
                capabilities={capabilities}
                onToggleXr={() => void handleToggleXr()}
                onUploadPhotosClick={() => photosInputRef.current?.click()}
                isSharedViewer={isSharedViewer}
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
          isCameraActive={isCameraActive}
          facingMode={facingMode}
          onToggleFacingMode={handleToggleFacingMode}
          objectScale={objectScale}
          onObjectScaleChange={setObjectScale}
          objectYawDeg={objectYawDeg}
          onObjectYawDegChange={setObjectYawDeg}
          onUploadPhotosClick={() => photosInputRef.current?.click()}
          onUploadGlbClick={() => glbInputRef.current?.click()}
          onResetPlacement={handleResetPlacement}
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
