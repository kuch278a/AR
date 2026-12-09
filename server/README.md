# Photogrammetry Processing Server

Backend service for converting multi-angle photo captures into 3D models using COLMAP.

## Features

- **Photo pack ingestion**: Accepts ZIP files from the frontend multi-photo capture
- **COLMAP integration**: Full photogrammetry pipeline (feature extraction, matching, reconstruction)
- **Mesh generation**: Poisson reconstruction for clean meshes
- **GLB export**: Industry-standard format for WebXR/AR
- **Job status tracking**: Async processing with progress updates

## Prerequisites

### Local Development
- Node.js 20+
- Python 3.8+
- COLMAP installed (see [COLMAP installation](https://colmap.github.io/install.html))
- Python packages: `pip install trimesh[easy] numpy`

### Docker (Recommended)
- Docker & Docker Compose

## Installation

### Local
```bash
cd server
npm install
```

### Docker
```bash
cd server
docker-compose build
```

## Usage

### Start Server (Local)
```bash
npm run dev
```

### Start Server (Docker)
```bash
docker-compose up -d
```

The server runs on `http://localhost:3001` by default.

## API Endpoints

### `POST /api/process`
Upload a photo pack ZIP and start reconstruction.

**Request:**
- `Content-Type: multipart/form-data`
- Field: `photoPack` (ZIP file)

**Response:**
```json
{
  "jobId": "uuid-here",
  "statusUrl": "http://localhost:3001/api/status/uuid-here"
}
```

### `GET /api/status/:jobId`
Check reconstruction job status.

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
Health check and server stats.

**Response:**
```json
{
  "status": "ok",
  "uptime": 1234.5,
  "jobs": {
    "total": 10,
    "processing": 2,
    "completed": 7,
    "failed": 1
  }
}
```

## Photo Pack Format

The frontend sends a ZIP file with:
- `manifest.json`: Metadata about the capture session
- `frame_0000.jpg`, `frame_0001.jpg`, ...: Individual frames

## Configuration

Environment variables:

- `PORT`: Server port (default: 3001)
- `OUTPUT_DIR`: GLB output directory (default: ./outputs)
- `TEMP_DIR`: Temporary processing directory (default: ./temp)
- `UPLOAD_DIR`: Uploaded ZIP directory (default: ./uploads)
- `JOBS_DIR`: Persisted job store directory (default: ./jobs)
- `BASE_URL`: Public base URL (default: http://localhost:3001)
- `NODE_ENV`: production | development

### Security

- `PHOTOGRAMMETRY_API_KEY`: Optional API key. When set, `POST /api/process` requires it as an `x-api-key` header or `Authorization: Bearer` token.
- `CORS_ORIGINS`: Comma-separated list of allowed CORS origins. Empty = allow all (dev only). Set to your frontend domain in production.

### Limits

- `MAX_UPLOAD_MB`: Max photo pack upload size in MB (default: 100)
- `MAX_PHOTOS`: Max photos per pack (default: 100); minimum 3 is always enforced

### Queue & concurrency

- `MAX_CONCURRENT_JOBS`: Max simultaneous COLMAP jobs (default: 1). Jobs beyond the limit wait in an in-process queue.

### Retention & cleanup

A periodic cleanup removes old jobs and files:

- `JOB_RETENTION_HOURS`: Job records older than this are pruned (default: 24)
- `MAX_JOBS_KEEP`: Always keep at least this many most recent jobs (default: 20)
- `TEMP_MAX_AGE_HOURS`: Temp directories older than this are removed (default: 24)
- `OUTPUT_RETENTION_HOURS`: Orphaned GLB outputs older than this are removed (default: 24)
- `CLEANUP_INTERVAL_MS`: Cleanup interval in ms (default: 1800000 = 30 min)

## Processing Pipeline
2. **Feature extraction** (COLMAP)
3. **Feature matching** (COLMAP exhaustive matcher)
4. **Sparse reconstruction** (Structure-from-Motion)
5. **Image undistortion**
6. **Dense reconstruction** (Multi-View Stereo)
7. **Stereo fusion** (point cloud)
8. **Poisson meshing** (watertight mesh)
9. **PLY → GLB conversion**
10. **Publish** GLB to outputs

## Performance Notes

- Minimum 3 photos required
- 10-20 photos recommended for good results
- Processing time: ~1-5 minutes per reconstruction (varies by photo count and hardware)
- Memory usage: ~2-8GB per job
- CPU-intensive (uses all available cores)

## Troubleshooting

### COLMAP not found
Install COLMAP:
- **Ubuntu/Debian**: `sudo apt install colmap`
- **macOS**: `brew install colmap`
- **Windows**: Download from [COLMAP releases](https://github.com/colmap/colmap/releases)

### Python conversion fails
Ensure trimesh is installed:
```bash
pip3 install trimesh[easy] numpy
```

### Low quality reconstructions
- Capture more photos (15-30 recommended)
- Ensure good lighting
- Move slowly around the object
- Maintain consistent distance
- Avoid motion blur

## Production Deployment

The backend now includes an in-process job queue (max concurrency configured via `MAX_CONCURRENT_JOBS`), file-based job persistence, rate limiting, optional API key authentication, CORS origin restriction, upload limits, and periodic cleanup of old jobs and files.

For production, set:
- `PHOTOGRAMMETRY_API_KEY` and send it with each submission request
- `CORS_ORIGINS` to your frontend domain
- `MAX_CONCURRENT_JOBS=1` (or 2 on larger hosts)
- `NODE_ENV=production`

Also consider:
- S3/Cloud storage for outputs
- Horizontal scaling with worker pools
- GPU acceleration for dense reconstruction

### Health check

`GET /api/health` returns `200` only when COLMAP and Python/trimesh are available; otherwise `503`. It also reports job queue depth and concurrency.


## License

MIT
