import { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Divider } from '@astryxdesign/core/Divider';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Heading } from '@astryxdesign/core/Heading';
import { Section } from '@astryxdesign/core/Section';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Slider } from '@astryxdesign/core/Slider';
import { VStack, HStack } from '@astryxdesign/core';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Badge } from '@astryxdesign/core/Badge';
import { PhotoCaptureGuide } from './PhotoCaptureGuide';
import { PhotoFramePreview } from './PhotoFramePreview';
import type { CaptureMode, PhotoFrame } from '../ar/multiPhotoCapture';

export interface ControlPanelProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isCameraActive: boolean;
  facingMode: 'environment' | 'user';
  onToggleFacingMode: () => void;
  objectScale: number;
  onObjectScaleChange: (val: number) => void;
  objectYawDeg: number;
  onObjectYawDegChange: (val: number) => void;
  onUploadPhotosClick: () => void;
  onUploadGlbClick: () => void;
  onResetPlacement: () => void;
  photoCaptureMode: CaptureMode;
  onPhotoCaptureModeChange: (mode: CaptureMode) => void;
  isPhotoSessionActive: boolean;
  photoFrameCount: number;
  frames: PhotoFrame[];
  onRemoveFrame: (index: number) => void;
  onStartPhotoSession: () => void;
  onStopPhotoSession: () => void;
  onCapturePhotoFrame: () => void;
  onResetPhotoSession: () => void;
  webhookUrl: string;
  defaultWebhookUrl: string;
  webhookOverride: string;
  onWebhookOverrideChange: (url: string) => void;
  onSubmitToWebhook: () => void;
  isWebhookSubmitting: boolean;
  preset: 'fast' | 'balanced' | 'high';
  onPresetChange: (preset: 'fast' | 'balanced' | 'high') => void;
  reconstructionMode: 'sparse' | 'full';
  onReconstructionModeChange: (mode: 'sparse' | 'full') => void;
  featureType: 'sift' | 'akaze' | 'both';
  onFeatureTypeChange: (type: 'sift' | 'akaze' | 'both') => void;
  guidedMatching: boolean;
  onGuidedMatchingChange: (enabled: boolean) => void;
  texturing: boolean;
  onTexturingChange: (enabled: boolean) => void;
  engine: 'colmap' | 'alicevision';
  onEngineChange: (engine: 'colmap' | 'alicevision') => void;
}

function toSingleNumber(value: number | [number, number]): number {
  return Array.isArray(value) ? value[0] : value;
}

