import React, { useState } from 'react';
import { Camera, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { useSmartDebugStore } from '../store/useSmartDebugStore';
import type { LanguageId } from '../data/languages';

interface SnapModalProps {
  onApplyCode: (code: string, detectedLang?: LanguageId) => void;
  onClose: () => void;
}

function detectLanguageFromText(code: string): LanguageId | undefined {
  if (/#include\s*<iostream>|using\s+namespace\s+std|\bcout\s*<</.test(code)) return 'cpp';
  if (/#include\s*<stdio\.h>|\bprintf\s*\(|\bscanf\s*\(/.test(code)) return 'c';
  if (/public\s+class\s+\w+|System\.out\.println/.test(code)) return 'java';
  if (/\bdef\s+\w+\s*\(|\bprint\s*\(/.test(code)) return 'python';
  if (/\bSELECT\b.+\bFROM\b|\bCREATE\s+TABLE\b/i.test(code)) return 'sql';
  if (/\binterface\s+\w+|:\s*(?:string|number|boolean)\b/.test(code)) return 'ts';
  if (/\bconsole\.log\s*\(|const\s+\w+\s*=/.test(code)) return 'js';
  if (/^#!\/bin\/bash|\becho\s+/m.test(code)) return 'bash';
  return undefined;
}

export function SnapModal({ onApplyCode, onClose }: SnapModalProps) {
  const { ocrInstalled, markOcrInstalled } = useSmartDebugStore();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extracted, setExtracted] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleImageFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setBusy(true);
    setStatus(
      ocrInstalled
        ? 'Scanning code from image...'
        : 'Loading in-browser OCR engine (~4 MB, one-time)...'
    );

    try {
      const tesseractUrl =
        'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js';
      const mod = await import(/* @vite-ignore */ tesseractUrl);
      markOcrInstalled();
      const worker = await mod.createWorker('eng');
      const ret = await worker.recognize(url);
      await worker.terminate();
      const text = (ret?.data?.text || '').trim();
      setExtracted(text);
      setStatus(text ? 'Code extracted! Review and tap Insert into Editor.' : 'No text detected — you can type or paste below.');
    } catch {
      setStatus(
        'Offline or CDN unavailable — you can still type or paste code from your photo below.'
      );
    } finally {
      setBusy(false);
    }
  };

  const detectedLang = extracted ? detectLanguageFromText(extracted) : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 animate-bc-fade"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[24px] sm:rounded-[14px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#818CF8]" />
            <h2 className="text-sm font-semibold m-0">Snap · Photo to Runnable Code</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <label
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-medium cursor-pointer active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border-strong)' }}
            >
              <Camera className="w-4 h-4 text-[#818CF8]" />
              <span>Take Photo</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageFile(f);
                }}
              />
            </label>

            <label
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-medium cursor-pointer active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border-strong)' }}
            >
              <Upload className="w-4 h-4 text-[#34D399]" />
              <span>Upload Screenshot</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageFile(f);
                }}
              />
            </label>
          </div>

          {previewUrl && (
            <img
              src={previewUrl}
              alt="Captured code preview"
              className="w-full max-h-36 object-contain rounded-lg border bg-black/40"
              style={{ borderColor: 'var(--bc-border)' }}
            />
          )}

          {status && (
            <div className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg bg-[#4F46E5]/10 text-[#A5B4FC]">
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
              <span>{status}</span>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--bc-text-secondary)' }}>Extracted Code</span>
              {detectedLang && (
                <span className="px-2 py-0.5 rounded bg-[#34D399]/15 text-[#34D399] font-mono-code uppercase text-[10px]">
                  Detected: {detectedLang}
                </span>
              )}
            </div>
            <textarea
              value={extracted}
              onChange={(e) => setExtracted(e.target.value)}
              placeholder="Take a photo of a whiteboard/screen or paste code here..."
              className="w-full h-40 p-3 rounded-lg border font-mono-code text-xs outline-none resize-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            />
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs border"
            style={{ borderColor: 'var(--bc-border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!extracted.trim() || busy}
            onClick={() => {
              onApplyCode(extracted, detectedLang);
              onClose();
            }}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Insert into Editor
          </button>
        </div>
      </div>
    </div>
  );
}
