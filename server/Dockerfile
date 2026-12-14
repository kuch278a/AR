FROM node:20-slim

# Install system dependencies
RUN apt-get update && apt-get install -y \
    python3 \
    python3-pip \
    colmap \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
RUN pip3 install --no-cache-dir trimesh[easy] numpy

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (including TypeScript compiler for build)
RUN npm ci

# Copy application code and compile TypeScript
COPY . .
RUN npm run build && npm prune --omit=dev

# Create required directories
RUN mkdir -p uploads outputs temp jobs

# Expose port
EXPOSE 3001

# Start the compiled server
CMD ["node", "dist/photogrammetryServer.js"]
