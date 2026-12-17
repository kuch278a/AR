export interface JobStatus {
  id: string;
  status: 'processing' | 'completed' | 'failed' | 'queued';
  progress: number;
  stage?: string;
  stageDescription?: string;
  glbUrl?: string;
  error?: string;
  createdAt: number;
  frameCount?: number;
  photoCount?: number;
  preset?: string;
  mode?: 'sparse' | 'full';
  featureType?: 'sift' | 'akaze' | 'both';
  guidedMatching?: boolean;
  texturing?: boolean;
}

export interface SubmitResponse {
  jobId: string;
  statusUrl: string;
  queuePosition?: number;
}

export interface PhotogrammetrySubmitOptions {
  preset?: string;
  mode?: 'sparse' | 'full';
  featureType?: 'sift' | 'akaze' | 'both';
  guidedMatching?: boolean;
  texturing?: boolean;
  engine?: 'colmap' | 'alicevision';
}

export class PhotogrammetryClient {
  private baseUrl: string;
  private pollingInterval: number;
  private activePolls = new Map<string, NodeJS.Timeout>();

  constructor(baseUrl: string, pollingIntervalMs = 2000) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Remove trailing slash
    this.pollingInterval = pollingIntervalMs;
  }

  /**
   * Submit a photo pack for reconstruction
   */
  async submitPhotoPack(
    photoPack: Blob,
    options?: PhotogrammetrySubmitOptions
  ): Promise<SubmitResponse> {
    const formData = new FormData();
    formData.append('photoPack', photoPack, 'capture.zip');
    if (options?.preset) {
      formData.append('preset', options.preset);
    }
    if (options?.mode) {
      formData.append('mode', options.mode);
    }
    if (options?.featureType) {
      formData.append('featureType', options.featureType);
    }
    if (options?.guidedMatching !== undefined) {
      formData.append('guidedMatching', String(options.guidedMatching));
    }
    if (options?.texturing !== undefined) {
      formData.append('texturing', String(options.texturing));
    }
    if (options?.engine) {
      formData.append('engine', options.engine);
    }

    const response = await fetch(`${this.baseUrl}/api/process`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Submission failed: ${response.status} ${error}`);
    }

    return response.json();
  }

  /**
   * Submit individual photo files (no ZIP) for reconstruction.
   * Files are sent as multipart `photos` fields; the backend writes them
   * straight to its temp store and runs the COLMAP pipeline.
   */
  async submitRawPhotos(
    frames: Array<{ blob: Blob; filename: string }>,
    options?: PhotogrammetrySubmitOptions
  ): Promise<SubmitResponse> {
    const formData = new FormData();
    for (const frame of frames) {
      formData.append('photos', frame.blob, frame.filename);
    }
    if (options?.preset) {
      formData.append('preset', options.preset);
    }
    if (options?.mode) {
      formData.append('mode', options.mode);
    }
    if (options?.featureType) {
      formData.append('featureType', options.featureType);
    }
    if (options?.guidedMatching !== undefined) {
      formData.append('guidedMatching', String(options.guidedMatching));
    }
    if (options?.texturing !== undefined) {
      formData.append('texturing', String(options.texturing));
    }
    if (options?.engine) {
      formData.append('engine', options.engine);
    }

    const response = await fetch(`${this.baseUrl}/api/process-raw`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Raw submission failed: ${response.status} ${error}`);
    }

    return response.json();
  }

  /**
   * Get job status (single check)
   */
  async getStatus(jobId: string): Promise<JobStatus> {
    const response = await fetch(`${this.baseUrl}/api/status/${jobId}`);

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error('Job not found');
      }
      const error = await response.text();
      throw new Error(`Status check failed: ${response.status} ${error}`);
    }

    return response.json();
  }

  /**
   * Poll job status until completion or failure
   */
  async pollUntilComplete(
    jobId: string,
    onProgress: (status: JobStatus) => void,
    signal?: AbortSignal
  ): Promise<JobStatus> {
    return new Promise((resolve, reject) => {
      const poll = async () => {
        try {
          if (signal?.aborted) {
            this.stopPolling(jobId);
            reject(new Error('Polling aborted'));
            return;
          }

          const status = await this.getStatus(jobId);
          onProgress(status);

          if (status.status === 'completed' || status.status === 'failed') {
            this.stopPolling(jobId);
            resolve(status);
            return;
          }

          // Continue polling
          const timerId = setTimeout(poll, this.pollingInterval);
          this.activePolls.set(jobId, timerId);
        } catch (error) {
          this.stopPolling(jobId);
          reject(error);
        }
      };

      poll();
    });
  }

  /**
   * Stop polling for a specific job
   */
  stopPolling(jobId: string): void {
    const timerId = this.activePolls.get(jobId);
    if (timerId) {
      clearTimeout(timerId);
      this.activePolls.delete(jobId);
    }
  }

  /**
   * Stop all active polling
   */
  stopAllPolling(): void {
    for (const timerId of this.activePolls.values()) {
      clearTimeout(timerId);
    }
    this.activePolls.clear();
  }

  /**
   * Check if server is healthy
   */
  async checkHealth(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/health`);
      return response.ok;
    } catch {
      return false;
    }
  }
}
