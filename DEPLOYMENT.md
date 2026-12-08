# Deployment Guide

This guide covers deploying the AR Depth WebAR app to production.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────┐
│              Production Setup                    │
├─────────────────────────────────────────────────┤
│                                                  │
│  Frontend (Vercel)                               │
│  └─ https://your-app.vercel.app                 │
│                                                  │
│  Backend (Choose one):                           │
│  ├─ Option 1: Railway / Render (Docker)         │
│  ├─ Option 2: DigitalOcean / AWS (Container)    │
│  ├─ Option 3: Vercel Serverless (limited)       │
│  └─ Option 4: Your own VPS                      │
│                                                  │
└─────────────────────────────────────────────────┘
```

---

## Part 1: Deploy Frontend to Vercel

### Method 1: Vercel CLI (Recommended)

```bash
# Install Vercel CLI
npm install -g vercel

# Login
vercel login

# Deploy
vercel

# Follow prompts:
# - Set up and deploy? Yes
# - Which scope? Your account
# - Link to existing project? No
# - Project name? ar-depth-webar (or your choice)
# - Directory? ./
# - Override settings? No

# Production deployment
vercel --prod
```

### Method 2: GitHub Integration

1. **Push to GitHub**:
   ```bash
   git init
   git add .
   git commit -m "Initial commit with photogrammetry"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/ar-depth-webar.git
   git push -u origin main
   ```

2. **Connect to Vercel**:
   - Go to [vercel.com](https://vercel.com)
   - Click "New Project"
   - Import your GitHub repository
   - Framework Preset: **Vite**
   - Root Directory: `./`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm install`

3. **Configure Environment Variables** (in Vercel dashboard):
   ```
   VITE_PHOTOGRAMMETRY_API=https://your-backend-url.com
   ```

4. **Deploy**: Click "Deploy"

### Verify Frontend Deployment

After deployment, test:
- Open `https://your-app.vercel.app`
- Click "Live Camera" (should work)
- Single-photo depth estimation (should work)
- Multi-photo capture UI (should appear)
- Submitting to backend (needs backend deployed)

---

## Part 2: Deploy Backend (Photogrammetry Server)

The backend requires a server environment that supports:
- Docker (easiest) OR COLMAP installation
- 4GB+ RAM
- 2+ CPU cores
- Persistent storage

### Option 1: Railway (Recommended - Easy & Cheap)

**Cost**: ~$5-10/month for hobby projects

1. **Install Railway CLI**:
   ```bash
   npm install -g @railway/cli
   ```

2. **Login**:
   ```bash
   railway login
   ```

3. **Deploy Backend**:
   ```bash
   cd server
   railway init
   # Project name: ar-depth-backend
   railway up
   ```

4. **Configure**:
   - Railway will detect Dockerfile automatically
   - Add environment variables in dashboard:
     ```
     PORT=3001
     BASE_URL=https://ar-depth-backend.railway.app
     ```

5. **Get URL**:
   - Railway will provide: `https://ar-depth-backend.railway.app`
   - Copy this URL

6. **Update Frontend** (Vercel):
   - Go to Vercel dashboard → Settings → Environment Variables
   - Add: `VITE_PHOTOGRAMMETRY_API=https://ar-depth-backend.railway.app`
   - Redeploy frontend

### Option 2: Render (Good Alternative)

**Cost**: ~$7-20/month

