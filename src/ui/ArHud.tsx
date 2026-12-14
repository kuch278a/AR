import { useEffect, useRef } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { VStack, HStack } from '@astryxdesign/core';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import type { RuntimeCapabilities } from '../ar/capabilities';

export interface ArHudProps {
  isCameraActive: boolean;
  isXrActive: boolean;
  hasAsset: boolean;
  capabilities: RuntimeCapabilities;
  errorMessage: string | null;
  onDismissError: () => void;
  onToggleXr: () => void;
  onOpenControls: () => void;
  onOpenShare?: () => void;
  onUploadPhotosClick: () => void;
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
  isCameraActive,
  isXrActive,
  hasAsset,
  errorMessage,
  onDismissError,
  onOpenControls,
  onOpenShare,
  onUploadPhotosClick,
  isSharedViewer,
  isAutoCapturing,
  photoFrameCount,
}: Pick<
  ArHudProps,
  | 'isCameraActive'
  | 'isXrActive'
  | 'hasAsset'
  | 'errorMessage'
  | 'onDismissError'
  | 'onOpenControls'
  | 'onOpenShare'
  | 'onUploadPhotosClick'
  | 'isSharedViewer'
  | 'isAutoCapturing'
  | 'photoFrameCount'
>) {
  const headerRef = useRef<HTMLDivElement | null>(null);
  useBlockXrSelect(headerRef);

  const statusVariant = isXrActive || isSharedViewer
    ? 'accent'
    : isAutoCapturing
      ? 'warning'
      : isCameraActive || photoFrameCount > 0
        ? 'success'
        : 'neutral';

  const photoLabel = `${photoFrameCount} photo${photoFrameCount === 1 ? '' : 's'}`;
  const statusText = isXrActive
    ? 'WebXR AR Active — Tap a surface to place'
    : isSharedViewer
      ? 'Shared 3D Asset Ready'
      : isAutoCapturing
        ? `Capturing (${photoLabel})…`
        : isCameraActive
          ? `Camera Ready · ${photoLabel}`
          : photoFrameCount > 0
            ? `${photoLabel} ready for 3D`
            : 'Capture or upload multi-angle photos';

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
                Photo2AR
              </Heading>
              <StatusDot
                variant={statusVariant}
                label="Capture status"
                isPulsing={isAutoCapturing || isXrActive}
              />
              <Text type="supporting" color="secondary" size="sm" hasTabularNumbers>
                {statusText}
              </Text>
            </HStack>
          </VStack>

          <HStack gap={2} align="center" wrap="wrap">
            {!isXrActive && (
              <>
                <Button
                  label="Upload Photos"
                  variant="secondary"
                  size="sm"
                  onClick={onUploadPhotosClick}
                />
                <Button
                  label="Controls"
                  variant="secondary"
                  size="sm"
                  onClick={onOpenControls}
                />
                {hasAsset && onOpenShare && (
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
      </Card>

      {isSharedViewer && (
        <Banner
          status="info"
          title="Shared AR Asset"
          description="You are viewing a shared 3D model. Tap 'Enter WebXR AR' to place it in your space."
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
  isXrActive,
  hasAsset,
  capabilities,
  onToggleXr,
  onUploadPhotosClick,
  isSharedViewer,
  isAutoCapturing,
  onAutoCapture,
  photoFrameCount,
  webhookUrl,
  isWebhookSubmitting,
  onSubmitToWebhook,
}: Pick<
  ArHudProps,
  | 'isXrActive'
  | 'hasAsset'
  | 'capabilities'
  | 'onToggleXr'
  | 'onUploadPhotosClick'
  | 'isSharedViewer'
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
          {!isXrActive && !isSharedViewer && (
            <>
              {capabilities.hasCamera && (
                isAutoCapturing ? (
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
                    onClick={onAutoCapture}
                  />
                )
              )}

              {!capabilities.hasCamera && (
                <Button
                  label="Upload Photos"
                  variant="secondary"
                  size="md"
                  onClick={onUploadPhotosClick}
                />
              )}

              {photoFrameCount >= 3 && webhookUrl && (
                <Button
                  label={isWebhookSubmitting ? 'Submitting...' : 'Build 3D (.glb)'}
                  variant="primary"
                  size="md"
                  isDisabled={isWebhookSubmitting}
                  onClick={onSubmitToWebhook}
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
        </HStack>
      </Card>
    </HStack>
  );
}
