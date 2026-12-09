# AR Depth WebAR

A real-time WebAR application that uses machine learning to estimate depth from 2D images and render interactive 3D scenes in augmented reality.

## Features

- **Real-time Depth Estimation**: Uses Hugging Face Transformers to generate depth maps from camera feeds or images
- **Multi-Photo Photogrammetry**: Capture multiple angles and reconstruct full 3D models (like Polycam)
  - Manual or auto-capture modes
  - Guided capture workflow with tips
  - Frame preview and management
  - Backend processing with COLMAP
  - GLB export for WebXR/AR
- **Multiple Input Sources**:
  - Live camera feed (front/back camera)
  - Upload custom images
  - Load 3D GLB/GLTF models
  - Built-in sample images
- **WebXR Support**: Immersive AR experiences on compatible devices
- **Interactive 3D Rendering**: Three.js-powered 3D scene with configurable geometry
- **Flexible Geometry Options**:
  - Mesh or point cloud rendering
  - Adjustable depth scale and cutoff
  - Edge culling for cleaner meshes
- **Modern UI**: Built with Astryx Design System

## Technology Stack

- **Frontend**: React 19 + TypeScript
- **3D Graphics**: Three.js
- **ML/AI**: Hugging Face Transformers (depth estimation models)
- **AR**: WebXR Device API
- **UI Framework**: Astryx Design System
- **Build Tool**: Vite
- **Testing**: Vitest + React Testing Library

## Prerequisites

- Node.js 18+ 
- Modern browser with WebXR support (for AR features)
- HTTPS required for camera and WebXR access

## Installation

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/ar-depth-webar.git
cd ar-depth-webar

# Install both frontend and backend dependencies
npm run setup

# OR install separately:
npm install          # Frontend
cd server && npm install  # Backend (optional, for photogrammetry)
```

## Quick Start

### Frontend Only (Depth Estimation)

```bash
# Start development server with HTTPS (required for camera/WebXR)
npm run dev:https
```

### Full Stack (with Photogrammetry)

**Terminal 1 - Backend:**
```bash
# Option A: Docker (recommended)
npm run server:docker

# Option B: Local (requires COLMAP installed)
npm run server:dev
```

**Terminal 2 - Frontend:**
```bash
npm run dev:https
```

Open your browser to the URL shown in the terminal (typically `https://localhost:5173`).

## Building

```bash
# Build for production
npm run build

# Preview production build
npm run preview
```

## Deployment

### Quick Deploy to Vercel (Frontend)

```bash
# Install Vercel CLI
npm install -g vercel

# Deploy
npm run deploy

# Or use the deployment script
./deploy.sh      # macOS/Linux
./deploy.ps1     # Windows
```

### Backend Deployment Options

Choose one:

**Option 1: Railway (Easiest)**
```bash
cd server
npm install -g @railway/cli
railway login
railway up
```

**Option 2: Render**
- Push to GitHub
- Connect at [render.com](https://render.com)
- Use `server/render.yaml` config

**Option 3: DigitalOcean App Platform**
- Push to GitHub
- Create app at [digitalocean.com](https://www.digitalocean.com/products/app-platform)
- Select `server` directory

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed deployment guide with all options.

## Testing

```bash
# Run tests
npm test
```

## Usage

### Single-Photo Depth Mode

1. **Select Input Source**: Choose from camera, sample image, uploaded image, or 3D model
2. **Camera Mode**: 
   - Toggle between front and back camera
   - Capture snapshots or use live streaming
3. **Adjust Parameters**: Open the control panel to fine-tune:
   - Geometry mode (mesh vs points)
   - Depth scale and cutoff
   - Edge culling threshold
   - Object scale and rotation
4. **AR Mode**: Click "Enter AR" on compatible devices to view in immersive AR

### Multi-Photo Photogrammetry Mode

1. **Enable Camera**: Click "Live Camera" and grant permissions
2. **Open Controls**: Click "Controls" button → scroll to "Multi-Angle Photo Scan"
3. **Choose Mode**:
   - **Manual**: Click "Capture Frame" for each photo
   - **Auto**: Photos taken automatically every 1 second
4. **Start Session**: Click "Start Session" and follow the guide
5. **Capture**: Walk around the object, capturing 15-20 photos from all angles
6. **Submit**: The backend URL is auto-detected from `VITE_PHOTOGRAMMETRY_API` (Advanced allows overriding it) and click "Submit to Webhook"
7. **Wait**: Processing takes 2-5 minutes
8. **Load Model**: Click "Load 3D Model" when complete
9. **AR Preview**: Click "Enter AR" to place the reconstructed model in your space

See [PHOTOGRAMMETRY_SETUP.md](./PHOTOGRAMMETRY_SETUP.md) for detailed photogrammetry guide.

## Project Structure

```
src/
├── api/                 # API clients and integrations
│   └── photogrammetryClient.ts
├── ar/                  # AR scene management and camera control
│   ├── arSceneManager.ts
│   ├── cameraFeed.ts
│   ├── capabilities.ts
│   └── multiPhotoCapture.ts
├── worker/              # Web Worker for ML inference
│   ├── depthWorker.ts
│   ├── depthClient.ts
│   └── depthTypes.ts
├── geometry/            # Depth-to-mesh conversion
│   └── depthToMesh.ts
├── assets/              # Asset loading and adaptation
│   ├── assetAdapter.ts
│   └── assetExporter.ts
├── ui/                  # React UI components
│   ├── ArHud.tsx
│   ├── ControlPanel.tsx
│   ├── PhotoCaptureGuide.tsx
│   ├── PhotoFramePreview.tsx
│   ├── ReconstructionStatus.tsx
│   └── ShareDialog.tsx
└── __tests__/           # Test suite

server/
├── photogrammetryServer.ts  # Main API server
├── convert_ply_to_glb.py    # Mesh conversion script
├── Dockerfile               # Container definition
├── docker-compose.yml       # Service orchestration
└── package.json             # Backend dependencies
```

## Browser Support

- **Desktop**: Chrome, Edge, Firefox, Safari (latest versions)
- **Mobile**: Chrome for Android, Safari for iOS
- **WebXR**: Chrome/Edge on Android, Safari on iOS (with AR Quick Look)

## Performance Notes

- Depth estimation runs in a Web Worker to keep the UI responsive
- Supports both WebGPU (faster) and WebGL backends
- Inference time varies by device (typically 100-500ms per frame)

## Known Limitations

- WebXR immersive AR requires HTTPS and compatible hardware
- Camera access requires user permission
- Large images may take longer to process
- **Photogrammetry**:
  - Requires backend server running
  - Minimum 3 photos (15+ recommended for quality)
  - Processing time: 2-5 minutes per reconstruction
  - Best results with textured, non-reflective objects
  - Requires good lighting and steady camera work

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.

## License

MIT

## Acknowledgments

- Depth estimation powered by [Hugging Face Transformers](https://huggingface.co/docs/transformers.js)
- UI components from [Astryx Design System](https://astryx.design)
- 3D rendering with [Three.js](https://threejs.org)
