import React, { useEffect, useMemo, useState } from 'react';
import { useAppStore, isActiveTableOrder } from '../store';
import { Order, PaymentMethod, isOrderPaid } from '../types';
import { TABLE_IDS } from '../brand';
import { formatCurrency, getSyncedTime } from '../utils';
import { InvoiceTemplate } from './InvoiceTemplate';
import { PrintPortal } from './PrintPortal';
import toast from 'react-hot-toast';
import { Armchair, Plus, Receipt, ArrowRightLeft, Sparkles, X, Banknote, CreditCard, Clock, CheckCircle2 } from 'lucide-react';

interface TablesScreenProps {
  /** Chuyển sang màn Bán hàng để gọi món cho bàn đang chọn */
  onOrderMore: () => void;
}

interface TableSummary {
  id: string;
  orders: Order[];
  unpaidTotal: number;
  paidTotal: number;
  since: number | null;
  itemCount: number;
}

function minutesSince(ms: number | null): string {
  if (!ms) return '';
  const m = Math.max(0, Math.floor((getSyncedTime() - ms) / 60000));
  if (m < 60) return `${m} phút`;
  return `${Math.floor(m / 60)} giờ ${m % 60} phút`;
}

function timeOf(ms: number): string {
  return new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

/** Gộp các đơn của một bàn thành một "đơn" để in hoá đơn tổng. */
export function buildTableInvoice(tableId: string, list: Order[], paymentMethod?: string): Order {
  const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt);
  const sum = (f: (o: Order) => number) => sorted.reduce((s, o) => s + (f(o) || 0), 0);
  return {
    id: `table-${tableId}`,
    code: sorted.map(o => o.code).join(' + '),
    createdAt: sorted[0]?.createdAt || getSyncedTime(),
    items: sorted.flatMap(o => o.items || []),
    subtotal: sum(o => o.subtotal ?? (o.items || []).reduce((s, i) => s + i.price * i.quantity, 0)),
    billDiscountAmount: sum(o => o.billDiscountAmount || 0),
    billDiscountType: null,
    billSurcharge: sum(o => o.billSurcharge || 0),
    total: sum(o => o.total),
    status: 'Đã hoàn tất',
    note: '',
    orderNote: '',
    source: 'Tại quán',
    paymentMethod: paymentMethod || '',
    tableId
  };
}

