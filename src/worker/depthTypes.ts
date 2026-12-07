export type InferenceBackend = 'webgpu' | 'wasm';

export type WorkerInboundMessage =
  | { type: 'LOAD' }
  | {
      type: 'RUN';
      requestId: number;
      buffer: ArrayBuffer;
      width: number;
      height: number;
    };

export type WorkerOutboundMessage =
  | { type: 'PROGRESS'; progress: number; statusText: string }
  | { type: 'READY'; backend: InferenceBackend }
  | {
      type: 'COMPLETE';
      requestId: number;
      depthBuffer: ArrayBuffer;
      depthWidth: number;
      depthHeight: number;
      isFloat32: boolean;
      durationMs: number;
      backend: InferenceBackend;
    }
  | { type: 'ERROR'; requestId?: number; message: string };

export interface DepthInferenceRequest {
  rgbaBuffer: ArrayBuffer;
  width: number;
  height: number;
}

export interface DepthInferenceResult {
  requestId: number;
  depth: Float32Array | Uint8Array;
  depthWidth: number;
  depthHeight: number;
  durationMs: number;
  backend: InferenceBackend;
}
