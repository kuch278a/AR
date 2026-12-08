import { useEffect, useRef, useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core';
import { Text } from '@astryxdesign/core/Text';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';

export interface PhotoFrame {
  timestamp: number;
  width: number;
  height: number;
  jpeg: Uint8Array;
}

export interface PhotoFramePreviewProps {
  frames: PhotoFrame[];
  onRemoveFrame?: (index: number) => void;
  maxVisible?: number;
}

export function PhotoFramePreview({
  frames,
  onRemoveFrame,
  maxVisible = 8,
}: PhotoFramePreviewProps) {
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    // Generate thumbnails for visible frames
    const visibleFrames = frames.slice(-maxVisible);
    const urls = visibleFrames.map((frame) => {
      const blob = new Blob([frame.jpeg], { type: 'image/jpeg' });
      return URL.createObjectURL(blob);
    });

    setThumbnails(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [frames, maxVisible]);

  if (frames.length === 0) {
    return null;
  }

  const visibleFrames = frames.slice(-maxVisible);
  const hiddenCount = frames.length - visibleFrames.length;

  return (
    <Card variant="muted" padding={3} elevation="sm">
      <VStack gap={2}>
        <HStack justify="between" align="center">
          <Heading level={5} weight="medium">
            Captured Frames
          </Heading>
          <Badge variant="info" label={`${frames.length} total`} />
        </HStack>

        {hiddenCount > 0 && (
          <Text size="sm" color="secondary">
            Showing last {maxVisible} of {frames.length} frames
          </Text>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
            gap: 'var(--spacing-2)',
          }}
        >
          {thumbnails.map((url, idx) => {
            const actualIndex = frames.length - maxVisible + idx;
            const isSelected = selectedIndex === actualIndex;

            return (
              <div
                key={actualIndex}
                style={{
                  position: 'relative',
                  aspectRatio: '4/3',
                  borderRadius: 'var(--radius-sm)',
                  overflow: 'hidden',
                  border: isSelected
                    ? '2px solid var(--color-accent-solid)'
                    : '1px solid var(--color-border-default)',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onClick={() => setSelectedIndex(isSelected ? null : actualIndex)}
              >
                <img
                  src={url}
                  alt={`Frame ${actualIndex + 1}`}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    bottom: 2,
                    right: 2,
                    backgroundColor: 'rgba(0, 0, 0, 0.7)',
                    color: 'white',
                    fontSize: '10px',
                    padding: '2px 4px',
                    borderRadius: '2px',
                    fontWeight: 600,
                  }}
                >
                  {actualIndex + 1}
                </div>
                {onRemoveFrame && isSelected && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 2,
                      right: 2,
                    }}
                  >
                    <Button
                      label="×"
                      variant="destructive"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFrame(actualIndex);
                        setSelectedIndex(null);
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {selectedIndex !== null && (
          <Text size="sm" color="secondary">
            Frame {selectedIndex + 1} selected
            {onRemoveFrame && ' — Click × to remove'}
          </Text>
        )}
      </VStack>
    </Card>
  );
}
