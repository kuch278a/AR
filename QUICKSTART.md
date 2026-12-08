# Quick Start Guide

Get up and running with photogrammetry in 5 minutes.

## Prerequisites

- **Node.js 18+** installed
- **Docker Desktop** installed (or COLMAP for local backend)
- **HTTPS-enabled browser** (Chrome, Edge, Safari)

## Step 1: Install

```bash
git clone <your-repo-url>
cd ar-depth-webar
npm install
cd server && npm install && cd ..
```

## Step 2: Start Backend

```bash
# Terminal 1 - Backend
cd server
docker-compose up
```

Wait for: `🚀 Photogrammetry server running on http://localhost:3001`

## Step 3: Start Frontend

```bash
# Terminal 2 - Frontend (from project root)
npm run dev:https
```

Open: https://localhost:5173

## Step 4: Capture Your First 3D Scan

1. **Allow camera access** when prompted
2. **Click "Live Camera"** in the top bar
3. **Click "Controls"** button (right side)
4. **Scroll to "Multi-Angle Photo Scan"**
5. **Click "Start Session"**
6. **Walk around an object** taking 15-20 photos
   - Keep the object centered
   - Capture from all angles
   - Stay 2-5 feet away
7. **Click "Stop Session"**
8. **Enter webhook URL**: `http://localhost:3001/api/process`
9. **Click "Submit to Webhook"**
10. **Wait 2-5 minutes** while it processes
11. **Click "Load 3D Model"** when complete
12. **Click "Enter AR"** to view in AR!

## Troubleshooting

### "Camera not found"
- Grant camera permissions in browser
- Reload the page

### "Backend connection failed"
- Check backend is running: http://localhost:3001/api/health
- Check Docker containers: `docker ps`

### "Reconstruction failed"
- Capture more photos (15+ recommended)
- Ensure photos have good overlap
- Check lighting and avoid motion blur

## Tips for Best Results

✅ **DO:**
- Capture 15-20 photos minimum
- Walk in a smooth circle around object
- Keep object centered in frame
- Use good, even lighting
- Hold camera steady

❌ **DON'T:**
- Capture fewer than 10 photos
- Move too fast (causes blur)
- Skip angles
- Use flash
- Capture reflective/transparent objects

## Next Steps

- Read [PHOTOGRAMMETRY_SETUP.md](./PHOTOGRAMMETRY_SETUP.md) for detailed guide
- Check [README.md](./README.md) for all features
- See [server/README.md](./server/README.md) for backend config

## Need Help?

Common issues and solutions:
- **Low quality model**: Capture more photos with better coverage
- **Server timeout**: Reduce photo count or increase server resources
- **COLMAP errors**: Check installation and system requirements

Enjoy building in AR! 🚀
