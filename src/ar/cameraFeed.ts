export type CameraFacingMode = 'environment' | 'user';

export class CameraFeedController {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;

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
}
