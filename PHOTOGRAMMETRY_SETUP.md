# Photogrammetry Feature Setup Guide

This guide explains how to set up and use the multi-photo 3D reconstruction feature.

## Overview

The app now supports **photogrammetry-based 3D reconstruction** (like Polycam):
1. Capture multiple photos of an object from different angles
2. Submit them to the backend processing server
3. Receive a fully reconstructed 3D model (GLB format)
4. View it in AR

## Architecture

### Frontend (React + Three.js)
- **Multi-photo capture UI** with manual/auto modes
- **Frame preview** with thumbnail grid
- **Guided capture flow** with tips and progress tracking
- **API client** for backend communication
- **Status polling** with real-time progress updates

### Backend (Node.js + COLMAP + Docker)
- **Photo pack ingestion** (ZIP upload)
- **COLMAP photogrammetry pipeline** (feature extraction → reconstruction → meshing)
- **GLB export** for WebXR compatibility
- **Job queue** with status tracking

## Quick Start

### 1. Backend Server Setup

#### Option A: Docker (Recommended)

```bash
cd server
docker-compose up -d
```

The server will be available at `http://localhost:3001`.

#### Option B: Local Development

**Prerequisites:**
- Node.js 20+
- Python 3.8+ with `pip install trimesh[easy] numpy`
- COLMAP installed ([installation guide](https://colmap.github.io/install.html))

```bash
cd server
npm install
npm run dev
```

### 2. Frontend Configuration

Update your `.env` or add to `vite.config.ts`:

```typescript
// vite.config.ts
export default defineConfig({
  // ...
  define: {
    'import.meta.env.VITE_PHOTOGRAMMETRY_API': JSON.stringify(
      'http://localhost:3001'
    ),
  },
});
```

Or create `.env.local`:

```env
VITE_PHOTOGRAMMETRY_API=http://localhost:3001
```

### 3. Run the App

```bash
npm run dev:https
```

(HTTPS required for camera access)

## Usage Workflow

### Step 1: Start Camera
1. Click **"Live Camera"** in the header
2. Grant camera permission
3. Optionally toggle front/rear camera

### Step 2: Open Multi-Photo Panel
1. Click **"Controls"** to open the drawer
2. Scroll to **"Multi-Angle Photo Scan"** section

### Step 3: Configure Capture
- **Manual mode**: You click "Capture Frame" for each photo
- **Auto mode**: Photos captured automatically every 1 second

### Step 4: Capture Session
1. Click **"Start Session"**
2. The guide panel shows best practices
3. Walk around the object, keeping it centered
4. Recommended: **15-20 photos** from different angles
   - Minimum: **3 photos**
   - Better quality: **20-30 photos**
5. Capture high and low angles for complete coverage
6. Click **"Stop Session"** when done

### Step 5: Submit for Reconstruction
1. Enter your backend URL in **"Webhook URL"** field:
   ```
   http://localhost:3001/api/process
   ```
2. Click **"Submit to Webhook"**
3. The status panel appears showing real-time progress
4. Wait 2-5 minutes for processing (varies by photo count)

### Step 6: Load 3D Model
1. When complete, click **"Load 3D Model"**
2. The reconstructed mesh appears in the viewport
3. Click **"Enter AR"** to place it in your space
4. Optionally **"Download GLB"** for use elsewhere

## UI Components Added

### 1. `PhotoCaptureGuide.tsx`
Overlay with:
- Real-time capture progress
- Best practices checklist
- Coverage quality indicator
- Mode-specific tips

### 2. `PhotoFramePreview.tsx`
Thumbnail grid showing:
- Last 8 captured frames
- Frame numbers
- Click to select/remove frames
- Total frame count

### 3. `ReconstructionStatus.tsx`
Progress card with:
- Real-time status updates
- Stage-by-stage progress bar
- Success/failure banners
- Load/download actions

### 4. Enhanced `ControlPanel.tsx`
Added:
- Capture mode toggle (manual/auto)
- Session start/stop buttons
- Frame counter badge
- Export photo pack
- Webhook URL input
- Submit button with loading state

## API Integration

### PhotogrammetryClient

```typescript
import { PhotogrammetryClient } from './api/photogrammetryClient';

const client = new PhotogrammetryClient('http://localhost:3001');

// Submit photos
const photoPack = session.exportPhotoPack();
const { jobId } = await client.submitPhotoPack(photoPack);

// Poll for status
await client.pollUntilComplete(
  jobId,
  (status) => {
    console.log(`Progress: ${status.progress}%`);
  }
);

// Get final GLB
const finalStatus = await client.getStatus(jobId);
console.log('GLB URL:', finalStatus.glbUrl);
```

## Backend Endpoints

### `POST /api/process`
Submit photo pack for reconstruction.

**Request:**
- `Content-Type: multipart/form-data`
- Field: `photoPack` (ZIP file)

**Response:**
```json
{
  "jobId": "uuid",
  "statusUrl": "http://localhost:3001/api/status/uuid"
}
```

### `GET /api/status/:jobId`
Check reconstruction progress.

**Response:**
```json
{
  "id": "uuid",
  "status": "processing|completed|failed",
  "progress": 75,
  "glbUrl": "http://localhost:3001/outputs/uuid.glb",
  "frameCount": 15,
  "createdAt": 1234567890
}
```

### `GET /api/health`
Server health check.

## Tips for Best Results

### Lighting
- ✅ Bright, even lighting
- ✅ Avoid harsh shadows
- ❌ Don't use flash
- ❌ Avoid backlighting

### Camera Movement
- ✅ Smooth, steady motion
- ✅ Consistent distance (2-5 feet)
- ✅ Circle completely around object
- ❌ Don't move too fast (motion blur)
- ❌ Don't get too close or too far

### Coverage
- ✅ Capture high, mid, and low angles
- ✅ Overlap between photos (~70%)
- ✅ 360° coverage
- ❌ Don't skip angles
- ❌ Don't capture from just one side

### Object Selection
- ✅ Static objects with texture
- ✅ Matte surfaces
- ✅ Distinct features
- ❌ Transparent/reflective objects
- ❌ Moving objects
- ❌ Uniform surfaces (white walls, etc.)

## Troubleshooting

### "Reconstruction failed: too few photos"
**Solution:** Capture at least 3 photos (15+ recommended)

### "Feature matching failed"
**Solution:** 
- Ensure photos have overlapping views
- Add more photos with better coverage
- Improve lighting

### "Mesh generation failed"
**Solution:**
- Photos may be too similar (not enough variation)
- Try capturing from more diverse angles
- Ensure object has texture/features

### "Server timeout"
**Solution:**
- Reduce photo count (< 30)
- Resize photos before capture
- Increase server resources (Docker memory/CPU)

### Backend not starting
**Solution:**
```bash
# Check COLMAP installation
colmap --version

# Check Python dependencies
python3 -c "import trimesh; print('OK')"

# Check Docker logs
docker-compose logs -f
```

## Performance

| Photos | Quality | Processing Time | Memory |
|--------|---------|-----------------|--------|
| 3-5    | Low     | ~30 seconds     | ~1GB   |
| 10-15  | Good    | ~2 minutes      | ~2GB   |
| 20-30  | High    | ~5 minutes      | ~4GB   |
| 30+    | Very High | ~10+ minutes  | ~8GB   |

## Production Deployment

For production use:

1. **Job queue & persistence**: Jobs are persisted to `server/jobs/` and survive restarts. An in-process queue limits concurrent COLMAP jobs (`MAX_CONCURRENT_JOBS`, default 1) so heavy jobs cannot kill the machine.
2. **Authentication**: Set `PHOTOGRAMMETRY_API_KEY` and send it as the `x-api-key` header (or `Authorization: Bearer`) on `POST /api/process`.
3. **Rate limiting**: `POST /api/process` is rate-limited (10 requests/min by default); all endpoints are globally limited (100/min).
4. **CORS**: Restrict via `CORS_ORIGINS` (comma-separated). Default allows all in dev only.
5. **Limits**: `MAX_UPLOAD_MB` (default 100) and `MAX_PHOTOS` (default 100); minimum 3 photos always enforced.
6. **Cloud storage**: Store outputs on S3/R2 by pointing `OUTPUT_DIR` or serving via CDN.
7. **GPU**: Use a CUDA-enabled COLMAP build for faster dense reconstruction.
8. **Cleanup**: Periodic cleanup removes old jobs (`JOB_RETENTION_HOURS`, default 24h, keep last `MAX_JOBS_KEEP=20`) and temp files.

Recommended production environment variables (`server/.env` or Docker Compose):
```env
PORT=3001
BASE_URL=https://ar-depth-backend.example.com
PHOTOGRAMMETRY_API_KEY=your-secret-key
CORS_ORIGINS=https://your-app.vercel.app
MAX_CONCURRENT_JOBS=1
MAX_UPLOAD_MB=100
MAX_PHOTOS=100
JOB_RETENTION_HOURS=24
MAX_JOBS_KEEP=20
NODE_ENV=production
```

### Quality presets

COLMAP supports `fast`, `balanced` (default), and `high` presets, controllable via the `preset` form field on `POST /api/process`:
- `fast`: 1600 px max image size, sequential matcher
- `balanced`: 2400 px, exhaustive matcher
- `high`: 3200 px, exhaustive matcher

### Health check

`GET /api/health` verifies COLMAP and Python/trimesh are available and reports queue depth. It returns `200` when healthy, `503` otherwise.


## AliceVision backend (Windows-only)

AliceVision is an alternative photogrammetry engine available on Windows. It is **not** built into the Docker image (Linux has no AliceVision package). To use it:

1. Build AliceVision v3.4.0 from source per `Downloads\New folder\INSTRUCTIONS.md` (VS 2022 + CUDA 13.2 + CMake 4.4.4 + vcpkg dependencies).
2. Add `AliceVision-install\bin` to your system `PATH` so `aliceVision_cameraInit`, `aliceVision_featureExtraction`, etc. are discoverable.
3. Download the vocabulary tree and place it at a stable location:
   ```
   Invoke-WebRequest `
       -Uri "https://gitlab.com/alicevision/trainedVocabularyTreeData/-/raw/master/vlfeat_K80L3.SIFT.tree" `
       -OutFile "C:\Users\unipod\Documents\AliceVision-install\share\aliceVision\vlfeat_K80L3.SIFT.tree"
   ```
4. Set the `ALICEVISION_VOCTREE` environment variable to that path before starting the backend:
   ```powershell
   $env:ALICEVISION_VOCTREE = "C:\Users\unipod\Documents\AliceVision-install\share\aliceVision\vlfeat_K80L3.SIFT.tree"
   ```
5. In the frontend Control Panel, set "Photogrammetry engine" to **AliceVision**, then submit as usual. The server dispatches to the AliceVision CLI pipeline (CameraInit → FeatureExtraction → ImageMatching → FeatureMatching → IncrementalSfM → PrepareDenseScene → DepthMapEstimation → DepthMapFiltering → Meshing → MeshFiltering → optional Texturing → GLB conversion).

If AliceVision executables are not found on PATH, selecting the AliceVision engine returns a clear error; COLMAP remains the default and works on all platforms.

## Next Steps

Potential enhancements:
- [ ] Texture optimization
- [ ] Automatic photo quality detection
- [ ] Real-time preview during capture
- [ ] Model optimization (decimation, compression)
- [ ] Support for video input
- [ ] Multi-object scenes
- [ ] AR anchoring improvements
- [ ] Social sharing features

## References

- [COLMAP Documentation](https://colmap.github.io/)
- [Photogrammetry Guide](https://en.wikipedia.org/wiki/Photogrammetry)
- [WebXR Device API](https://immersive-web.github.io/webxr/)
- [GLB Format Specification](https://github.com/KhronosGroup/glTF)
