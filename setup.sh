#!/bin/bash

echo "🚀 Setting up AR Depth WebAR with Photogrammetry..."
echo ""

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
npm install

if [ $? -ne 0 ]; then
    echo "❌ Frontend installation failed"
    exit 1
fi

echo "✅ Frontend dependencies installed"
echo ""

# Ask about backend setup
echo "🔧 Backend Setup Options:"
echo "1) Docker (recommended - requires Docker installed)"
echo "2) Local (requires Node.js, Python 3, COLMAP, trimesh)"
echo "3) Skip backend (depth estimation only, no photogrammetry)"
echo ""
read -p "Choose option (1-3): " choice

case $choice in
    1)
        echo ""
        echo "🐳 Setting up Docker backend..."
        cd server
        
        # Check if Docker is available
        if ! command -v docker &> /dev/null; then
            echo "❌ Docker not found. Please install Docker first:"
            echo "   https://docs.docker.com/get-docker/"
            exit 1
        fi
        
        npm install
        docker-compose build
        
        if [ $? -eq 0 ]; then
            echo "✅ Docker backend ready"
            echo ""
            echo "To start the backend:"
            echo "  npm run server:docker"
        else
            echo "❌ Docker build failed"
            exit 1
        fi
        ;;
        
    2)
        echo ""
        echo "💻 Setting up local backend..."
        cd server
        
        # Check dependencies
        missing=""
        
        if ! command -v python3 &> /dev/null; then
            missing="$missing\n  - Python 3"
        fi
        
        if ! command -v colmap &> /dev/null; then
            missing="$missing\n  - COLMAP (https://colmap.github.io/install.html)"
        fi
        
        if ! python3 -c "import trimesh" 2>/dev/null; then
            missing="$missing\n  - Python trimesh (pip3 install trimesh[easy] numpy)"
        fi
        
        if [ -n "$missing" ]; then
            echo "❌ Missing dependencies:"
            echo -e "$missing"
            echo ""
            echo "Please install them and run this script again."
            exit 1
        fi
        
        npm install
        
        if [ $? -eq 0 ]; then
            echo "✅ Local backend ready"
            echo ""
            echo "To start the backend:"
            echo "  npm run server:dev"
        else
            echo "❌ Backend installation failed"
            exit 1
        fi
        ;;
        
    3)
        echo ""
        echo "⏭️  Skipping backend setup"
        echo "   Photogrammetry features will be unavailable"
        ;;
        
    *)
        echo "❌ Invalid choice"
        exit 1
        ;;
esac

echo ""
echo "✨ Setup complete!"
echo ""
echo "Next steps:"
echo "  1. Start the app: npm run dev:https"
if [ "$choice" != "3" ]; then
    echo "  2. Start the backend (if not already running)"
fi
echo ""
echo "📚 Documentation:"
echo "  - README.md - General usage"
echo "  - PHOTOGRAMMETRY_SETUP.md - Photogrammetry guide"
echo "  - server/README.md - Backend configuration"
echo ""
