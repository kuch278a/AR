# PowerShell setup script for Windows

Write-Host "🚀 Setting up AR Depth WebAR with Photogrammetry..." -ForegroundColor Cyan
Write-Host ""

# Install frontend dependencies
Write-Host "📦 Installing frontend dependencies..." -ForegroundColor Yellow
npm install

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Frontend installation failed" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Frontend dependencies installed" -ForegroundColor Green
Write-Host ""

# Ask about backend setup
Write-Host "🔧 Backend Setup Options:" -ForegroundColor Cyan
Write-Host "1) Docker (recommended - requires Docker Desktop)"
Write-Host "2) Local (requires Node.js, Python 3, COLMAP, trimesh)"
Write-Host "3) Skip backend (depth estimation only, no photogrammetry)"
Write-Host ""
$choice = Read-Host "Choose option (1-3)"

switch ($choice) {
    "1" {
        Write-Host ""
        Write-Host "🐳 Setting up Docker backend..." -ForegroundColor Yellow
        Set-Location server
        
        # Check if Docker is available
        $dockerInstalled = Get-Command docker -ErrorAction SilentlyContinue
        if (-not $dockerInstalled) {
            Write-Host "❌ Docker not found. Please install Docker Desktop first:" -ForegroundColor Red
            Write-Host "   https://docs.docker.com/desktop/install/windows-install/"
            exit 1
        }
        
        npm install
        docker-compose build
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✅ Docker backend ready" -ForegroundColor Green
            Write-Host ""
            Write-Host "To start the backend:"
            Write-Host "  npm run server:docker"
        } else {
            Write-Host "❌ Docker build failed" -ForegroundColor Red
            exit 1
        }
        
        Set-Location ..
    }
    
    "2" {
        Write-Host ""
        Write-Host "💻 Setting up local backend..." -ForegroundColor Yellow
        Set-Location server
        
        # Check dependencies
        $missing = @()
        
        $pythonInstalled = Get-Command python -ErrorAction SilentlyContinue
        if (-not $pythonInstalled) {
            $missing += "  - Python 3 (https://www.python.org/downloads/)"
        }
        
        $colmapInstalled = Get-Command colmap -ErrorAction SilentlyContinue
        if (-not $colmapInstalled) {
            $missing += "  - COLMAP (https://github.com/colmap/colmap/releases)"
        }
        
        try {
            python -c "import trimesh" 2>$null
        } catch {
            $missing += "  - Python trimesh (pip install trimesh[easy] numpy)"
        }
        
        if ($missing.Count -gt 0) {
            Write-Host "❌ Missing dependencies:" -ForegroundColor Red
            $missing | ForEach-Object { Write-Host $_ }
            Write-Host ""
            Write-Host "Please install them and run this script again."
            exit 1
        }
        
        npm install
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✅ Local backend ready" -ForegroundColor Green
            Write-Host ""
            Write-Host "To start the backend:"
            Write-Host "  npm run server:dev"
        } else {
            Write-Host "❌ Backend installation failed" -ForegroundColor Red
            exit 1
        }
        
        Set-Location ..
    }
    
    "3" {
        Write-Host ""
        Write-Host "⏭️  Skipping backend setup" -ForegroundColor Yellow
        Write-Host "   Photogrammetry features will be unavailable"
    }
    
    default {
        Write-Host "❌ Invalid choice" -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "✨ Setup complete!" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Start the app: npm run dev:https"
if ($choice -ne "3") {
    Write-Host "  2. Start the backend (if not already running)"
}
Write-Host ""
Write-Host "📚 Documentation:"
Write-Host "  - README.md - General usage"
Write-Host "  - PHOTOGRAMMETRY_SETUP.md - Photogrammetry guide"
Write-Host "  - server/README.md - Backend configuration"
Write-Host ""
