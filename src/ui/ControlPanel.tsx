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
import type { DepthGeometryMode } from '../geometry/depthToMesh';
import type { CaptureMode } from '../ar/multiPhotoCapture';
import type { PhotoFrame } from '../ar/multiPhotoCapture';

export type InputSourceMode = 'sample' | 'camera' | 'image' | 'glb';

export interface ControlPanelProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  geometryMode: DepthGeometryMode;
  onGeometryModeChange: (mode: DepthGeometryMode) => void;
  isLiveStreaming: boolean;
  onLiveStreamingChange: (streaming: boolean) => void;
  isCameraActive: boolean;
  facingMode: 'environment' | 'user';
  onToggleFacingMode: () => void;
  depthScale: number;
  onDepthScaleChange: (val: number) => void;
  edgeCullThreshold: number;
  onEdgeCullThresholdChange: (val: number) => void;
  nearCutoff: number;
  onNearCutoffChange: (val: number) => void;
  objectScale: number;
  onObjectScaleChange: (val: number) => void;
  objectYawDeg: number;
  onObjectYawDegChange: (val: number) => void;
  onUploadImageClick: () => void;
  onUploadGlbClick: () => void;
  onResetPlacement: () => void;
  isDepthDisabled: boolean;
  photoCaptureMode: CaptureMode;
  onPhotoCaptureModeChange: (mode: CaptureMode) => void;
  isPhotoSessionActive: boolean;
  photoFrameCount: number;
  frames: PhotoFrame[];
  onRemoveFrame: (index: number) => void;
  onStartPhotoSession: () => void;
  onStopPhotoSession: () => void;
  onCapturePhotoFrame: () => void;
  onExportPhotoPack: () => void;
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
}

function toSingleNumber(value: number | [number, number]): number {
  return Array.isArray(value) ? value[0] : value;
}

export function ControlPanel({
  isOpen,
  onOpenChange,
  geometryMode,
  onGeometryModeChange,
  isLiveStreaming,
  onLiveStreamingChange,
  isCameraActive,
  facingMode,
  onToggleFacingMode,
  depthScale,
  onDepthScaleChange,
  edgeCullThreshold,
  onEdgeCullThresholdChange,
  nearCutoff,
  onNearCutoffChange,
  objectScale,
  onObjectScaleChange,
  objectYawDeg,
  onObjectYawDegChange,
  onUploadImageClick,
  onUploadGlbClick,
  onResetPlacement,
  isDepthDisabled,
  photoCaptureMode,
  onPhotoCaptureModeChange,
  isPhotoSessionActive,
  photoFrameCount,
  frames,
  onRemoveFrame,
  onStartPhotoSession,
  onStopPhotoSession,
  onCapturePhotoFrame,
  onExportPhotoPack,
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
      width={360}
      hasScrim={false}
    >
      <VStack
        ref={panelRef}
        gap={4}
        className="ar-interactive-surface"
      >
        <Section padding={0} variant="transparent">
          <VStack gap={3}>
            <Heading level={3} weight="semibold">
              Capture & Assets
            </Heading>
            <HStack gap={2} wrap="wrap">
              <Button
                label="Upload Photo"
                variant="secondary"
                size="sm"
                onClick={onUploadImageClick}
              />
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
            {isCameraActive && (
              <Switch
                label="Continuous Live Depth"
                description="Turn off to freeze the captured 3D mesh for placement."
                value={isLiveStreaming}
                onChange={(checked) => onLiveStreamingChange(checked)}
                size="sm"
                labelSpacing="spread"
                width="100%"
              />
            )}
          </VStack>
        </Section>

        <Divider />

        <Section padding={0} variant="transparent">
          <VStack gap={3}>
            <Heading level={3} weight="semibold">
              Depth Reconstruction
            </Heading>
            <SegmentedControl
              label="Geometry representation"
              value={geometryMode}
              onChange={(val) => onGeometryModeChange(val as DepthGeometryMode)}
              size="sm"
              layout="fill"
              isDisabled={isDepthDisabled}
            >
              <SegmentedControlItem value="mesh" label="3D Relief Mesh" />
              <SegmentedControlItem value="points" label="Point Cloud" />
            </SegmentedControl>

            <Slider
              label="Depth Extrusion"
              value={Math.round(depthScale * 100)}
              min={10}
              max={80}
              step={2}
              valueDisplay="text"
              formatValue={(v) => `${v}%`}
              isDisabled={isDepthDisabled}
              onChange={(val: number | [number, number]) =>
                onDepthScaleChange(toSingleNumber(val) / 100)
              }
              width="100%"
            />

            <Slider
              label="Edge Cutout (Anti-Stretch)"
              value={Math.round(edgeCullThreshold * 100)}
              min={3}
              max={45}
              step={1}
              valueDisplay="text"
              formatValue={(v) => `${v}%`}
              isDisabled={isDepthDisabled || geometryMode !== 'mesh'}
              onChange={(val: number | [number, number]) =>
                onEdgeCullThresholdChange(toSingleNumber(val) / 100)
              }
              width="100%"
            />

            <Slider
              label="Background Clip"
              value={Math.round(nearCutoff * 100)}
              min={0}
              max={65}
              step={2}
              valueDisplay="text"
              formatValue={(v) => `${v}%`}
              isDisabled={isDepthDisabled}
              onChange={(val: number | [number, number]) =>
                onNearCutoffChange(toSingleNumber(val) / 100)
              }
              width="100%"
            />
          </VStack>
        </Section>

        <Divider />

        <Section padding={0} variant="transparent">
          <VStack gap={3}>
            <Heading level={3} weight="semibold">
              Multi-Angle Photo Scan
            </Heading>
            <Text type="supporting" color="secondary" size="sm">
              Capture multiple angles for photogrammetry reconstruction (requires external webhook service).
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
                {photoFrameCount} frame{photoFrameCount !== 1 ? 's' : ''}
              </Text>
            </HStack>

            {frames.length > 0 && (
              <PhotoFramePreview
                frames={frames}
                onRemoveFrame={onRemoveFrame}
                maxVisible={8}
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
              description="Adds color textures to the final mesh (like Meshroom Texturing node)"
              value={texturing}
              onChange={(checked) => onTexturingChange(checked)}
              size="sm"
              labelSpacing="spread"
              width="100%"
              isDisabled={isPhotoSessionActive || reconstructionMode === 'sparse'}
            />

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
            </HStack>

            {isPhotoSessionActive && (
              <PhotoCaptureGuide
                isSessionActive={isPhotoSessionActive}
                frameCount={photoFrameCount}
                captureMode={photoCaptureMode}
                onDismiss={() => {}}
              />
            )}

            {photoFrameCount > 0 && (
              <>
                <HStack gap={2} wrap="wrap">
                  <Button
                    label="Export .zip Photo Pack"
                    variant="secondary"
                    size="sm"
                    onClick={onExportPhotoPack}
                  />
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
                      placeholder={defaultWebhookUrl || 'http://localhost:3001/api/process'}
                      width="100%"
                    />
                  )}
                </VStack>

                {effectiveWebhookUrl && (
                  <Button
                    label={isWebhookSubmitting ? 'Submitting...' : 'Submit to Webhook'}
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
              AR Placement Transform
            </Heading>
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
