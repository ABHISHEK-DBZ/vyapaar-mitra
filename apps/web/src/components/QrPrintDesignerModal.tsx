'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, X } from 'lucide-react';

export interface PrintableTableQr {
  id: string;
  label: string;
  code: string;
  qrUrl: string;
  floorSection?: string | null;
}

interface QrPrintDesignerModalProps {
  open: boolean;
  onClose: () => void;
  restaurantName: string;
  outletName: string;
  items: PrintableTableQr[];
}

export function QrPrintDesignerModal({ open, onClose, restaurantName, outletName, items }: QrPrintDesignerModalProps) {
  const [svgs, setSvgs] = useState<Record<string, string>>({});
  const [pngs, setPngs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || items.length === 0) return;
    let active = true;
    (async () => {
      const nextSvgs: Record<string, string> = {};
      const nextPngs: Record<string, string> = {};
      for (const item of items) {
        if (!item.qrUrl) continue;
        nextSvgs[item.id] = await QRCode.toString(item.qrUrl, { type: 'svg', margin: 1, width: 200 });
        nextPngs[item.id] = await QRCode.toDataURL(item.qrUrl, { margin: 2, width: 512 });
      }
      if (active) {
        setSvgs(nextSvgs);
        setPngs(nextPngs);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, items]);

  if (!open) return null;

  const downloadFile = (href: string, filename: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto vm-print-container">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--vm-border)] pb-4 vm-no-print">
          <div>
            <h2 className="text-base font-extrabold">QR Print Designer ({items.length} {items.length === 1 ? 'Table' : 'Tables'})</h2>
            <p className="text-xs text-[var(--vm-text-muted)]">Print preview matches PDF/paper output. Scannable QR codes link directly to Mitra AI.</p>
          </div>
          <div className="flex items-center gap-2">
            {items.length === 1 && pngs[items[0].id] && (
              <>
                <button
                  type="button"
                  onClick={() => downloadFile(pngs[items[0].id], `${items[0].code}-QR.png`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vm-border)] px-3 py-2 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([svgs[items[0].id] || ''], { type: 'image/svg+xml' });
                    downloadFile(URL.createObjectURL(blob), `${items[0].code}-QR.svg`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vm-border)] px-3 py-2 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" /> SVG
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vm-accent)] px-4 py-2 text-xs font-bold text-white"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            <button type="button" onClick={onClose} className="rounded-xl border border-[var(--vm-border)] p-2">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col items-center justify-between rounded-3xl border-2 border-emerald-700/30 bg-white p-6 text-center text-slate-900 shadow-sm break-inside-avoid"
            >
              <div className="space-y-1">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-sm font-extrabold text-white">
                  {restaurantName.slice(0, 2).toUpperCase()}
                </div>
                <h3 className="text-lg font-extrabold tracking-tight">{restaurantName}</h3>
                <p className="text-[11px] font-medium text-slate-500">{outletName} • Your Business. Your Language. Your AI Partner.</p>
              </div>

              <div className="my-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                {svgs[item.id] ? (
                  <div className="h-44 w-44" dangerouslySetInnerHTML={{ __html: svgs[item.id] }} />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-400">Generating QR...</div>
                )}
              </div>

              <div className="space-y-1">
                <span className="inline-block rounded-full bg-emerald-100 px-4 py-1 text-sm font-extrabold text-emerald-900">
                  {item.label} ({item.code})
                </span>
                <p className="text-xs font-bold text-slate-800 pt-1">Scan to explore the menu.</p>
                <p className="text-xs font-semibold text-emerald-700">Talk to Mitra AI.</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
