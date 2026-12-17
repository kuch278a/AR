import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';

export interface ReconstructionJob {
  id: string;
  status: 'processing' | 'completed' | 'failed' | 'queued';
  progress: number;
  stage?: string;
  stageDescription?: string;
  glbUrl?: string;
  error?: string;
  frameCount?: number;
  photoCount?: number;
  preset?: string;
  mode?: 'sparse' | 'full';
  featureType?: 'sift' | 'akaze' | 'both';
  guidedMatching?: boolean;
  texturing?: boolean;
  engine?: 'colmap' | 'alicevision';
}

export interface ReconstructionStatusProps {
  job: ReconstructionJob | null;
  onLoadModel?: (glbUrl: string) => void;
  onDismiss?: () => void;
}

const PROGRESS_STAGES: Array<{ threshold: number; label: string }> = [
  { threshold: 0, label: 'Queued' },
  { threshold: 5, label: 'Extracting photos' },
  { threshold: 30, label: 'Extracting features' },
  { threshold: 50, label: 'Matching features' },
  { threshold: 62, label: 'Building sparse model' },
  { threshold: 72, label: 'Undistorting images' },
  { threshold: 82, label: 'Dense reconstruction' },
  { threshold: 85, label: 'Filtering depth maps' },
  { threshold: 88, label: 'Fusing point cloud' },
  { threshold: 95, label: 'Generating mesh' },
  { threshold: 98, label: 'Applying textures' },
  { threshold: 100, label: 'Converting to GLB' },
];

const STAGE_LABELS: Record<string, string> = {
  queued: 'Queued',
  extracting_photos: 'Extracting photos',
  feature_extractor: 'Extracting features',
  feature_extraction_done: 'Features extracted',
  matcher: 'Matching features',
  matching_done: 'Features matched',
  mapper: 'Building sparse model',
  sparse_done: 'Sparse model built',
  undistorter: 'Undistorting images',
  undistortion_done: 'Images undistorted',
  patch_match_stereo: 'Dense reconstruction',
  dense_done: 'Dense reconstruction complete',
  stereo_fusion: 'Fusing point cloud',
  fusion_done: 'Point cloud generated',
  poisson_mesher: 'Generating mesh',
  meshing_done: 'Mesh generated',
  texture_reconstruction: 'Applying textures',
  texturing_done: 'Textures applied',
  complete: 'Complete',
  // AliceVision stages
  camera_init: 'Initializing cameras',
  feature_extraction: 'Extracting features',
  image_matching: 'Finding image pairs',
  feature_matching: 'Matching features',
  incremental_sfm: 'Building sparse model',
  prepare_dense_scene: 'Undistorting images',
  depth_map_estimation: 'Computing depth maps',
  depth_map_filtering: 'Filtering depth maps',
  meshing: 'Generating mesh',
  mesh_filtering: 'Cleaning mesh',
  texturing: 'Applying textures',
};

function getStageLabel(job: ReconstructionJob): string {
  if (job.stageDescription) return job.stageDescription;
  if (job.stage && STAGE_LABELS[job.stage]) return STAGE_LABELS[job.stage];
  for (let i = PROGRESS_STAGES.length - 1; i >= 0; i--) {
    if (job.progress >= PROGRESS_STAGES[i].threshold) {
      return PROGRESS_STAGES[i].label;
    }
  }
  return PROGRESS_STAGES[0].label;
}

export function ReconstructionStatus({
  job,
  onLoadModel,
  onDismiss,
}: ReconstructionStatusProps) {
  if (!job) {
    return null;
  }

  const { status, progress, glbUrl, error, frameCount } = job;

  return (
    <Card variant="transparent" padding={4} elevation="high">
      <VStack gap={3}>
        <HStack justify="between" align="center">
          <HStack gap={2} align="center">
            <Heading level={4} weight="semibold">
              3D Reconstruction
            </Heading>
            <StatusDot
              variant={
                status === 'completed'
                  ? 'success'
                  : status === 'failed'
                    ? 'error'
                    : 'accent'
              }
              label={status}
              isPulsing={status === 'processing'}
            />
          </HStack>
          {onDismiss && (
            <Button label="×" variant="ghost" size="sm" onClick={onDismiss} />
          )}
        </HStack>

        {status === 'processing' && (
          <VStack gap={2}>
            <ProgressBar
              label={getStageLabel(job)}
              value={progress}
              max={100}
              hasValueLabel
              variant="accent"
            />
            <Text size="sm" color="secondary">
              Processing {frameCount ?? '—'} frames with {job.engine ?? 'COLMAP'} photogrammetry
            </Text>
            <Banner
              status="info"
              title="This may take a few minutes"
              description="Complex reconstructions can take 2-5 minutes depending on the number of photos and server load."
            />
          </VStack>
        )}

        {status === 'completed' && glbUrl && (
          <VStack gap={2}>
            <Banner
              status="success"
              title="Reconstruction complete!"
              description={`Your 3D model has been generated from ${frameCount ?? '—'} frames.`}
            />
            <HStack gap={2}>
              {onLoadModel && (
                <Button
                  label="Load 3D Model"
                  variant="primary"
                  size="md"
                  onClick={() => onLoadModel(glbUrl)}
                />
              )}
              <Button
                label="Download GLB"
                variant="secondary"
                size="md"
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = glbUrl;
                  a.download = `reconstruction_${job.id}.glb`;
                  a.click();
                }}
              />
            </HStack>
          </VStack>
        )}

        {status === 'failed' && (
          <VStack gap={2}>
            <Banner
              status="error"
              title="Reconstruction failed"
              description={error ?? 'An unknown error occurred during processing.'}
            />
            <Text size="sm" color="secondary">
              Common issues:
            </Text>
            <ul style={{ margin: 0, paddingLeft: 'var(--spacing-4)' }}>
              <li>
                <Text size="sm" color="secondary">
                  Too few photos (need at least 3, recommend 15+)
                </Text>
              </li>
              <li>
                <Text size="sm" color="secondary">
                  Photos too similar (not enough angles)
                </Text>
              </li>
              <li>
                <Text size="sm" color="secondary">
                  Motion blur or poor lighting
                </Text>
              </li>
              <li>
                <Text size="sm" color="secondary">
                  Server timeout or resource limits
                </Text>
              </li>
            </ul>
          </VStack>
        )}
      </VStack>
    </Card>
  );
}
