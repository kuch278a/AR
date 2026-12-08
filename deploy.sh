#!/bin/bash

echo "🚀 AR Depth WebAR - Deployment Script"
echo ""

# Check if Vercel CLI is installed
if ! command -v vercel &> /dev/null; then
    echo "❌ Vercel CLI not found"
    echo "Installing Vercel CLI..."
    npm install -g vercel
    
    if [ $? -ne 0 ]; then
        echo "❌ Failed to install Vercel CLI"
        echo "Please install manually: npm install -g vercel"
        exit 1
    fi
fi

echo "✅ Vercel CLI found"
echo ""

# Check if logged in to Vercel
if ! vercel whoami &> /dev/null; then
    echo "🔐 Not logged in to Vercel"
    echo "Please login:"
    vercel login
    
    if [ $? -ne 0 ]; then
        echo "❌ Login failed"
        exit 1
    fi
fi

echo "✅ Logged in to Vercel"
echo ""

# Build frontend
echo "📦 Building frontend..."
npm run build

if [ $? -ne 0 ]; then
    echo "❌ Build failed"
    echo "Fix the errors above and try again"
    exit 1
fi

echo "✅ Build successful"
echo ""

# Ask deployment type
echo "Choose deployment type:"
echo "1) Preview (test deployment)"
echo "2) Production"
echo ""
read -p "Choose (1 or 2): " deploy_type

case $deploy_type in
    1)
        echo ""
        echo "🌐 Deploying preview..."
        vercel
        ;;
    2)
        echo ""
        echo "🚀 Deploying to production..."
        vercel --prod
        ;;
    *)
        echo "❌ Invalid choice"
        exit 1
        ;;
esac

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Frontend deployed successfully!"
    echo ""
    echo "📋 Next steps:"
    echo "1. Deploy backend (see DEPLOYMENT.md for options)"
    echo "2. Update VITE_PHOTOGRAMMETRY_API in Vercel environment variables"
    echo "3. Test the deployed app"
    echo ""
    echo "Backend deployment options:"
    echo "  - Railway: cd server && railway up"
    echo "  - Render: Connect via render.com dashboard"
    echo "  - DigitalOcean: Use App Platform"
    echo ""
else
    echo "❌ Deployment failed"
    echo "Check the errors above"
    exit 1
fi
