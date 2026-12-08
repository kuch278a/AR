import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core';
import { List, ListItem } from '@astryxdesign/core/List';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';

export interface PhotoCaptureGuideProps {
  isSessionActive: boolean;
  frameCount: number;
  captureMode: 'manual' | 'auto';
  onDismiss: () => void;
}

export function PhotoCaptureGuide({
  isSessionActive,
  frameCount,
  captureMode,
  onDismiss,
}: PhotoCaptureGuideProps) {
  const recommendedCount = 15;
  const minCount = 3;
  const progress = Math.min((frameCount / recommendedCount) * 100, 100);

  const captureStatus =
    frameCount >= recommendedCount
      ? 'excellent'
      : frameCount >= 10
        ? 'good'
        : frameCount >= minCount
          ? 'minimum'
          : 'insufficient';

  return (
    <Card variant="muted" padding={4} elevation="med">
      <VStack gap={3}>
        <HStack justify="between" align="center">
          <HStack gap={2} align="center">
            <Heading level={4} weight="semibold">
              3D Scan Guide
            </Heading>
            {isSessionActive && (
              <StatusDot variant="accent" label="Recording" isPulsing />
            )}
          </HStack>
          <Button label="Dismiss" variant="ghost" size="sm" onClick={onDismiss} />
        </HStack>

        <Banner
          status={
            captureStatus === 'excellent'
              ? 'success'
              : captureStatus === 'good'
                ? 'info'
                : captureStatus === 'minimum'
                  ? 'warning'
                  : 'error'
          }
          title={
            captureStatus === 'excellent'
              ? 'Excellent coverage!'
              : captureStatus === 'good'
                ? 'Good coverage'
                : captureStatus === 'minimum'
                  ? 'Minimum coverage reached'
                  : 'Need more photos'
          }
          description={
            captureStatus === 'excellent'
              ? `${frameCount} frames captured. Ready for high-quality reconstruction.`
              : captureStatus === 'good'
                ? `${frameCount} frames captured. Add a few more for best results.`
                : captureStatus === 'minimum'
                  ? `${frameCount} frames captured. ${recommendedCount - frameCount} more recommended.`
                  : `${frameCount} frames captured. Need ${minCount - frameCount} more to process.`
          }
        />

        <VStack gap={2}>
          <HStack justify="between" align="center">
            <Text type="label" size="sm" weight="medium">
              Capture Progress
            </Text>
            <Badge
              variant={captureStatus === 'excellent' || captureStatus === 'good' ? 'success' : 'info'}
              label={`${frameCount}/${recommendedCount}`}
            />
          </HStack>
          <div
            style={{
              width: '100%',
              height: 6,
              backgroundColor: 'var(--color-bg-muted)',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                backgroundColor:
                  captureStatus === 'excellent' || captureStatus === 'good'
                    ? 'var(--color-accent-solid)'
                    : 'var(--color-info-solid)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </VStack>

        <VStack gap={1}>
          <Text type="label" size="sm" weight="medium">
            Best Practices
          </Text>
          <List variant="unordered" spacing="compact">
            <ListItem>
              <Text size="sm" color="secondary">
                Walk around the object in a {captureMode === 'auto' ? 'smooth circle' : 'circle, capturing from multiple angles'}
              </Text>
            </ListItem>
            <ListItem>
              <Text size="sm" color="secondary">
                Keep the object centered in frame
              </Text>
            </ListItem>
            <ListItem>
              <Text size="sm" color="secondary">
                Maintain consistent distance (2-5 feet)
              </Text>
            </ListItem>
            <ListItem>
              <Text size="sm" color="secondary">
                Capture high and low angles for complete coverage
              </Text>
            </ListItem>
            <ListItem>
              <Text size="sm" color="secondary">
                Avoid motion blur — hold steady when {captureMode === 'auto' ? 'moving' : 'capturing'}
              </Text>
            </ListItem>
            <ListItem>
              <Text size="sm" color="secondary">
                Ensure good, even lighting
              </Text>
            </ListItem>
          </List>
        </VStack>

        {captureMode === 'auto' && (
          <Banner
            status="info"
            title="Auto-capture mode"
            description="Photos are captured automatically every second. Walk slowly and steadily around the object."
          />
        )}
      </VStack>
    </Card>
  );
}
