import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Coffee, 
  UtensilsCrossed, 
  ArrowUpDown, 
  ArrowUp, 
  ArrowDown, 
  Search, 
  PieChart, 
  Layers, 
  DollarSign
} from 'lucide-react';
import { formatCurrency } from '../utils';

export interface DetailedCategoryItem {
  name: string;
  isFood: boolean;
  category: string;
  qty: number;
  revenue: number;
  sizeM: number;
  sizeL: number;
  sizeOther: number;
}

interface ReportCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'DRINK' | 'FOOD';
  dateFilterLabel: string;
  totalQuantity: number;
  totalRevenue: number;
  items: DetailedCategoryItem[];
}

type SortField = 'qty' | 'revenue' | 'name';
type SortOrder = 'asc' | 'desc';

export default function ReportCategoryModal({
  isOpen,
  onClose,
  type,
  dateFilterLabel,
  totalQuantity,
  totalRevenue,
  items
}: ReportCategoryModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<SortField>('qty');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  // Handle ESC key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock background body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Reset search and sort when opened
  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setSortField('qty');
      setSortOrder('desc');
    }
  }, [isOpen, type]);

  const isDrink = type === 'DRINK';
  const unitLabel = isDrink ? 'ly' : 'món';
  const modalTitle = isDrink ? 'CHI TIẾT ĐỒ UỐNG BÁN RA' : 'CHI TIẾT ĐỒ ĂN BÁN RA';
  const themeBgColor = isDrink ? 'bg-[var(--brand)]' : 'bg-[var(--accent)]';
  const themeTextColor = isDrink ? 'text-[var(--brand)]' : 'text-[var(--accent)]';
  const themeBadgeBg = isDrink ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200';

  // Filter & Sort Items
  const processedItems = useMemo(() => {
    let result = [...items];

    // Search filter
    const cleanSearch = searchTerm.trim().toLowerCase();
    if (cleanSearch) {
      result = result.filter(item => 
        (item.name || '').toLowerCase().includes(cleanSearch) ||
        (item.category || '').toLowerCase().includes(cleanSearch)
      );
    }

    // Sort
    result.sort((a, b) => {
      if (sortField === 'qty') {
        const diff = a.qty - b.qty;
        if (diff !== 0) return sortOrder === 'desc' ? -diff : diff;
        return sortOrder === 'desc' ? b.revenue - a.revenue : a.revenue - b.revenue;
      }
      if (sortField === 'revenue') {
        const diff = a.revenue - b.revenue;
        if (diff !== 0) return sortOrder === 'desc' ? -diff : diff;
        return sortOrder === 'desc' ? b.qty - a.qty : a.qty - b.qty;
      }
      if (sortField === 'name') {
        const comp = a.name.localeCompare(b.name, 'vi');
        return sortOrder === 'desc' ? -comp : comp;
      }
      return 0;
    });

    return result;
  }, [items, searchTerm, sortField, sortOrder]);

  if (!isOpen) return null;

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {/* Modal Card */}
      <div 
        className="w-full sm:max-w-4xl max-h-[90vh] sm:max-h-[85vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-3 sm:zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="px-4 sm:px-6 py-4 bg-[var(--cream-light)] border-b border-stone-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl ${isDrink ? 'bg-[var(--brand)] text-[var(--cream)]' : 'bg-[var(--accent)] text-white'} flex items-center justify-center shadow-xs shrink-0`}>
              {isDrink ? <Coffee size={20} /> : <UtensilsCrossed size={20} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-[var(--brand)] tracking-tight truncate flex items-center gap-2">
                {modalTitle}
              </h2>
              <div className="flex items-center gap-2 text-xs text-stone-500 mt-0.5">
                <span>Khoảng thời gian:</span>
                <span className="font-bold text-[var(--brand)] bg-stone-200/80 px-2 py-0.5 rounded-md text-[11px]">
                  {dateFilterLabel}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-stone-200/60 hover:bg-stone-300/80 text-stone-600 hover:text-stone-900 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title="Đóng (ESC)"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        {/* Compact Summary KPI Strip */}
        <div className="px-4 sm:px-6 py-3 bg-stone-50/80 border-b border-stone-200 shrink-0">
          <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
            
            {/* Tile 1: Total Quantity */}
            <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-stone-200 shadow-2xs flex flex-col justify-center">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase text-stone-500 tracking-wider">
                {isDrink ? 'Tổng số ly bán' : 'Tổng số món bán'}
              </span>
              <div className={`text-base sm:text-xl font-black font-mono tracking-tight mt-0.5 ${themeTextColor}`}>
                {totalQuantity} <span className="text-xs sm:text-sm font-semibold text-stone-500">{unitLabel}</span>
              </div>
            </div>

            {/* Tile 2: Total Revenue */}
            <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-stone-200 shadow-2xs flex flex-col justify-center">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase text-stone-500 tracking-wider">
                {isDrink ? 'Doanh thu nước' : 'Doanh thu đồ ăn'}
              </span>
              <div className="text-base sm:text-xl font-black font-mono tracking-tight mt-0.5 text-[var(--brand)] truncate">
                {formatCurrency(totalRevenue)}
              </div>
            </div>

            {/* Tile 3: Distinct Products Count */}
            <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-stone-200 shadow-2xs flex flex-col justify-center">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase text-stone-500 tracking-wider">
                {isDrink ? 'Số loại đồ uống' : 'Số loại món'}
              </span>
              <div className="text-base sm:text-xl font-black font-mono tracking-tight mt-0.5 text-stone-800">
                {items.length} <span className="text-xs sm:text-sm font-semibold text-stone-500">loại</span>
              </div>
            </div>

          </div>
        </div>

        {/* Search & Sort Controls Bar */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-stone-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              placeholder={`Tìm nhanh tên ${isDrink ? 'đồ uống' : 'món ăn'}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-8 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50/60 focus:bg-white focus:border-[var(--accent)] outline-none text-stone-800"
            />
            <Search size={14} className="absolute left-2.5 top-2 text-stone-400" />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1.5 text-xs text-stone-400 hover:text-stone-700"
              >
                &times;
              </button>
            )}
          </div>

          <div className="text-[11px] text-stone-400 text-right font-medium self-end sm:self-center">
            Hiển thị <strong className="text-stone-700">{processedItems.length}</strong> / {items.length} sản phẩm
          </div>
        </div>

        {/* Scrollable Body: Table on Desktop, Cards on Mobile */}
        <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
          
          {processedItems.length === 0 ? (
            <div className="p-12 text-center text-stone-400 flex flex-col items-center justify-center">
              <PieChart size={36} className="text-stone-300 mb-2" />
              <p className="text-sm font-medium">
                {searchTerm 
                  ? `Không tìm thấy sản phẩm nào khớp với "${searchTerm}"`
                  : `Chưa có ${isDrink ? 'đồ uống' : 'món ăn'} nào bán ra trong khoảng thời gian này.`
                }
              </p>
            </div>
          ) : (
            <>
              {/* DESKTOP TABLE VIEW (hidden on small mobile) */}
              <div className="hidden sm:block">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-stone-100/90 backdrop-blur-xs z-10">
                    <tr className="border-b border-stone-200 text-stone-600 font-bold uppercase text-[11px] tracking-wider select-none">
                      <th className="p-3 pl-5 w-12 text-center">#</th>
                      
                      {/* Column: Tên món */}
                      <th 
                        className="p-3 cursor-pointer hover:text-[var(--brand)] transition-colors"
                        onClick={() => handleSort('name')}
                      >
                        <div className="flex items-center gap-1">
                          <span>Tên món</span>
                          {sortField === 'name' ? (
                            sortOrder === 'desc' ? <ArrowDown size={13} className="text-[var(--accent)]" /> : <ArrowUp size={13} className="text-[var(--accent)]" />
                          ) : (
                            <ArrowUpDown size={12} className="text-stone-400" />
                          )}
                        </div>
                      </th>

                      {/* Column: Số lượng */}
                      <th 
                        className="p-3 text-center w-28 cursor-pointer hover:text-[var(--brand)] transition-colors"
                        onClick={() => handleSort('qty')}
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span>Số lượng</span>
                          {sortField === 'qty' ? (
                            sortOrder === 'desc' ? <ArrowDown size={13} className="text-[var(--accent)]" /> : <ArrowUp size={13} className="text-[var(--accent)]" />
                          ) : (
                            <ArrowUpDown size={12} className="text-stone-400" />
                          )}
                        </div>
                      </th>

                      {/* Column: Tỷ lệ SL */}
                      <th className="p-3 text-right w-36">
                        <span>Tỷ lệ SL</span>
                      </th>

                      {/* Column: Doanh thu */}
                      <th 
                        className="p-3 text-right w-36 cursor-pointer hover:text-[var(--brand)] transition-colors"
                        onClick={() => handleSort('revenue')}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Doanh thu</span>
                          {sortField === 'revenue' ? (
                            sortOrder === 'desc' ? <ArrowDown size={13} className="text-[var(--accent)]" /> : <ArrowUp size={13} className="text-[var(--accent)]" />
                          ) : (
                            <ArrowUpDown size={12} className="text-stone-400" />
                          )}
                        </div>
                      </th>

                      {/* Column: Tỷ trọng DT */}
                      <th className="p-3 text-right pr-5 w-28">
                        <span>Tỷ trọng DT</span>
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-stone-100 font-sans">
                    {processedItems.map((item, index) => {
                      const qtyRatio = totalQuantity > 0 ? (item.qty / totalQuantity) * 100 : 0;
                      const revRatio = totalRevenue > 0 ? (item.revenue / totalRevenue) * 100 : 0;
                      
                      // Size breakdown calculation
                      const hasM = item.sizeM > 0;
                      const hasL = item.sizeL > 0;
                      const hasMultipleSizes = (hasM && hasL) || (hasM && item.sizeOther > 0) || (hasL && item.sizeOther > 0);
                      const sizeBreakdownText = hasMultipleSizes 
                        ? [hasM ? `M: ${item.sizeM}` : '', hasL ? `L: ${item.sizeL}` : '', item.sizeOther > 0 ? `Khác: ${item.sizeOther}` : ''].filter(Boolean).join('  |  ')
                        : (hasM ? `Size M: ${item.sizeM}` : (hasL ? `Size L: ${item.sizeL}` : ''));

                      return (
                        <tr key={item.name} className="hover:bg-stone-50/90 transition-colors">
                          
                          {/* Rank / Index */}
                          <td className="p-3 pl-5 text-center text-xs font-bold text-stone-400 font-mono">
                            {index + 1}
                          </td>

                          {/* Item Name & Size breakdown */}
                          <td className="p-3">
                            <div className="font-bold text-stone-900 text-sm">
                              {item.name}
                            </div>
                            {sizeBreakdownText && (
                              <div className="text-[11px] font-semibold text-stone-500 font-mono mt-0.5">
                                {sizeBreakdownText}
                              </div>
                            )}
                          </td>

                          {/* Quantity */}
                          <td className="p-3 text-center font-bold text-stone-800 font-mono text-sm">
                            {item.qty} <span className="text-xs font-normal text-stone-500">{unitLabel}</span>
                          </td>

                          {/* Quantity Ratio + Progress bar */}
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-xs font-mono font-bold text-stone-700 min-w-[42px] text-right">
                                {qtyRatio.toFixed(1)}%
                              </span>
                              <div className="w-16 h-2 bg-stone-100 rounded-full overflow-hidden shrink-0 border border-stone-200/80">
                                <div 
                                  className={`h-full ${themeBgColor}`}
                                  style={{ width: `${Math.min(100, Math.max(0, qtyRatio))}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* Revenue */}
                          <td className="p-3 text-right font-mono font-bold text-[var(--brand)] text-sm">
                            {formatCurrency(item.revenue)}
                          </td>

                          {/* Revenue Percentage */}
                          <td className="p-3 text-right pr-5 font-mono font-bold text-stone-800 text-xs">
                            <span className={`inline-block px-1.5 py-0.5 rounded-md font-bold text-[11px] ${
                              revRatio >= 15 ? (isDrink ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900') : 'text-stone-600'
                            }`}>
                              {revRatio.toFixed(1)}%
                            </span>
                          </td>

                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* MOBILE CARD LIST VIEW (visible on small mobile screens) */}
              <div className="block sm:hidden p-3 space-y-2.5">
                {processedItems.map((item, index) => {
                  const qtyRatio = totalQuantity > 0 ? (item.qty / totalQuantity) * 100 : 0;
                  const revRatio = totalRevenue > 0 ? (item.revenue / totalRevenue) * 100 : 0;
                  
                  const hasM = item.sizeM > 0;
                  const hasL = item.sizeL > 0;
                  const hasMultipleSizes = (hasM && hasL) || (hasM && item.sizeOther > 0) || (hasL && item.sizeOther > 0);
                  const sizeBreakdownText = hasMultipleSizes 
                    ? [hasM ? `M: ${item.sizeM}` : '', hasL ? `L: ${item.sizeL}` : '', item.sizeOther > 0 ? `Khác: ${item.sizeOther}` : ''].filter(Boolean).join(' · ')
                    : (hasM ? `Size M: ${item.sizeM}` : (hasL ? `Size L: ${item.sizeL}` : ''));

                  return (
                    <div key={item.name} className="bg-white p-3 rounded-2xl border border-stone-200 shadow-2xs flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-stone-100 text-stone-500 text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <h4 className="font-bold text-stone-900 text-xs leading-snug">
                              {item.name}
                            </h4>
                            {sizeBreakdownText && (
                              <p className="text-[10px] text-stone-500 font-mono mt-0.5">
                                {sizeBreakdownText}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-black text-[var(--brand)] font-mono">
                            {formatCurrency(item.revenue)}
                          </div>
                          <div className="text-[10px] font-bold text-stone-500 font-mono">
                            {revRatio.toFixed(1)}% DT
                          </div>
                        </div>
                      </div>

                      {/* Quantity & Progress bar */}
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 text-[11px]">
                        <span className="font-mono font-bold text-stone-700">
                          {item.qty} {unitLabel} <span className="text-stone-400 font-normal">({qtyRatio.toFixed(1)}%)</span>
                        </span>
                        
                        <div className="w-24 h-1.5 bg-stone-100 rounded-full overflow-hidden border border-stone-200/60">
                          <div 
                            className={`h-full ${themeBgColor}`}
                            style={{ width: `${Math.min(100, Math.max(0, qtyRatio))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

        </div>

        {/* Modal Footer Summary */}
        <div className="px-4 sm:px-6 py-3 bg-[var(--cream-light)] border-t border-stone-200 flex items-center justify-between text-xs text-stone-600 shrink-0">
          <div className="flex items-center gap-1.5 font-medium">
            <span>Tổng cộng:</span>
            <strong className="font-mono text-stone-900 font-bold">{totalQuantity} {unitLabel}</strong>
          </div>
          <div className="flex items-center gap-1.5 font-medium">
            <span>Tổng doanh thu:</span>
            <strong className="font-mono text-[var(--brand)] font-bold text-sm">{formatCurrency(totalRevenue)}</strong>
          </div>
        </div>

      </div>
    </div>
  );
}
