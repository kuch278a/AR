# Changelog

All notable changes to AR Depth WebAR project.

## [0.2.0] - 2026-12-08

### 🎉 Major Features Added

#### Multi-Photo Photogrammetry
- Complete photo-to-3D reconstruction pipeline (like Polycam)
- Manual and auto-capture modes
- Real-time frame preview with thumbnails
- Guided capture workflow with best practices
- Backend processing with COLMAP
- GLB model export for WebXR/AR

### ✨ New Backend Components

#### Photogrammetry Server
- Express.js API server for photo processing
- COLMAP integration (feature extraction → reconstruction → meshing)
- Async job processing with status tracking
- RESTful API (submit, status, health endpoints)
- Docker deployment support
- Python mesh conversion (PLY → GLB)

**Files Added:**
- `server/photogrammetryServer.ts`
- `server/convert_ply_to_glb.py`
- `server/Dockerfile`
- `server/docker-compose.yml`
- `server/package.json`
- `server/tsconfig.json`
- `server/README.md`
- `server/.gitignore`

### 🎨 New UI Components

#### PhotoCaptureGuide
- Real-time progress tracking
- Coverage quality indicators
- Best practices checklist
- Mode-specific tips (manual/auto)

#### PhotoFramePreview
- Thumbnail grid (last 8 frames visible)
- Frame selection and removal
- Total frame counter
- Visual feedback during capture

#### ReconstructionStatus
- Real-time processing progress
- Stage-by-stage status display
- Success/failure notifications
- Load model and download actions

**Files Added:**
- `src/ui/PhotoCaptureGuide.tsx`
- `src/ui/PhotoFramePreview.tsx`
- `src/ui/ReconstructionStatus.tsx`

### 🔧 API & Integration

#### PhotogrammetryClient
- TypeScript client for backend communication
- Job submission and status polling
- Automatic progress updates
- Error handling with retry logic
- Abort signal support

**Files Added:**
- `src/api/photogrammetryClient.ts`

### 📝 Documentation

**New Files:**
- `PHOTOGRAMMETRY_SETUP.md` - Complete setup guide
- `QUICKSTART.md` - 5-minute getting started
- `CHANGES.md` - Implementation summary
- `CHANGELOG.md` - This file
- `setup.sh` - Bash setup script (macOS/Linux)
- `setup.ps1` - PowerShell setup script (Windows)
- `.env.example` - Environment configuration template

**Updated Files:**
- `README.md` - Added photogrammetry sections
- `package.json` - Added backend management scripts
- `AGENTS.md` - Updated project guidance

### 🔨 Enhancements

#### multiPhotoCapture.ts
- Added `removeFrame(index)` method
- Added `getFrames()` method for preview
- Improved frame capture quality

#### ControlPanel.tsx
- Integrated photo capture controls
- Added webhook URL configuration
- Added session management UI
- Added frame counter badges
- Improved layout organization

#### package.json Scripts
- `npm run setup` - Install all dependencies
- `npm run server:install` - Install backend only
- `npm run server:dev` - Start local backend
- `npm run server:docker` - Start Docker backend
- `npm run server:stop` - Stop Docker backend

### 🐛 Bug Fixes
- Fixed frame export format consistency
- Improved error handling in multiPhotoCapture
- Added proper cleanup for photo sessions

### 🏗️ Technical Architecture

**Backend Stack:**
- Node.js 20 + Express + TypeScript
- COLMAP (photogrammetry engine)
- Python 3 + trimesh (mesh conversion)
- Docker (containerization)
- fflate (ZIP handling)

**Frontend Additions:**
- API client layer
- Enhanced UI components
- Improved state management
- Better error boundaries

### 📊 Performance

**Processing Times:**
- 3-5 photos: ~30 seconds
- 10-15 photos: ~2 minutes
- 20-30 photos: ~5 minutes
- 30+ photos: ~10+ minutes

**Resource Usage:**
- Memory: 1-8GB depending on photo count
- CPU: Uses all available cores
- Disk: ~100MB per reconstruction

### 🔐 Security Considerations
- Input validation on backend
- CORS configuration
- File upload size limits
- Temporary file cleanup

### 🚀 Deployment

**Docker Support:**
- Production-ready Dockerfile
- Docker Compose orchestration
- Volume mounts for persistence
- Resource limits (8GB RAM, 4 CPUs)

### 📋 Known Limitations
- Requires backend server for photogrammetry
- Minimum 3 photos (15+ recommended)
- Processing time: 2-5 minutes average
- Best results with textured objects
- Requires good lighting conditions
- COLMAP installation required for local backend

### 🔮 Future Roadmap
- [ ] GPU acceleration
- [ ] Queue system for concurrent jobs
- [ ] Cloud storage integration
- [ ] Video-to-frames conversion
- [ ] Automatic quality detection
- [ ] Real-time capture preview
- [ ] Model optimization
- [ ] Texture refinement
- [ ] Multi-object scenes
- [ ] Social sharing

---

## [0.1.0] - Initial Release

### Features
- Real-time depth estimation using Hugging Face Transformers
- WebXR AR support
- Three.js 3D rendering
- Camera feed integration
- GLB/GLTF model loading
- Astryx Design System UI
- Depth mesh generation
- Point cloud visualization
- AR placement controls
- Sample images
- Image upload
- Share functionality

---

**Legend:**
- 🎉 Major feature
- ✨ New feature
- 🔧 Enhancement
- 🐛 Bug fix
- 📝 Documentation
- 🔒 Security
- 🚀 Performance
