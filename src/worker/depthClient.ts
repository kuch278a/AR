import type {
  DepthInferenceRequest,
  DepthInferenceResult,
  InferenceBackend,
  WorkerOutboundMessage,
} from './depthTypes';

export interface DepthWorkerPort {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerOutboundMessage>) => void): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

export interface DepthClientCallbacks {
  onProgress?: (progress: number, statusText: string) => void;
  onReady?: (backend: InferenceBackend) => void;
  onResult?: (result: DepthInferenceResult, rgbaSnapshot: Uint8ClampedArray, width: number, height: number) => void;
  onError?: (message: string) => void;
}

interface QueuedFrame {
  requestId: number;
  rgbaBuffer: ArrayBuffer;
  rgbaCopy: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Manages the off-thread depth estimation worker with latest-frame coalescing:
 * at most one frame is in flight and one pending frame waits, preventing backlog
 * during live video capture.
 */
export class DepthClient {
  private readonly worker: DepthWorkerPort;
  private readonly callbacks: DepthClientCallbacks;
  private nextRequestId = 1;
  private inFlight: QueuedFrame | null = null;
  private pending: QueuedFrame | null = null;
  private disposed = false;

  constructor(
    callbacks: DepthClientCallbacks,
    workerFactory?: () => DepthWorkerPort
  ) {
    this.callbacks = callbacks;
    this.worker = workerFactory
      ? workerFactory()
      : new Worker(new URL('./depthWorker.ts', import.meta.url), { type: 'module' });

    this.worker.addEventListener('message', this.handleMessage);
    this.worker.addEventListener('error', this.handleWorkerError);
  }

  preload(): void {
    if (this.disposed) return;
    this.worker.postMessage({ type: 'LOAD' });
  }

  /**
   * Submits an RGBA frame for depth inference. If inference is currently busy,
   * replaces any previously queued pending frame so only the newest frame runs next.
   */
  submitFrame(request: DepthInferenceRequest): number {
    if (this.disposed) {
      throw new Error('DepthClient has been disposed.');
    }

    const requestId = this.nextRequestId++;
    const rgbaView = new Uint8ClampedArray(request.rgbaBuffer);
    // Keep a main-thread copy so mesh construction still has RGB pixels after transferring buffer.
    const rgbaCopy = new Uint8ClampedArray(rgbaView);
    const frame: QueuedFrame = {
      requestId,
      rgbaBuffer: request.rgbaBuffer,
      rgbaCopy,
      width: request.width,
      height: request.height,
    };

    if (!this.inFlight) {
      this.dispatchFrame(frame);
    } else {
      this.pending = frame;
    }

    return requestId;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.inFlight = null;
    this.pending = null;
    this.worker.terminate();
  }

  private dispatchFrame(frame: QueuedFrame): void {
    this.inFlight = frame;
    this.worker.postMessage(
      {
        type: 'RUN',
        requestId: frame.requestId,
        buffer: frame.rgbaBuffer,
        width: frame.width,
        height: frame.height,
      },
      [frame.rgbaBuffer]
    );
  }

  private flushNext(): void {
    if (this.disposed || this.inFlight || !this.pending) return;
    const next = this.pending;
    this.pending = null;
    this.dispatchFrame(next);
  }

  private readonly handleMessage = (event: MessageEvent<WorkerOutboundMessage>): void => {
    if (this.disposed) return;
    const msg = event.data;

    switch (msg.type) {
      case 'PROGRESS':
        this.callbacks.onProgress?.(msg.progress, msg.statusText);
        break;
      case 'READY':
        this.callbacks.onReady?.(msg.backend);
        break;
      case 'COMPLETE': {
        const active = this.inFlight;
        this.inFlight = null;
        if (active && active.requestId === msg.requestId) {
          const depth = msg.isFloat32
            ? new Float32Array(msg.depthBuffer)
            : new Uint8Array(msg.depthBuffer);
          this.callbacks.onResult?.(
            {
              requestId: msg.requestId,
              depth,
              depthWidth: msg.depthWidth,
              depthHeight: msg.depthHeight,
              durationMs: msg.durationMs,
              backend: msg.backend,
            },
            active.rgbaCopy,
            active.width,
            active.height
          );
        }
        this.flushNext();
        break;
      }
      case 'ERROR': {
        if (msg.requestId !== undefined && this.inFlight?.requestId === msg.requestId) {
          this.inFlight = null;
        } else if (msg.requestId === undefined) {
          this.inFlight = null;
        }
        this.callbacks.onError?.(msg.message);
        this.flushNext();
        break;
      }
    }
  };

  private readonly handleWorkerError = (event: ErrorEvent): void => {
    if (this.disposed) return;
    this.inFlight = null;
    this.callbacks.onError?.(event.message || 'Depth worker crashed unexpectedly.');
    this.flushNext();
  };
}
