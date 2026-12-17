import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { unzipSync } from 'fflate';
import { promises as fs } from 'fs';
import fsSync from 'fs';
import { execFile } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_CMD = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');

function resolveServerScript(filename: string, fallbackFilename?: string): string {
  const candidates = [
    path.join(__dirname, filename),
    path.resolve(__dirname, '..', filename),
    ...(fallbackFilename
      ? [
          path.join(__dirname, fallbackFilename),
          path.resolve(__dirname, '..', fallbackFilename),
        ]
      : []),
  ];
  return candidates.find((candidate) => fsSync.existsSync(candidate)) ?? candidates[0];
}
const app = express();

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3001);
const OUTPUT_DIR = process.env.OUTPUT_DIR || './outputs';
const TEMP_DIR = process.env.TEMP_DIR || './temp';
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const JOBS_DIR = process.env.JOBS_DIR || './jobs';
const CACHE_DIR = process.env.CACHE_DIR || './cache';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const NODE_ENV = process.env.NODE_ENV || 'development';
const ALICEVISION_VOCTREE = process.env.ALICEVISION_VOCTREE || undefined;

// Security
const API_KEY = process.env.PHOTOGRAMMETRY_API_KEY || undefined;
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  : NODE_ENV === 'production'
    ? []
    : ['http://localhost:5173'];

// Limits
const MAX_PHOTOS = Number(process.env.MAX_PHOTOS || 100);
const MIN_PHOTOS = 3;
const MAX_CONCURRENT_JOBS = Number(process.env.MAX_CONCURRENT_JOBS || 1);

// Retention / cleanup
const JOB_RETENTION_HOURS = Number(process.env.JOB_RETENTION_HOURS || 24);
const MAX_JOBS_KEEP = Number(process.env.MAX_JOBS_KEEP || 20);
const TEMP_MAX_AGE_HOURS = Number(process.env.TEMP_MAX_AGE_HOURS || 24);
const OUTPUT_RETENTION_HOURS = Number(process.env.OUTPUT_RETENTION_HOURS || 24);
const CLEANUP_INTERVAL_MS = Number(process.env.CLEANUP_INTERVAL_MS || 30 * 60 * 1000);
const CACHE_RETENTION_HOURS = Number(process.env.CACHE_RETENTION_HOURS || 168);

// Multer memory storage: keeps small uploads in RAM; we read into a Buffer and write
// to the job temp dir ourselves, avoiding cross-device rename issues.
const upload = multer({ storage: multer.memoryStorage(), limits: { files: MAX_PHOTOS } });

// Quality presets for COLMAP
export type ColmapPresetName = 'fast' | 'balanced' | 'high';

interface ColmapPreset {
  label: string;
  maxImageSize: number;
  matcher: 'exhaustive' | 'sequential';
  gpu: boolean;
}

const PRESETS: Record<ColmapPresetName, ColmapPreset> = {
  fast: {
    label: 'Fast',
    maxImageSize: 1600,
    matcher: 'sequential',
    gpu: false,
  },
  balanced: {
    label: 'Balanced',
    maxImageSize: 2400,
    matcher: 'exhaustive',
    gpu: false,
  },
  high: {
    label: 'High',
    maxImageSize: 3200,
    matcher: 'exhaustive',
    gpu: true,
  },
};

function resolvePreset(name?: string): ColmapPreset {
  const key = (name ?? 'balanced') as ColmapPresetName;
  return PRESETS[key] ?? PRESETS.balanced;
}

// ---------------------------------------------------------------------------
// Meshroom-inspired pipeline options
// ---------------------------------------------------------------------------
export type ReconstructionMode = 'sparse' | 'full';
export type FeatureType = 'sift' | 'akaze' | 'both';
export type PhotogrammetryEngine = 'colmap' | 'alicevision';

interface PhotogrammetryOptions {
  preset: ColmapPresetName;
  mode: ReconstructionMode;
  featureType: FeatureType;
  guidedMatching: boolean;
  texturing: boolean;
  engine: PhotogrammetryEngine;
}

const DEFAULT_OPTIONS: PhotogrammetryOptions = {
  preset: 'balanced',
  mode: 'full',
  featureType: 'sift',
  guidedMatching: false,
  texturing: false,
  engine: 'colmap',
};

function resolveEngine(value?: string): PhotogrammetryEngine {
  if (value === 'alicevision' || value === 'colmap') return value;
  return DEFAULT_OPTIONS.engine;
}

function resolveOptions(
  preset?: string,
  mode?: string,
  featureType?: string,
  guidedMatching?: string,
  texturing?: string,
  engine?: string
): PhotogrammetryOptions {
  return {
    preset: ((preset ?? DEFAULT_OPTIONS.preset) as ColmapPresetName),
    mode: ((mode ?? DEFAULT_OPTIONS.mode) as ReconstructionMode),
    featureType: ((featureType ?? DEFAULT_OPTIONS.featureType) as FeatureType),
    guidedMatching: guidedMatching === 'true' || guidedMatching === '1' || DEFAULT_OPTIONS.guidedMatching,
    texturing: texturing === 'true' || texturing === '1' || DEFAULT_OPTIONS.texturing,
    engine: resolveEngine(engine),
  };
}

// ---------------------------------------------------------------------------
// Directories
// ---------------------------------------------------------------------------
await fs.mkdir(OUTPUT_DIR, { recursive: true });
await fs.mkdir(TEMP_DIR, { recursive: true });
await fs.mkdir(UPLOAD_DIR, { recursive: true });
await fs.mkdir(JOBS_DIR, { recursive: true });
await fs.mkdir(CACHE_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// CORS, body parsing, rate limiting
// ---------------------------------------------------------------------------
app.use(
  cors({
    origin: CORS_ORIGINS.length ? CORS_ORIGINS : true,
    credentials: true,
  })
);
app.use(express.json());

// Serve reconstructed GLB files
app.use('/outputs', express.static(OUTPUT_DIR));

const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use(globalLimiter);

const processLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submission requests, please try again later.' },
});

// ---------------------------------------------------------------------------
// Job types & file-based store
// ---------------------------------------------------------------------------
export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface Job {
  id: string;
  status: JobStatus;
  progress: number;
  stage?: string;
  stageDescription?: string;
  glbUrl?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
  frameCount?: number;
  photoCount?: number;
  preset?: ColmapPresetName;
  mode?: ReconstructionMode;
  featureType?: FeatureType;
  guidedMatching?: boolean;
  texturing?: boolean;
  engine?: PhotogrammetryEngine;
  /** Which upload path created this job: ZIP photo-pack or raw frames. */
  source?: 'zip' | 'raw';
}

