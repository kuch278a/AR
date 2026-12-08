# PowerShell deployment script for Windows

Write-Host "🚀 AR Depth WebAR - Deployment Script" -ForegroundColor Cyan
Write-Host ""

# Check if Vercel CLI is installed
$vercelInstalled = Get-Command vercel -ErrorAction SilentlyContinue
if (-not $vercelInstalled) {
    Write-Host "❌ Vercel CLI not found" -ForegroundColor Red
    Write-Host "Installing Vercel CLI..." -ForegroundColor Yellow
    npm install -g vercel
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Failed to install Vercel CLI" -ForegroundColor Red
        Write-Host "Please install manually: npm install -g vercel"
        exit 1
    }
}

Write-Host "✅ Vercel CLI found" -ForegroundColor Green
Write-Host ""

# Check if logged in to Vercel
$loggedIn = vercel whoami 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "🔐 Not logged in to Vercel" -ForegroundColor Yellow
    Write-Host "Please login:"
    vercel login
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Login failed" -ForegroundColor Red
        exit 1
    }
}

Write-Host "✅ Logged in to Vercel" -ForegroundColor Green
Write-Host ""

# Build frontend
Write-Host "📦 Building frontend..." -ForegroundColor Yellow
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Build failed" -ForegroundColor Red
    Write-Host "Fix the errors above and try again"
    exit 1
}

Write-Host "✅ Build successful" -ForegroundColor Green
Write-Host ""

# Ask deployment type
Write-Host "Choose deployment type:" -ForegroundColor Cyan
Write-Host "1) Preview (test deployment)"
Write-Host "2) Production"
Write-Host ""
$deployType = Read-Host "Choose (1 or 2)"

switch ($deployType) {
    "1" {
        Write-Host ""
        Write-Host "🌐 Deploying preview..." -ForegroundColor Yellow
        vercel
    }
    "2" {
        Write-Host ""
        Write-Host "🚀 Deploying to production..." -ForegroundColor Yellow
        vercel --prod
    }
    default {
        Write-Host "❌ Invalid choice" -ForegroundColor Red
        exit 1
    }
}

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✅ Frontend deployed successfully!" -ForegroundColor Green
    Write-Host ""
    Write-Host "📋 Next steps:" -ForegroundColor Cyan
    Write-Host "1. Deploy backend (see DEPLOYMENT.md for options)"
    Write-Host "2. Update VITE_PHOTOGRAMMETRY_API in Vercel environment variables"
    Write-Host "3. Test the deployed app"
    Write-Host ""
    Write-Host "Backend deployment options:" -ForegroundColor Yellow
    Write-Host "  - Railway: cd server && railway up"
    Write-Host "  - Render: Connect via render.com dashboard"
    Write-Host "  - DigitalOcean: Use App Platform"
    Write-Host ""
} else {
    Write-Host "❌ Deployment failed" -ForegroundColor Red
    Write-Host "Check the errors above"
    exit 1
}
