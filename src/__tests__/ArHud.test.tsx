import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@astryxdesign/core/theme';
import { describe, expect, it, vi } from 'vitest';
import { defaultThemeSlug, themes } from '../../astryx-themes';
import { ArHudFooter, ArHudHeader } from '../ui/ArHud';

const baseCaps = {
  hasCamera: true,
  hasWebGpu: true,
  hasWebXr: true,
  supportsImmersiveAr: false,
  isSecureContext: true,
  isIos: false,
  supportsQuickLook: false,
};

describe('ArHud', () => {
  it('shows model download progress before ready and WebGPU status once ready', () => {
    const { rerender } = render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudHeader
          sourceMode="sample"
          onSelectSourceMode={vi.fn()}
          backend={null}
          modelReady={false}
          modelProgress={42}
          modelStatusText="Downloading depth model"
          inferenceMs={null}
          isXrActive={false}
          capabilities={baseCaps}
          errorMessage={null}
          onDismissError={vi.fn()}
          onOpenControls={vi.fn()}
        />
      </Theme>
    );

    expect(screen.getByRole('progressbar')).toBeInTheDocument();

    rerender(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudHeader
          sourceMode="sample"
          onSelectSourceMode={vi.fn()}
          backend="webgpu"
          modelReady={true}
          modelProgress={100}
          modelStatusText="Depth model ready"
          inferenceMs={37}
          isXrActive={false}
          capabilities={baseCaps}
          errorMessage={null}
          onDismissError={vi.fn()}
          onOpenControls={vi.fn()}
        />
      </Theme>
    );

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(/WebGPU Ready · 37 ms/)).toBeInTheDocument();
  });

  it('enables Enter WebXR AR when immersive-ar is supported and wires snapshot capture', async () => {
    const user = userEvent.setup();
    const onCaptureSnapshot = vi.fn();
    const onToggleXr = vi.fn();

    render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudFooter
          sourceMode="camera"
          isLiveStreaming={true}
          isXrActive={false}
          hasAsset={true}
          modelReady={true}
          capabilities={{ ...baseCaps, supportsImmersiveAr: true }}
          onCaptureSnapshot={onCaptureSnapshot}
          onToggleXr={onToggleXr}
          isAutoCapturing={false}
          onAutoCapture={vi.fn()}
          photoFrameCount={0}
          webhookUrl=""
          isWebhookSubmitting={false}
          onSubmitToWebhook={vi.fn()}
        />
      </Theme>
    );

    await user.click(screen.getByRole('button', { name: 'Freeze 3D Snapshot' }));
    expect(onCaptureSnapshot).toHaveBeenCalledTimes(1);

    const xrButton = screen.getByRole('button', { name: 'Enter WebXR AR' });
    expect(xrButton).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(xrButton);
    expect(onToggleXr).toHaveBeenCalledTimes(1);
  });

  it('shows virtual plane fallback status when WebXR immersive-ar is unavailable', () => {
    render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudFooter
          sourceMode="sample"
          isLiveStreaming={false}
          isXrActive={false}
          hasAsset={true}
          modelReady={true}
          capabilities={baseCaps}
          onCaptureSnapshot={vi.fn()}
          onToggleXr={vi.fn()}
          isAutoCapturing={false}
          onAutoCapture={vi.fn()}
          photoFrameCount={0}
          webhookUrl=""
          isWebhookSubmitting={false}
          onSubmitToWebhook={vi.fn()}
        />
      </Theme>
    );

    expect(screen.getByText(/Virtual plane active/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Virtual AR Plane' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });
});