const jobs = new Map<string, Job>();

function jobPath(jobId: string): string {
  return path.join(JOBS_DIR, `${jobId}.json`);
}

async function saveJob(job: Job): Promise<void> {
  job.updatedAt = Date.now();
  jobs.set(job.id, job);
  await fs.writeFile(jobPath(job.id), JSON.stringify(job, null, 2), 'utf8');
}

function getJob(jobId: string): Job | undefined {
  return jobs.get(jobId);
}

async function loadJobs(): Promise<void> {
  const entries = await fs.readdir(JOBS_DIR).catch(() => []);
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    try {
      const raw = await fs.readFile(path.join(JOBS_DIR, entry), 'utf8');
      const job = JSON.parse(raw) as Job;
      if (job && job.id) jobs.set(job.id, job);
    } catch {
      // Ignore corrupt job files
    }
  }
}

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------
export class ColmapError extends Error {
  readonly step?: string;
  readonly stdout?: string;
  readonly stderr?: string;
  constructor(message: string, options?: { step?: string; stdout?: string; stderr?: string }) {
    super(message);
    this.name = 'ColmapError';
    this.step = options?.step;
    this.stdout = options?.stdout;
    this.stderr = options?.stderr;
  }
}

function lastNonEmptyLines(text: string, count = 5): string {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  return lines.slice(-count).join(' | ');
}

function colmapFriendlyError(error: unknown, step: string): string {
  const colmapError = error as ColmapError;
  const stderr = colmapError.stderr ?? '';
  const stdout = colmapError.stdout ?? '';
  const combined = (stderr + ' ' + stdout).toLowerCase();

  const isTooFew = (text: string) =>
    text.includes('no images') ||
    text.includes('too few') ||
    text.includes('0 features') ||
    text.includes('empty') ||
    text.includes('no feature');

  const isOverlap = (text: string) =>
    text.includes('overlap') ||
    text.includes('no matches') ||
    text.includes('not enough') ||
    text.includes('insufficient');

  if (step === 'feature_extractor') {
    if (isTooFew(combined)) {
      return 'Too few features detected — photos may be blurry, lack texture, or be too similar. Capture more photos from different angles.';
    }
    if (combined.includes('database')) {
      return 'COLMAP could not create the feature database — check that photos are valid images.';
    }
  }
  if (step === 'matcher') {
    if (isOverlap(combined)) {
      return 'Not enough overlap between photos — capture from more angles with ~70% overlap between consecutive shots.';
    }
    if (combined.includes('single image') || combined.includes('one image')) {
      return 'Only one image provided — at least 3 photos are required for reconstruction.';
    }
  }
  if (step === 'mapper') {
    if (isTooFew(combined) || combined.includes('no images') || combined.includes('empty model')) {
      return 'Sparse reconstruction failed — COLMAP could not estimate camera poses. Try more photos with better coverage and overlap.';
    }
    return 'Sparse reconstruction failed — not enough shared features between photos.';
  }
  if (step === 'undistorter') {
    return 'Image undistortion failed — the sparse model may be incomplete. Check the reconstruction logs.';
  }
  if (step === 'patch_match_stereo') {
    return 'Dense reconstruction (stereo matching) failed — try better lighting, steadier photos, or more overlap.';
  }
  if (step === 'stereo_fusion' || step === 'poisson_mesher') {
    return 'Mesh generation failed — the point cloud may be too sparse. Capture more photos from diverse angles.';
  }
  if (step === 'texture_reconstruction') {
    return 'Texture reconstruction failed — the sparse model or mesh may be incomplete.';
  }

  const tail = lastNonEmptyLines(stderr || stdout, 3);
  return tail ? `COLMAP step "${step}" failed: ${tail}` : `COLMAP step "${step}" failed`;
}

function alicevisionFriendlyError(error: unknown, step: string): string {
  const colmapError = error as ColmapError;
  const stderr = colmapError.stderr ?? '';
  const stdout = colmapError.stdout ?? '';
  const combined = (stderr + ' ' + stdout).toLowerCase();

  const isTooFew = (text: string) =>
    text.includes('no images') ||
    text.includes('too few') ||
    text.includes('0 features') ||
    text.includes('empty') ||
    text.includes('no feature');

  const isOverlap = (text: string) =>
    text.includes('overlap') ||
    text.includes('no matches') ||
    text.includes('not enough') ||
    text.includes('insufficient');

  if (step === 'camera_init') {
    if (combined.includes('exif') || combined.includes('sensor')) {
      return 'AliceVision CameraInit failed — photos may lack EXIF metadata. Try --defaultFieldOfView or ensure camera metadata is present.';
    }
    if (isTooFew(combined)) {
      return 'Too few photos for AliceVision — at least 3 images are required.';
    }
  }
  if (step === 'feature_extraction') {
    if (isTooFew(combined)) {
      return 'AliceVision found too few features — photos may be blurry, lack texture, or be too similar. Capture more photos from different angles.';
    }
    if (combined.includes('database')) {
      return 'AliceVision could not create the feature database — check that photos are valid images.';
    }
  }
  if (step === 'image_matching') {
    if (isOverlap(combined)) {
      return 'Not enough overlap between photos for AliceVision — capture from more angles with ~70% overlap between consecutive shots.';
    }
  }
  if (step === 'feature_matching') {
    if (isOverlap(combined)) {
      return 'AliceVision feature matching failed — not enough shared features between photo pairs.';
    }
  }
  if (step === 'incremental_sfm') {
    if (isTooFew(combined) || combined.includes('empty model')) {
      return 'AliceVision sparse reconstruction failed — could not estimate camera poses. Try more photos with better coverage.';
    }
    return 'AliceVision sparse reconstruction failed — not enough shared features between photos.';
  }
  if (step === 'prepare_dense_scene') {
    return 'AliceVision image undistortion failed — the sparse model may be incomplete.';
  }
  if (step === 'depth_map_estimation') {
    return 'AliceVision depth map estimation failed — try better lighting, steadier photos, or more overlap.';
  }
  if (step === 'depth_map_filtering') {
    return 'AliceVision depth map filtering failed — proceeding without filtering.';
  }
  if (step === 'meshing') {
    return 'AliceVision meshing failed — the depth maps may be too sparse. Capture more photos from diverse angles.';
  }
  if (step === 'mesh_filtering') {
    return 'AliceVision mesh filtering failed — using unfiltered mesh.';
  }
  if (step === 'texturing') {
    return 'AliceVision texturing failed — the sparse model or mesh may be incomplete.';
  }

  const tail = lastNonEmptyLines(stderr || stdout, 3);
  return tail ? `AliceVision step "${step}" failed: ${tail}` : `AliceVision step "${step}" failed`;
}

