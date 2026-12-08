import express from 'express';
import multer from 'multer';
import { unzipSync } from 'fflate';
import { promises as fs } from 'fs';
import { exec } from 'child_process';
import path from 'path';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';

const app = express();
const upload = multer({ dest: 'uploads/' });

// Configuration
const PORT = process.env.PORT || 3001;
const OUTPUT_DIR = process.env.OUTPUT_DIR || './outputs';
const TEMP_DIR = process.env.TEMP_DIR || './temp';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Ensure directories exist
await fs.mkdir(OUTPUT_DIR, { recursive: true });
await fs.mkdir(TEMP_DIR, { recursive: true });
await fs.mkdir('uploads', { recursive: true });

app.use(cors());
app.use(express.json());
app.use('/outputs', express.static(OUTPUT_DIR));

interface JobStatus {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  progress: number;
  glbUrl?: string;
  error?: string;
  createdAt: number;
  frameCount?: number;
}

const jobs = new Map<string, JobStatus>();

/**
 * Extract uploaded photo pack and return frame paths
 */
async function extractPhotoPack(zipBuffer: Buffer, jobId: string): Promise<string[]> {
  const jobDir = path.join(TEMP_DIR, jobId);
  await fs.mkdir(jobDir, { recursive: true });

  // Unzip the photo pack
  const unzipped = unzipSync(new Uint8Array(zipBuffer));
  
  const framePaths: string[] = [];
  
  for (const [filename, data] of Object.entries(unzipped)) {
    if (filename === 'manifest.json') {
      // Store manifest for reference
      await fs.writeFile(path.join(jobDir, 'manifest.json'), data);
      continue;
    }
    
    if (filename.endsWith('.jpg') || filename.endsWith('.jpeg') || filename.endsWith('.png')) {
      const framePath = path.join(jobDir, filename);
      await fs.writeFile(framePath, data);
      framePaths.push(framePath);
    }
  }

  return framePaths.sort(); // Ensure consistent ordering
}

/**
 * Run COLMAP photogrammetry reconstruction
 */
async function runColmapReconstruction(
  framePaths: string[],
  jobId: string,
  onProgress: (progress: number) => void
): Promise<string> {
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

  onProgress(10);

  // Step 1: Feature extraction
  await execPromise(
    `colmap feature_extractor --database_path "${databasePath}" --image_path "${imagesDir}"`
  );
  onProgress(30);

  // Step 2: Feature matching
  await execPromise(
    `colmap exhaustive_matcher --database_path "${databasePath}"`
  );
  onProgress(50);

  // Step 3: Sparse reconstruction
  await execPromise(
    `colmap mapper --database_path "${databasePath}" --image_path "${imagesDir}" --output_path "${sparseDir}"`
  );
  onProgress(60);

  // Step 4: Image undistortion for dense reconstruction
  await execPromise(
    `colmap image_undistorter --image_path "${imagesDir}" --input_path "${sparseDir}/0" --output_path "${denseDir}"`
  );
  onProgress(70);

  // Step 5: Dense reconstruction
  await execPromise(
    `colmap patch_match_stereo --workspace_path "${denseDir}"`
  );
  onProgress(80);

  // Step 6: Fusion to point cloud
  await execPromise(
    `colmap stereo_fusion --workspace_path "${denseDir}" --output_path "${denseDir}/fused.ply"`
  );
  onProgress(85);

  // Step 7: Mesh generation using Poisson reconstruction
  const meshPath = path.join(denseDir, 'mesh.ply');
  await execPromise(
    `colmap poisson_mesher --input_path "${denseDir}/fused.ply" --output_path "${meshPath}"`
  );
  onProgress(90);

  // Step 8: Convert PLY to GLB
  const glbPath = path.join(OUTPUT_DIR, `${jobId}.glb`);
  await convertPlyToGlb(meshPath, glbPath);
  onProgress(100);

  return glbPath;
}

/**
 * Convert PLY mesh to GLB format
 */
async function convertPlyToGlb(plyPath: string, glbPath: string): Promise<void> {
  // Using obj2gltf or similar tool - for now we'll use a Python script
  // This assumes you have a converter installed (e.g., trimesh, or custom script)
  await execPromise(
    `python3 ${path.join(__dirname, 'convert_ply_to_glb.py')} "${plyPath}" "${glbPath}"`
  );
}

/**
 * Promisified exec
 */
function execPromise(command: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    exec(command, (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

/**
 * Process photogrammetry job
 */
async function processPhotogrammetryJob(jobId: string, zipBuffer: Buffer): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  try {
    // Extract frames
    const framePaths = await extractPhotoPack(zipBuffer, jobId);
    
    if (framePaths.length < 3) {
      throw new Error('At least 3 photos are required for reconstruction');
    }

    job.frameCount = framePaths.length;
    job.progress = 5;

    // Run photogrammetry
    const glbPath = await runColmapReconstruction(framePaths, jobId, (progress) => {
      job.progress = progress;
    });

    // Update job status
    job.status = 'completed';
    job.progress = 100;
    job.glbUrl = `${BASE_URL}/outputs/${jobId}.glb`;

    console.log(`✅ Job ${jobId} completed: ${job.glbUrl}`);
  } catch (error) {
    console.error(`❌ Job ${jobId} failed:`, error);
    job.status = 'failed';
    job.error = error instanceof Error ? error.message : 'Unknown error';
  }
}

// Routes

/**
 * POST /api/process
 * Upload photo pack and start reconstruction
 */
app.post('/api/process', upload.single('photoPack'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No photo pack uploaded' });
    }

    const jobId = uuidv4();
    const job: JobStatus = {
      id: jobId,
      status: 'processing',
      progress: 0,
      createdAt: Date.now(),
    };

    jobs.set(jobId, job);

    // Read uploaded file
    const zipBuffer = await fs.readFile(req.file.path);

    // Start processing in background
    processPhotogrammetryJob(jobId, zipBuffer).finally(() => {
      // Cleanup uploaded file
      fs.unlink(req.file!.path).catch(console.error);
    });

    res.json({
      jobId,
      statusUrl: `${BASE_URL}/api/status/${jobId}`,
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
  const job = jobs.get(jobId);

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  res.json(job);
});

/**
 * GET /api/health
 * Health check
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    jobs: {
      total: jobs.size,
      processing: Array.from(jobs.values()).filter((j) => j.status === 'processing').length,
      completed: Array.from(jobs.values()).filter((j) => j.status === 'completed').length,
      failed: Array.from(jobs.values()).filter((j) => j.status === 'failed').length,
    },
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Photogrammetry server running on http://localhost:${PORT}`);
  console.log(`📁 Output directory: ${OUTPUT_DIR}`);
});
