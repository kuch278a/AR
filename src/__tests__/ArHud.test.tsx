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
  it('shows photo count, camera status, and Upload Photos / Share buttons in header', async () => {
    const user = userEvent.setup();
    const onUploadPhotosClick = vi.fn();
    const onOpenShare = vi.fn();

    render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudHeader
          isCameraActive={true}
          isXrActive={false}
          hasAsset={true}
          errorMessage={null}
          onDismissError={vi.fn()}
          onOpenControls={vi.fn()}
          onOpenShare={onOpenShare}
          onUploadPhotosClick={onUploadPhotosClick}
          isSharedViewer={false}
          isAutoCapturing={false}
          photoFrameCount={12}
        />
      </Theme>
    );

    expect(screen.getByText(/Camera Ready · 12 photos/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload Photos' }));
    expect(onUploadPhotosClick).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(onOpenShare).toHaveBeenCalledTimes(1);
  });

  it('wires Capture 15 Photos, Build 3D (.glb), and Enter WebXR AR in footer', async () => {
    const user = userEvent.setup();
    const onAutoCapture = vi.fn();
    const onSubmitToWebhook = vi.fn();
    const onToggleXr = vi.fn();

    render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudFooter
          isXrActive={false}
          hasAsset={true}
          capabilities={{ ...baseCaps, supportsImmersiveAr: true }}
          onToggleXr={onToggleXr}
          onUploadPhotosClick={vi.fn()}
          isSharedViewer={false}
          isAutoCapturing={false}
          onAutoCapture={onAutoCapture}
          photoFrameCount={5}
          webhookUrl="http://localhost:3001"
          isWebhookSubmitting={false}
          onSubmitToWebhook={onSubmitToWebhook}
        />
      </Theme>
    );

    await user.click(screen.getByRole('button', { name: 'Capture 15 Photos' }));
    expect(onAutoCapture).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Build 3D (.glb)' }));
    expect(onSubmitToWebhook).toHaveBeenCalledTimes(1);

    const xrButton = screen.getByRole('button', { name: 'Enter WebXR AR' });
    expect(xrButton).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(xrButton);
    expect(onToggleXr).toHaveBeenCalledTimes(1);
  });

  it('shows virtual plane fallback status when WebXR immersive-ar is unavailable', () => {
    render(
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
        <ArHudFooter
          isXrActive={false}
          hasAsset={false}
          capabilities={baseCaps}
          onToggleXr={vi.fn()}
          onUploadPhotosClick={vi.fn()}
          isSharedViewer={false}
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