// ---------------------------------------------------------------------------
// COLMAP execution
// ---------------------------------------------------------------------------
function execFilePromise(
  command: string,
  args: string[],
  cwd?: string
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { cwd, maxBuffer: 100 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new ColmapError(`${command} ${args.join(' ')} exited with code ${(error as NodeJS.ErrnoException).code}`, {
              stdout: String(stdout),
              stderr: String(stderr),
            })
          );
        } else {
          resolve({ stdout: String(stdout), stderr: String(stderr) });
        }
      }
    );
  });
}

async function runColmapStep(
  command: string,
  args: string[],
  step: string,
  onStage: (stage: string, description?: string, progress?: number) => void,
  description?: string
): Promise<void> {
  onStage(step, description);
  try {
    await execFilePromise(command, args);
  } catch (error) {
    const colmapError = error as ColmapError;
    throw new ColmapError(colmapFriendlyError(colmapError, step), {
      step,
      stdout: colmapError.stdout,
      stderr: colmapError.stderr,
    });
  }
}

async function runAliceVisionStep(
  command: string,
  args: string[],
  step: string,
  onStage: (stage: string, description?: string, progress?: number) => void,
  description?: string
): Promise<void> {
  onStage(step, description);
  try {
    await execFilePromise(command, args);
  } catch (error) {
    const colmapError = error as ColmapError;
    throw new ColmapError(alicevisionFriendlyError(colmapError, step), {
      step,
      stdout: colmapError.stdout,
      stderr: colmapError.stderr,
    });
  }
}

/**
 * Extract uploaded photo pack ZIP and return frame paths, manifest, and any non-image files.
 */
async function extractPhotoPack(zipPath: string, jobId: string): Promise<{ framePaths: string[]; manifest: string; unknown: string[] }> {
  const jobDir = path.join(TEMP_DIR, jobId);
  await fs.mkdir(jobDir, { recursive: true });

  const zipBuffer = await fs.readFile(zipPath);
  const unzipped = unzipSync(new Uint8Array(zipBuffer));

  const framePaths: string[] = [];
  let manifest = '';
  const unknown: string[] = [];
  for (const [filename, data] of Object.entries(unzipped)) {
    if (filename === 'manifest.json') {
      manifest = Buffer.from(data).toString('utf8');
      await fs.writeFile(path.join(jobDir, 'manifest.json'), data);
      continue;
    }
    if (filename.endsWith('.jpg') || filename.endsWith('.jpeg') || filename.endsWith('.png')) {
      const framePath = path.join(jobDir, filename);
      await fs.writeFile(framePath, data);
      framePaths.push(framePath);
    } else {
      unknown.push(filename);
    }
  }

  return { framePaths: framePaths.sort(), manifest, unknown };
}

/**
 * Write uploaded raw JPEG/PNG frames (multipart) directly to the job temp dir,
 * building a manifest.json without any ZIP encoding/decoding.
 */
async function storeRawFrames(
  files: Array<{ originalname: string; buffer: Buffer }>,
  jobId: string
): Promise<{ framePaths: string[]; manifest: string; unknown: string[] }> {
  const jobDir = path.join(TEMP_DIR, jobId);
  await fs.mkdir(jobDir, { recursive: true });

  const imageExt = /\.(jpe?g|png)$/i;
  const frameFiles: string[] = [];
  const unknown: string[] = [];

  for (const file of files) {
    if (imageExt.test(file.originalname)) {
      const safeName = path.basename(file.originalname).replace(/[^A-Za-z0-9._-]/g, '_');
      const dest = path.join(jobDir, safeName);
      await fs.writeFile(dest, file.buffer);
      frameFiles.push(safeName);
    } else {
      unknown.push(file.originalname);
    }
  }

  const framePaths = frameFiles
    .map((f) => path.join(jobDir, f))
    .sort();

  const manifest = JSON.stringify(
    {
      version: '1.0',
      captureMode: 'raw',
      frameCount: framePaths.length,
      frames: frameFiles.map((filename, _index) => ({
        filename,
        timestamp: 0,
        width: 0,
        height: 0,
      })),
    },
    null,
    2
  );
  await fs.writeFile(path.join(jobDir, 'manifest.json'), manifest, 'utf8');

  return { framePaths, manifest, unknown };
}

/**
 * Run COLMAP photogrammetry reconstruction (Meshroom-inspired pipeline)
 */
