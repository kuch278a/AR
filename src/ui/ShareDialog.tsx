import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack, VStack } from '@astryxdesign/core';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { ExportResult } from '../assets/assetExporter';

export interface ShareDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  exportData: ExportResult | null;
  supportsQuickLook: boolean;
}

interface ServerInfo {
  lanIp: string | null;
  protocol: string;
  port: number;
  baseUrl: string | null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function ShareDialog({
  isOpen,
  onOpenChange,
  exportData,
  supportsQuickLook,
}: ShareDialogProps) {
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'lan' | 'static'>('lan');

  // Check if LAN share API is available
  useEffect(() => {
    if (!isOpen) return;

    fetch('/api/server-info')
      .then((res) => {
        if (res.ok) return res.json();
        throw new Error('Not available');
      })
      .then((info) => {
        setServerInfo(info);
        setMode('lan');
      })
      .catch(() => {
        setServerInfo(null);
        setMode('static');
      });
  }, [isOpen]);

  // Upload to LAN share when in LAN mode
  useEffect(() => {
    if (!isOpen || !exportData || mode !== 'lan' || !serverInfo?.baseUrl) {
      setShareId(null);
      return;
    }

    setIsUploading(true);
    setError(null);

    const glbBase64 = arrayBufferToBase64(exportData.glb);
    const usdzBase64 = arrayBufferToBase64(exportData.usdz);

    fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ glb: glbBase64, usdz: usdzBase64 }),
    })
      .then((res) => {
        if (!res.ok) throw new Error('Upload failed');
        return res.json();
      })
      .then((data) => {
        setShareId(data.id);
        setIsUploading(false);
      })
      .catch((err) => {
        setError(err.message);
        setIsUploading(false);
      });
  }, [isOpen, exportData, mode, serverInfo]);

  // Generate QR code
  useEffect(() => {
    if (!isOpen || !exportData) {
      setQrDataUrl(null);
      return;
    }

    let qrUrl: string;

    if (mode === 'lan' && serverInfo?.baseUrl && shareId) {
      qrUrl = `${serverInfo.baseUrl}/?asset=${shareId}`;
    } else {
      // Static mode: QR to current page URL
      qrUrl = window.location.href;
    }

    QRCode.toDataURL(qrUrl, { width: 256, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [isOpen, exportData, mode, serverInfo, shareId]);

  const handleDownloadGlb = useCallback(() => {
    if (!exportData) return;
    const blob = new Blob([exportData.glb], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `depth-capture-${Date.now()}.glb`;
    a.click();
    URL.revokeObjectURL(url);
  }, [exportData]);

  const handleDownloadUsdz = useCallback(() => {
    if (!exportData) return;
    const blob = new Blob([exportData.usdz], { type: 'model/vnd.usdz+zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `depth-capture-${Date.now()}.usdz`;
    a.click();
    URL.revokeObjectURL(url);
  }, [exportData]);

  const handleQuickLook = useCallback(() => {
    if (!exportData) return;
    const blob = new Blob([exportData.usdz], { type: 'model/vnd.usdz+zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.rel = 'ar';
    a.href = url;
    const img = document.createElement('img');
    a.appendChild(img);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [exportData]);

  const shareUrl =
    mode === 'lan' && serverInfo?.baseUrl && shareId
      ? `${serverInfo.baseUrl}/?asset=${shareId}`
      : window.location.href;

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
    >
      <VStack gap={4}>
        <DialogHeader
          title="Share & Export AR Asset"
        />
        <Text type="supporting" color="secondary" size="sm">
          Download models or share via QR code for cross-platform AR viewing
        </Text>

        <VStack gap={3}>
          <HStack gap={2} align="center">
            <Badge
              variant={mode === 'lan' ? 'success' : 'info'}
              label={mode === 'lan' ? 'LAN Server Mode' : 'Static Hosting Mode'}
            />
            {mode === 'lan' && serverInfo?.lanIp && (
              <Text type="supporting" color="secondary" size="sm">
                {serverInfo.lanIp}:{serverInfo.port}
              </Text>
            )}
          </HStack>

          {mode === 'lan' && isUploading && (
            <Text type="supporting" color="secondary" size="sm">
              Uploading to local server...
            </Text>
          )}

          {error && (
            <Text type="supporting" color="secondary" size="sm">
              Error: {error}
            </Text>
          )}
        </VStack>

        <Divider />

        <VStack gap={3}>
          <Text type="label" weight="semibold" size="sm">
            QR Code
          </Text>
          <Card variant="default" padding={3} elevation="low">
            <VStack gap={3} align="center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code"
                  style={{ width: 256, height: 256 }}
                />
              ) : (
                <Text type="supporting" color="secondary" size="sm">
                  Generating QR code...
                </Text>
              )}
              <VStack gap={2}>
                <Text type="label" size="sm">
                  Share URL
                </Text>
                <TextInput
                  label=""
                  value={shareUrl}
                  isReadOnly
                  width="100%"
                />
              </VStack>
              {mode === 'static' && (
                <Text type="supporting" color="secondary" size="sm">
                  Static mode: Use ?model=&lt;url&gt;&usdz=&lt;url&gt; parameters for
                  permanent QR codes
                </Text>
              )}
            </VStack>
          </Card>
        </VStack>

        <Divider />

        <VStack gap={3}>
          <Text type="label" weight="semibold" size="sm">
            Downloads
          </Text>
          <HStack gap={2} wrap="wrap">
            <Button
              label="Download .glb"
              variant="secondary"
              size="md"
              onClick={handleDownloadGlb}
            />
            <Button
              label="Download .usdz"
              variant="secondary"
              size="md"
              onClick={handleDownloadUsdz}
            />
            {supportsQuickLook && (
              <Button
                label="iOS AR Quick Look"
                variant="primary"
                size="md"
                onClick={handleQuickLook}
              />
            )}
          </HStack>
        </VStack>
      </VStack>
    </Dialog>
  );
}
