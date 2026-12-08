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
- `BASE_URL`: Public base URL (default: http://localhost:3001)

## Processing Pipeline

1. **Extract** photo pack ZIP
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

For production, consider:
- Queue system (Bull/BullMQ) for job management
- S3/Cloud storage for outputs
- Horizontal scaling with worker pools
- GPU acceleration for dense reconstruction
- Rate limiting and authentication

## License

MIT