async function runColmapReconstruction(
  framePaths: string[],
  jobId: string,
  onStage: (stage: string, description?: string, progress?: number) => void,
  options: PhotogrammetryOptions
): Promise<string> {
  const preset = resolvePreset(options.preset);
  const jobDir = path.join(TEMP_DIR, jobId);
  const imagesDir = path.join(jobDir, 'images');
  const databasePath = path.join(jobDir, 'database.db');
  const sparseDir = path.join(jobDir, 'sparse');
  const denseDir = path.join(jobDir, 'dense');

  await fs.mkdir(imagesDir, { recursive: true });
  await fs.mkdir(sparseDir, { recursive: true });
  await fs.mkdir(denseDir, { recursive: true });

  // Copy images to COLMAP expected directory
  for (let i = 0; i < framePaths.length; i++) {
    const dest = path.join(imagesDir, `image_${i.toString().padStart(4, '0')}.jpg`);
    await fs.copyFile(framePaths[i], dest);
  }

  const setProgress = (stage: string, description?: string, progress?: number) => {
    onStage(stage, description, progress);
  };

  setProgress('extracting_photos', 'Copying and preparing photos', 5);

  // ── Step 1: Feature extraction ──
  // Meshroom: supports SIFT, DSP-SIFT, AKAZE. We expose SIFT and AKAZE.
  const featureExtractorArgs: string[] = [
    'feature_extractor',
    '--database_path', databasePath,
    '--image_path', imagesDir,
    '--SiftExtraction.max_image_size', String(preset.maxImageSize),
    ...(preset.gpu ? ['--SiftExtraction.use_gpu', '1'] : []),
  ];

  if (options.featureType === 'akaze' || options.featureType === 'both') {
    featureExtractorArgs.push('--SiftExtraction.use_akaze', '1');
  }
  if (options.featureType === 'both') {
    featureExtractorArgs.push('--SiftExtraction.describer_types', 'sift,akaze');
  }

  await runColmapStep(
    'colmap',
    featureExtractorArgs,
    'feature_extractor',
    setProgress,
    `Extracting features (${options.featureType}, max image size ${preset.maxImageSize})`
  );
  setProgress('feature_extraction_done', 'Feature extraction complete', 30);

  // ── Step 2: Feature matching ──
  // Meshroom: ImageMatching pre-pass + FeatureMatching with guided matching
  const matcher = preset.matcher === 'sequential' ? 'sequential_matcher' : 'exhaustive_matcher';
  const matcherArgs: string[] = [matcher, '--database_path', databasePath];
  if (preset.matcher === 'sequential') {
    matcherArgs.push('--SequentialMatching.overlap', '10');
  }
  if (options.guidedMatching) {
    matcherArgs.push('--SiftMatching.guided_matching', '1');
  }
  if (options.featureType === 'akaze' || options.featureType === 'both') {
    matcherArgs.push('--SiftMatching.use_akaze', '1');
  }

  await runColmapStep('colmap', matcherArgs, 'matcher', setProgress, 'Matching features between photos');
  setProgress('matching_done', 'Feature matching complete', 50);

  // ── Step 3: Sparse reconstruction (Structure-from-Motion) ──
  const mapperArgs: string[] = [
    'mapper',
    '--database_path', databasePath,
    '--image_path', imagesDir,
    '--output_path', sparseDir,
    '--Mapper.min_model_size', '3',
  ];

  if (options.featureType === 'akaze' || options.featureType === 'both') {
    mapperArgs.push('--Mapper.use_akaze', '1');
  }

  await runColmapStep(
    'colmap',
    mapperArgs,
    'mapper',
    setProgress,
    'Estimating camera poses and sparse 3D points'
  );
  setProgress('sparse_done', 'Sparse reconstruction complete', 62);

  // ── SfM-first mode: stop after sparse reconstruction ──
  if (options.mode === 'sparse') {
    setProgress('complete', 'Sparse reconstruction complete (SfM-first mode)', 100);
    // Export sparse point cloud as PLY for preview
    const sparsePlyPath = path.join(sparseDir, '0', 'points3D.ply');
    const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
    try {
      await execFilePromise(
        PYTHON_CMD,
        [resolveServerScript('convert_ply_to_glb.py'), sparsePlyPath, glbPath],
        undefined
      );
    } catch {
      // If sparse point cloud conversion fails, still mark complete
    }
    return glbPath;
  }

  // ── Step 4: Image undistortion for dense reconstruction ──
  await runColmapStep(
    'colmap',
    [
      'image_undistorter',
      '--image_path', imagesDir,
      '--input_path', path.join(sparseDir, '0'),
      '--output_path', denseDir,
    ],
    'undistorter',
    setProgress,
    'Undistorting images for dense reconstruction'
  );
  setProgress('undistortion_done', 'Image undistortion complete', 72);

  // ── Step 5: Dense reconstruction (Multi-View Stereo) ──
  await runColmapStep(
    'colmap',
    [
      'patch_match_stereo',
      '--workspace_path', denseDir,
      '--PatchMatchStereo.min_triangulation_angle', '1.0',
    ],
    'patch_match_stereo',
    setProgress,
    'Computing depth maps (dense stereo)'
  );
  setProgress('dense_done', 'Dense reconstruction complete', 82);

  // ── Step 6: Depth map filtering (Meshroom DepthMapFilter equivalent) ──
  // Filter out depth maps with low consistency before fusion
  await filterDepthMaps(denseDir, setProgress);
  setProgress('filter_done', 'Depth maps filtered', 85);

  // ── Step 7: Stereo fusion -> point cloud ──
  await runColmapStep(
    'colmap',
    [
      'stereo_fusion',
      '--workspace_path', denseDir,
      '--output_path', path.join(denseDir, 'fused.ply'),
    ],
    'stereo_fusion',
    setProgress,
    'Fusing depth maps into a point cloud'
  );
  setProgress('fusion_done', 'Point cloud generated', 88);

  // ── Step 8: Poisson meshing ──
  const meshPath = path.join(denseDir, 'mesh.ply');
  await runColmapStep(
    'colmap',
    ['poisson_mesher', '--input_path', path.join(denseDir, 'fused.ply'), '--output_path', meshPath],
    'poisson_mesher',
    setProgress,
    'Generating mesh from point cloud'
  );
  setProgress('meshing_done', 'Mesh generated', 95);

  // ── Step 9: Texturing (Meshroom Texturing equivalent) ──
  let finalMeshPath = meshPath;
  if (options.texturing) {
    const texturedDir = path.join(denseDir, 'textured');
    await fs.mkdir(texturedDir, { recursive: true });
    await runColmapStep(
      'colmap',
      [
        'texture_reconstruction',
        '--input_path', denseDir,
        '--output_path', texturedDir,
      ],
      'texture_reconstruction',
      setProgress,
      'Applying textures to mesh'
    );
    setProgress('texturing_done', 'Texture reconstruction complete', 98);

    // Use the textured mesh if available
    const texturedMeshPath = path.join(texturedDir, 'textured_mesh.ply');
    try {
      await fs.stat(texturedMeshPath);
      finalMeshPath = texturedMeshPath;
    } catch {
      // Fall back to untextured mesh
    }
  }

  // ── Step 10: Convert mesh to GLB ──
  const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
  await convertMeshToGlb(finalMeshPath, glbPath);
  setProgress('complete', 'Reconstruction complete', 100);

  return glbPath;
}

/**
 * Run AliceVision photogrammetry reconstruction (11-step CLI pipeline).
 * Requires AliceVision executables on PATH and ALICEVISION_VOCTREE env var.
 */
