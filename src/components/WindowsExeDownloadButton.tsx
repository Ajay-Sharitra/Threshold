import React, { useState } from 'react';
import { Check, Download, Loader2 } from 'lucide-react';
import type { DesktopZipStatus } from '../App';
import { downloadWindowsExeZip, ZipDownloadProgress } from '../engine/windowsZipDownloader';

interface WindowsExeDownloadButtonProps {
  desktopZip: DesktopZipStatus;
  className?: string;
  compactLabel?: boolean;
}

export const WindowsExeDownloadButton: React.FC<WindowsExeDownloadButtonProps> = ({
  desktopZip,
  className = '',
  compactLabel = false,
}) => {
  const [progress, setProgress] = useState<ZipDownloadProgress>({
    status: 'idle',
    pct: 0,
  });

  const handleDownload = () => {
    if (!desktopZip.ready || progress.status === 'downloading' || progress.status === 'saving') {
      return;
    }
    void downloadWindowsExeZip(setProgress);
  };

  const isWorking = progress.status === 'downloading' || progress.status === 'saving';
  const isDone = progress.status === 'done';

  let label: string;
  if (!desktopZip.ready) {
    label = compactLabel ? 'Building .ZIP...' : 'Packaging Windows .EXE...';
  } else if (progress.status === 'downloading') {
    label = `Downloading .ZIP (${progress.pct}%)...`;
  } else if (progress.status === 'saving') {
    label = 'Saving THRESHOLD.zip...';
  } else if (isDone) {
    label = 'Saved! Click to download again';
  } else if (progress.status === 'error') {
    label = 'Retry Windows .EXE (.ZIP)';
  } else if (compactLabel) {
    label = `Windows .EXE (.ZIP${desktopZip.sizeMb ? ` · ${desktopZip.sizeMb}MB` : ''})`;
  } else {
    label = `Download Windows .EXE (.ZIP${desktopZip.sizeMb ? ` · ${desktopZip.sizeMb} MB` : ''})`;
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={!desktopZip.ready || isWorking}
      title={progress.error ?? 'Download standalone Windows x64 THRESHOLD.exe archive'}
      className={`${className} ${
        !desktopZip.ready ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span className="truncate">{label}</span>
      {isWorking ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      ) : isDone ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
      ) : (
        <Download className="h-3.5 w-3.5 shrink-0" />
      )}
    </button>
  );
};
