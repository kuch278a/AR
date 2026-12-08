# Deployment Quick Reference

Ultra-fast deployment guide. For detailed instructions, see [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## ⚡ Fastest Path: Vercel + Railway

### 1. Frontend (3 minutes)

```bash
# Install Vercel CLI (once)
npm install -g vercel

# Deploy
vercel --prod
```

**Result**: `https://your-app.vercel.app`

### 2. Backend (3 minutes)

```bash
# Install Railway CLI (once)
npm install -g @railway/cli

# Deploy backend
cd server
railway login
railway init
railway up
```

**Result**: `https://your-backend.railway.app`

### 3. Connect Them (1 minute)

1. Go to [vercel.com](https://vercel.com) → Your Project → Settings → Environment Variables
2. Add:
   ```
   VITE_PHOTOGRAMMETRY_API = https://your-backend.railway.app
   ```
3. Redeploy: `vercel --prod`

**Done!** ✅

---

## 🎯 Commands Cheat Sheet

### Frontend Deployment

```bash
# Preview deployment
npm run deploy:preview

# Production deployment
npm run deploy

# Manual with Vercel CLI
vercel              # Preview
vercel --prod       # Production
```

### Backend Deployment

```bash
cd server

# Railway
railway up

# Check status
railway logs

# Open dashboard
railway open
```

### Update Deployment

```bash
# Frontend (auto-deploys on git push if GitHub connected)
git add .
git commit -m "Update"
git push

# Or manual
vercel --prod

# Backend (auto-deploys on git push if Railway GitHub connected)
cd server
railway up
```

---

## 🌐 Environment Variables

### Frontend (Vercel Dashboard)

```env
VITE_PHOTOGRAMMETRY_API=https://your-backend.railway.app
```

### Backend (Railway Dashboard)

```env
PORT=3001
BASE_URL=https://your-backend.railway.app
OUTPUT_DIR=/app/outputs
TEMP_DIR=/app/temp
NODE_ENV=production
```

---

## ✅ Verification Checklist

After deployment:

```bash
# 1. Check frontend
curl https://your-app.vercel.app

# 2. Check backend health
curl https://your-backend.railway.app/api/health

# 3. Test full flow
# - Open app in browser
# - Enable camera
# - Capture photos
# - Submit to backend
# - Wait for processing
# - Load 3D model
```

---

## 🔧 Troubleshooting

### "Build failed" on Vercel
```bash
# Test build locally
npm run build

# If it works, check Vercel logs
vercel logs
```

### "Backend not responding"
```bash
# Check Railway logs
railway logs

# Check health endpoint
curl https://your-backend.railway.app/api/health
```

### "CORS error"
Update backend CORS in `server/photogrammetryServer.ts`:
```typescript
app.use(cors({
  origin: 'https://your-app.vercel.app'
}));
```

---

## 💰 Cost Estimate

| Service | Frontend | Backend | Total |
|---------|----------|---------|-------|
| Vercel (Free) + Railway (Hobby) | $0 | $5/mo | **$5/mo** |
| Vercel (Free) + Railway (Pro) | $0 | $20/mo | **$20/mo** |
| Vercel (Pro) + Railway (Pro) | $20/mo | $20/mo | **$40/mo** |

**Free tier limits**:
- Vercel: 100GB bandwidth/month
- Railway: $5 credit/month (~100 hours)

---

## 🚀 Alternative Backends

### Option 2: Render

```bash
# Push to GitHub first
git push origin main

# Then:
# 1. Go to render.com
# 2. New → Web Service
# 3. Connect GitHub repo
# 4. Root: server/
# 5. Environment: Docker
# 6. Create
```

### Option 3: DigitalOcean

```bash
# Push to GitHub first
git push origin main

# Then:
# 1. Go to cloud.digitalocean.com/apps
# 2. Create App
# 3. Connect GitHub
# 4. Select server/ directory
# 5. Launch
```

---

## 📱 Mobile/HTTPS Note

Your app **requires HTTPS** for:
- Camera access
- WebXR AR

✅ Vercel provides HTTPS automatically  
✅ Railway provides HTTPS automatically  
✅ Render provides HTTPS automatically

---

## 🎓 Learn More

- [DEPLOYMENT.md](./DEPLOYMENT.md) - Full deployment guide
- [Vercel Docs](https://vercel.com/docs)
- [Railway Docs](https://docs.railway.app)
- [Render Docs](https://render.com/docs)

---

## 📞 Support

Having issues? Check:
1. Build succeeds locally: `npm run build`
2. Environment variables set correctly
3. Backend health endpoint responds
4. CORS configured for your domain
5. Logs for specific error messages

Still stuck? See [DEPLOYMENT.md](./DEPLOYMENT.md) troubleshooting section.

---

**Total Setup Time**: ~10 minutes  
**Monthly Cost**: ~$5-20  
**Difficulty**: ⭐⭐☆☆☆ (Easy)