async function runAliceVisionReconstruction(
  framePaths: string[],
  jobId: string,
  onStage: (stage: string, description?: string, progress?: number) => void,
  options: PhotogrammetryOptions
): Promise<string> {
  const jobDir = path.join(TEMP_DIR, jobId);
  const imagesDir = path.join(jobDir, 'images');
  const sfmDir = path.join(jobDir, 'sfm');
  const featuresDir = path.join(jobDir, 'features');
  const matchesDir = path.join(jobDir, 'matches');
  const denseDir = path.join(jobDir, 'dense');
  const depthMapsDir = path.join(jobDir, 'depthMaps');
  const depthMapsFilteredDir = path.join(jobDir, 'depthMapsFiltered');
  const meshDir = path.join(jobDir, 'mesh');
  const texturedDir = path.join(jobDir, 'textured');

  await fs.mkdir(imagesDir, { recursive: true });
  await fs.mkdir(sfmDir, { recursive: true });
  await fs.mkdir(featuresDir, { recursive: true });
  await fs.mkdir(matchesDir, { recursive: true });
  await fs.mkdir(denseDir, { recursive: true });
  await fs.mkdir(depthMapsDir, { recursive: true });
  await fs.mkdir(depthMapsFilteredDir, { recursive: true });
  await fs.mkdir(meshDir, { recursive: true });
  await fs.mkdir(texturedDir, { recursive: true });

  // Copy images to AliceVision expected directory
  for (let i = 0; i < framePaths.length; i++) {
    const dest = path.join(imagesDir, `image_${i.toString().padStart(4, '0')}.jpg`);
    await fs.copyFile(framePaths[i], dest);
  }

  const setProgress = (stage: string, description?: string, progress?: number) => {
    onStage(stage, description, progress);
  };

  setProgress('extracting_photos', 'Copying and preparing photos', 5);

  // Resolve camera sensor database (optional; CameraInit has FOV fallback without it)
  const sensorDb = await resolveSensorDb();

  // ── Step 1: CameraInit ──
  const cameraInitArgs: string[] = ['--imageFolder', imagesDir, '--output', path.join(sfmDir, 'sfm.sfm')];
  if (sensorDb) {
    cameraInitArgs.push('--sensorDatabase', sensorDb);
  }

  await runAliceVisionStep(
    'aliceVision_cameraInit',
    cameraInitArgs,
    'camera_init',
    setProgress,
    'Initializing cameras from image metadata'
  );
  setProgress('camera_init_done', 'Camera initialization complete', 10);

  // ── Step 2: FeatureExtraction ──
  const featureExtractArgs: string[] = [
    '--input', path.join(sfmDir, 'sfm.sfm'),
    '--output', featuresDir,
    '--describerTypes', 'sift',
    '--describerPreset', 'normal',
  ];

  await runAliceVisionStep(
    'aliceVision_featureExtraction',
    featureExtractArgs,
    'feature_extraction',
    setProgress,
    'Extracting SIFT features from photos'
  );
  setProgress('feature_extraction_done', 'Feature extraction complete', 30);

  // ── Step 3: ImageMatching ──
  const imageMatchingArgs: string[] = [
    '--input', path.join(sfmDir, 'sfm.sfm'),
    '--featuresFolders', featuresDir,
    '--output', path.join(jobDir, 'imageMatches.txt'),
  ];
  if (ALICEVISION_VOCTREE) {
    imageMatchingArgs.push('--tree', ALICEVISION_VOCTREE);
  }

  await runAliceVisionStep(
    'aliceVision_imageMatching',
    imageMatchingArgs,
    'image_matching',
    setProgress,
    'Finding overlapping image pairs via vocabulary tree'
  );
  setProgress('image_matching_done', 'Image matching complete', 40);

  // ── Step 4: FeatureMatching ──
  const featureMatchingArgs: string[] = [
    '--input', path.join(sfmDir, 'sfm.sfm'),
    '--featuresFolders', featuresDir,
    '--imagePairsList', path.join(jobDir, 'imageMatches.txt'),
    '--output', matchesDir,
  ];

  await runAliceVisionStep(
    'aliceVision_featureMatching',
    featureMatchingArgs,
    'feature_matching',
    setProgress,
    'Matching features between photo pairs'
  );
  setProgress('feature_matching_done', 'Feature matching complete', 50);

  // ── Step 5: IncrementalSfM ──
  const incrementalSfMArgs: string[] = [
    '--input', path.join(sfmDir, 'sfm.sfm'),
    '--featuresFolders', featuresDir,
    '--matchesFolders', matchesDir,
    '--output', sfmDir,
  ];

  await runAliceVisionStep(
    'aliceVision_incrementalSfM',
    incrementalSfMArgs,
    'incremental_sfm',
    setProgress,
    'Estimating camera poses and sparse 3D structure'
  );
  setProgress('sparse_done', 'Sparse reconstruction complete', 62);

  // ── SfM-first mode: stop after sparse reconstruction ──
  if (options.mode === 'sparse') {
    setProgress('complete', 'Sparse reconstruction complete (SfM-first mode)', 100);
    const sparsePlyPath = path.join(sfmDir, '0', 'points3D.ply');
    const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
    try {
      await execFilePromise(
        PYTHON_CMD,
        [resolveServerScript('convert_ply_to_glb.py'), sparsePlyPath, glbPath],
        undefined
      );
    } catch {
      // If sparse point cloud conversion fails, still mark complete
    }
    return glbPath;
  }

  // ── Step 6: PrepareDenseScene ──
  await runAliceVisionStep(
    'aliceVision_prepareDenseScene',
    ['--input', path.join(sfmDir, 'sfm.sfm'), '--output', denseDir],
    'prepare_dense_scene',
    setProgress,
    'Undistorting images for dense reconstruction'
  );
  setProgress('undistortion_done', 'Image undistortion complete', 72);

  // ── Step 7: DepthMapEstimation ──
  await runAliceVisionStep(
    'aliceVision_depthMapEstimation',
    ['--input', path.join(sfmDir, 'sfm.sfm'), '--imagesFolder', denseDir, '--output', depthMapsDir],
    'depth_map_estimation',
    setProgress,
    'Computing per-camera depth maps'
  );
  setProgress('dense_done', 'Depth maps computed', 82);

  // ── Step 8: DepthMapFiltering ──
  await runAliceVisionStep(
    'aliceVision_depthMapFiltering',
    ['--input', path.join(sfmDir, 'sfm.sfm'), '--depthMapsFolder', depthMapsDir, '--output', depthMapsFilteredDir],
    'depth_map_filtering',
    setProgress,
    'Filtering inconsistent depth maps'
  );
  setProgress('filter_done', 'Depth maps filtered', 85);

  // ── Step 9: Meshing ──
  const meshPath = path.join(meshDir, 'mesh.obj');
  await runAliceVisionStep(
    'aliceVision_meshing',
    ['--input', path.join(sfmDir, 'sfm.sfm'), '--depthMapsFolder', depthMapsFilteredDir, '--output', meshPath],
    'meshing',
    setProgress,
    'Fusing depth maps into a mesh'
  );
  setProgress('meshing_done', 'Mesh generated', 90);

  // ── Step 10: MeshFiltering ──
  const meshFilteredPath = path.join(meshDir, 'meshFiltered.obj');
  await runAliceVisionStep(
    'aliceVision_meshFiltering',
    ['--inputMesh', meshPath, '--output', meshFilteredPath],
    'mesh_filtering',
    setProgress,
    'Cleaning mesh noise'
  );
  setProgress('mesh_filtering_done', 'Mesh filtered', 95);

  // ── Step 11: Texturing (optional) ──
  let finalMeshPath = meshFilteredPath;
  if (options.texturing) {
    await runAliceVisionStep(
      'aliceVision_texturing',
      ['--input', path.join(sfmDir, 'sfm.sfm'), '--imagesFolder', denseDir, '--inputMesh', meshFilteredPath, '--output', texturedDir],
      'texturing',
      setProgress,
      'Applying textures to mesh'
    );
    setProgress('texturing_done', 'Texture reconstruction complete', 98);

    const texturedMeshPath = path.join(texturedDir, 'texturedMesh.obj');
    try {
      await fs.stat(texturedMeshPath);
      finalMeshPath = texturedMeshPath;
    } catch {
      // Fall back to filtered mesh
    }
  }

  // ── Step 12: Convert mesh to GLB ──
  const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
  await convertMeshToGlb(finalMeshPath, glbPath);
  setProgress('complete', 'Reconstruction complete', 100);

  return glbPath;
}

