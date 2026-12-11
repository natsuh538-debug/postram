import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAppStore, getStandardDayString } from '../store';
import { 
  formatCurrency, 
  formatDate, 
  getComboDescription, 
  getOrderProductionCounts,
  formatOrderCountBadge,
  buildPrintLabels
} from '../utils';
import { isOrderPaid } from '../types';
import { BRAND, HAS_TABLES } from '../brand';

// Các quán này không dùng gộp đơn: giữ hàm để phần hiển thị cũ không lỗi.
const isOrderMerged = (_order: any) => false;
const CAN_PRINT_NO_PRICE = BRAND.orderSources.includes('GrabFood');
import { 
  Search, 
  Printer, 
  CheckCircle, 
  XCircle, 
  Edit, 
  ChevronDown, 
  ChevronUp, 
  Calendar, 
  ChevronLeft, 
  ChevronRight,
  Layers,
  FileText,
  Tag,
  ArrowLeft,
  Eye,
  GitMerge,
  AlertTriangle,
  ArrowRight,
  Check
} from 'lucide-react';
import { LabelTemplate } from './LabelTemplate';
import { PrintPortal } from './PrintPortal';
import { InvoiceTemplate } from './InvoiceTemplate';
import { EditOrderModal } from './EditOrderModal';
import { Order, PaymentMethod } from '../types';
import toast from 'react-hot-toast';

const ITEMS_PER_PAGE = 50;

type DateFilterType = 'today' | '7days' | '30days' | 'all' | 'custom';

