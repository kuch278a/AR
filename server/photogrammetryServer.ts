import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { unzipSync } from 'fflate';
import { promises as fs } from 'fs';
import { execFile } from 'child_process';
import path from 'path';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';

const app = express();
const upload = multer({ dest: 'uploads/' });

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3001);
const OUTPUT_DIR = process.env.OUTPUT_DIR || './outputs';
const TEMP_DIR = process.env.TEMP_DIR || './temp';
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const JOBS_DIR = process.env.JOBS_DIR || './jobs';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Security
const API_KEY = process.env.PHOTOGRAMMETRY_API_KEY || undefined;
const CORS_ORIGINS = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  : NODE_ENV === 'production'
    ? []
    : ['http://localhost:5173'];

// Limits
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 100);
const MAX_PHOTOS = Number(process.env.MAX_PHOTOS || 100);
const MIN_PHOTOS = 3;
const MAX_CONCURRENT_JOBS = Number(process.env.MAX_CONCURRENT_JOBS || 1);

// Retention / cleanup
const JOB_RETENTION_HOURS = Number(process.env.JOB_RETENTION_HOURS || 24);
const MAX_JOBS_KEEP = Number(process.env.MAX_JOBS_KEEP || 20);
const TEMP_MAX_AGE_HOURS = Number(process.env.TEMP_MAX_AGE_HOURS || 24);
const OUTPUT_RETENTION_HOURS = Number(process.env.OUTPUT_RETENTION_HOURS || 24);
const CLEANUP_INTERVAL_MS = Number(process.env.CLEANUP_INTERVAL_MS || 30 * 60 * 1000);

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
// Directories
// ---------------------------------------------------------------------------
await fs.mkdir(OUTPUT_DIR, { recursive: true });
await fs.mkdir(TEMP_DIR, { recursive: true });
await fs.mkdir(UPLOAD_DIR, { recursive: true });
await fs.mkdir(JOBS_DIR, { recursive: true });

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
  preset?: string;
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

  const tail = lastNonEmptyLines(stderr || stdout, 3);
  return tail ? `COLMAP step "${step}" failed: ${tail}` : `COLMAP step "${step}" failed`;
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

/**
 * Extract uploaded photo pack ZIP and return frame paths
 */
async function extractPhotoPack(zipPath: string, jobId: string): Promise<string[]> {
  const jobDir = path.join(TEMP_DIR, jobId);
  await fs.mkdir(jobDir, { recursive: true });

  const zipBuffer = await fs.readFile(zipPath);
  const unzipped = unzipSync(new Uint8Array(zipBuffer));

  const framePaths: string[] = [];
  for (const [filename, data] of Object.entries(unzipped)) {
    if (filename === 'manifest.json') {
      await fs.writeFile(path.join(jobDir, 'manifest.json'), data);
      continue;
    }
    if (filename.endsWith('.jpg') || filename.endsWith('.jpeg') || filename.endsWith('.png')) {
      const framePath = path.join(jobDir, filename);
      await fs.writeFile(framePath, data);
      framePaths.push(framePath);
    }
  }

  return framePaths.sort();
}

/**
 * Run COLMAP photogrammetry reconstruction
 */
async function runColmapReconstruction(
  framePaths: string[],
  jobId: string,
  onStage: (stage: string, description?: string, progress?: number) => void,
  presetName: string
): Promise<string> {
  const preset = resolvePreset(presetName);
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

  // Step 1: Feature extraction
  await runColmapStep(
    'colmap',
    [
      'feature_extractor',
      '--database_path', databasePath,
      '--image_path', imagesDir,
      '--SiftExtraction.max_image_size', String(preset.maxImageSize),
      ...(preset.gpu ? ['--SiftExtraction.use_gpu', '1'] : []),
    ],
    'feature_extractor',
    setProgress,
    `Extracting SIFT features (max image size ${preset.maxImageSize})`
  );
  setProgress('feature_extraction_done', 'Feature extraction complete', 30);

  // Step 2: Feature matching
  const matcher = preset.matcher === 'sequential' ? 'sequential_matcher' : 'exhaustive_matcher';
  const matcherArgs: string[] = [matcher, '--database_path', databasePath];
  if (preset.matcher === 'sequential') {
    matcherArgs.push('--SequentialMatching.overlap', '10');
  }
  await runColmapStep('colmap', matcherArgs, 'matcher', setProgress, 'Matching features between photos');
  setProgress('matching_done', 'Feature matching complete', 50);

  // Step 3: Sparse reconstruction (Structure-from-Motion)
  await runColmapStep(
    'colmap',
    [
      'mapper',
      '--database_path', databasePath,
      '--image_path', imagesDir,
      '--output_path', sparseDir,
      '--Mapper.min_model_size', '3',
    ],
    'mapper',
    setProgress,
    'Estimating camera poses and sparse 3D points'
  );
  setProgress('sparse_done', 'Sparse reconstruction complete', 62);

  // Step 4: Image undistortion for dense reconstruction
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

  // Step 5: Dense reconstruction (Multi-View Stereo)
  await runColmapStep(
    'colmap',
    ['patch_match_stereo', '--workspace_path', denseDir],
    'patch_match_stereo',
    setProgress,
    'Computing depth maps (dense stereo)'
  );
  setProgress('dense_done', 'Dense reconstruction complete', 82);

  // Step 6: Stereo fusion -> point cloud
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

  // Step 7: Poisson meshing
  const meshPath = path.join(denseDir, 'mesh.ply');
  await runColmapStep(
    'colmap',
    ['poisson_mesher', '--input_path', path.join(denseDir, 'fused.ply'), '--output_path', meshPath],
    'poisson_mesher',
    setProgress,
    'Generating mesh from point cloud'
  );
  setProgress('meshing_done', 'Mesh generated', 95);

  // Step 8: Convert PLY to GLB
  const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
  await convertPlyToGlb(meshPath, glbPath);
  setProgress('complete', 'Reconstruction complete', 100);

  return glbPath;
}

