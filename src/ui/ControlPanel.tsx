import { useEffect, useRef } from 'react';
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
import type { DepthGeometryMode } from '../geometry/depthToMesh';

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
}: ControlPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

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
