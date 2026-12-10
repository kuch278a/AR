import { useEffect, useRef } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { VStack, HStack } from '@astryxdesign/core';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import type { RuntimeCapabilities } from '../ar/capabilities';
import type { InferenceBackend } from '../worker/depthTypes';
import type { InputSourceMode } from './ControlPanel';

export interface ArHudProps {
  sourceMode: InputSourceMode;
  onSelectSourceMode: (mode: InputSourceMode) => void;
  backend: InferenceBackend | null;
  modelReady: boolean;
  modelProgress: number;
  modelStatusText: string;
  inferenceMs: number | null;
  isLiveStreaming: boolean;
  isXrActive: boolean;
  hasAsset: boolean;
  capabilities: RuntimeCapabilities;
  errorMessage: string | null;
  onDismissError: () => void;
  onCaptureSnapshot: () => void;
  onToggleXr: () => void;
  onOpenControls: () => void;
  onOpenShare?: () => void;
  isSharedViewer?: boolean;
  isAutoCapturing: boolean;
  onAutoCapture: () => void;
  photoFrameCount: number;
  webhookUrl: string;
  isWebhookSubmitting: boolean;
  onSubmitToWebhook: () => void;
}

function useBlockXrSelect(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stopXrSelect = (event: Event) => {
      event.preventDefault();
    };
    el.addEventListener('beforexrselect', stopXrSelect);
    return () => el.removeEventListener('beforexrselect', stopXrSelect);
  }, [ref]);
}

export function ArHudHeader({
  sourceMode,
  onSelectSourceMode,
  backend,
  modelReady,
  modelProgress,
  modelStatusText,
  inferenceMs,
  isXrActive,
  capabilities,
  errorMessage,
  onDismissError,
  onOpenControls,
  onOpenShare,
  isSharedViewer,
}: Pick<
  ArHudProps,
  | 'sourceMode'
  | 'onSelectSourceMode'
  | 'backend'
  | 'modelReady'
  | 'modelProgress'
  | 'modelStatusText'
  | 'inferenceMs'
  | 'isXrActive'
  | 'capabilities'
  | 'errorMessage'
  | 'onDismissError'
  | 'onOpenControls'
  | 'onOpenShare'
  | 'isSharedViewer'
>) {
  const headerRef = useRef<HTMLDivElement | null>(null);
  useBlockXrSelect(headerRef);

  const statusVariant = !modelReady
    ? 'warning'
    : isXrActive
      ? 'accent'
      : 'success';

  const statusText = isXrActive
    ? 'WebXR AR Active — Tap a surface to place'
    : modelReady
      ? `${backend === 'webgpu' ? 'WebGPU' : 'WASM'} Ready${inferenceMs !== null ? ` · ${inferenceMs} ms` : ''}`
      : modelStatusText;

  return (
    <VStack
      ref={headerRef}
      gap={2}
      className="ar-interactive-surface"
    >
      <Card variant="muted" padding={3} elevation="med">
        <HStack gap={3} justify="between" align="center" wrap="wrap">
          <VStack gap={1}>
            <HStack gap={2} align="center">
              <Heading level={4} weight="semibold">
                Depth2AR
              </Heading>
              <StatusDot
                variant={statusVariant}
                label="Engine status"
                isPulsing={!modelReady || isXrActive}
              />
              <Text type="supporting" color="secondary" size="sm" hasTabularNumbers>
                {statusText}
              </Text>
            </HStack>
          </VStack>

          <HStack gap={2} align="center" wrap="wrap">
            {!isXrActive && (
              <>
                <SegmentedControl
                  label="Input source"
                  value={sourceMode}
                  onChange={(val) => onSelectSourceMode(val as InputSourceMode)}
                  size="sm"
                >
                  <SegmentedControlItem
                    value="camera"
                    label="Live Camera"
                    isDisabled={!capabilities.hasCamera}
                  />
                </SegmentedControl>
                <Button
                  label="Controls"
                  variant="secondary"
                  size="sm"
                  onClick={onOpenControls}
                />
                {onOpenShare && (
                  <Button
                    label="Share"
                    variant="secondary"
                    size="sm"
                    onClick={onOpenShare}
                  />
                )}
              </>
            )}
          </HStack>
        </HStack>

        {!modelReady && (
          <VStack gap={1} paddingBlockStart={2}>
            <ProgressBar
              label="Loading Depth Anything V2 model"
              value={modelProgress}
              max={100}
              hasValueLabel
              variant="accent"
            />
          </VStack>
        )}
      </Card>

      {isSharedViewer && (
        <Banner
          status="info"
          title="Shared AR Asset"
          description="You are viewing a shared AR asset. Tap 'Enter AR' to place it in your space."
          elevation="med"
        />
      )}

      {errorMessage && (
        <Banner
          status="error"
          title="Capture or Session Notice"
          description={errorMessage}
          isDismissable
          dismissLabel="Dismiss"
          onDismiss={onDismissError}
          elevation="med"
        />
      )}
    </VStack>
  );
}

