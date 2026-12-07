export interface RuntimeCapabilities {
  hasCamera: boolean;
  hasWebGpu: boolean;
  hasWebXr: boolean;
  supportsImmersiveAr: boolean;
  isSecureContext: boolean;
  isIos: boolean;
  supportsQuickLook: boolean;
}

export async function detectCapabilities(): Promise<RuntimeCapabilities> {
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;

  const hasCamera =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  const hasWebGpu =
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    Boolean((navigator as Navigator & { gpu?: unknown }).gpu);

  const xr =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { xr?: XRSystem }).xr
      : undefined;

  const hasWebXr = Boolean(xr && typeof xr.isSessionSupported === 'function');

  let supportsImmersiveAr = false;
  if (hasWebXr && xr) {
    try {
      supportsImmersiveAr = await xr.isSessionSupported('immersive-ar');
    } catch {
      supportsImmersiveAr = false;
    }
  }

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIos = /iPhone|iPad|iPod/.test(userAgent);
  const supportsQuickLook = isIos && /Safari/.test(userAgent);

  return {
    hasCamera,
    hasWebGpu,
    hasWebXr,
    supportsImmersiveAr,
    isSecureContext,
    isIos,
    supportsQuickLook,
  };
}
