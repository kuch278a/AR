# Architecture Overview

## System Diagram

```
┌──────────────────────────────────────────────────────────────────────┐
│                           USER DEVICE                                │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────┐    │
│  │                    Browser (HTTPS)                          │    │
│  │                                                              │    │
│  │  ┌─────────────────────────────────────────────────────┐  │    │
│  │  │          React App (Frontend)                       │  │    │
│  │  │                                                      │  │    │
│  │  │  ┌──────────────┐  ┌──────────────┐               │  │    │
│  │  │  │  Camera API  │  │  Three.js    │               │  │    │
│  │  │  │  (WebRTC)    │  │  (3D Render) │               │  │    │
│  │  │  └──────┬───────┘  └──────┬───────┘               │  │    │
│  │  │         │                  │                        │  │    │
│  │  │         ▼                  ▼                        │  │    │
│  │  │  ┌───────────────────────────────────┐            │  │    │
│  │  │  │  Multi-Photo Capture Manager      │            │  │    │
│  │  │  │  - Capture frames                 │            │  │    │
│  │  │  │  - Export ZIP                     │            │  │    │
│  │  │  │  - Preview thumbnails             │            │  │    │
│  │  │  └──────────────┬────────────────────┘            │  │    │
│  │  │                 │                                   │  │    │
│  │  │                 ▼                                   │  │    │
│  │  │  ┌───────────────────────────────────┐            │  │    │
│  │  │  │  Photogrammetry API Client        │            │  │    │
│  │  │  │  - Submit photo pack              │            │  │    │
│  │  │  │  - Poll job status                │            │  │    │
│  │  │  │  - Fetch GLB result               │            │  │    │
│  │  │  └──────────────┬────────────────────┘            │  │    │
│  │  │                 │                                   │  │    │
│  │  └─────────────────┼───────────────────────────────────┘  │    │
│  │                    │                                       │    │
│  └────────────────────┼───────────────────────────────────────┘    │
│                       │ HTTP/HTTPS                                 │
└───────────────────────┼────────────────────────────────────────────┘
                        │
                        │
┌───────────────────────▼────────────────────────────────────────────┐
│                      BACKEND SERVER                                │
│                   (Docker Container or Local)                      │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐ │
│  │               Express.js API Server                          │ │
│  │               (Node.js + TypeScript)                         │ │
│  │                                                               │ │
│  │  POST /api/process         ┌──────────────────┐            │ │
│  │  ─────────────────────────▶│  Multer Upload   │            │ │
│  │                             │  (Save ZIP)      │            │ │
│  │                             └────────┬─────────┘            │ │
│  │                                      │                       │ │
│  │                                      ▼                       │ │
│  │  GET /api/status/:id       ┌──────────────────┐            │ │
│  │  ◀─────────────────────────│  Job Manager     │            │ │
│  │                             │  (In-memory Map) │            │ │
│  │                             └────────┬─────────┘            │ │
│  │                                      │                       │ │
│  └──────────────────────────────────────┼───────────────────────┘ │
│                                          │                         │
│                                          ▼                         │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │          COLMAP Photogrammetry Pipeline                    │  │
│  │                                                              │  │
│  │  1. Extract ZIP        ┌──────────────┐                    │  │
│  │     ──────────────────▶│  fflate      │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  2. Feature Extraction ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap feature│                    │  │
│  │                         │  _extractor  │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  3. Feature Matching   ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap matcher│                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  4. Sparse Recon       ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap mapper │                    │  │
│  │                         │(Structure-   │                    │  │
│  │                         │from-Motion)  │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  5. Undistortion       ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap undist │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  6. Dense Recon        ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap stereo │                    │  │
│  │                         │(Multi-View)  │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  7. Fusion             ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap fusion │                    │  │
│  │                         │(Point Cloud) │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  8. Meshing            ┌──────────────┐                    │  │
│  │     ──────────────────▶│colmap poisson│                    │  │
│  │                         │  _mesher     │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │  9. Conversion         ┌──────────────┐                    │  │
│  │     ──────────────────▶│Python trimesh│                    │  │
│  │                         │  PLY → GLB   │                    │  │
│  │                         └──────┬───────┘                    │  │
│  │                                ▼                            │  │
│  │                         ┌──────────────┐                    │  │
│  │                         │ /outputs/    │                    │  │
│  │                         │  uuid.glb    │                    │  │
│  │                         └──────────────┘                    │  │
│  └────────────────────────────────────────────────────────────┘  │
│                                                                    │
│  GET /outputs/:id.glb  ───▶  Static File Serving                 │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

---

## Component Breakdown

### Frontend Components

```
src/
├── App.tsx                    # Main application state
├── api/
│   └── photogrammetryClient.ts   # Backend API client
│       ├── submitPhotoPack()
│       ├── getStatus()
│       ├── pollUntilComplete()
│       └── checkHealth()
│
├── ar/
│   ├── arSceneManager.ts      # Three.js scene + WebXR
│   ├── cameraFeed.ts          # Camera stream handling
│   ├── capabilities.ts        # Device capability detection
│   └── multiPhotoCapture.ts   # Photo capture session
│       ├── captureFrame()
│       ├── exportPhotoPack()
│       ├── submitToWebhook()
│       └── removeFrame()
│
├── ui/
│   ├── ArHud.tsx              # Header + footer controls
│   ├── ControlPanel.tsx       # Settings drawer
│   ├── PhotoCaptureGuide.tsx  # Capture tips overlay
│   ├── PhotoFramePreview.tsx  # Thumbnail grid
│   └── ReconstructionStatus.tsx  # Processing progress
│
├── worker/
│   ├── depthWorker.ts         # ML inference worker
│   └── depthClient.ts         # Worker communication
│
├── geometry/
│   └── depthToMesh.ts         # Depth → 3D mesh
│
└── assets/
    ├── assetAdapter.ts        # GLB loading
    └── assetExporter.ts       # Share/export