/**
 * Convert PLY mesh to GLB format
 */
async function convertPlyToGlb(plyPath: string, glbPath: string): Promise<void> {
  await execFilePromise(
    'python3',
    [path.join(__dirname, 'convert_ply_to_glb.py'), plyPath, glbPath],
    undefined
  );
}

/**
 * Process a queued photogrammetry job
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

    const framePaths = await extractPhotoPack(zipPath, jobId);

    if (framePaths.length < MIN_PHOTOS) {
      throw new Error(`At least ${MIN_PHOTOS} photos are required for reconstruction (got ${framePaths.length}).`);
    }

    job.frameCount = framePaths.length;
    job.photoCount = framePaths.length;
    await saveJob(job);

    const glbPath = await runColmapReconstruction(
      framePaths,
      jobId,
      (stage, description, progress) => {
        if (typeof progress === 'number') job.progress = progress;
        job.stage = stage;
        job.stageDescription = description;
        void saveJob(job);
      },
      job.preset ?? 'balanced'
    );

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

// ---------------------------------------------------------------------------
// In-process job queue with concurrency control
// ---------------------------------------------------------------------------
const queue: string[] = [];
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
      const jobId = queue.shift();
      if (!jobId) continue;
      const job = jobs.get(jobId);
      if (!job || job.status !== 'queued') continue;
      running++;
      try {
        await processPhotogrammetryJob(jobId);
      } finally {
        running--;
      }
    }
  } finally {
    processingLoop = false;
  }
}

function enqueueJob(jobId: string): void {
  queue.push(jobId);
  void processQueue();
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
      const zipBuffer = await fs.readFile(file.path);
      const unzipped = unzipSync(new Uint8Array(zipBuffer));
      photoCount = Object.keys(unzipped).filter(
        (f) => f.endsWith('.jpg') || f.endsWith('.jpeg') || f.endsWith('.png')
      ).length;
    } catch {
      return res.status(400).json({ error: 'Unable to read photo pack ZIP.' });
    }

    if (photoCount < MIN_PHOTOS) {
      await fs.unlink(file.path).catch(() => undefined);
      return res.status(400).json({
        error: `Too few photos: at least ${MIN_PHOTOS} required (got ${photoCount}).`,
      });
    }

    if (photoCount > MAX_PHOTOS) {
      await fs.unlink(file.path).catch(() => undefined);
      return res.status(400).json({
        error: `Too many photos: maximum ${MAX_PHOTOS} allowed (got ${photoCount}).`,
      });
    }

    const jobId = uuidv4();
    const preset = (req.body.preset as ColmapPresetName | undefined) ?? 'balanced';
    const zipDest = path.join(UPLOAD_DIR, `${jobId}.zip`);
    await fs.rename(file.path, zipDest).catch(async () => {
      // Cross-device fallback: copy then remove source
      await fs.copyFile(file.path, zipDest);
      await fs.unlink(file.path).catch(() => undefined);
    });

    const job: Job = {
      id: jobId,
      status: 'queued',
      progress: 0,
      stage: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      photoCount,
      preset,
    };

    await saveJob(job);
    enqueueJob(jobId);

    res.json({
      jobId,
      statusUrl: `${BASE_URL}/api/status/${jobId}`,
      queuePosition: queue.filter((id) => id !== jobId).length + 1,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Upload failed',
    });
  }
});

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
app.get('/api/health', async (req, res) => {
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
    await execFilePromise('python3', ['-c', 'import trimesh; print("ok")']);
    pythonOk = true;
  } catch {
    pythonOk = false;
  }

  const processing = Array.from(jobs.values()).filter((j) => j.status === 'processing').length;
  const queued = Array.from(jobs.values()).filter((j) => j.status === 'queued').length;
  const healthy = colmapOk && pythonOk;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    uptime: process.uptime(),
    colmap: colmapOk ? { available: true, version: colmapVersion } : { available: false },
    python: { available: pythonOk },
    concurrency: { running, max: MAX_CONCURRENT_JOBS, queued },
    jobs: {
      total: jobs.size,
      queued,
      processing,
      completed: Array.from(jobs.values()).filter((j) => j.status === 'completed').length,
      failed: Array.from(jobs.values()).filter((j) => j.status === 'failed').length,
    },
  });
});

// ---------------------------------------------------------------------------
// Startup: load persisted jobs, re-queue unfinished ones, start server
// ---------------------------------------------------------------------------
await loadJobs();

// Re-queue jobs that were queued before restart (their ZIPs persist on disk)
for (const job of jobs.values()) {
  if (job.status === 'queued') {
    enqueueJob(job.id);
  }
}

startCleanupScheduler();

app.listen(PORT, () => {
  console.log(`🚀 Photogrammetry server running on http://localhost:${PORT}`);
  console.log(`📁 Output directory: ${OUTPUT_DIR}`);
  console.log(`🗂️  Job store: ${JOBS_DIR}`);
  console.log(`⚡ Max concurrent jobs: ${MAX_CONCURRENT_JOBS}`);
  console.log(`🔐 API key auth: ${API_KEY ? 'enabled' : 'disabled'}`);
});