export default function OrdersScreen() {
  const { orders, menu, updateOrderStatus, updateOrder } = useAppStore();

  const menuMap = useMemo(() => {
    const map = new Map<string, any>();
    if (Array.isArray(menu)) {
      menu.forEach(item => {
        if (item && item.id) {
          map.set(item.id, item);
        }
      });
    }
    return map;
  }, [menu]);

  // Search & Filter States
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('TẤT CẢ');
  const [dateFilter, setDateFilter] = useState<DateFilterType>('today');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Pagination & Accordion States
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  // Single Order Focus Mode State (Xem riêng 1 đơn)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return null;
    return (orders || []).find(o => o.id === selectedOrderId) || null;
  }, [orders, selectedOrderId]);

  const isMergeMode = false;
  const getOrderMergeEligibility = (_o: Order): { eligible: boolean; reason?: string } => ({ eligible: true });
  const handleToggleMergeSelect = (_o: Order, _e?: React.MouseEvent) => {};
  const selectedMergeOrderIds: string[] = [];

  // Printing States
  const [printOrderId, setPrintOrderId] = useState<string | null>(null);
  const [printInvoiceOrderId, setPrintInvoiceOrderId] = useState<string | null>(null);
  const [previewInvoiceOrder, setPreviewInvoiceOrder] = useState<Order | null>(null);
  const [printHidePrice, setPrintHidePrice] = useState(false);

  // Edit Order States
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [confirmEditOrder, setConfirmEditOrder] = useState<Order | null>(null);

  // Debounce search input (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reset page when filters change
  const handleStatusChange = (status: string) => {
    setFilterStatus(status);
    setCurrentPage(1);
  };

  const handleDateFilterChange = (filter: DateFilterType) => {
    setDateFilter(filter);
    setCurrentPage(1);
  };

  // Helper to jump to an order by its order code (e.g. "BT001") or document id
  const handleJumpToOrderCode = (codeOrId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!codeOrId) return;
    const cleanTarget = codeOrId.trim().toLowerCase();
    const targetOrder = (orders || []).find(
      o => o && (o.id === codeOrId || (o.code || '').toLowerCase() === cleanTarget)
    );
    if (targetOrder) {
      setSelectedOrderId(targetOrder.id);
      setExpandedOrderIds(prev => {
        const next = new Set(prev);
        next.add(targetOrder.id);
        return next;
      });
    } else {
      toast.error(`Không tìm thấy đơn ${codeOrId}`);
    }
  };

  // Toggle Accordion: manual user toggle per order
  const toggleOrderExpand = (orderId: string) => {
    setExpandedOrderIds(prev => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  // Filter & Sort Orders (Memoized)
  const filteredOrders = useMemo(() => {
    const safeOrders = Array.isArray(orders) ? orders : [];
    if (safeOrders.length === 0) return [];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
    const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    let customStartMs = 0;
    let customEndMs = Infinity;
    if (dateFilter === 'custom') {
      if (customStartDate) {
        const s = new Date(customStartDate);
        customStartMs = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0).getTime();
      }
      if (customEndDate) {
        const e = new Date(customEndDate);
        customEndMs = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999).getTime();
      }
    }

    const cleanSearch = debouncedSearch.toLowerCase();

    return safeOrders
      .filter(order => {
        if (!order) return false;
        const merged = isOrderMerged(order);

        // 1. Status Filter
        if (filterStatus === 'Chưa trả') {
          if (isOrderPaid(order) || order.status === 'Đã huỷ') return false;
        } else if (filterStatus !== 'TẤT CẢ') {
          // Active status tabs ('Đang làm', 'Đã hoàn tất', 'Đã huỷ') should not show merged secondary orders as independent orders
          if (merged) return false;
          if (order.status !== filterStatus) return false;
        }

        // 2. Date Filter
        const orderTime = Number(order.createdAt) || 0;
        if (dateFilter === 'today') {
          if (orderTime < startOfToday || orderTime > endOfToday) return false;
        } else if (dateFilter === '7days') {
          if (orderTime < sevenDaysAgo) return false;
        } else if (dateFilter === '30days') {
          if (orderTime < thirtyDaysAgo) return false;
        } else if (dateFilter === 'custom') {
          if (orderTime < customStartMs || orderTime > customEndMs) return false;
        }

        // 3. Search filter (order code, merged codes, item names, legacy customer name)
        if (cleanSearch) {
          const matchCode = (order.code || '').toLowerCase().includes(cleanSearch);
          const matchMergedInto = (order.mergedIntoOrderId || '').toLowerCase().includes(cleanSearch);
          const matchMergedFrom = (order.mergedOrderIds || []).some(code =>
            (code || '').toLowerCase().includes(cleanSearch)
          );
          const matchLegacyCustomer =
            order.customerName && order.customerName.toLowerCase().includes(cleanSearch);
          const matchItems = (order.items || []).some(
            item => item && (item.name || '').toLowerCase().includes(cleanSearch)
          );
          if (
            !matchCode &&
            !matchMergedInto &&
            !matchMergedFrom &&
            !matchLegacyCustomer &&
            !matchItems
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  }, [orders, filterStatus, dateFilter, customStartDate, customEndDate, debouncedSearch]);

  // Pagination slicing
  const totalItems = filteredOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedOrders = useMemo(() => {
    const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
    return filteredOrders.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredOrders, safeCurrentPage]);

  // Auto-expand the 5 most recent visible orders on filter/search/page change or initial load
  const filterDepsKey = `${filterStatus}_${dateFilter}_${customStartDate}_${customEndDate}_${debouncedSearch}_${safeCurrentPage}`;
  const prevFilterDepsRef = useRef(filterDepsKey);

  useEffect(() => {
    const top5Ids = paginatedOrders.slice(0, 5).map(o => o.id);
    if (prevFilterDepsRef.current !== filterDepsKey) {
      prevFilterDepsRef.current = filterDepsKey;
      setExpandedOrderIds(new Set(top5Ids));
    } else if (expandedOrderIds.size === 0 && top5Ids.length > 0) {
      setExpandedOrderIds(new Set(top5Ids));
    }
  }, [filterDepsKey, paginatedOrders]);

  // Actions
  const handleEditClick = (order: Order) => {
    if (isOrderMerged(order)) {
      toast.error(`Đơn này đã được gộp vào ${order.mergedIntoOrderId || 'đơn chính'}, không thể chỉnh sửa.`);
      return;
    }
    if (order.status === 'Đã huỷ') {
      toast.error('Đơn đã hủy không thể chỉnh sửa.');
      return;
    }
    if (order.status === 'Đã hoàn tất') {
      setConfirmEditOrder(order);
      return;
    }
    setEditingOrder(order);
  };

  const handleSaveEditOrder = (updatedOrder: Order) => {
    updateOrder(updatedOrder.id, updatedOrder);
    setEditingOrder(null);
    toast.success('Đã lưu thay đổi đơn hàng thành công!');
  };

  const handleComplete = (id: string) => {
    updateOrderStatus(id, 'Đã hoàn tất');
    toast.success('Đã hoàn tất đơn');
  };

  const handleCancel = (id: string) => {
    updateOrderStatus(id, 'Đã huỷ');
    toast.success('Đã huỷ đơn');
  };

  const handleReprint = (orderId: string) => {
    if (window.self !== window.top) {
      toast((t) => (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Bản xem trước bị chặn in tem.</p>
          <a 
            href={window.location.href} 
            target="_blank" 
            rel="noreferrer" 
            onClick={() => toast.dismiss(t.id)} 
            className="bg-[var(--brand)] text-white text-center py-2 px-4 rounded-lg text-sm font-bold shadow-md"
          >
            Click mở App ở Tab mới để In
          </a>
        </div>
      ), { duration: 10000 });
      return;
    }
    setPrintHidePrice(false);
    setPrintOrderId(orderId);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintOrderId(null), 500);
    }, 100);
  };

  const handleReprintNoPrice = (orderId: string) => {
    if (window.self !== window.top) {
      toast((t) => (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Bản xem trước bị chặn in tem.</p>
          <a 
            href={window.location.href} 
            target="_blank" 
            rel="noreferrer" 
            onClick={() => toast.dismiss(t.id)} 
            className="bg-[var(--brand)] text-white text-center py-2 px-4 rounded-lg text-sm font-bold shadow-md"
          >
            Click mở App ở Tab mới để In
          </a>
        </div>
      ), { duration: 10000 });
      return;
    }
    // In tem không giá = đơn GrabFood: tự cập nhật nguồn đơn nếu chưa đúng
    const targetOrder = orders.find(o => o && o.id === orderId);
    if (targetOrder && targetOrder.source !== 'GrabFood') {
      updateOrder(orderId, { ...targetOrder, source: 'GrabFood', updatedAt: Date.now() });
      toast.success('Đã ghi nhận nguồn đơn: GrabFood');
    }
    setPrintHidePrice(true);
    setPrintOrderId(orderId);
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        setPrintOrderId(null);
        setPrintHidePrice(false);
      }, 500);
    }, 100);
  };

  const handlePrintImmediately = (order: Order) => {
    if (window.self !== window.top) {
      toast((t) => (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Bản xem trước bị chặn in hóa đơn.</p>
          <a 
            href={window.location.href} 
            target="_blank" 
            rel="noreferrer" 
            onClick={() => toast.dismiss(t.id)} 
            className="bg-[var(--brand)] text-white text-center py-2 px-4 rounded-lg text-sm font-bold shadow-md"
          >
            Click mở App ở Tab mới để In
          </a>
        </div>
      ), { duration: 10000 });
      return;
    }
    setPrintInvoiceOrderId(order.id);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintInvoiceOrderId(null), 500);
    }, 100);
  };

  const printOrder = (orders || []).find(o => o.id === printOrderId);
  const printInvoiceOrder = (orders || []).find(o => o.id === printInvoiceOrderId);

  // ==========================================
  // SINGLE ORDER FOCUS VIEW (XEM RIÊNG 1 ĐƠN)
  // ==========================================
  if (selectedOrder) {
    const counts = getOrderProductionCounts(selectedOrder.items, menuMap);
    const countBadgeText = formatOrderCountBadge(counts);
    const orderNoteText = selectedOrder.orderNote || (selectedOrder.note && !selectedOrder.customerNote ? selectedOrder.note : '');
    const subtotal = (selectedOrder.items || []).reduce((acc, item) => acc + (item.price || 0) * (item.quantity || 1), 0);
    const isSelectedMerged = isOrderMerged(selectedOrder);

    return (
      <div className="p-2 sm:p-4 h-full flex flex-col max-w-2xl mx-auto w-full text-[#2E2A26]">
        {/* Focus Navigation Bar */}
        <div className="flex justify-between items-center gap-2 mb-2 sm:mb-3 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedOrderId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 bg-white hover:bg-stone-100 text-[var(--brand)] border border-stone-200 rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-95 shadow-xs cursor-pointer"
          >
            <ArrowLeft size={16} className="text-[var(--accent)]" />
            <span>Tất cả đơn</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            <span className="font-mono font-black text-sm sm:text-base text-[var(--brand)] uppercase tracking-wide">
              {selectedOrder.code}
            </span>
            {isSelectedMerged ? (
              <button
                type="button"
                onClick={(e) => handleJumpToOrderCode(selectedOrder.mergedIntoOrderId || '', e)}
                className="px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-stone-200 hover:bg-stone-300 text-stone-700 border border-stone-300 flex items-center gap-1 cursor-pointer transition-colors"
                title="Bấm để xem đơn chính"
              >
                <GitMerge size={12} className="text-[var(--brand)]" />
                <span>Đã gộp vào {selectedOrder.mergedIntoOrderId}</span>
              </button>
            ) : (
              <span className={`px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider ${
                selectedOrder.status === 'Đang làm' ? 'bg-amber-100 text-amber-900 border border-amber-200' :
                selectedOrder.status === 'Đã hoàn tất' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' :
                'bg-red-100 text-red-900 border border-red-200'
              }`}>
                {selectedOrder.status}
              </span>
            )}
          </div>
        </div>

        {/* Bill Container Optimized for Screenshot & Mobile */}
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-start pb-6">
          <div className="w-full bg-white rounded-2xl border border-stone-200/90 shadow-md p-3.5 sm:p-5 flex flex-col gap-2.5 sm:gap-3">
            
            {/* Header: Brand, Code, Date, Item Count, Payment */}
            <div className="text-center pb-2.5 border-b border-stone-200">
              <h3 className="font-black text-base sm:text-lg text-[var(--brand)] tracking-wider uppercase">{BRAND.name}</h3>
              <div className="flex items-center justify-center gap-2 mt-1 font-mono font-black text-sm sm:text-base text-[var(--brand)] flex-wrap">
                <span>{selectedOrder.code}</span>
                {selectedOrder.tableId && (<><span className="text-stone-300">•</span><span>Bàn {selectedOrder.tableId}</span></>)}
                {!isOrderPaid(selectedOrder) && selectedOrder.status !== 'Đã huỷ' && (<span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-sans">Chưa trả</span>)}
                <span className="text-stone-300">•</span>
                {isSelectedMerged ? (
                  <button
                    type="button"
                    onClick={(e) => handleJumpToOrderCode(selectedOrder.mergedIntoOrderId || '', e)}
                    className="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-stone-200 hover:bg-stone-300 text-stone-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <GitMerge size={11} />
                    <span>Đã gộp vào {selectedOrder.mergedIntoOrderId}</span>
                  </button>
                ) : (
                  <span className={`px-1.5 py-0.2 rounded text-[10px] sm:text-xs font-bold uppercase tracking-wider ${
                    selectedOrder.status === 'Đang làm' ? 'bg-amber-100 text-amber-900' :
                    selectedOrder.status === 'Đã hoàn tất' ? 'bg-emerald-100 text-emerald-900' :
                    'bg-red-100 text-red-900'
                  }`}>
                    {selectedOrder.status}
                  </span>
                )}
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 font-medium mt-1">
                {formatDate(selectedOrder.createdAt)}
              </div>
              <div className="flex items-center justify-center gap-2 mt-1.5 text-xs flex-wrap">
                <span className="bg-[var(--accent)]/15 text-[var(--accent-dark)] border border-[var(--accent)]/30 px-2.5 py-0.5 rounded-full font-bold text-[11px] sm:text-xs">
                  {countBadgeText}
                </span>
                {selectedOrder.paymentMethod && (
                  <span className="bg-stone-100 text-stone-700 border border-stone-200 px-2 py-0.5 rounded-md font-semibold text-[11px]">
                    {selectedOrder.paymentMethod}
                  </span>
                )}
              </div>

              {/* Merged Order Callout on Secondary Order */}
              {isSelectedMerged && selectedOrder.mergedIntoOrderId && (
                <div className="mt-2.5 p-2 rounded-xl bg-stone-100 border border-stone-300 text-stone-700 text-xs flex items-center justify-center gap-2 flex-wrap">
                  <GitMerge size={14} className="text-[var(--brand)] shrink-0" />
                  <span>
                    Đơn này đã được gộp vào đơn chính{' '}
                    <button
                      type="button"
                      onClick={(e) => handleJumpToOrderCode(selectedOrder.mergedIntoOrderId || '', e)}
                      className="font-mono font-black text-[var(--brand)] underline hover:text-[var(--accent)] cursor-pointer"
                    >
                      {selectedOrder.mergedIntoOrderId}
                    </button>
                    {' '}(không tính trùng doanh thu).
                  </span>
                </div>
              )}

              {/* Merged From Metadata on Primary Order */}
              {selectedOrder.mergedOrderIds && selectedOrder.mergedOrderIds.length > 0 && (
                <div className="mt-2.5 px-2.5 py-1.5 rounded-xl bg-[var(--brand)]/8 border border-[var(--brand)]/20 text-[var(--brand)] text-xs flex items-center justify-center gap-1.5 flex-wrap">
                  <GitMerge size={13} className="text-[var(--accent)] shrink-0" />
                  <span className="font-semibold">Đơn này đã gộp từ:</span>
                  <div className="inline-flex items-center gap-1 flex-wrap">
                    {selectedOrder.mergedOrderIds.map((code, idx) => (
                      <React.Fragment key={code}>
                        <button
                          type="button"
                          onClick={(e) => handleJumpToOrderCode(code, e)}
                          className="font-mono font-black underline hover:text-[var(--accent)] cursor-pointer"
                          title={`Xem đơn gốc ${code}`}
                        >
                          {code}
                        </button>
                        {idx < selectedOrder.mergedOrderIds!.length - 1 && <span>,</span>}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Order Note (if any) */}
            {orderNoteText && (
              <div className="text-xs text-amber-950 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 font-medium flex items-start gap-1.5">
                <strong className="text-amber-900 shrink-0">Ghi chú:</strong>
                <span>{orderNoteText}</span>
              </div>
            )}

            {/* Items List */}
            <div className="space-y-2 py-2 border-y border-dashed border-stone-200 divide-y divide-stone-100">
              {(selectedOrder.items || []).map((item, idx) => {
                const desc = item.description || getComboDescription({ id: item.menuItemId, name: item.name });
                return (
                  <div key={item.id || idx} className="pt-2 first:pt-0 flex justify-between items-start text-xs sm:text-sm">
                    <div className="flex-1 min-w-0 pr-3">
                      <div className="font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                        <span>{item.name}</span>
                        {item.size && item.size !== 'None' && (
                          <span className="bg-[var(--brand)]/10 text-[var(--brand)] text-[10px] font-bold px-1.5 py-0.2 rounded">
                            Size {item.size}
                          </span>
                        )}
                        <span className="text-stone-500 font-semibold text-xs">
                          ×{item.quantity || 1}
                        </span>
                      </div>
                      {desc && (
                        <div className="text-[11px] text-stone-500 font-medium mt-0.5 leading-snug">
                          {desc}
                        </div>
                      )}
                      {item.note && (
                        <div className="text-[10.5px] sm:text-[11px] text-stone-600 italic mt-0.5 bg-stone-50 px-1.5 py-0.2 rounded inline-block">
                          Ghi chú: {item.note}
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-bold text-stone-900 text-right shrink-0 text-xs sm:text-sm">
                      {formatCurrency((item.price || 0) * (item.quantity || 1))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-1.5 text-xs sm:text-sm pt-1">
              {(selectedOrder.billDiscountAmount || selectedOrder.billSurcharge) ? (
                <>
                  <div className="flex justify-between text-stone-600">
                    <span>Tạm tính:</span>
                    <span className="font-mono font-medium">{formatCurrency(subtotal)}</span>
                  </div>
                  {selectedOrder.billDiscountAmount && selectedOrder.billDiscountAmount > 0 ? (
                    <div className="flex justify-between text-amber-800 font-medium">
                      <span>Giảm giá toàn đơn:</span>
                      <span className="font-mono">-{formatCurrency(selectedOrder.billDiscountAmount)}</span>
                    </div>
                  ) : null}
                  {selectedOrder.billSurcharge && selectedOrder.billSurcharge > 0 ? (
                    <div className="flex justify-between text-stone-700 font-medium">
                      <span>Phụ thu toàn đơn:</span>
                      <span className="font-mono">+{formatCurrency(selectedOrder.billSurcharge)}</span>
                    </div>
                  ) : null}
                </>
              ) : null}

              <div className="border-t border-stone-200 pt-2 flex justify-between items-baseline font-black">
                <span className="text-stone-800 text-xs sm:text-sm uppercase tracking-wide">Tổng cộng:</span>
                <span className={`text-lg sm:text-xl font-mono ${isSelectedMerged ? 'text-stone-400 line-through' : 'text-[var(--brand)]'}`}>
                  {formatCurrency(selectedOrder.total || 0)}
                </span>
              </div>
            </div>

            {/* Action Buttons in Focus Mode */}
            {isSelectedMerged ? (
              <div className="pt-2 border-t border-stone-200/80 flex items-center justify-between gap-2 text-xs text-stone-600">
                <span>Đơn đã gộp vào <strong>{selectedOrder.mergedIntoOrderId}</strong></span>
                <button
                  type="button"
                  onClick={(e) => handleJumpToOrderCode(selectedOrder.mergedIntoOrderId || '', e)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand)] text-white rounded-lg font-bold hover:bg-[var(--brand-dark)] transition-colors cursor-pointer"
                >
                  <span>Mở đơn chính {selectedOrder.mergedIntoOrderId}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ) : (
              <>
                {/* MOBILE ACTIONS (sm:hidden) - Only Chỉnh sửa & Hủy đơn, NO print buttons */}
                <div className="sm:hidden pt-2 border-t border-stone-200/80">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditClick(selectedOrder)}
                      className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-[var(--brand)]/50 hover:bg-emerald-50/50 text-[var(--brand)] rounded-xl text-xs font-bold transition-colors shadow-2xs active:scale-98 cursor-pointer"
                    >
                      <Edit size={15} className="text-[var(--brand)]" />
                      <span>Chỉnh sửa</span>
                    </button>

                    {selectedOrder.status !== 'Đã huỷ' ? (
                      <button
                        type="button"
                        onClick={() => handleCancel(selectedOrder.id)}
                        className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50/80 hover:bg-red-100/80 text-red-600 border border-red-200 rounded-xl text-xs font-bold transition-colors shadow-2xs active:scale-98 cursor-pointer"
                      >
                        <XCircle size={15} className="text-red-500" />
                        <span>Hủy đơn</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-stone-100 text-stone-400 border border-stone-200 rounded-xl text-xs font-semibold cursor-not-allowed"
                      >
                        <XCircle size={15} className="text-stone-400" />
                        <span>Đã hủy</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* DESKTOP ACTIONS (hidden sm:flex) - Full action buttons including print */}
                <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditClick(selectedOrder)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                    >
                      <Edit size={14} className="text-[var(--accent)]" />
                      Chỉnh sửa
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReprint(selectedOrder.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--brand)]/40 hover:bg-emerald-50 text-[var(--brand)] rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                    >
                      <Printer size={14} className="text-[var(--brand)]" />
                      In lại tem
                    </button>

                    {CAN_PRINT_NO_PRICE && (
                    <button
                      type="button"
                      onClick={() => handleReprintNoPrice(selectedOrder.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--accent)]/60 hover:bg-amber-50 text-stone-800 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                      title="In tem không hiển thị giá tiền"
                    >
                      <Tag size={14} className="text-[var(--accent)]" />
                      Tem không giá
                    </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPreviewInvoiceOrder(selectedOrder)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                    >
                      <FileText size={14} className="text-[var(--brand)]" />
                      In hóa đơn
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedOrder.status !== 'Đã hoàn tất' && (
                      <button
                        type="button"
                        onClick={() => handleComplete(selectedOrder.id)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                      >
                        <CheckCircle size={14} />
                        Hoàn tất
                      </button>
                    )}

                    {selectedOrder.status !== 'Đã huỷ' && (
                      <button
                        type="button"
                        onClick={() => handleCancel(selectedOrder.id)}
                        className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      >
                        <XCircle size={14} />
                        Hủy đơn
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

          </div>
        </div>

        {/* Hidden Print Portals for Single Order View */}
        {printOrder && (
          <PrintPortal>
            {buildPrintLabels(printOrder, menuMap).map((lbl) => (
              <LabelTemplate
                key={lbl.id}
                labelData={lbl}
                isPreview={false}
                hidePrice={printHidePrice}
              />
            ))}
          </PrintPortal>
        )}

        {printInvoiceOrder && (
          <PrintPortal>
            <InvoiceTemplate order={printInvoiceOrder} isPreview={false} />
          </PrintPortal>
        )}

        {/* Edit Modals for Single Order View */}
        {confirmEditOrder && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl p-6 border border-amber-500/20 text-center animate-in fade-in zoom-in-95 duration-150">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-amber-50 text-amber-600 mb-4">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Cảnh báo chỉnh sửa</h3>
              <p className="text-sm text-gray-600 mb-6">Đơn đã hoàn tất, bạn vẫn muốn chỉnh sửa?</p>
              <div className="flex gap-3 justify-center">
                <button
                  type="button"
                  onClick={() => setConfirmEditOrder(null)}
                  className="flex-1 py-2 px-4 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 transition-colors text-xs text-center cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingOrder(confirmEditOrder);
                    setConfirmEditOrder(null);
                  }}
                  className="flex-1 py-2 px-4 rounded-lg bg-[var(--brand)] text-white font-semibold hover:bg-[var(--brand-dark)] transition-colors text-xs text-center font-bold cursor-pointer"
                >
                  Đồng ý
                </button>
              </div>
            </div>
          </div>
        )}

        {previewInvoiceOrder && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-[var(--cream)] rounded-2xl max-w-sm w-full shadow-2xl p-5 border border-[var(--brand)]/10 flex flex-col items-center animate-in fade-in zoom-in-95 duration-150">
              <h3 className="text-base font-bold text-[var(--brand)] mb-3 flex items-center gap-2">
                <Printer size={18} className="text-[var(--accent)]" />
                Xem trước Hóa đơn
              </h3>
              <div className="bg-white border border-[#2E2A26]/10 rounded-xl shadow-inner p-3 mb-4 max-h-[450px] overflow-y-auto w-full flex justify-center">
                <InvoiceTemplate order={previewInvoiceOrder} isPreview={true} />
              </div>
              <div className="flex justify-end gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceOrder(null)}
                  className="flex-1 py-2 px-3 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 transition-colors text-xs text-center font-bold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handlePrintImmediately(previewInvoiceOrder);
                    setPreviewInvoiceOrder(null);
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-[var(--brand)] text-white font-bold hover:bg-[var(--brand-dark)] transition-colors text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-transform cursor-pointer"
                >
                  <Printer size={14} />
                  In ngay
                </button>
              </div>
            </div>
          </div>
        )}

        {editingOrder && (
          <EditOrderModal
            order={editingOrder}
            onClose={() => setEditingOrder(null)}
            onSave={handleSaveEditOrder}
          />
        )}
      </div>
    );
  }

  // ==========================================
  // STANDARD ORDERS LIST VIEW
  // ==========================================
  return (
    <div className="p-2.5 sm:p-5 h-full flex flex-col max-w-6xl mx-auto w-full text-[#2E2A26]">
      
      {/* Top Header */}
      <div className="flex justify-between items-center gap-2 mb-2.5 sm:mb-4">
        <div>
          <h2 className="text-lg sm:text-2xl font-black text-[var(--brand)] tracking-tight">Quản lý Đơn hàng</h2>
          <p className="hidden sm:block text-xs text-stone-500 mt-0.5">Theo dõi, in tem, in hóa đơn và chỉnh sửa đơn hàng</p>
        </div>
        
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden xs:flex text-[11px] sm:text-xs bg-[var(--brand)]/10 text-[var(--brand)] font-bold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full select-none items-center gap-1.5">
            <Layers size={13} className="text-[var(--accent)]" />
            <span>Hiển thị: <strong>{totalItems}</strong> đơn</span>
          </div>
        </div>
      </div>

      {/* Filter Toolbar: Search + Status + Date Ranges */}
      <div className="bg-white p-2.5 sm:p-3 rounded-xl sm:rounded-2xl border border-stone-200/80 shadow-xs mb-2.5 sm:mb-4 flex flex-col gap-2 sm:gap-3">
        
        {/* Row 1: Search & Status Filter */}
        <div className="flex flex-col md:flex-row gap-2 sm:gap-2.5 items-stretch md:items-center">
          {/* Search Box */}
          <div className="relative flex-1">
            <input 
              type="text" 
              placeholder="Tìm mã đơn, tên món..." 
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-8 sm:pl-9 pr-7 sm:pr-8 py-1.5 sm:py-2 rounded-xl border border-stone-200 bg-stone-50/70 text-xs sm:text-sm text-[#2E2A26] outline-none focus:bg-white focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-all"
            />
            <Search className="absolute left-2.5 sm:left-3 top-2 sm:top-2.5 text-stone-400" size={15} />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1.5 text-xs text-stone-400 hover:text-stone-700 p-0.5"
              >
                &times;
              </button>
            )}
          </div>

          {/* Status Tabs */}
          <div className="flex gap-1 overflow-x-auto pb-0.5 md:pb-0 scrollbar-hide shrink-0">
            {['TẤT CẢ', 'Đang làm', 'Đã hoàn tất', 'Đã huỷ', ...(HAS_TABLES ? ['Chưa trả'] : [])].map(status => (
              <button
                key={status}
                onClick={() => handleStatusChange(status)}
                className={`whitespace-nowrap px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs rounded-lg sm:rounded-xl font-bold transition-all cursor-pointer ${
                  filterStatus === status 
                    ? 'bg-[var(--brand)] text-white shadow-xs' 
                    : 'bg-stone-100/80 text-stone-600 hover:bg-stone-200/70 border border-transparent'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Date Filters */}
        <div className="flex items-center gap-1 sm:gap-1.5 pt-1.5 sm:pt-2 border-t border-stone-100 text-[11px] sm:text-xs overflow-x-auto scrollbar-hide">
          <div className="flex items-center gap-1 text-stone-500 font-semibold mr-1 shrink-0">
            <Calendar size={13} className="text-[var(--accent)]" />
            <span className="hidden xs:inline">Thời gian:</span>
          </div>

          <button
            type="button"
            onClick={() => handleDateFilterChange('today')}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg font-bold whitespace-nowrap transition-colors ${
              dateFilter === 'today'
                ? 'bg-[var(--brand)] text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Hôm nay
          </button>

          <button
            type="button"
            onClick={() => handleDateFilterChange('7days')}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg font-bold whitespace-nowrap transition-colors ${
              dateFilter === '7days'
                ? 'bg-[var(--brand)] text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            7 ngày
          </button>

          <button
            type="button"
            onClick={() => handleDateFilterChange('30days')}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg font-bold whitespace-nowrap transition-colors ${
              dateFilter === '30days'
                ? 'bg-[var(--brand)] text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            30 ngày
          </button>

          <button
            type="button"
            onClick={() => handleDateFilterChange('all')}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg font-bold whitespace-nowrap transition-colors ${
              dateFilter === 'all'
                ? 'bg-[var(--brand)] text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Tất cả
          </button>

          <button
            type="button"
            onClick={() => handleDateFilterChange('custom')}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg font-bold whitespace-nowrap transition-colors ${
              dateFilter === 'custom'
                ? 'bg-[var(--brand)] text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Tùy chọn
          </button>

          {/* Custom Date Inputs if selected */}
          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1.5 ml-auto shrink-0 animate-in fade-in duration-100">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => { setCustomStartDate(e.target.value); setCurrentPage(1); }}
                className="px-2 py-0.5 text-[11px] rounded-md border border-stone-200 bg-stone-50 outline-none"
              />
              <span className="text-stone-400">-</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => { setCustomEndDate(e.target.value); setCurrentPage(1); }}
                className="px-2 py-0.5 text-[11px] rounded-md border border-stone-200 bg-stone-50 outline-none"
              />
            </div>
          )}
        </div>

      </div>

      {/* Orders List Container */}
      <div className="flex-1 overflow-y-auto bg-white rounded-xl sm:rounded-2xl shadow-xs border border-stone-200/80 p-2.5 sm:p-4 flex flex-col">
        
        {/* Loading skeleton placeholder if orders array is completely empty */}
        {(!orders || orders.length === 0) ? (
          <div className="space-y-3 py-6">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="animate-pulse bg-stone-100 h-20 rounded-xl border border-stone-200/60 p-4 flex justify-between items-center">
                <div className="space-y-2">
                  <div className="h-4 bg-stone-200 rounded w-32"></div>
                  <div className="h-3 bg-stone-200 rounded w-24"></div>
                </div>
                <div className="h-6 bg-stone-200 rounded w-20"></div>
              </div>
            ))}
          </div>
        ) : paginatedOrders.length === 0 ? (
          <div className="text-center py-16 text-stone-400 text-sm">
            <FileText size={32} className="mx-auto mb-2 opacity-40 text-[var(--brand)]" />
            Không tìm thấy đơn hàng nào phù hợp bộ lọc.
          </div>
        ) : (
          <div className="space-y-2.5 flex-1">
            {paginatedOrders.map(order => {
              const isExpanded = expandedOrderIds.has(order.id);
              const counts = getOrderProductionCounts(order.items, menuMap);
              const countBadgeText = formatOrderCountBadge(counts);
              const orderNoteText = order.orderNote || (order.note && !order.customerNote ? order.note : '');
              const merged = isOrderMerged(order);
              const hasMergedChildren = Boolean(order.mergedOrderIds && order.mergedOrderIds.length > 0);
              const isSelectedForMerge = selectedMergeOrderIds.includes(order.id);
              const mergeEligibility = isMergeMode ? getOrderMergeEligibility(order) : { eligible: true };

              return (
                <div 
                  key={order.id} 
                  className={`rounded-xl border transition-all duration-150 ${
                    isSelectedForMerge
                      ? 'border-[var(--accent)] bg-amber-50/30 ring-2 ring-[var(--accent)]/30 shadow-md'
                      : merged
                      ? 'border-stone-200 bg-stone-50/70 opacity-85'
                      : isExpanded 
                      ? 'border-[var(--brand)] bg-white shadow-md ring-1 ring-[var(--brand)]/10' 
                      : 'border-stone-200/80 bg-white hover:border-stone-300 shadow-xs'
                  }`}
                >
                  {/* Collapsed Header Bar */}
                  <div 
                    onClick={() => {
                      if (isMergeMode) {
                        handleToggleMergeSelect(order);
                      } else {
                        toggleOrderExpand(order.id);
                      }
                    }}
                    className="p-2.5 sm:p-3.5 cursor-pointer select-none hover:bg-stone-50/70 rounded-xl transition-colors"
                  >
                    {/* MOBILE CARD HEADER (2 tight, structured lines) */}
                    <div className="sm:hidden flex flex-col gap-1">
                      {/* Row 1: Checkbox (if Merge Mode) + Code + Status/Merged Badge + Total Price */}
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          {isMergeMode && (
                            <button
                              type="button"
                              onClick={(e) => handleToggleMergeSelect(order, e)}
                              disabled={!mergeEligibility.eligible && !isSelectedForMerge}
                              className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                                isSelectedForMerge
                                  ? 'bg-[var(--brand)] border-[var(--brand)] text-white'
                                  : mergeEligibility.eligible
                                  ? 'bg-white border-stone-300 hover:border-[var(--brand)]'
                                  : 'bg-stone-100 border-stone-200 text-stone-300 cursor-not-allowed'
                              }`}
                              title={mergeEligibility.reason || 'Chọn đơn để gộp'}
                            >
                              {isSelectedForMerge && <Check size={13} strokeWidth={3} />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedOrderId(order.id);
                            }}
                            className="font-mono font-black text-sm text-[var(--brand)] uppercase tracking-wide flex items-center gap-1 hover:text-[var(--accent)] transition-colors p-0.5 rounded cursor-pointer"
                            title="Xem riêng đơn để chụp bill"
                          >
                            <span>{order.code}</span>
                            <Eye size={13} className="text-[var(--accent)]" />
                          </button>
                          {order.tableId && (
                              <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--brand)]/10 text-[var(--brand)] normal-case tracking-normal">Bàn {order.tableId}</span>
                            )}
                            {!isOrderPaid(order) && order.status !== 'Đã huỷ' && (
                              <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 normal-case tracking-normal">Chưa trả</span>
                            )}

                          {merged && order.mergedIntoOrderId ? (
                            <button
                              type="button"
                              onClick={(e) => handleJumpToOrderCode(order.mergedIntoOrderId || '', e)}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 hover:bg-stone-300 text-stone-800 border border-stone-300 inline-flex items-center gap-1 cursor-pointer"
                              title={`Bấm để mở đơn chính ${order.mergedIntoOrderId}`}
                            >
                              <GitMerge size={11} className="text-[var(--brand)]" />
                              <span>Đã gộp vào {order.mergedIntoOrderId}</span>
                            </button>
                          ) : (
                            <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider ${
                              order.status === 'Đang làm' ? 'bg-amber-100 text-amber-900 border border-amber-200' :
                              order.status === 'Đã hoàn tất' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' :
                              'bg-red-100 text-red-900 border border-red-200'
                            }`}>
                              {order.status}
                            </span>
                          )}

                          {hasMergedChildren && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20 inline-flex items-center gap-1">
                              <GitMerge size={10} className="text-[var(--accent)]" />
                              <span>Gộp từ: {order.mergedOrderIds!.join(', ')}</span>
                            </span>
                          )}
                        </div>
                        <span className={`text-sm font-black font-mono shrink-0 pl-2 ${
                          merged ? 'text-stone-400 line-through' : 'text-[var(--brand)]'
                        }`}>
                          {formatCurrency(order.total || 0)}
                        </span>
                      </div>

                      {/* Row 2: Time, Date, Item Count, Payment & Chevron */}
                      <div className="flex items-center justify-between text-[11px] text-stone-500 font-medium pt-0.5">
                        <div className="flex items-center gap-1.5 truncate">
                          <span>{formatDate(order.createdAt)}</span>
                          <span className="text-stone-300">•</span>
                          <span className="text-[var(--accent-dark)] font-semibold">{countBadgeText}</span>
                          {order.paymentMethod && (
                            <>
                              <span className="text-stone-300">•</span>
                              <span className="text-stone-600 font-medium">{order.paymentMethod}</span>
                            </>
                          )}
                        </div>
                        <div className="text-stone-400 pl-1 shrink-0">
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </div>
                      </div>
                    </div>

                    {/* DESKTOP CARD HEADER (Horizontal flex row) */}
                    <div className="hidden sm:flex justify-between items-center gap-3">
                      {/* Left: Checkbox (if Merge Mode), Code, Status, Date, Quick Focus Button */}
                      <div className="flex items-center gap-3 min-w-0">
                        {isMergeMode && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleMergeSelect(order, e)}
                            disabled={!mergeEligibility.eligible && !isSelectedForMerge}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                              isSelectedForMerge
                                ? 'bg-[var(--brand)] border-[var(--brand)] text-white shadow-2xs'
                                : mergeEligibility.eligible
                                ? 'bg-white border-stone-300 hover:border-[var(--brand)]'
                                : 'bg-stone-100 border-stone-200 text-stone-300 cursor-not-allowed'
                            }`}
                            title={mergeEligibility.reason || 'Chọn đơn để gộp'}
                          >
                            {isSelectedForMerge && <Check size={14} strokeWidth={3} />}
                          </button>
                        )}

                        <div className="flex flex-col">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedOrderId(order.id);
                              }}
                              className="font-mono font-black text-base sm:text-lg text-[var(--brand)] uppercase tracking-wide hover:text-[var(--accent)] transition-colors cursor-pointer"
                              title="Xem riêng đơn để chụp bill"
                            >
                              {order.code}
                            </button>
                            {order.tableId && (
                              <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--brand)]/10 text-[var(--brand)] normal-case tracking-normal">Bàn {order.tableId}</span>
                            )}
                            {!isOrderPaid(order) && order.status !== 'Đã huỷ' && (
                              <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 normal-case tracking-normal">Chưa trả</span>
                            )}

                            {merged && order.mergedIntoOrderId ? (
                              <button
                                type="button"
                                onClick={(e) => handleJumpToOrderCode(order.mergedIntoOrderId || '', e)}
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-200 hover:bg-stone-300 text-stone-800 border border-stone-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title={`Bấm để xem đơn chính ${order.mergedIntoOrderId}`}
                              >
                                <GitMerge size={12} className="text-[var(--brand)]" />
                                <span>Đã gộp vào {order.mergedIntoOrderId}</span>
                              </button>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                order.status === 'Đang làm' ? 'bg-amber-100 text-amber-900 border border-amber-200' :
                                order.status === 'Đã hoàn tất' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' :
                                'bg-red-100 text-red-900 border border-red-200'
                              }`}>
                                {order.status}
                              </span>
                            )}

                            {hasMergedChildren && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20 inline-flex items-center gap-1">
                                <GitMerge size={12} className="text-[var(--accent)]" />
                                <span>Đơn này đã gộp từ: {order.mergedOrderIds!.join(', ')}</span>
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedOrderId(order.id);
                              }}
                              className="flex items-center gap-1 text-[11px] font-bold text-[var(--brand)] bg-[var(--brand)]/10 hover:bg-[var(--brand)]/20 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                              title="Xem riêng đơn để chụp bill"
                            >
                              <Eye size={12} className="text-[var(--accent)]" />
                              <span>Xem riêng</span>
                            </button>
                          </div>
                          <div className="text-[11px] text-stone-500 font-medium mt-0.5 flex items-center gap-2">
                            <span>{formatDate(order.createdAt)}</span>
                            {isMergeMode && !mergeEligibility.eligible && mergeEligibility.reason && (
                              <span className="text-amber-700 font-semibold">• {mergeEligibility.reason}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Items Count, Payment, Total & Expand Button */}
                      <div className="flex items-center justify-end gap-3 sm:gap-4 shrink-0">
                        <div className="flex items-center gap-2">
                          <span className="bg-[var(--accent)]/10 text-[var(--accent-dark)] border border-[var(--accent)]/30 px-2 py-0.5 rounded-full text-[11px] font-bold">
                            {countBadgeText}
                          </span>
                          {order.paymentMethod && (
                            <span className="bg-stone-100 text-stone-700 border border-stone-200 px-2 py-0.5 rounded-md text-[10px] font-bold">
                              {order.paymentMethod}
                            </span>
                          )}
                        </div>

                        <div className="text-right">
                          <span className={`text-base sm:text-lg font-black font-mono block ${
                            merged ? 'text-stone-400 line-through' : 'text-[var(--brand)]'
                          }`}>
                            {formatCurrency(order.total || 0)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleOrderExpand(order.id);
                          }}
                          aria-label="Toggle details"
                          className={`p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition-colors ${
                            isExpanded ? 'bg-stone-100 text-[var(--brand)]' : ''
                          }`}
                        >
                          {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </button>
                      </div>
                    </div>

                  </div>

                  {/* Expanded Section (Rendered only when active) */}
                  {isExpanded && (
                    <div className="px-2.5 pb-2.5 sm:px-4 sm:pb-4 pt-1 border-t border-dashed border-stone-200/80 bg-stone-50/40 rounded-b-xl animate-in fade-in slide-in-from-top-1 duration-150">
                      
                      {/* Merged Secondary Order Callout */}
                      {merged && order.mergedIntoOrderId && (
                        <div className="mt-1.5 mb-2 p-2.5 rounded-xl bg-stone-200/70 border border-stone-300 text-stone-800 text-xs flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <GitMerge size={14} className="text-[var(--brand)] shrink-0" />
                            <span>
                              Đơn này đã được gộp vào đơn chính{' '}
                              <button
                                type="button"
                                onClick={(e) => handleJumpToOrderCode(order.mergedIntoOrderId || '', e)}
                                className="font-mono font-black text-[var(--brand)] underline hover:text-[var(--accent)] cursor-pointer"
                              >
                                {order.mergedIntoOrderId}
                              </button>
                              {' '}— Không tính trùng doanh thu hoặc số đơn bán.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleJumpToOrderCode(order.mergedIntoOrderId || '', e)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--brand)] text-white font-bold text-[11px] hover:bg-[var(--brand-dark)] transition-colors inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Xem đơn {order.mergedIntoOrderId}</span>
                            <ArrowRight size={12} />
                          </button>
                        </div>
                      )}

                      {/* Primary Merged Order Metadata Callout */}
                      {hasMergedChildren && (
                        <div className="mt-1.5 mb-2 p-2.5 rounded-xl bg-[var(--brand)]/8 border border-[var(--brand)]/20 text-[var(--brand)] text-xs flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <GitMerge size={14} className="text-[var(--accent)] shrink-0" />
                            <span className="font-bold">Đơn này đã gộp từ:</span>
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                              {order.mergedOrderIds!.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={(e) => handleJumpToOrderCode(code, e)}
                                  className="px-2 py-0.5 rounded-md bg-white border border-[var(--brand)]/30 font-mono font-black text-[var(--brand)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                                  title={`Bấm để xem lịch sử đơn ${code}`}
                                >
                                  {code}
                                </button>
                              ))}
                            </div>
                          </div>
                          {order.mergedOrderHistory && order.mergedOrderHistory.length > 0 && (
                            <div className="text-[11px] text-stone-600 pl-5 flex flex-wrap gap-x-3 gap-y-0.5">
                              {order.mergedOrderHistory.map(snap => (
                                <span key={snap.id}>
                                  • <strong>{snap.code}</strong>: {formatCurrency(snap.total)}
                                  {snap.billDiscountAmount ? ` (giảm ${formatCurrency(snap.billDiscountAmount)})` : ''}
                                  {snap.paymentMethod ? ` - ${snap.paymentMethod}` : ''}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Order-level Badges & Callout */}
                      <div className="flex flex-wrap items-center gap-1.5 mb-2 pt-1 text-xs">
                        {order.paymentMethod && (
                          <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold px-2 py-0.5 rounded text-[11px]">
                            TT: {order.paymentMethod}
                          </span>
                        )}
                        {order.billDiscountAmount && order.billDiscountAmount > 0 ? (
                          <span className="bg-amber-50 text-amber-800 border border-amber-200 font-bold px-2 py-0.5 rounded text-[11px]">
                            Giảm đơn: -{formatCurrency(order.billDiscountAmount)}
                          </span>
                        ) : null}
                        {order.billSurcharge && order.billSurcharge > 0 ? (
                          <span className="bg-stone-100 text-stone-700 border border-stone-200 font-bold px-2 py-0.5 rounded text-[11px]">
                            Phụ thu: +{formatCurrency(order.billSurcharge)}
                          </span>
                        ) : null}
                      </div>

                      {orderNoteText && (
                        <div className="text-[11px] sm:text-xs text-amber-950 bg-amber-50/90 p-2 sm:p-2.5 rounded-lg sm:rounded-xl border border-amber-200/80 mb-2 font-medium flex items-start gap-1.5">
                          <strong className="text-amber-900 shrink-0">Ghi chú:</strong>
                          <span>{orderNoteText}</span>
                        </div>
                      )}

                      {/* Item Details List */}
                      <div className="space-y-1.5 mb-2 sm:mb-4 bg-white p-2.5 sm:p-3 rounded-xl border border-stone-200/60 divide-y divide-stone-100">
                        {(order.items || []).map((item, idx) => {
                          const desc = item.description || getComboDescription({ id: item.menuItemId, name: item.name });
                          return (
                            <div key={item.id || idx} className="pt-1.5 first:pt-0 flex justify-between items-start text-xs sm:text-sm">
                              <div className="flex-1 min-w-0 pr-2">
                                <div className="font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{item.name}</span>
                                  {item.size && item.size !== 'None' && (
                                    <span className="bg-[var(--brand)]/10 text-[var(--brand)] text-[10px] font-bold px-1.5 py-0.2 rounded">
                                      Size {item.size}
                                    </span>
                                  )}
                                  <span className="text-stone-500 font-semibold text-xs">
                                    x{item.quantity || 1}
                                  </span>
                                </div>
                                {desc && (
                                  <div className="text-[11px] text-stone-500 font-medium mt-0.5 leading-snug">
                                    {desc}
                                  </div>
                                )}
                                {item.note && (
                                  <div className="text-[10px] sm:text-[11px] text-stone-600 italic mt-0.5 bg-stone-50 px-1.5 py-0.2 rounded inline-block">
                                    Ghi chú: {item.note}
                                  </div>
                                )}
                              </div>
                              <div className="font-mono font-bold text-stone-900 text-right shrink-0 text-xs sm:text-sm">
                                {formatCurrency((item.price || 0) * (item.quantity || 1))}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {!merged && (
                        <>
                          {/* MOBILE ACTION BUTTONS (Single Compact Row: Chỉnh sửa & Hủy đơn) */}
                          <div className="sm:hidden pt-1.5 border-t border-stone-200/60">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditClick(order)}
                                className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-[var(--brand)]/50 hover:bg-emerald-50/50 text-[var(--brand)] rounded-xl text-xs font-bold transition-colors shadow-2xs active:scale-98"
                              >
                                <Edit size={15} className="text-[var(--brand)]" />
                                <span>Chỉnh sửa</span>
                              </button>

                              {order.status !== 'Đã huỷ' ? (
                                <button
                                  type="button"
                                  onClick={() => handleCancel(order.id)}
                                  className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-red-50/80 hover:bg-red-100/80 text-red-600 border border-red-200 rounded-xl text-xs font-bold transition-colors shadow-2xs active:scale-98"
                                >
                                  <XCircle size={15} className="text-red-500" />
                                  <span>Hủy đơn</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 bg-stone-100 text-stone-400 border border-stone-200 rounded-xl text-xs font-semibold cursor-not-allowed"
                                >
                                  <XCircle size={15} className="text-stone-400" />
                                  <span>Đã hủy</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* DESKTOP ACTION BUTTONS TOOLBAR */}
                          <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200/60">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedOrderId(order.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--brand)]/10 hover:bg-[var(--brand)]/20 text-[var(--brand)] rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                                title="Xem riêng đơn để chụp bill"
                              >
                                <Eye size={14} className="text-[var(--accent)]" />
                                Xem riêng
                              </button>

                              <button
                                type="button"
                                onClick={() => handleEditClick(order)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                              >
                                <Edit size={14} className="text-[var(--accent)]" />
                                Chỉnh sửa
                              </button>

                              <button
                                type="button"
                                onClick={() => handleReprint(order.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--brand)]/40 hover:bg-emerald-50 text-[var(--brand)] rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                              >
                                <Printer size={14} className="text-[var(--brand)]" />
                                In lại tem
                              </button>

                              {CAN_PRINT_NO_PRICE && (
                              <button
                                type="button"
                                onClick={() => handleReprintNoPrice(order.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--accent)]/60 hover:bg-amber-50 text-stone-800 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                                title="In tem không hiển thị giá tiền"
                              >
                                <Tag size={14} className="text-[var(--accent)]" />
                                Tem không giá
                              </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setPreviewInvoiceOrder(order)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                              >
                                <FileText size={14} className="text-[var(--brand)]" />
                                In hóa đơn
                              </button>
                            </div>

                            {/* Status Change Quick Actions */}
                            <div className="flex items-center gap-2">
                              {order.status !== 'Đã hoàn tất' && (
                                <button
                                  type="button"
                                  onClick={() => handleComplete(order.id)}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs cursor-pointer"
                                >
                                  <CheckCircle size={14} />
                                  Hoàn tất
                                </button>
                              )}

                              {order.status !== 'Đã huỷ' && (
                                <button
                                  type="button"
                                  onClick={() => handleCancel(order.id)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                >
                                  <XCircle size={14} />
                                  Hủy đơn
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}

                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-auto border-t border-stone-100 text-xs">
            <div className="text-stone-500 font-medium">
              Hiển thị <strong>{(safeCurrentPage - 1) * ITEMS_PER_PAGE + 1}</strong> - <strong>{Math.min(safeCurrentPage * ITEMS_PER_PAGE, totalItems)}</strong> trong tổng số <strong>{totalItems}</strong> đơn
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-stone-700 font-bold hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={14} /> Trước
              </button>

              <div className="flex items-center gap-1 px-2 font-mono font-bold text-stone-800">
                <span>{safeCurrentPage}</span>
                <span className="text-stone-400">/</span>
                <span>{totalPages}</span>
              </div>

              <button
                type="button"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-stone-700 font-bold hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Sau <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Hidden Print Portals */}
      {printOrder && (
        <PrintPortal>
          {buildPrintLabels(printOrder, menuMap).map((lbl) => (
            <LabelTemplate
              key={lbl.id}
              labelData={lbl}
              isPreview={false}
              hidePrice={printHidePrice}
            />
          ))}
        </PrintPortal>
      )}

      {printInvoiceOrder && (
        <PrintPortal>
          <InvoiceTemplate order={printInvoiceOrder} isPreview={false} />
        </PrintPortal>
      )}

      {/* Warning Confirmation Modal for Completed Order Edit */}
      {confirmEditOrder && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl p-6 border border-amber-500/20 text-center animate-in fade-in zoom-in-95 duration-150">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-amber-50 text-amber-600 mb-4">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Cảnh báo chỉnh sửa</h3>
            <p className="text-sm text-gray-600 mb-6">Đơn đã hoàn tất, bạn vẫn muốn chỉnh sửa?</p>
            <div className="flex gap-3 justify-center">
              <button
                type="button"
                onClick={() => setConfirmEditOrder(null)}
                className="flex-1 py-2 px-4 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 transition-colors text-xs text-center"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingOrder(confirmEditOrder);
                  setConfirmEditOrder(null);
                }}
                className="flex-1 py-2 px-4 rounded-lg bg-[var(--brand)] text-white font-semibold hover:bg-[var(--brand-dark)] transition-colors text-xs text-center font-bold"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Invoice Preview Modal */}
      {previewInvoiceOrder && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--cream)] rounded-2xl max-w-sm w-full shadow-2xl p-5 border border-[var(--brand)]/10 flex flex-col items-center animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-[var(--brand)] mb-3 flex items-center gap-2">
              <Printer size={18} className="text-[var(--accent)]" />
              Xem trước Hóa đơn
            </h3>
            
            <div className="bg-white border border-[#2E2A26]/10 rounded-xl shadow-inner p-3 mb-4 max-h-[450px] overflow-y-auto w-full flex justify-center">
              <InvoiceTemplate order={previewInvoiceOrder} isPreview={true} />
            </div>

            <div className="flex justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setPreviewInvoiceOrder(null)}
                className="flex-1 py-2 px-3 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 transition-colors text-xs text-center font-bold"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePrintImmediately(previewInvoiceOrder);
                  setPreviewInvoiceOrder(null);
                }}
                className="flex-1 py-2 px-3 rounded-lg bg-[var(--brand)] text-white font-bold hover:bg-[var(--brand-dark)] transition-colors text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-transform"
              >
                <Printer size={14} />
                In ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modern High-Performance Edit Order Modal */}
      {editingOrder && (
        <EditOrderModal
          order={editingOrder}
          onClose={() => setEditingOrder(null)}
          onSave={handleSaveEditOrder}
        />
      )}

    </div>
  );
}