```

### Backend Components

```
server/
├── photogrammetryServer.ts    # Main Express server
│   ├── POST /api/process         → Upload ZIP, create job
│   ├── GET  /api/status/:id      → Check job progress
│   ├── GET  /api/health          → Server health
│   └── GET  /outputs/:id.glb     → Download result
│
├── convert_ply_to_glb.py      # Mesh format conversion
│
├── Dockerfile                 # Container definition
│   ├── Node.js 20
│   ├── Python 3 + trimesh
│   └── COLMAP binaries
│
└── docker-compose.yml         # Service orchestration
    ├── Port: 3001
    ├── Memory: 8GB
    └── CPUs: 4
```

---

## Data Flow

### 1. Photo Capture Flow

```
User Action                Frontend                    State
──────────────────────────────────────────────────────────────
1. Click "Start          multiPhotoCapture           isActive=true
   Session"              .start()

2. Walk around           Camera API                   Video stream
   object                captureFrame()              

3. Auto/Manual           Canvas → JPEG               frames.push()
   capture               encoding                     

4. Preview               PhotoFramePreview           thumbnails[]
                         renders                      

5. Click "Stop           multiPhotoCapture           isActive=false
   Session"              .stop()                      frameCount=N
```

### 2. Reconstruction Flow

```
User Action              Frontend                 Backend                 State
──────────────────────────────────────────────────────────────────────────────
1. Enter webhook         ControlPanel             -                      webhookUrl
   URL                   input                                           

2. Click "Submit"        exportPhotoPack()        -                      ZIP blob
                         → Blob                                          

3. API call              PhotogrammetryClient     POST /api/process      jobId
                         .submitPhotoPack()       ← {jobId, statusUrl}   

4. Start polling         .pollUntilComplete()     GET /api/status/:id    progress=0%
   (every 2s)                                     → {status, progress}   

5. Backend extracts      -                        unzipSync()            frames[]
   ZIP                                                                    

6. Feature extraction    -                        colmap feature_ext..   progress=10%

7. Feature matching      -                        colmap matcher         progress=30%

8. Sparse recon          -                        colmap mapper          progress=50%

9. Dense recon           -                        colmap stereo          progress=70%

10. Mesh generation      -                        colmap poisson         progress=85%

11. GLB conversion       -                        python convert_ply     progress=90%

12. Complete             ReconstructionStatus     status=completed       glbUrl
                         shows success            glbUrl=/outputs/x.glb  

13. Click "Load Model"   loadGlbFromUrl()         GET /outputs/x.glb     hasAsset=true

14. Display in AR        Three.js scene           -                      AR ready
                         updates                                         
```

### 3. State Management

```
App.tsx State
├── photoSession: MultiPhotoCaptureSession | null
├── isPhotoSessionActive: boolean
├── photoFrameCount: number
├── webhookUrl: string
├── isWebhookSubmitting: boolean
└── reconstructionJob: JobStatus | null
    ├── id: string
    ├── status: 'processing' | 'completed' | 'failed'
    ├── progress: number
    ├── glbUrl?: string
    └── error?: string
