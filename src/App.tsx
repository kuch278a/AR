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
import { loadGlbFromFile, wrapDepthObject } from './assets/assetAdapter';
import {
  buildDepthObject,
  DEFAULT_DEPTH_MESH_OPTIONS,
  type DepthGeometryMode,
} from './geometry/depthToMesh';
import { DepthClient } from './worker/depthClient';
import type { InferenceBackend } from './worker/depthTypes';
import { ArHudFooter, ArHudHeader } from './ui/ArHud';
import { ControlPanel, type InputSourceMode } from './ui/ControlPanel';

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
  const [sourceMode, setSourceMode] = useState<InputSourceMode>('sample');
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

        // Run initial sample frame so the viewport has an immediate 3D asset.
        const sample = createSampleTestFrame();
        client.submitFrame({
          rgbaBuffer: sample.rgbaBuffer,
          width: sample.width,
          height: sample.height,
        });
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
    client.preload();

    return () => {
      cancelled = true;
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
        setSourceMode('sample');
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Camera permission denied or unavailable.'
        );
      }
    },
    []
  );

  const handleSelectSourceMode = useCallback(
    (nextMode: InputSourceMode) => {
      setErrorMessage(null);
      setSourceMode(nextMode);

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
        />
      </VStack>
    </Theme>
  );
}
