import React from 'react';
import { Order } from '../types';
import { formatCurrency, formatDate, getComboDescription } from '../utils';
import QRCode from 'react-qr-code';
import { BRAND } from '../brand';
import { buildVietQrPayload } from '../vietqr';

interface InvoiceTemplateProps {
  order: Order;
  isPreview?: boolean;
  /** Tiêu đề phụ, VD: "TẠM TÍNH" hoặc "HOÁ ĐƠN BÀN 3" */
  title?: string;
}

export function InvoiceTemplate({ order, isPreview = false, title }: InvoiceTemplateProps) {
  const qrPayload = BRAND.bankQr ? buildVietQrPayload(BRAND.bankQr, order.total, order.code) : '';
  return (
    <div 
      className={`receipt-print-area text-black bg-white select-none mx-auto ${isPreview ? 'p-1' : ''}`}
      style={{
        width: '72mm',
        fontFamily: 'Arial, sans-serif',
        fontSize: '11px',
        lineHeight: '1.35',
        boxSizing: 'border-box',
        color: '#000000',
        backgroundColor: '#ffffff',
      }}
    >
      {/* Force page layout ONLY during standard window printing */}
      {!isPreview && (
        <style>{`
          @media print {
            @page {
              size: 80mm auto !important;
              margin: 0 !important;
            }
            html, body {
              background-color: #ffffff !important;
              color: #000000 !important;
              margin: 0 !important;
              padding: 0 !important;
              width: 80mm !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            #root {
              display: none !important;
            }
            .print-area {
              display: block !important;
              width: 72mm !important;
              max-width: 72mm !important;
              margin: 0 auto !important;
              padding: 0 !important;
            }
            .receipt-print-area {
              width: 72mm !important;
              max-width: 72mm !important;
              margin: 0 auto !important;
              padding: 4mm 0 !important;
              box-sizing: border-box !important;
              background-color: #ffffff !important;
              color: #000000 !important;
              font-family: Arial, sans-serif !important;
              font-size: 11px !important;
              line-height: 1.35 !important;
              break-inside: avoid-page !important;
              page-break-inside: avoid !important;
            }
            .print-avoid-break {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
          }
        `}</style>
      )}

      {/* Header */}
      <div className="text-center mb-2 print-avoid-break">
        <h1 className="text-[14px] font-bold uppercase tracking-wider mb-0.5 text-black">
          {BRAND.fullName}
        </h1>
        <p className="text-[10px] italic text-zinc-700 mb-1">
          {BRAND.slogan}
        </p>
        <div className="text-[11px] leading-relaxed text-black">
          <p>Hotline: <span className="font-semibold">{BRAND.hotline}</span></p>
          {BRAND.address && <p>{BRAND.address}</p>}
          {BRAND.openingHours && <p className="text-[10px]">{BRAND.openingHours}</p>}
        </div>
        {title && (
          <p className="mt-1.5 text-[12px] font-bold uppercase tracking-wide border-y border-black py-0.5">{title}</p>
        )}
      </div>

      {/* Dashed divider */}
      <div className="border-t border-dashed border-black/80 my-2 print-avoid-break"></div>

      {/* Order Info */}
      <div className="text-[11px] space-y-1 mb-2 text-black print-avoid-break">
        <div className="flex justify-between items-center leading-normal">
          <span className="font-bold text-xs uppercase">MÃ ĐƠN: {order.code}</span>
          {order.status === 'Đã huỷ' ? (
            <span className="border border-black rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
              ĐÃ HỦY
            </span>
          ) : order.status === 'Đã hoàn tất' ? (
            <span className="border border-black rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
              HOÀN TẤT
            </span>
          ) : (
            <span className="border border-black rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
              ĐANG LÀM
            </span>
          )}
        </div>
        <div>Thời gian: <span className="font-semibold">{formatDate(order.createdAt)}</span></div>
        {order.tableId && (
          <div>Bàn: <span className="font-bold text-[12px]">{order.tableId}</span></div>
        )}
      </div>

      {/* Customer Info Section (only if any customer details exist) */}
      {(order.customerName || order.customerPhone || order.customerAddress || order.customerNote) && (
        <>
          {/* Dashed divider */}
          <div className="border-t border-dashed border-black/80 my-2 print-avoid-break"></div>
          
          <div className="text-[11px] space-y-1 mb-2 text-black print-avoid-break">
            <h4 className="font-bold text-[11px] uppercase tracking-wide mb-1">THÔNG TIN KHÁCH</h4>
            {order.customerName && (
              <div>Tên khách: <span className="font-semibold">{order.customerName}</span></div>
            )}
            {order.customerPhone && (
              <div>SĐT: <span className="font-semibold font-mono">{order.customerPhone}</span></div>
            )}
            {order.customerAddress && (
              <div 
                className="break-words" 
                style={{ 
                  whiteSpace: 'normal', 
                  wordBreak: 'break-word', 
                  overflowWrap: 'anywhere' 
                }}
              >
                Địa chỉ: <span className="font-semibold">{order.customerAddress}</span>
              </div>
            )}
            {order.customerNote && (
              <div 
                className="break-words italic font-medium" 
                style={{ 
                  whiteSpace: 'normal', 
                  wordBreak: 'break-word', 
                  overflowWrap: 'anywhere' 
                }}
              >
                Ghi chú giao: <span className="font-semibold not-italic">{order.customerNote}</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Dashed divider */}
      <div className="border-t border-dashed border-black/80 my-2 print-avoid-break"></div>

      {/* Header of Table */}
      <div className="flex justify-between font-bold text-[11px] mb-1 text-black leading-normal print-avoid-break">
        <span className="w-1/2 text-left">Tên món</span>
        <span className="w-1/6 text-center">SL</span>
        <span className="w-1/3 text-right">Thành tiền</span>
      </div>

      {/* Dashed divider */}
      <div className="border-t border-dashed border-black/40 my-1 print-avoid-break"></div>

      {/* Order Items */}
      <div className="space-y-2 py-1 text-black">
        {(order?.items || []).map((item, idx) => (
          <div key={idx} className="text-[11px] leading-tight print-avoid-break">
            <div className="flex justify-between items-start">
              <div className="w-1/2 break-words">
                <span className="font-semibold">{item.name}</span>
                {item.size && item.size !== 'None' && (
                  <span className="ml-1 text-[9px] font-bold text-zinc-800 bg-zinc-100 px-0.5 rounded">
                    {item.size}
                  </span>
                )}
                {(() => {
                  const desc = item.description || getComboDescription({ id: item.menuItemId, name: item.name });
                  if (!desc) return null;
                  return (
                    <div className="text-[9px] text-zinc-600 font-normal leading-tight mt-0.5">
                      ({desc})
                    </div>
                  );
                })()}
              </div>
              <span className="w-1/6 text-center font-medium">{item.quantity}</span>
              <span className="w-1/3 text-right font-semibold">{formatCurrency(item.price * item.quantity)}</span>
            </div>
            
            {/* Ghi chú món (ví dụ: ít đá, không đường, v.v) */}
            {item.note && (
              <div className="text-[10px] text-zinc-700 italic pl-1.5 mt-0.5 leading-snug">
                * {item.note}
              </div>
            )}
            
            {/* Đơn giá nếu số lượng > 1 */}
            {item.quantity > 1 && (
              <div className="text-[10px] text-zinc-500 pl-1.5 mt-0.5">
                Đơn giá: {formatCurrency(item.price)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Dashed divider */}
      <div className="border-t border-dashed border-black/80 my-2 print-avoid-break"></div>

      {/* Total Section */}
      <div className="py-1 text-black print-avoid-break space-y-1">
        {(order.billDiscountAmount && order.billDiscountAmount > 0) || (order.billSurcharge && order.billSurcharge > 0) ? (
          <>
            <div className="flex justify-between items-center text-[10px] text-zinc-600">
              <span>Tạm tính:</span>
              <span>{formatCurrency(order.subtotal || (order.items || []).reduce((s, i) => s + (i.price * i.quantity), 0))}</span>
            </div>
            {order.billDiscountAmount && order.billDiscountAmount > 0 && (
              <div className="flex justify-between items-center text-[10px] text-zinc-800 font-medium">
                <span>Giảm giá toàn đơn{order.billDiscountType === 'percent' ? ` (${order.billDiscountValue}%)` : ''}:</span>
                <span>-{formatCurrency(order.billDiscountAmount)}</span>
              </div>
            )}
            {order.billSurcharge && order.billSurcharge > 0 && (
              <div className="flex justify-between items-center text-[10px] text-zinc-800 font-medium">
                <span>Phụ thu toàn đơn:</span>
                <span>+{formatCurrency(order.billSurcharge)}</span>
              </div>
            )}
          </>
        ) : null}
        <div className="flex justify-between items-center pt-0.5">
          <span className="text-[11px] font-bold uppercase">TỔNG THANH TOÁN:</span>
          <span className="text-[14px] font-bold tracking-tight text-black border-b border-black">
            {formatCurrency(order.total)}
          </span>
        </div>
        {order.paymentMethod && (
          <div className="text-[10px] text-zinc-600">
            Hình thức TT: <span className="font-semibold">{order.paymentMethod}</span>
          </div>
        )}
        {(order.orderNote || (order.note && !order.customerNote)) && (
          <div className="text-[10px] text-zinc-700 italic pt-0.5">
            Ghi chú: <span className="font-medium not-italic">{order.orderNote || order.note}</span>
          </div>
        )}
      </div>

      {/* Dashed divider */}
      <div className="border-t border-dashed border-black/80 my-2 print-avoid-break"></div>

      {/* Footer */}
      <div className="text-center mt-3 text-[11px] space-y-1 text-black print-avoid-break flex flex-col items-center justify-center">
        <p className="font-semibold italic">Cảm ơn quý khách và hẹn gặp lại!</p>
        {qrPayload && BRAND.bankQr && (
          <>
            <p className="text-[10px] text-zinc-800 italic mt-0.5">Quét mã để chuyển khoản</p>
            <div
              className="bg-white p-1 border border-black/10 rounded mt-1.5 flex items-center justify-center receipt-qr"
              style={{ width: '30mm', height: '30mm', boxSizing: 'border-box' }}
            >
              <QRCode value={qrPayload} size={110} style={{ height: '100%', width: '100%', display: 'block' }} />
            </div>
            <p className="text-[9px] text-zinc-800 mt-1 leading-tight">
              {BRAND.bankQr.accountName}<br />STK: {BRAND.bankQr.accountNo}
            </p>
          </>
        )}

        <p className="text-[8px] text-zinc-500 font-mono tracking-wider pt-2">Hóa đơn - {BRAND.fullName}</p>
      </div>
    </div>
  );
}
