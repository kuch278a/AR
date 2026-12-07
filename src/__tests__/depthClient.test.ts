import { describe, expect, it, vi } from 'vitest';
import { DepthClient, type DepthWorkerPort } from '../worker/depthClient';
import type { WorkerOutboundMessage } from '../worker/depthTypes';

class MockWorkerPort implements DepthWorkerPort {
  public posted: Array<{ message: unknown; transfer?: Transferable[] }> = [];
  public terminated = false;
  private messageListeners: Array<(e: MessageEvent<WorkerOutboundMessage>) => void> = [];
  private errorListeners: Array<(e: ErrorEvent) => void> = [];

  postMessage(message: unknown, transfer?: Transferable[]): void {
    this.posted.push({ message, transfer });
  }

  addEventListener(type: 'message' | 'error', listener: never): void {
    if (type === 'message') {
      this.messageListeners.push(listener);
    } else {
      this.errorListeners.push(listener);
    }
  }

  emitMessage(data: WorkerOutboundMessage): void {
    const event = { data } as MessageEvent<WorkerOutboundMessage>;
    for (const listener of this.messageListeners) {
      listener(event);
    }
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('DepthClient', () => {
  it('coalesces pending frames so only the newest frame runs after in-flight completion', () => {
    const mockWorker = new MockWorkerPort();
    const onReady = vi.fn();
    const onResult = vi.fn();

    const client = new DepthClient({ onReady, onResult }, () => mockWorker);
    client.preload();
    expect(mockWorker.posted[0].message).toEqual({ type: 'LOAD' });

    mockWorker.emitMessage({ type: 'READY', backend: 'webgpu' });
    expect(onReady).toHaveBeenCalledWith('webgpu');

    const makeFrame = () => ({
      rgbaBuffer: new Uint8ClampedArray(4 * 2 * 2).buffer,
      width: 2,
      height: 2,
    });

    const id1 = client.submitFrame(makeFrame());
    const id2 = client.submitFrame(makeFrame());
    const id3 = client.submitFrame(makeFrame());
    expect(id2).toBeGreaterThan(id1);
    expect(id3).toBeGreaterThan(id2);

    // Only frame 1 should have been dispatched while busy
    const runCallsBeforeComplete = mockWorker.posted.filter(
      (entry) => (entry.message as { type: string }).type === 'RUN'
    );
    expect(runCallsBeforeComplete).toHaveLength(1);
    expect((runCallsBeforeComplete[0].message as { requestId: number }).requestId).toBe(id1);

    // Complete frame 1 -> frame 3 should be dispatched next (frame 2 dropped)
    mockWorker.emitMessage({
      type: 'COMPLETE',
      requestId: id1,
      depthBuffer: new Float32Array(4).buffer,
      depthWidth: 2,
      depthHeight: 2,
      isFloat32: true,
      durationMs: 18,
      backend: 'webgpu',
    });

    expect(onResult).toHaveBeenCalledTimes(1);
    const runCallsAfterComplete = mockWorker.posted.filter(
      (entry) => (entry.message as { type: string }).type === 'RUN'
    );
    expect(runCallsAfterComplete).toHaveLength(2);
    expect((runCallsAfterComplete[1].message as { requestId: number }).requestId).toBe(id3);

    client.dispose();
    expect(mockWorker.terminated).toBe(true);
  });

  it('clears busy state on worker ERROR and processes pending frame', () => {
    const mockWorker = new MockWorkerPort();
    const onError = vi.fn();
    const client = new DepthClient({ onError }, () => mockWorker);

    const id1 = client.submitFrame({
      rgbaBuffer: new Uint8ClampedArray(16).buffer,
      width: 2,
      height: 2,
    });
    const id2 = client.submitFrame({
      rgbaBuffer: new Uint8ClampedArray(16).buffer,
      width: 2,
      height: 2,
    });

    mockWorker.emitMessage({
      type: 'ERROR',
      requestId: id1,
      message: 'Inference failed',
    });

    expect(onError).toHaveBeenCalledWith('Inference failed');
    const runCalls = mockWorker.posted.filter(
      (entry) => (entry.message as { type: string }).type === 'RUN'
    );
    expect(runCalls).toHaveLength(2);
    expect((runCalls[1].message as { requestId: number }).requestId).toBe(id2);
  });
});