export function ControlPanel({
  isOpen,
  onOpenChange,
  isCameraActive,
  facingMode,
  onToggleFacingMode,
  objectScale,
  onObjectScaleChange,
  objectYawDeg,
  onObjectYawDegChange,
  onUploadPhotosClick,
  onUploadGlbClick,
  onResetPlacement,
  photoCaptureMode,
  onPhotoCaptureModeChange,
  isPhotoSessionActive,
  photoFrameCount,
  frames,
  onRemoveFrame,
  onStartPhotoSession,
  onStopPhotoSession,
  onCapturePhotoFrame,
  onResetPhotoSession,
  webhookUrl,
  defaultWebhookUrl,
  webhookOverride,
  onWebhookOverrideChange,
  onSubmitToWebhook,
  isWebhookSubmitting,
  preset,
  onPresetChange,
  reconstructionMode,
  onReconstructionModeChange,
  featureType,
  onFeatureTypeChange,
  guidedMatching,
  onGuidedMatchingChange,
  texturing,
  onTexturingChange,
  engine,
  onEngineChange,
}: ControlPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [isAdvancedOverride, setIsAdvancedOverride] = useState(false);
  const effectiveWebhookUrl = webhookOverride || webhookUrl || defaultWebhookUrl;

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const stopXrSelect = (event: Event) => {
      event.preventDefault();
    };
    el.addEventListener('beforexrselect', stopXrSelect);
    return () => el.removeEventListener('beforexrselect', stopXrSelect);
  }, []);

  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      label="Scene & Depth Inspector"
      side="end"
      width={560}
      hasScrim={true}
    >
      <VStack
        ref={panelRef}
        gap={4}
        className="ar-interactive-surface"
        style={{
          maxHeight: '85vh',
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          width: '100%',
          wordWrap: 'break-word',
          overflowWrap: 'break-word',
        }}
      >
        <HStack justify="between" align="center" width="100%">
          <Heading level={3} weight="semibold">
            Scene & Depth Inspector
          </Heading>
          <Button label="×" variant="ghost" size="sm" onClick={() => onOpenChange(false)} />
        </HStack>
        <Section padding={0} variant="transparent">
          <VStack gap={3}>
            <Heading level={3} weight="semibold">
              Multi-Angle Photo Scan
            </Heading>
              <Text type="supporting" color="secondary" size="sm">
                Capture overlapping photos or upload images, then build a 3D .glb model directly — no ZIP step.
              </Text>

            <SegmentedControl
              label="Capture mode"
              value={photoCaptureMode}
              onChange={(val) => onPhotoCaptureModeChange(val as CaptureMode)}
              size="sm"
              layout="fill"
              isDisabled={isPhotoSessionActive}
            >
              <SegmentedControlItem value="manual" label="Manual Snap" />
              <SegmentedControlItem value="auto" label="Auto 1/s" />
            </SegmentedControl>

            <HStack gap={2} align="center" justify="between">
              <Badge
                variant={isPhotoSessionActive ? 'success' : 'info'}
                label={isPhotoSessionActive ? 'Session Active' : 'Session Idle'}
              />
              <Text type="supporting" color="secondary" size="sm" hasTabularNumbers>
                {photoFrameCount} photo{photoFrameCount !== 1 ? 's' : ''}
              </Text>
            </HStack>

            {frames.length > 0 && (
              <PhotoFramePreview
                frames={frames}
                onRemoveFrame={onRemoveFrame}
                maxVisible={8}
              />
            )}

            <HStack gap={2} wrap="wrap">
              {!isPhotoSessionActive ? (
                <Button
                  label="Start Session"
                  variant="primary"
                  size="sm"
                  onClick={onStartPhotoSession}
                  isDisabled={!isCameraActive}
                />
              ) : (
                <>
                  <Button
                    label="Stop Session"
                    variant="destructive"
                    size="sm"
                    onClick={onStopPhotoSession}
                  />
                  {photoCaptureMode === 'manual' && (
                    <Button
                      label="Capture Frame"
                      variant="secondary"
                      size="sm"
                      onClick={onCapturePhotoFrame}
                    />
                  )}
                </>
              )}
              <Button
                label="Upload Photos"
                variant="secondary"
                size="sm"
                onClick={onUploadPhotosClick}
              />
            </HStack>

            {isPhotoSessionActive && (
              <PhotoCaptureGuide
                isSessionActive={isPhotoSessionActive}
                frameCount={photoFrameCount}
                captureMode={photoCaptureMode}
                onDismiss={() => {}}
              />
            )}

            <VStack gap={1}>
              <Text type="label" size="sm">
                Reconstruction quality preset
              </Text>
              <SegmentedControl
                label="Reconstruction preset"
                value={preset}
                onChange={(val) => onPresetChange(val as 'fast' | 'balanced' | 'high')}
                size="sm"
                layout="fill"
                isDisabled={isPhotoSessionActive}
              >
                <SegmentedControlItem value="fast" label="Fast" />
                <SegmentedControlItem value="balanced" label="Balanced" />
                <SegmentedControlItem value="high" label="High" />
              </SegmentedControl>
              <Text type="supporting" color="secondary" size="sm">
                {preset === 'fast'
                  ? 'Smaller images, sequential matching — quicker, lower detail.'
                  : preset === 'high'
                    ? 'Larger images, exhaustive matching — slower, higher detail.'
                    : 'Balanced speed and detail.'}
              </Text>
            </VStack>

            <VStack gap={1}>
              <Text type="label" size="sm">
                Reconstruction mode
              </Text>
              <SegmentedControl
                label="Reconstruction mode"
                value={reconstructionMode}
                onChange={(val) => onReconstructionModeChange(val as 'sparse' | 'full')}
                size="sm"
                layout="fill"
                isDisabled={isPhotoSessionActive}
              >
                <SegmentedControlItem value="full" label="Full (mesh)" />
                <SegmentedControlItem value="sparse" label="Sparse (preview only)" />
              </SegmentedControl>
              <Text type="supporting" color="secondary" size="sm">
                {reconstructionMode === 'sparse'
                  ? 'Stops after sparse reconstruction — faster preview, no dense mesh.'
                  : 'Runs full dense reconstruction pipeline — complete textured mesh.'}
              </Text>
            </VStack>

            <VStack gap={1}>
              <Text type="label" size="sm">
                Feature type
              </Text>
              <SegmentedControl
                label="Feature type"
                value={featureType}
                onChange={(val) => onFeatureTypeChange(val as 'sift' | 'akaze' | 'both')}
                size="sm"
                layout="fill"
                isDisabled={isPhotoSessionActive}
              >
                <SegmentedControlItem value="sift" label="SIFT" />
                <SegmentedControlItem value="akaze" label="AKAZE" />
                <SegmentedControlItem value="both" label="SIFT + AKAZE" />
              </SegmentedControl>
              <Text type="supporting" color="secondary" size="sm">
                {featureType === 'sift'
                  ? 'Scale-Invariant Feature Transform — general purpose.'
                  : featureType === 'akaze'
                    ? 'Better on textureless surfaces (skin, white objects).'
                    : 'Both feature types — most robust, slowest.'}
              </Text>
            </VStack>

            <Switch
              label="Guided matching"
              description="Geometry-aware matching for repetitive structures (fences, brick, tile)"
              value={guidedMatching}
              onChange={(checked) => onGuidedMatchingChange(checked)}
              size="sm"
              labelSpacing="spread"
              width="100%"
              isDisabled={isPhotoSessionActive}
            />

            <Switch
              label="Texture reconstruction"
              description="Adds color textures to the final mesh"
              value={texturing}
              onChange={(checked) => onTexturingChange(checked)}
              size="sm"
              labelSpacing="spread"
              width="100%"
              isDisabled={isPhotoSessionActive || reconstructionMode === 'sparse'}
            />

            <VStack gap={1}>
              <Text type="label" size="sm">
                Photogrammetry engine
              </Text>
              <SegmentedControl
                label="Photogrammetry engine"
                value={engine}
                onChange={(val) => onEngineChange(val as 'colmap' | 'alicevision')}
                size="sm"
                layout="fill"
                isDisabled={isPhotoSessionActive}
              >
                <SegmentedControlItem value="colmap" label="COLMAP" />
                <SegmentedControlItem value="alicevision" label="AliceVision" />
              </SegmentedControl>
              <Text type="supporting" color="secondary" size="sm">
                {engine === 'alicevision'
                  ? 'Windows-only — requires AliceVision executables on PATH.'
                  : 'COLMAP photogrammetry pipeline (default).'}
              </Text>
            </VStack>

            {photoFrameCount > 0 && (
              <>
                <HStack gap={2} wrap="wrap">
                  <Button
                    label="Reset Session"
                    variant="ghost"
                    size="sm"
                    onClick={onResetPhotoSession}
                  />
                </HStack>

                <VStack gap={2}>
                  <HStack align="center" justify="between" width="100%">
                    <VStack gap={1}>
                      <Text type="label" size="sm">
                        3D Reconstruction Backend URL
                      </Text>
                      <Text type="supporting" color="secondary" size="sm">
                        {effectiveWebhookUrl || 'Not configured — set VITE_PHOTOGRAMMETRY_API'}
                      </Text>
                    </VStack>
                    <Switch
                      label="Advanced: override URL"
                      value={isAdvancedOverride}
                      onChange={setIsAdvancedOverride}
                      size="sm"
                      labelSpacing="spread"
                    />
                  </HStack>
                  {isAdvancedOverride && (
                    <TextInput
                      label=""
                      value={webhookOverride}
                      onChange={(val: string) => onWebhookOverrideChange(val)}
                      placeholder={defaultWebhookUrl || 'http://localhost:3001'}
                      width="100%"
                    />
                  )}
                </VStack>

                {effectiveWebhookUrl && (
                  <Button
                    label={isWebhookSubmitting ? 'Building 3D…' : 'Build 3D (raw photos)'}
                    variant="primary"
                    size="sm"
                    onClick={onSubmitToWebhook}
                    isDisabled={isWebhookSubmitting}
                  />
                )}
              </>
            )}
          </VStack>
        </Section>

        <Divider />

        <Section padding={0} variant="transparent">
          <VStack gap={3}>
            <Heading level={3} weight="semibold">
              Scene & AR Placement
            </Heading>
            <HStack gap={2} wrap="wrap">
              <Button
                label="Import .glb"
                variant="secondary"
                size="sm"
                onClick={onUploadGlbClick}
              />
              {isCameraActive && (
                <Button
                  label={facingMode === 'environment' ? 'Use Front Camera' : 'Use Rear Camera'}
                  variant="ghost"
                  size="sm"
                  onClick={onToggleFacingMode}
                />
              )}
            </HStack>
            <Slider
              label="Scale"
              value={Math.round(objectScale * 100)}
              min={30}
              max={250}
              step={5}
              valueDisplay="text"
              formatValue={(v) => `${(v / 100).toFixed(2)}x`}
              onChange={(val: number | [number, number]) =>
                onObjectScaleChange(toSingleNumber(val) / 100)
              }
              width="100%"
            />
            <Slider
              label="Yaw Rotation"
              value={objectYawDeg}
              min={-180}
              max={180}
              step={5}
              valueDisplay="text"
              formatValue={(v) => `${v}°`}
              onChange={(val: number | [number, number]) =>
                onObjectYawDegChange(toSingleNumber(val))
              }
              width="100%"
            />
            <HStack justify="between" align="center">
              <Text type="supporting" color="secondary" size="sm">
                Drag viewport to orbit or zoom.
              </Text>
              <Button
                label="Reset"
                variant="ghost"
                size="sm"
                onClick={onResetPlacement}
              />
            </HStack>
          </VStack>
        </Section>
      </VStack>
    </Drawer>
  );
}
