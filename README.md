# AR Depth WebAR

A real-time WebAR application that uses machine learning to estimate depth from 2D images and render interactive 3D scenes in augmented reality.

## Features

- **Real-time Depth Estimation**: Uses Hugging Face Transformers to generate depth maps from camera feeds or images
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
git clone https://github.com/kuch278a/ar-depth-webar.git
cd ar-depth-webar

# Install dependencies
npm install
```

## Development

```bash
# Start development server (HTTP)
npm run dev

# Start development server with HTTPS (required for camera/WebXR)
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

## Testing

```bash
# Run tests
npm test
```

## Usage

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

## Project Structure

```
src/
├── ar/                  # AR scene management and camera control
│   ├── arSceneManager.ts
│   ├── cameraFeed.ts
│   └── capabilities.ts
├── worker/              # Web Worker for ML inference
│   ├── depthWorker.ts
│   ├── depthClient.ts
│   └── depthTypes.ts
├── geometry/            # Depth-to-mesh conversion
│   └── depthToMesh.ts
├── assets/              # Asset loading and adaptation
│   └── assetAdapter.ts
├── ui/                  # React UI components
│   ├── ArHud.tsx
│   └── ControlPanel.tsx
└── __tests__/           # Test suite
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

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.

## License

MIT

## Acknowledgments

- Depth estimation powered by [Hugging Face Transformers](https://huggingface.co/docs/transformers.js)
- UI components from [Astryx Design System](https://astryx.design)
- 3D rendering with [Three.js](https://threejs.org)
