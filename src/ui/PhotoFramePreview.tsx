import { useEffect, useState } from 'react';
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
      const blob = new Blob([frame.jpeg as unknown as BlobPart], { type: 'image/jpeg' });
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
    <Card variant="muted" padding={3} elevation="none">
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

        <HStack wrap="wrap" gap={2} align="start">
          {thumbnails.map((url, idx) => {
            const actualIndex = frames.length - maxVisible + idx;
            const isSelected = selectedIndex === actualIndex;

            return (
              <Card
                key={actualIndex}
                variant={isSelected ? 'default' : 'muted'}
                padding={0}
                elevation={isSelected ? 'med' : 'none'}
                width="96px"
                height="72px"
                onClick={() => setSelectedIndex(isSelected ? null : actualIndex)}
              >
                <VStack gap={0} width="100%" height="100%">
                  <img
                    src={url}
                    alt={`Frame ${actualIndex + 1}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  <HStack justify="end" width="100%" paddingBlockStart={0} paddingBlockEnd={0} paddingInlineStart={1} paddingInlineEnd={1}>
                    <Badge variant="info" label={String(actualIndex + 1)} />
                  </HStack>
                </VStack>
                {onRemoveFrame && isSelected && (
                  <Button
                    label="Remove"
                    variant="destructive"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFrame(actualIndex);
                      setSelectedIndex(null);
                    }}
                  />
                )}
              </Card>
            );
          })}
        </HStack>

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