/**
 * Resolve the AliceVision camera sensor database path, if available.
 * Looks next to the AliceVision binaries and common install locations.
 */
async function resolveSensorDb(): Promise<string | undefined> {
  const candidates = [
    path.join(__dirname, '..', 'share', 'aliceVision', 'cameraSensors.db'),
    path.join(__dirname, 'share', 'aliceVision', 'cameraSensors.db'),
    'C:\\Users\\unipod\\Documents\\AliceVision-install\\share\\aliceVision\\cameraSensors.db',
    'C:\\Program Files\\AliceVision\\share\\aliceVision\\cameraSensors.db',
  ];
  for (const candidate of candidates) {
    try {
      if (fsSync.existsSync(candidate)) return candidate;
    } catch {
      // ignore
    }
  }
  return undefined;
}

/**
 * Filter depth maps: remove depth maps with insufficient consistent camera views.
 * Meshroom DepthMapFilter equivalent: drops depth maps that don't have enough
 * consistent cameras, reducing noise in the fused point cloud.
 */
async function filterDepthMaps(denseDir: string, _onStage: (stage: string, description?: string, progress?: number) => void): Promise<void> {
  try {
    await execFilePromise(
      PYTHON_CMD,
      [resolveServerScript('filter_depth_maps.py'), denseDir],
      undefined
    );
  } catch {
    // Depth map filtering is optional; proceed even if it fails
  }
}

/**
 * Convert mesh (PLY or textured) to GLB format
 */
async function convertMeshToGlb(meshPath: string, glbPath: string): Promise<void> {
  await execFilePromise(
    PYTHON_CMD,
    [resolveServerScript('convert_mesh_to_glb.py', 'convert_ply_to_glb.py'), meshPath, glbPath],
    undefined
  );
}

/**
 * Process a queued photogrammetry job from a ZIP photo pack
 */