```

---

## Technology Stack

### Frontend
- **Framework**: React 19 + TypeScript
- **3D Rendering**: Three.js (r187)
- **AR**: WebXR Device API
- **ML**: Hugging Face Transformers.js
- **UI**: Astryx Design System v0.7.19
- **Styling**: StyleX
- **Build**: Vite 8
- **Testing**: Vitest + React Testing Library

### Backend
- **Runtime**: Node.js 20
- **Framework**: Express.js
- **Language**: TypeScript
- **Photogrammetry**: COLMAP
- **Mesh Processing**: Python + trimesh
- **File Handling**: Multer + fflate
- **Deployment**: Docker + Docker Compose

### Infrastructure
- **Container**: Docker
- **Orchestration**: Docker Compose
- **Storage**: Local filesystem (outputs/, temp/)
- **API**: REST (JSON)

---

## Deployment Options

### Option 1: Docker (Recommended)

```bash
cd server
docker-compose up -d
```

**Pros**:
- ✅ All dependencies included
- ✅ Consistent environment
- ✅ Easy scaling
- ✅ Isolated from host

**Cons**:
- Requires Docker Desktop
- 8GB+ RAM needed

### Option 2: Local

```bash
cd server
npm run dev
```

**Pros**:
- ✅ Faster iteration
- ✅ Direct debugging
- ✅ No Docker overhead

**Cons**:
- Requires COLMAP installation
- Requires Python + trimesh
- Platform-specific setup

---

## Performance Characteristics

### Processing Time by Photo Count

```
Photos    Features    Matching    Recon    Total
─────────────────────────────────────────────────
3         5s          3s          20s      ~30s
10        15s         10s         90s      ~2min
20        30s         30s         3min     ~5min
30        45s         60s         5min     ~10min
```

### Resource Usage

```
Stage               CPU      Memory    Disk
──────────────────────────────────────────────
Feature Extraction  100%     1GB       10MB
Feature Matching    100%     2GB       50MB
Sparse Recon        100%     2GB       100MB
Dense Recon         400%*    4GB       500MB
Meshing             100%     2GB       200MB
Conversion          50%      500MB     100MB

* Multi-threaded
```

### Scalability

```
Concurrent Jobs    Memory    Strategy
─────────────────────────────────────────────────
1                  4GB       Single worker
2-3                8GB       Job queue
4+                 16GB+     Worker pool + Redis queue
```

---

## Security Considerations

### Input Validation
- File type checking (ZIP only)
- Size limits (100MB default)
- Sanitized filenames
- Temporary file cleanup

### CORS Configuration
```typescript
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS || '*'
}));
```

### File System Isolation
- Jobs isolated in separate temp directories
- Outputs served from dedicated directory
- No path traversal (UUID-based naming)

### Error Handling
- Try-catch on all async operations
- Graceful degradation
- User-friendly error messages
- Server error logging

---

## Monitoring & Observability

### Health Check

```bash
curl http://localhost:3001/api/health
```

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

### Logging

**Frontend**:
- Console logs for debugging
- Error boundary for crashes

**Backend**:
- Request logging (Express)
- Job status changes
- Error stack traces
- COLMAP output logs

---

## Future Improvements

### Performance
- [ ] GPU acceleration (CUDA)
- [ ] Parallel job processing
- [ ] Result caching
- [ ] Progressive mesh streaming

### Features
- [ ] Video input (auto-frame extraction)
- [ ] Real-time quality preview
- [ ] Automatic photo filtering
- [ ] Texture enhancement
- [ ] Multi-object scenes

### Infrastructure
- [ ] Queue system (Bull/BullMQ)
- [ ] Cloud storage (S3)
- [ ] CDN for outputs
- [ ] Kubernetes deployment
- [ ] Horizontal scaling

### UX
- [ ] Capture angle visualization
- [ ] Coverage heatmap
- [ ] AR preview during capture
- [ ] Social sharing
- [ ] Model optimization UI

---

## References

- [COLMAP Documentation](https://colmap.github.io/)
- [Three.js Docs](https://threejs.org/docs/)
- [WebXR Device API](https://immersive-web.github.io/webxr/)
- [GLB Specification](https://github.com/KhronosGroup/glTF)
- [Astryx Design System](https://astryx.design/)