1. **Sign up**: [render.com](https://render.com)

2. **Create Web Service**:
   - New → Web Service
   - Connect GitHub repository
   - Root Directory: `server`
   - Environment: **Docker**
   - Instance Type: **Standard** (2GB RAM minimum)

3. **Environment Variables**:
   ```
   PORT=3001
   BASE_URL=https://ar-depth-backend.onrender.com
   ```

4. **Deploy**: Click "Create Web Service"

5. **Get URL**: Copy from dashboard

6. **Update Frontend**: Same as Railway step 6

### Option 3: DigitalOcean App Platform

**Cost**: ~$12/month for Basic container

1. **Sign up**: [digitalocean.com](https://www.digitalocean.com)

2. **Create App**:
   - Apps → Create App
   - Choose GitHub repository
   - Select `server` directory
   - Dockerfile detected automatically

3. **Configure**:
   - Instance size: **Basic (2GB RAM, 1 vCPU)** minimum
   - Environment variables:
     ```
     PORT=8080
     BASE_URL=https://your-app.ondigitalocean.app
     ```

4. **Deploy**: Create Resources

### Option 4: AWS ECS / Google Cloud Run

For production scale with auto-scaling:

**AWS Elastic Container Service**:
```bash
# Build and push Docker image
cd server
docker build -t ar-photogrammetry .
docker tag ar-photogrammetry:latest YOUR_ECR_URI
docker push YOUR_ECR_URI

# Deploy to ECS (requires AWS CLI configured)
# See: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/
```

**Google Cloud Run**:
```bash
cd server
gcloud run deploy ar-photogrammetry \
  --source . \
  --platform managed \
  --region us-central1 \
  --memory 4Gi \
  --cpu 2 \
  --timeout 600s
```

### Option 5: Self-Hosted VPS (Advanced)

For full control:

1. **Get VPS** (DigitalOcean Droplet, Linode, etc.):
   - Minimum: 4GB RAM, 2 vCPUs
   - Ubuntu 22.04 LTS

2. **Install Docker**:
   ```bash
   curl -fsSL https://get.docker.com -o get-docker.sh
   sh get-docker.sh
   ```

3. **Clone and Deploy**:
   ```bash
   git clone https://github.com/YOUR_USERNAME/ar-depth-webar.git
   cd ar-depth-webar/server
   docker-compose up -d
   ```

4. **Setup Nginx Reverse Proxy**:
   ```nginx
   server {
       listen 80;
       server_name api.yourdomain.com;
       
       location / {
           proxy_pass http://localhost:3001;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }
   }
   ```

5. **Get SSL Certificate**:
   ```bash
   sudo apt install certbot python3-certbot-nginx
   sudo certbot --nginx -d api.yourdomain.com
   ```

---

## Part 3: Alternative - Serverless Backend (Limited)

### Vercel Serverless Functions (For Light Usage)

⚠️ **Important Limitations**:
- 50MB deployment size limit
- 10-second execution timeout (not enough for full COLMAP)
- Not suitable for real photogrammetry

**Only use this for**:
- Development/testing
- API proxy to external service
- Using cloud photogrammetry APIs (Polycam API, Luma AI)

If you want to use serverless, integrate with existing APIs:

```bash
# Install API SDKs
npm install axios
```

Create `api/photogrammetry.ts`:
```typescript
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method === 'POST') {
    // Forward to external API (e.g., Polycam API)
    const result = await fetch('https://api.polycam.ai/v1/process', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.POLYCAM_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body),
    });
    
    const data = await result.json();
    res.json(data);
  } else {
    res.status(405).json({ error: 'Method not allowed' });
  }
}
```

---

## Environment Variables Summary

### Frontend (Vercel)
```env
VITE_PHOTOGRAMMETRY_API=https://your-backend-url.com
```

### Backend (Railway/Render/DO)
```env
PORT=3001
BASE_URL=https://your-backend-url.com
OUTPUT_DIR=/app/outputs
TEMP_DIR=/app/temp
NODE_ENV=production
```

---

## Post-Deployment Checklist

### Frontend
- [ ] Site loads at Vercel URL
- [ ] Camera access works (HTTPS required)
- [ ] Single-photo depth estimation works
- [ ] Multi-photo capture UI appears
- [ ] WebXR AR mode works (on compatible devices)

### Backend
- [ ] Health check responds: `curl https://your-backend/api/health`
- [ ] Can upload photo pack (test with Postman)
- [ ] Job status endpoint works
- [ ] GLB files are accessible
- [ ] CORS allows frontend domain

### Integration
- [ ] Frontend can submit photos to backend
- [ ] Status polling works
- [ ] Completed GLB loads in frontend
- [ ] AR placement works with reconstructed models

---

## Monitoring & Maintenance

### Frontend (Vercel)
- Automatic deployments on git push
- View logs in Vercel dashboard
- Monitor analytics

### Backend
- Check server logs regularly
- Monitor disk usage (outputs/ directory)
- Set up alerts for downtime
- Consider log aggregation (Papertrail, Logtail)

### Cleanup Script

Create `server/cleanup.sh` to remove old outputs:
```bash
#!/bin/bash
# Delete outputs older than 7 days
find /app/outputs -type f -mtime +7 -delete
find /app/temp -type d -mtime +1 -exec rm -rf {} +
```

Add to crontab:
```bash
0 2 * * * /app/cleanup.sh
```

---

## Cost Estimates

### Small Scale (< 100 scans/day)

| Service | Frontend | Backend | Total/month |
|---------|----------|---------|-------------|
| Vercel + Railway | Free | $5-10 | **$5-10** |
| Vercel + Render | Free | $7 | **$7** |
| Vercel + DO | Free | $12 | **$12** |

### Medium Scale (100-1000 scans/day)

| Service | Frontend | Backend | Total/month |
|---------|----------|---------|-------------|
| Vercel + Railway | Free | $20-30 | **$20-30** |
| Vercel + DO | Free | $24-48 | **$24-48** |
| Vercel + AWS ECS | Free | $30-60 | **$30-60** |

### Large Scale (1000+ scans/day)

Consider:
- Multiple backend workers
- Load balancer
- Queue system (Redis)
- CDN for GLB files
- Auto-scaling

**Estimated**: $200-500/month

---

## Troubleshooting

### "Build failed" on Vercel
```bash
# Check build locally
npm run build

# If it works locally, check Vercel build logs
# Common issues:
# - TypeScript errors
# - Missing dependencies
# - Environment variables
```

### "Backend not responding"
```bash
# Check backend health
curl https://your-backend/api/health

# Check logs (Railway example)
railway logs

# Check Docker container
docker logs ar-photogrammetry
```

### "CORS error"
Update backend CORS configuration in `photogrammetryServer.ts`:
```typescript
app.use(cors({
  origin: ['https://your-app.vercel.app', 'http://localhost:5173'],
  credentials: true,
}));
```

### "Out of memory" on backend
Increase RAM allocation:
- Railway: Upgrade plan
- Render: Choose larger instance
- Docker: Increase memory limit in docker-compose.yml

---

## Security Checklist

- [ ] Use HTTPS for both frontend and backend
- [ ] Set up environment variables (never commit secrets)
- [ ] Configure CORS to allow only your frontend domain
- [ ] Add rate limiting to backend API
- [ ] Implement file size limits
- [ ] Set up monitoring/alerts
- [ ] Regular dependency updates
- [ ] Backup strategy for important outputs

---

## Scaling Recommendations

### When to Scale

**Indicators**:
- Backend response time > 30 seconds
- More than 5 concurrent jobs
- Memory usage > 80%
- CPU usage > 80%

**Solutions**:
1. **Vertical scaling**: Increase RAM/CPU on existing server
2. **Horizontal scaling**: Add more backend workers
3. **Queue system**: Use Redis + BullMQ for job management
4. **Cloud storage**: Move outputs to S3/Cloud Storage
5. **CDN**: Serve GLB files through CDN

---

## Quick Deploy Commands

### Initial Deployment
```bash
# Frontend
vercel --prod

# Backend (Railway)
cd server && railway up
```

### Update Frontend
```bash
git add .
git commit -m "Update"
git push origin main
# Vercel auto-deploys
```

### Update Backend
```bash
# Railway (auto-deploys on git push)
cd server
git add .
git commit -m "Update backend"
git push

# Or manual
railway up
```

---

## Production URLs

After deployment, update these in your documentation:

```
Frontend: https://ar-depth-webar.vercel.app
Backend: https://ar-depth-backend.railway.app
API Health: https://ar-depth-backend.railway.app/api/health
```

---

## Need Help?

- **Vercel Issues**: [vercel.com/docs](https://vercel.com/docs)
- **Railway Issues**: [docs.railway.app](https://docs.railway.app)
- **Docker Issues**: [docs.docker.com](https://docs.docker.com)

---

**Ready to deploy!** Start with Vercel for frontend + Railway for backend - it's the easiest combo. 🚀