export default function TablesScreen({ onOrderMore }: TablesScreenProps) {
  const { orders, payTableOrders, moveTable, clearTable, setPosTableId } = useAppStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Tiền mặt');
  const [clearAfterPay, setClearAfterPay] = useState(true);
  const [printAfterPay, setPrintAfterPay] = useState(true);
  const [invoiceToPrint, setInvoiceToPrint] = useState<Order | null>(null);
  const [, setTick] = useState(0);

  // Cập nhật "ngồi bao lâu" mỗi phút
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 60000);
    return () => clearInterval(t);
  }, []);

  const tables: TableSummary[] = useMemo(() => {
    return TABLE_IDS.map(id => {
      const list = (orders || []).filter(o => isActiveTableOrder(o, id)).sort((a, b) => a.createdAt - b.createdAt);
      return {
        id,
        orders: list,
        unpaidTotal: list.filter(o => !isOrderPaid(o)).reduce((s, o) => s + (o.total || 0), 0),
        paidTotal: list.filter(o => isOrderPaid(o)).reduce((s, o) => s + (o.total || 0), 0),
        since: list[0]?.createdAt ?? null,
        itemCount: list.reduce((s, o) => s + (o.items || []).reduce((n, i) => n + (i.quantity || 1), 0), 0)
      };
    });
  }, [orders]);

  const current = tables.find(t => t.id === selected) || null;
  const occupiedCount = tables.filter(t => t.orders.length > 0).length;
  const unpaidCount = tables.filter(t => t.unpaidTotal > 0).length;

  // In hoá đơn: dựng xong mới gọi lệnh in
  useEffect(() => {
    if (!invoiceToPrint) return;
    const t = setTimeout(() => {
      window.print();
      setTimeout(() => setInvoiceToPrint(null), 500);
    }, 80);
    return () => clearTimeout(t);
  }, [invoiceToPrint]);

  const printInvoice = (inv: Order) => {
    if (window.self !== window.top) {
      toast.error('Bản xem trước không in được. Hãy mở app trong tab mới để in.');
      return;
    }
    setInvoiceToPrint(inv);
  };

  const handleOrderMore = (tableId: string) => {
    setPosTableId(tableId);
    onOrderMore();
  };

  const handleConfirmPay = () => {
    if (!current) return;
    const unpaid = current.orders.filter(o => !isOrderPaid(o));
    if (unpaid.length === 0) return;
    const invoice = buildTableInvoice(current.id, unpaid, payMethod);
    payTableOrders(current.id, payMethod, clearAfterPay);
    toast.success(`Bàn ${current.id}: đã thu ${formatCurrency(invoice.total)} (${payMethod})`);
    setPayOpen(false);
    if (clearAfterPay) setSelected(null);
    if (printAfterPay) printInvoice(invoice);
  };

  const handleMove = (target: string) => {
    if (!current) return;
    const targetTable = tables.find(t => t.id === target);
    const merging = !!targetTable && targetTable.orders.length > 0;
    if (merging && !window.confirm(`Gộp Bàn ${current.id} vào Bàn ${target}? Các đơn của 2 bàn sẽ tính chung.`)) return;
    moveTable(current.id, target);
    toast.success(merging ? `Đã gộp Bàn ${current.id} vào Bàn ${target}` : `Đã chuyển Bàn ${current.id} sang Bàn ${target}`);
    setMoveOpen(false);
    setSelected(target);
  };

  const handleClear = () => {
    if (!current) return;
    if (current.unpaidTotal > 0) {
      toast.error('Bàn còn đơn chưa thanh toán. Hãy Tính tiền trước.');
      return;
    }
    clearTable(current.id);
    toast.success(`Đã dọn Bàn ${current.id}`);
    setSelected(null);
  };

  return (
    <div className="p-2.5 sm:p-5 h-full w-full overflow-y-auto">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-3 sm:mb-4">
          <div>
            <h2 className="text-lg sm:text-2xl font-black text-[var(--brand)] tracking-tight">Sơ đồ bàn</h2>
            <p className="text-xs text-stone-500 mt-0.5">Bấm vào bàn để gọi thêm món, tính tiền, chuyển hoặc gộp bàn</p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span className="px-2.5 py-1 rounded-full bg-white border border-stone-200 text-stone-600">Trống: {TABLE_IDS.length - occupiedCount}</span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">Có khách: {occupiedCount}</span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900">Chưa trả: {unpaidCount}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {tables.map(t => {
            const occupied = t.orders.length > 0;
            const unpaid = t.unpaidTotal > 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => (occupied ? setSelected(t.id) : handleOrderMore(t.id))}
                className={`text-left rounded-2xl border-2 p-3 sm:p-4 min-h-[118px] flex flex-col justify-between transition-all cursor-pointer active:scale-[0.98] shadow-xs hover:shadow-md ${
                  unpaid
                    ? 'bg-amber-50 border-amber-400'
                    : occupied
                      ? 'bg-emerald-50 border-emerald-400'
                      : 'bg-white border-dashed border-stone-300 hover:border-[var(--brand)]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="text-[10px] uppercase tracking-widest font-bold text-stone-500">Bàn</div>
                    <div className={`text-3xl font-black leading-none ${occupied ? 'text-stone-900' : 'text-stone-400'}`}>{t.id}</div>
                  </div>
                  <Armchair size={20} className={unpaid ? 'text-amber-500' : occupied ? 'text-emerald-600' : 'text-stone-300'} />
                </div>
                {occupied ? (
                  <div className="mt-2 space-y-0.5">
                    {unpaid ? (
                      <div className="text-sm font-black text-amber-900">Chưa trả {formatCurrency(t.unpaidTotal)}</div>
                    ) : (
                      <div className="text-xs font-bold text-emerald-800 flex items-center gap-1"><CheckCircle2 size={12} /> Đã trả đủ</div>
                    )}
                    <div className="text-[11px] text-stone-600 flex items-center gap-1">
                      <Clock size={11} /> {minutesSince(t.since)} • {t.itemCount} món
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 text-xs font-semibold text-stone-400 flex items-center gap-1">
                    <Plus size={13} /> Bàn trống – bấm để gọi món
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chi tiết bàn */}
      {current && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => { setSelected(null); setPayOpen(false); setMoveOpen(false); }}>
          <div className="bg-white w-full sm:max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="bg-[var(--brand)] text-white px-4 py-3 flex items-center justify-between shrink-0">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/70 font-bold">Chi tiết</div>
                <h3 className="text-xl font-black">Bàn {current.id}</h3>
              </div>
              <div className="text-right text-xs">
                <div className="text-white/70">Ngồi {minutesSince(current.since)}</div>
                <div className="font-bold">{current.orders.length} lượt gọi</div>
              </div>
              <button type="button" aria-label="Đóng" onClick={() => setSelected(null)} className="ml-3 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-stone-50">
              {current.orders.length === 0 && (
                <p className="text-sm text-stone-500 text-center py-8">Bàn trống</p>
              )}
              {current.orders.map(o => {
                const paid = isOrderPaid(o);
                return (
                  <div key={o.id} className={`rounded-xl border bg-white p-3 ${paid ? 'border-stone-200' : 'border-amber-300'}`}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="text-sm font-black text-stone-900">{o.code} <span className="text-xs font-semibold text-stone-500">• {timeOf(o.createdAt)}</span></div>
                      {paid ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Đã trả{o.paymentMethod ? ` • ${o.paymentMethod}` : ''}</span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">Chưa trả</span>
                      )}
                    </div>
                    <ul className="text-xs text-stone-700 space-y-0.5">
                      {(o.items || []).map(i => (
                        <li key={i.id} className="flex justify-between gap-2">
                          <span className="truncate">{i.quantity} × {i.name}{i.size && i.size !== 'None' ? ` (${i.size})` : ''}</span>
                          <span className="font-mono shrink-0">{formatCurrency(i.price * i.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex justify-end text-sm font-black text-[var(--brand)] mt-1.5 border-t border-stone-100 pt-1.5">{formatCurrency(o.total)}</div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 sm:p-4 border-t border-stone-200 space-y-2.5 shrink-0 bg-white">
              <div className="flex justify-between text-xs text-stone-600">
                <span>Đã trả: <b className="text-emerald-700">{formatCurrency(current.paidTotal)}</b></span>
                <span>Chưa trả: <b className="text-amber-700 text-base">{formatCurrency(current.unpaidTotal)}</b></span>
              </div>

              {/* Tính tiền */}
              {payOpen && current.unpaidTotal > 0 && (
                <div className="rounded-2xl border border-[var(--brand)]/30 bg-[var(--cream-light)] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-stone-800">Thu {formatCurrency(current.unpaidTotal)}</span>
                    <div className="inline-flex rounded-lg p-0.5 bg-stone-100 border border-stone-200 text-xs">
                      {(['Tiền mặt', 'Chuyển khoản'] as PaymentMethod[]).map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPayMethod(m)}
                          className={`px-2.5 py-1.5 rounded-md font-semibold flex items-center gap-1 cursor-pointer ${payMethod === m ? 'bg-[var(--brand)] text-white' : 'text-stone-600'}`}
                        >
                          {m === 'Tiền mặt' ? <Banknote size={13} /> : <CreditCard size={13} />} {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                    <input type="checkbox" checked={clearAfterPay} onChange={e => setClearAfterPay(e.target.checked)} className="w-4 h-4 accent-[var(--brand)]" />
                    Khách về luôn (dọn bàn sau khi thu)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                    <input type="checkbox" checked={printAfterPay} onChange={e => setPrintAfterPay(e.target.checked)} className="w-4 h-4 accent-[var(--brand)]" />
                    In hoá đơn
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setPayOpen(false)} className="py-2.5 rounded-xl border border-stone-300 text-stone-700 font-bold text-sm cursor-pointer">Huỷ</button>
                    <button type="button" onClick={handleConfirmPay} className="py-2.5 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-dark)] text-white font-bold text-sm cursor-pointer">Xác nhận đã thu</button>
                  </div>
                </div>
              )}

              {/* Chuyển / gộp bàn */}
              {moveOpen && (
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 space-y-2">
                  <p className="text-xs text-stone-600">Chọn bàn đích. <b>Bàn trống</b> = chuyển bàn, <b>bàn có khách</b> = gộp chung.</p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {tables.filter(t => t.id !== current.id).map(t => {
                      const occ = t.orders.length > 0;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleMove(t.id)}
                          className={`h-11 rounded-lg border text-sm font-black cursor-pointer active:scale-95 ${occ ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-stone-200 text-stone-700 hover:border-[var(--brand)]'}`}
                          title={occ ? 'Gộp vào bàn này' : 'Chuyển sang bàn này'}
                        >
                          {t.id}
                        </button>
                      );
                    })}
                  </div>
                  <button type="button" onClick={() => setMoveOpen(false)} className="w-full py-1.5 text-xs font-semibold text-stone-500 cursor-pointer">Huỷ</button>
                </div>
              )}

              {!payOpen && !moveOpen && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => handleOrderMore(current.id)} className="py-3 rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-dark)] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                    <Plus size={16} /> Gọi thêm món
                  </button>
                  <button
                    type="button"
                    disabled={current.unpaidTotal <= 0}
                    onClick={() => { setPayMethod('Tiền mặt'); setClearAfterPay(true); setPrintAfterPay(true); setPayOpen(true); }}
                    className="py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-dark)] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Receipt size={16} /> Tính tiền
                  </button>
                  <button type="button" onClick={() => setMoveOpen(true)} className="py-2.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                    <ArrowRightLeft size={14} /> Chuyển / gộp bàn
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={current.unpaidTotal > 0}
                    title={current.unpaidTotal > 0 ? 'Còn đơn chưa thanh toán' : 'Khách đã về'}
                    className="py-2.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={14} /> Khách về – dọn bàn
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {invoiceToPrint && (
        <PrintPortal>
          <InvoiceTemplate order={invoiceToPrint} title={`Hoá đơn bàn ${invoiceToPrint.tableId}`} />
        </PrintPortal>
      )}
    </div>
  );
}