async function processPhotogrammetryJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  const zipPath = path.join(UPLOAD_DIR, `${jobId}.zip`);
  const jobDir = path.join(TEMP_DIR, jobId);

  try {
    job.status = 'processing';
    job.stage = 'queued';
    job.progress = 0;
    await saveJob(job);

    const { framePaths } = await extractPhotoPack(zipPath, jobId);

    if (framePaths.length < MIN_PHOTOS) {
      throw new Error(`At least ${MIN_PHOTOS} photos are required for reconstruction (got ${framePaths.length}).`);
    }

    job.frameCount = framePaths.length;
    job.photoCount = framePaths.length;
    await saveJob(job);

    const reconstructionOptions = {
      preset: job.preset ?? 'balanced',
      mode: job.mode ?? 'full',
      featureType: job.featureType ?? 'sift',
      guidedMatching: job.guidedMatching ?? false,
      texturing: job.texturing ?? false,
      engine: job.engine ?? 'colmap',
    };

    if (reconstructionOptions.engine === 'alicevision') {
      await runAliceVisionReconstruction(framePaths, jobId, (stage, description, progress) => {
        if (typeof progress === 'number') job.progress = progress;
        job.stage = stage;
        job.stageDescription = description;
        void saveJob(job);
      }, reconstructionOptions);
    } else {
      await runColmapReconstruction(framePaths, jobId, (stage, description, progress) => {
        if (typeof progress === 'number') job.progress = progress;
        job.stage = stage;
        job.stageDescription = description;
        void saveJob(job);
      }, reconstructionOptions);
    }

    job.status = 'completed';
    job.progress = 100;
    job.stage = 'complete';
    job.glbUrl = `${BASE_URL}/outputs/${jobId}.glb`;
    await saveJob(job);

    console.log(`✅ Job ${jobId} completed: ${job.glbUrl}`);
  } catch (error) {
    const message =
      error instanceof ColmapError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Unknown error during processing';
    console.error(`❌ Job ${jobId} failed:`, message);
    job.status = 'failed';
    job.error = message;
    await saveJob(job);
  } finally {
    // Remove extracted temp frames to free disk; keep the zip for potential resume
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Process a queued photogrammetry job from raw (non-zipped) uploaded frames.
 * Raw frames are stored directly in the job temp dir; no ZIP is written to uploads/.
 */
async function processRawPhotogrammetryJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  // Raw frames were written to temp by storeRawFrames() before enqueue.
  const jobDir = path.join(TEMP_DIR, jobId);

  try {
    job.status = 'processing';
    job.stage = 'queued';
    job.progress = 0;
    await saveJob(job);

    // Read frame paths + manifest from the raw store layout.
    const manifestRaw = await fs.readFile(path.join(jobDir, 'manifest.json'), 'utf8').catch(() => '{}');
    const manifestRecord = JSON.parse(manifestRaw) as { frames?: Array<{ filename: string }> };

    const framePaths = (manifestRecord.frames ?? [])
      .map((f) => path.join(jobDir, f.filename))
      .filter((p) => p.endsWith('.jpg') || p.endsWith('.jpeg') || p.endsWith('.png'))
      .sort();

    if (framePaths.length < MIN_PHOTOS) {
      throw new Error(`At least ${MIN_PHOTOS} photos are required for reconstruction (got ${framePaths.length}).`);
    }

    job.frameCount = framePaths.length;
    job.photoCount = framePaths.length;
    await saveJob(job);

    const reconstructionOptions = {
      preset: job.preset ?? 'balanced',
      mode: job.mode ?? 'full',
      featureType: job.featureType ?? 'sift',
      guidedMatching: job.guidedMatching ?? false,
      texturing: job.texturing ?? false,
      engine: job.engine ?? 'colmap',
    };

    if (reconstructionOptions.engine === 'alicevision') {
      await runAliceVisionReconstruction(framePaths, jobId, (stage, description, progress) => {
        if (typeof progress === 'number') job.progress = progress;
        job.stage = stage;
        job.stageDescription = description;
        void saveJob(job);
      }, reconstructionOptions);
    } else {
      await runColmapReconstruction(framePaths, jobId, (stage, description, progress) => {
        if (typeof progress === 'number') job.progress = progress;
        job.stage = stage;
        job.stageDescription = description;
        void saveJob(job);
      }, reconstructionOptions);
    }

    job.status = 'completed';
    job.progress = 100;
    job.stage = 'complete';
    job.glbUrl = `${BASE_URL}/outputs/${jobId}.glb`;
    await saveJob(job);

    console.log(`✅ Raw job ${jobId} completed: ${job.glbUrl}`);
  } catch (error) {
    const message =
      error instanceof ColmapError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Unknown error during processing';
    console.error(`❌ Raw job ${jobId} failed:`, message);
    job.status = 'failed';
    job.error = message;
    await saveJob(job);
  } finally {
    // Remove temp frames to free disk; raw jobs have no zip to keep.
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// In-process job queue with concurrency control
// ---------------------------------------------------------------------------
type QueueKind = 'zip' | 'raw';
const queue: Array<{ jobId: string; kind: QueueKind }> = [];
let running = 0;
let processingLoop = false;

async function processQueue(): Promise<void> {
  if (processingLoop) return;
  processingLoop = true;
  try {
    while (queue.length > 0) {
      while (running >= MAX_CONCURRENT_JOBS) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      const item = queue.shift();
      if (!item) continue;
      const job = jobs.get(item.jobId);
      if (!job || job.status !== 'queued') continue;
      running++;
      try {
        if (item.kind === 'raw') {
          await processRawPhotogrammetryJob(item.jobId);
        } else {
          await processPhotogrammetryJob(item.jobId);
        }
      } finally {
        running--;
      }
    }
  } finally {
    processingLoop = false;
  }
}

function enqueueJob(jobId: string, kind: QueueKind = 'zip'): void {
  queue.push({ jobId, kind });
  void processQueue();
}

function queuePosition(jobId: string): number {
  return queue.filter((q) => q.jobId !== jobId).length + 1;
}

// ---------------------------------------------------------------------------
// Periodic cleanup
// ---------------------------------------------------------------------------
const HOUR_MS = 60 * 60 * 1000;

async function cleanup(): Promise<void> {
  const now = Date.now();
  const jobRetentionMs = JOB_RETENTION_HOURS * HOUR_MS;
  const tempMaxAgeMs = TEMP_MAX_AGE_HOURS * HOUR_MS;
  const outputRetentionMs = OUTPUT_RETENTION_HOURS * HOUR_MS;
  const cacheRetentionMs = CACHE_RETENTION_HOURS * HOUR_MS;

  // Determine which recent jobs to keep regardless of age
  const allJobs = Array.from(jobs.values()).sort((a, b) => b.createdAt - a.createdAt);
  const keepIds = new Set(allJobs.slice(0, MAX_JOBS_KEEP).map((j) => j.id));

  for (const job of allJobs) {
    const age = now - job.createdAt;
    const isRecent = age < jobRetentionMs;
    const isKept = keepIds.has(job.id);

    if (!isRecent && !isKept) {
      // Drop job record and its outputs
      jobs.delete(job.id);
      await fs.unlink(jobPath(job.id)).catch(() => undefined);
      await fs.unlink(path.join(OUTPUT_DIR, `${job.id}.glb`)).catch(() => undefined);
      await fs.rm(path.join(TEMP_DIR, job.id), { recursive: true, force: true }).catch(() => undefined);
      await fs.unlink(path.join(UPLOAD_DIR, `${job.id}.zip`)).catch(() => undefined);
      continue;
    }

    // Clean temp dirs older than temp max age for retained jobs
    if (job.status === 'completed' || job.status === 'failed') {
      await fs.rm(path.join(TEMP_DIR, job.id), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  // Remove orphaned temp directories
  try {
    const tempEntries = await fs.readdir(TEMP_DIR).catch(() => []);
    for (const entry of tempEntries) {
      const full = path.join(TEMP_DIR, entry);
      const stat = await fs.stat(full).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;
      if (now - stat.mtimeMs > tempMaxAgeMs) {
        await fs.rm(full, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  } catch {
    // ignore
  }

  // Remove orphaned/old output GLBs not tied to a retained job
  try {
    const outputEntries = await fs.readdir(OUTPUT_DIR).catch(() => []);
    for (const entry of outputEntries) {
      if (!entry.endsWith('.glb')) continue;
      const jobId = entry.replace('.glb', '');
      if (jobs.has(jobId)) continue;
      const full = path.join(OUTPUT_DIR, entry);
      const stat = await fs.stat(full).catch(() => null);
      if (stat && now - stat.mtimeMs > outputRetentionMs) {
        await fs.unlink(full).catch(() => undefined);
      }
    }
  } catch {
    // ignore
  }

  // Clean expired cache entries
  try {
    const cacheEntries = await fs.readdir(CACHE_DIR).catch(() => []);
    for (const entry of cacheEntries) {
      const full = path.join(CACHE_DIR, entry);
      const stat = await fs.stat(full).catch(() => null);
      if (!stat || !stat.isDirectory()) continue;
      if (now - stat.mtimeMs > cacheRetentionMs) {
        await fs.rm(full, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  } catch {
    // ignore
  }
}

let cleanupTimer: NodeJS.Timeout | null = null;
function startCleanupScheduler(): void {
  if (CLEANUP_INTERVAL_MS <= 0) return;
  cleanupTimer = setInterval(() => {
    void cleanup().catch((err) => console.error('Cleanup error:', err));
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref?.();
}

// ---------------------------------------------------------------------------
// Middleware: API key auth
// ---------------------------------------------------------------------------
function requireApiKey(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!API_KEY) {
    next();
    return;
  }
  const provided =
    req.headers['x-api-key'] ??
    (typeof req.headers.authorization === 'string'
      ? req.headers.authorization.replace(/^Bearer\s+/i, '')
      : undefined);
  if (provided && provided === API_KEY) {
    next();
    return;
  }
  res.status(401).json({ error: 'Unauthorized: invalid or missing API key. Set PHOTOGRAMMETRY_API_KEY.' });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.use('/outputs', express.static(OUTPUT_DIR));

/**
 * POST /api/process
 * Upload photo pack and start reconstruction
 */
app.post('/api/process', processLimiter, requireApiKey, upload.single('photoPack'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No photo pack uploaded' });
    }
    const file = req.file!;

    // Pre-submit validation: count photos in the zip
    let photoCount = 0;
    try {
      const zipBuffer = file.buffer ?? fsSync.readFileSync(file.path);
      const unzipped = unzipSync(new Uint8Array(zipBuffer));
      photoCount = Object.keys(unzipped).filter(
        (f) => f.endsWith('.jpg') || f.endsWith('.jpeg') || f.endsWith('.png')
      ).length;
    } catch {
      return res.status(400).json({ error: 'Unable to read photo pack ZIP.' });
    }

    if (photoCount < MIN_PHOTOS) {
      return res.status(400).json({
        error: `Too few photos: at least ${MIN_PHOTOS} required (got ${photoCount}).`,
      });
    }

    if (photoCount > MAX_PHOTOS) {
      return res.status(400).json({
        error: `Too many photos: maximum ${MAX_PHOTOS} allowed (got ${photoCount}).`,
      });
    }

    const jobId = uuidv4();
    const { preset, mode, featureType, guidedMatching, texturing, engine } = resolveOptions(
      req.body.preset,
      req.body.mode,
      req.body.featureType,
      req.body.guidedMatching,
      req.body.texturing,
      req.body.engine
    );

    const zipDest = path.join(UPLOAD_DIR, `${jobId}.zip`);
    await fs.writeFile(zipDest, file.buffer ?? fsSync.readFileSync(file.path));

    const job: Job = {
      id: jobId,
      status: 'queued',
      progress: 0,
      stage: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      photoCount,
      preset,
      mode,
      featureType,
      guidedMatching,
      texturing,
      engine,
      source: 'zip',
    };

    await saveJob(job);
    enqueueJob(jobId, 'zip');

    res.json({
      jobId,
      statusUrl: `${BASE_URL}/api/status/${jobId}`,
      queuePosition: queuePosition(jobId),
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Upload failed',
    });
  }
});

/**
 * POST /api/process-raw
 * Upload individual photo files (multipart) and start reconstruction without a ZIP.
 * Files are written directly to the job temp dir; no photo-pack archive is created.
 */
app.post(
  '/api/process-raw',
  processLimiter,
  requireApiKey,
  upload.array('photos', MAX_PHOTOS),
  async (req, res) => {
    try {
      const rawFiles = (req.files ?? []) as Express.Multer.File[];
      const files: Array<{ originalname: string; buffer: Buffer }> = rawFiles
        .filter((f) => f.originalname && f.buffer)
        .map((f) => ({ originalname: f.originalname, buffer: f.buffer as Buffer }));

      if (files.length < MIN_PHOTOS) {
        return res.status(400).json({
          error: `Too few photos: at least ${MIN_PHOTOS} required (got ${files.length}).`,
        });
      }

      if (files.length > MAX_PHOTOS) {
        return res.status(400).json({
          error: `Too many photos: maximum ${MAX_PHOTOS} allowed (got ${files.length}).`,
        });
      }

      const jobId = uuidv4();
      const { preset, mode, featureType, guidedMatching, texturing, engine } = resolveOptions(
        req.body.preset,
        req.body.mode,
        req.body.featureType,
        req.body.guidedMatching,
        req.body.texturing,
        req.body.engine
      );

      // Move the multer temp files into the job dir (no zip), and build a manifest.
      await storeRawFrames(files, jobId);

      const job: Job = {
        id: jobId,
        status: 'queued',
        progress: 0,
        stage: 'queued',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        photoCount: files.length,
        preset,
        mode,
        featureType,
        guidedMatching,
        texturing,
        engine,
        source: 'raw',
      };

      await saveJob(job);
      enqueueJob(jobId, 'raw');

      res.json({
        jobId,
        statusUrl: `${BASE_URL}/api/status/${jobId}`,
        queuePosition: queuePosition(jobId),
      });
    } catch (error) {
      console.error('Raw upload error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Raw upload failed',
      });
    }
  }
);

/**
 * GET /api/status/:jobId
 * Check job status
 */
app.get('/api/status/:jobId', (req, res) => {
  const { jobId } = req.params;
  const job = getJob(jobId);

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  res.json(job);
});

/**
 * GET /api/health
 * Health check including COLMAP and Python availability
 */
app.get('/api/health', async (_req, res) => {
  let colmapOk = false;
  let colmapVersion = '';
  try {
    const { stdout } = await execFilePromise('colmap', ['--version']);
    colmapOk = true;
    colmapVersion = stdout.trim().split('\n')[0];
  } catch {
    colmapOk = false;
  }

  let pythonOk = false;
  try {
    await execFilePromise(PYTHON_CMD, ['-c', 'import trimesh; print("ok")']);
    pythonOk = true;
  } catch {
    pythonOk = false;
  }

  let alicevisionOk = false;
  try {
    await execFilePromise('aliceVision_cameraInit', ['--help']);
    alicevisionOk = true;
  } catch {
    alicevisionOk = false;
  }

  const processing = Array.from(jobs.values()).filter((j) => j.status === 'processing').length;
  const queued = Array.from(jobs.values()).filter((j) => j.status === 'queued').length;
  const healthy = colmapOk && pythonOk;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    uptime: process.uptime(),
    colmap: colmapOk ? { available: true, version: colmapVersion } : { available: false },
    alicevision: { available: alicevisionOk },
    python: { available: pythonOk },
    concurrency: { running, max: MAX_CONCURRENT_JOBS, queued },
    jobs: {
      total: jobs.size,
      queued,
      processing,
      completed: Array.from(jobs.values()).filter((j) => j.status === 'completed').length,
      failed: Array.from(jobs.values()).filter((j) => j.status === 'failed').length,
    },
    features: {
      sift: true,
      akaze: colmapOk,
      guidedMatching: colmapOk,
      texturing: colmapOk,
    },
  });
});

// ---------------------------------------------------------------------------
// Startup: load persisted jobs, re-queue unfinished ones, start server
// ---------------------------------------------------------------------------
await loadJobs();

// Re-queue jobs that were queued before restart (their ZIPs persist on disk).
// Raw jobs are not re-queued: their temp frames were removed on completion and the
// source uploads are not persisted, so they cannot be resumed across restarts.
for (const job of jobs.values()) {
  if (job.status === 'queued') {
    if (job.source === 'raw') continue;
    enqueueJob(job.id, 'zip');
  }
}

startCleanupScheduler();

app.listen(PORT, () => {
  console.log(`🚀 Photogrammetry server running on http://localhost:${PORT}`);
  console.log(`📁 Output directory: ${OUTPUT_DIR}`);
  console.log(`🗂️  Job store: ${JOBS_DIR}`);
  console.log(`💾 Cache directory: ${CACHE_DIR}`);
  console.log(`⚡ Max concurrent jobs: ${MAX_CONCURRENT_JOBS}`);
  console.log(`🔐 API key auth: ${API_KEY ? 'enabled' : 'disabled'}`);
});
