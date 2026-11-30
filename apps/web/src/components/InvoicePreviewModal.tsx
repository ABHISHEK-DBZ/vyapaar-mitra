'use client';

import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';

interface InvoicePreviewModalProps {
  bill: any;
  onClose: () => void;
}

export function InvoicePreviewModal({ bill, onClose }: InvoicePreviewModalProps) {
  const [format, setFormat] = useState<'A4' | 'RECEIPT'>('A4');
  if (!bill) return null;

  const order = bill.order || {};
  const restaurant = bill.restaurant || order.outlet?.restaurant || { name: 'VyapaarMitra Restaurant' };
  const outlet = order.outlet || {};
  const gstin = bill.gstin || outlet.gstin || null;
  const isGstInvoice = Boolean(bill.isGstInvoice && gstin);
  const items = order.items || [];
  const totalAmount = Number(bill.totalAmount || 0);
  const paidAmount = Number(
    (bill.payments || []).filter((p: any) => p.status === 'PAID').reduce((s: number, p: any) => s + Number(p.amount), 0),
  );
  const balanceDue = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));
  const paymentBadge = paidAmount <= 0 ? 'UNPAID' : balanceDue > 0 ? 'PARTIALLY PAID' : 'PAID';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl border border-[var(--vm-border)] bg-[var(--vm-surface)] p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto vm-print-container">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vm-border)] pb-3 vm-no-print">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold">Invoice Preview</h2>
            <button
              type="button"
              onClick={() => setFormat('A4')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${format === 'A4' ? 'bg-[var(--vm-accent)] text-white' : 'border border-[var(--vm-border)]'}`}
            >
              A4 Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => setFormat('RECEIPT')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${format === 'RECEIPT' ? 'bg-[var(--vm-accent)] text-white' : 'border border-[var(--vm-border)]'}`}
            >
              80mm Receipt
            </button>
          </div>
          <div className="flex items-center gap-2">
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

        <div
          className={`mx-auto rounded-2xl border border-slate-200 bg-white text-slate-900 p-6 shadow-sm ${
            format === 'RECEIPT' ? 'max-w-[340px] text-[11px]' : 'w-full text-xs'
          }`}
        >
          {/* Header */}
          <div className="border-b border-slate-200 pb-4 text-center space-y-1">
            <p className="text-base font-extrabold tracking-tight">{restaurant.name}</p>
            <p className="text-[11px] text-slate-500">
              {outlet.name} {outlet.address ? `• ${outlet.address}` : ''} {outlet.city ? `• ${outlet.city}` : ''}
            </p>
            {outlet.phone && <p className="text-[11px] text-slate-500">Tel: {outlet.phone}</p>}
            {gstin && <p className="font-mono-num text-[11px] font-bold">GSTIN: {gstin}</p>}
            <p className="pt-1 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              {isGstInvoice ? 'GST Tax Invoice' : 'Restaurant Bill / Receipt'}
            </p>
          </div>

          {/* Details */}
          <div className="grid grid-cols-2 gap-2 border-b border-slate-200 py-3 text-[11px]">
            <div>
              <p><span className="font-semibold">Invoice #:</span> <span className="font-mono-num">{bill.billNumber}</span></p>
              <p><span className="font-semibold">Order #:</span> <span className="font-mono-num">{order.orderNumber}</span></p>
              <p><span className="font-semibold">Table:</span> {order.table?.label || 'Counter / Takeaway'}</p>
            </div>
            <div className="text-right">
              <p><span className="font-semibold">Date:</span> {new Date(bill.issuedAt).toLocaleString()}</p>
              <p><span className="font-semibold">Status:</span> <span className="font-bold">{paymentBadge}</span></p>
              {order.customerName && <p><span className="font-semibold">Guest:</span> {order.customerName}</p>}
            </div>
          </div>

          {/* Items */}
          <table className="w-full my-3 text-left">
            <thead className="border-b border-slate-300 text-[11px] text-slate-600">
              <tr>
                <th className="py-1.5">#</th>
                <th className="py-1.5">Item</th>
                <th className="py-1.5 text-right">Qty</th>
                <th className="py-1.5 text-right">Rate</th>
                <th className="py-1.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it: any, idx: number) => (
                <tr key={it.id} className={it.status !== 'ACTIVE' ? 'line-through text-slate-400' : ''}>
                  <td className="py-1.5">{idx + 1}</td>
                  <td className="py-1.5">
                    {it.itemName}
                    {it.status && it.status !== 'ACTIVE' && <span className="ml-1 text-[10px] font-bold">({it.status})</span>}
                  </td>
                  <td className="py-1.5 text-right font-mono-num">{it.quantity}</td>
                  <td className="py-1.5 text-right font-mono-num">₹{Number(it.unitPrice).toFixed(2)}</td>
                  <td className="py-1.5 text-right font-mono-num font-semibold">₹{Number(it.lineTotal).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Summary */}
          <div className="border-t border-slate-300 pt-3 space-y-1 text-[11px]">
            <div className="flex justify-between"><span>Subtotal</span><span className="font-mono-num">₹{Number(bill.subtotal).toFixed(2)}</span></div>
            {Number(bill.discountAmount) > 0 && (
              <div className="flex justify-between text-emerald-700"><span>Discount</span><span className="font-mono-num">-₹{Number(bill.discountAmount).toFixed(2)}</span></div>
            )}
            <div className="flex justify-between">
              <span>CGST ({(Number(bill.taxRatePct) / 2).toFixed(2)}%)</span>
              <span className="font-mono-num">₹{Number(bill.cgstAmount || Number(bill.taxAmount) / 2).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST ({(Number(bill.taxRatePct) / 2).toFixed(2)}%)</span>
              <span className="font-mono-num">₹{Number(bill.sgstAmount || Number(bill.taxAmount) / 2).toFixed(2)}</span>
            </div>
            {Number(bill.serviceChargeAmount) > 0 && (
              <div className="flex justify-between"><span>Service Charge</span><span className="font-mono-num">₹{Number(bill.serviceChargeAmount).toFixed(2)}</span></div>
            )}
            <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-extrabold">
              <span>Grand Total</span>
              <span className="font-mono-num">₹{totalAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between"><span>Amount Paid</span><span className="font-mono-num">₹{paidAmount.toFixed(2)}</span></div>
            {balanceDue > 0 && (
              <div className="flex justify-between font-bold text-rose-700"><span>Balance Due</span><span className="font-mono-num">₹{balanceDue.toFixed(2)}</span></div>
            )}
          </div>

          <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-center text-[10px] text-slate-500">
            <p>{bill.invoiceFooter || 'Thank you for dining with us!'}</p>
            <p className="mt-0.5">Powered by VyapaarMitra • Ref: {bill.billNumber}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