export function ArHudFooter({
  sourceMode,
  isLiveStreaming,
  isXrActive,
  hasAsset,
  modelReady,
  capabilities,
  onCaptureSnapshot,
  onToggleXr,
  isAutoCapturing,
  onAutoCapture,
  photoFrameCount,
  webhookUrl,
  isWebhookSubmitting,
  onSubmitToWebhook,
}: Pick<
  ArHudProps,
  | 'sourceMode'
  | 'isLiveStreaming'
  | 'isXrActive'
  | 'hasAsset'
  | 'modelReady'
  | 'capabilities'
  | 'onCaptureSnapshot'
  | 'onToggleXr'
  | 'isAutoCapturing'
  | 'onAutoCapture'
  | 'photoFrameCount'
  | 'webhookUrl'
  | 'isWebhookSubmitting'
  | 'onSubmitToWebhook'
>) {
  const footerRef = useRef<HTMLDivElement | null>(null);
  useBlockXrSelect(footerRef);

  const xrButtonLabel = isXrActive
    ? 'Exit WebXR AR'
    : capabilities.supportsImmersiveAr
      ? 'Enter WebXR AR'
      : 'Virtual AR Plane';

  return (
    <HStack
      ref={footerRef}
      justify="center"
      className="ar-interactive-surface"
    >
      <Card variant="muted" padding={3} elevation="med">
        <HStack gap={3} align="center" wrap="wrap" justify="center">
          {sourceMode === 'camera' && !isXrActive && (
            <>
              <Button
                label={isLiveStreaming ? 'Freeze 3D Snapshot' : 'Capture Frame'}
                variant="secondary"
                size="md"
                isDisabled={!modelReady || isAutoCapturing}
                onClick={onCaptureSnapshot}
              />
              {isAutoCapturing ? (
                <Button
                  label="Cancel"
                  variant="destructive"
                  size="md"
                  onClick={onAutoCapture}
                />
              ) : (
                <Button
                  label="Capture 15 Photos"
                  variant="primary"
                  size="md"
                  isDisabled={!modelReady}
                  onClick={onAutoCapture}
                />
              )}
            </>
          )}

          <Button
            label={xrButtonLabel}
            variant={isXrActive ? 'destructive' : 'primary'}
            size="md"
            isDisabled={!hasAsset || (!capabilities.supportsImmersiveAr && !isXrActive)}
            tooltip={
              capabilities.supportsImmersiveAr
                ? 'Launch WebXR hit-test placement on real surfaces'
                : 'Native WebXR immersive-ar requires Android Chrome; desktop & iOS use the interactive virtual AR plane.'
            }
            onClick={onToggleXr}
          />

          {!capabilities.supportsImmersiveAr && (
            <Text type="supporting" color="secondary" size="sm">
              Virtual plane active (WebXR immersive-ar available on Android Chrome)
            </Text>
          )}

          {photoFrameCount > 0 && webhookUrl && (
            <Button
              label={isWebhookSubmitting ? 'Submitting...' : 'Submit to Webhook'}
              variant="primary"
              size="md"
              isDisabled={isWebhookSubmitting}
              onClick={onSubmitToWebhook}
            />
          )}
        </HStack>
      </Card>
    </HStack>
  );
}
