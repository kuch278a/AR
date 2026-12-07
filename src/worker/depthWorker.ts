import {
  env,
  pipeline,
  RawImage,
  type DepthEstimationPipeline,
} from '@huggingface/transformers';
import type {
  InferenceBackend,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from './depthTypes';

env.allowLocalModels = false;

const MODEL_ID = 'onnx-community/depth-anything-v2-small';

let estimatorInstance: DepthEstimationPipeline | null = null;
let activeBackend: InferenceBackend = 'wasm';
let loadPromise: Promise<DepthEstimationPipeline> | null = null;

interface WorkerScope {
  postMessage(message: WorkerOutboundMessage, transfer?: Transferable[]): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<WorkerInboundMessage>) => void
  ): void;
}

const workerScope = self as unknown as WorkerScope;

function post(message: WorkerOutboundMessage, transfer: Transferable[] = []): void {
  workerScope.postMessage(message, transfer);
}

function formatProgressStatus(raw: unknown): { progress: number; statusText: string } {
  if (!raw || typeof raw !== 'object') {
    return { progress: 0, statusText: 'Loading model…' };
  }
  const info = raw as { status?: string; file?: string; progress?: number };
  const progress =
    typeof info.progress === 'number' && Number.isFinite(info.progress)
      ? Math.min(100, Math.max(0, Math.round(info.progress)))
      : 0;
  const fileLabel = info.file ? ` (${info.file.split('/').pop()})` : '';
  const statusText =
    info.status === 'ready'
      ? 'Depth model ready'
      : `Downloading depth model${fileLabel}`;
  return { progress, statusText };
}

async function createPipelineWithFallback(): Promise<DepthEstimationPipeline> {
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;

  const progressCallback = (raw: unknown) => {
    const { progress, statusText } = formatProgressStatus(raw);
    post({ type: 'PROGRESS', progress, statusText });
  };

  if (hasWebGpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        activeBackend = 'webgpu';
        return await pipeline('depth-estimation', MODEL_ID, {
          device: 'webgpu',
          dtype: 'q4f16',
          progress_callback: progressCallback,
        });
      }
    } catch {
      // Fall through to WASM backend when WebGPU pipeline initialization fails.
    }
  }

  activeBackend = 'wasm';
  return await pipeline('depth-estimation', MODEL_ID, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: progressCallback,
  });
}

async function getEstimator(): Promise<DepthEstimationPipeline> {
  if (estimatorInstance) return estimatorInstance;
  if (!loadPromise) {
    loadPromise = createPipelineWithFallback()
      .then((instance) => {
        estimatorInstance = instance;
        return instance;
      })
      .catch((error) => {
        loadPromise = null;
        throw error;
      });
  }
  return loadPromise;
}

workerScope.addEventListener('message', async (event: MessageEvent<WorkerInboundMessage>) => {
  const message = event.data;

  if (message.type === 'LOAD') {
    try {
      await getEstimator();
      post({ type: 'READY', backend: activeBackend });
    } catch (error) {
      post({
        type: 'ERROR',
        message: error instanceof Error ? error.message : 'Failed to load depth model.',
      });
    }
    return;
  }

  if (message.type === 'RUN') {
    const start = performance.now();
    try {
      const estimator = await getEstimator();
      const inputImage = new RawImage(
        new Uint8ClampedArray(message.buffer),
        message.width,
        message.height,
        4
      );
      const output = await estimator(inputImage);

      const predicted = output.predicted_depth;
      const dims = Array.isArray(predicted?.dims) ? predicted.dims : [];

      let depthWidth = output.depth.width;
      let depthHeight = output.depth.height;
      let depthBuffer: ArrayBuffer;
      let isFloat32 = false;

      if (predicted?.data instanceof Float32Array && dims.length >= 2) {
        depthHeight = dims[dims.length - 2];
        depthWidth = dims[dims.length - 1];
        // Clone into a fresh ArrayBuffer before transferring to avoid detaching shared runtime memory.
        depthBuffer = new ArrayBuffer(predicted.data.byteLength);
        new Float32Array(depthBuffer).set(predicted.data);
        isFloat32 = true;
      } else {
        depthBuffer = new ArrayBuffer(output.depth.data.byteLength);
        new Uint8Array(depthBuffer).set(output.depth.data);
      }

      const durationMs = Math.round(performance.now() - start);
      post(
        {
          type: 'COMPLETE',
          requestId: message.requestId,
          depthBuffer,
          depthWidth,
          depthHeight,
          isFloat32,
          durationMs,
          backend: activeBackend,
        },
        [depthBuffer]
      );
    } catch (error) {
      post({
        type: 'ERROR',
        requestId: message.requestId,
        message: error instanceof Error ? error.message : 'Depth inference failed.',
      });
    }
  }
});
