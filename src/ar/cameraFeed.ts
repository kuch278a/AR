export type CameraFacingMode = 'environment' | 'user';

export interface CapturedFrame {
  rgbaBuffer: ArrayBuffer;
  width: number;
  height: number;
  previewDataUrl?: string;
}

const DEFAULT_MAX_CAPTURE_DIM = 384;

function computeScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDim: number
): { width: number; height: number } {
  const safeW = Math.max(2, srcWidth);
  const safeH = Math.max(2, srcHeight);
  const scale = Math.min(1, maxDim / Math.max(safeW, safeH));
  return {
    width: Math.max(2, Math.round(safeW * scale)),
    height: Math.max(2, Math.round(safeH * scale)),
  };
}

export class CameraFeedController {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private scratchCanvas: HTMLCanvasElement | null = null;

  getVideoElement(): HTMLVideoElement | null {
    return this.video;
  }

  isActive(): boolean {
    return Boolean(this.stream && this.video && this.video.readyState >= 2);
  }

  async start(facingMode: CameraFacingMode = 'environment'): Promise<HTMLVideoElement> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error('Camera access (getUserMedia) is unavailable in this browser.');
    }

    this.stop();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch {
      // Fall back to any available webcam if preferred facingMode constraint fails.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: true,
      });
    }

    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = stream;

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Unable to start live camera video playback.'));
      };
      const cleanup = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
    });

    await video.play();
    this.stream = stream;
    this.video = video;
    return video;
  }

  stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
  }

  captureCurrentFrame(maxDim = DEFAULT_MAX_CAPTURE_DIM): CapturedFrame | null {
    if (!this.video || this.video.readyState < 2 || this.video.videoWidth < 2) {
      return null;
    }
    const { width, height } = computeScaledDimensions(
      this.video.videoWidth,
      this.video.videoHeight,
      maxDim
    );
    const canvas = this.ensureScratchCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(this.video, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      rgbaBuffer: imageData.data.buffer,
      width,
      height,
    };
  }

  private ensureScratchCanvas(width: number, height: number): HTMLCanvasElement {
    if (!this.scratchCanvas) {
      this.scratchCanvas = document.createElement('canvas');
    }
    if (this.scratchCanvas.width !== width) {
      this.scratchCanvas.width = width;
    }
    if (this.scratchCanvas.height !== height) {
      this.scratchCanvas.height = height;
    }
    return this.scratchCanvas;
  }
}

export async function decodeImageFile(
  file: File,
  maxDim = DEFAULT_MAX_CAPTURE_DIM
): Promise<CapturedFrame> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`Could not decode image: ${file.name}`));
      element.src = objectUrl;
    });

    const { width, height } = computeScaledDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDim
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('2D canvas context unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);

    return {
      rgbaBuffer: imageData.data.buffer,
      width,
      height,
      previewDataUrl: canvas.toDataURL('image/png'),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Generates a synthetic studio tabletop test scene so users without a webcam
 * (and automated checks) can exercise the Depth-to-3D pipeline immediately.
 */
export function createSampleTestFrame(
  width = 384,
  height = 288
): CapturedFrame {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const fallback = new Uint8ClampedArray(width * height * 4);
    return { rgbaBuffer: fallback.buffer, width, height };
  }

  // Soft studio backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.62, '#1e293b');
  bg.addColorStop(1, '#334155');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Tabletop plane
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.64);
  ctx.lineTo(width, height * 0.64);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  // Contact shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.beginPath();
  ctx.ellipse(width * 0.5, height * 0.72, width * 0.22, height * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();

  // Foreground geometric pedestal & shaded sphere
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(width * 0.37, height * 0.56, width * 0.26, height * 0.16);

  const sphereGrad = ctx.createRadialGradient(
    width * 0.46,
    height * 0.38,
    width * 0.03,
    width * 0.5,
    height * 0.44,
    width * 0.16
  );
  sphereGrad.addColorStop(0, '#f8fafc');
  sphereGrad.addColorStop(0.45, '#38bdf8');
  sphereGrad.addColorStop(1, '#0369a1');
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.44, width * 0.15, 0, Math.PI * 2);
  ctx.fill();

  const imageData = ctx.getImageData(0, 0, width, height);
  return {
    rgbaBuffer: imageData.data.buffer,
    width,
    height,
    previewDataUrl: canvas.toDataURL('image/png'),
  };
}
