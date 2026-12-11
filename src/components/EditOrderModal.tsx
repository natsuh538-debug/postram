import React, { useState, useMemo } from 'react';
import { Order, CartItem, MenuItem, Size, ToppingItem } from '../types';
import { useAppStore } from '../store';
import { formatCurrency, getComboDescription, getDefaultItemNote, supportsHotOptionCategory, HOT_DRINK_SURCHARGE } from '../utils';
import { X, Plus, Minus, Trash2, Search, Edit, Tag, CreditCard, FileText, Sparkles, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { v4 as uuidv4 } from 'uuid';
import ProductModal from './ProductModal';

interface EditOrderModalProps {
  order: Order;
  onClose: () => void;
  onSave: (updatedOrder: Order) => void;
}

import { CATEGORIES as MENU_CATEGORIES } from '../data';
const CATEGORIES = ['TẤT CẢ', ...MENU_CATEGORIES];

export function EditOrderModal({ order, onClose, onSave }: EditOrderModalProps) {
  const { menu } = useAppStore();

  // Local draft state initialized with deep clone
  const [draftOrder, setDraftOrder] = useState<Order>(() => JSON.parse(JSON.stringify(order)));

  // Menu Search & Filter in right column
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('TẤT CẢ');
  const [modalProduct, setModalProduct] = useState<MenuItem | null>(null);

  // Bill-level option states in draft
  const [billDiscountType, setBillDiscountType] = useState<'none' | 'fixed' | 'percent'>(() => {
    if (order.billDiscountType === 'fixed' || order.billDiscountType === 'percent') {
      return order.billDiscountType;
    }
    if (order.billDiscountAmount && order.billDiscountAmount > 0) {
      return 'fixed';
    }
    return 'none';
  });

  const [billDiscountValue, setBillDiscountValue] = useState<string>(() => {
    if (order.billDiscountValue !== undefined && order.billDiscountValue > 0) {
      return String(order.billDiscountValue);
    }
    if (order.billDiscountAmount && order.billDiscountAmount > 0) {
      return String(order.billDiscountAmount);
    }
    return '';
  });

  const [billSurcharge, setBillSurcharge] = useState<string>(() => {
    return order.billSurcharge && order.billSurcharge > 0 ? String(order.billSurcharge) : '';
  });

  const [orderNote, setOrderNote] = useState<string>(() => {
    return order.orderNote || order.note || '';
  });

  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>(() => {
    return (order.paymentMethod === 'Chuyển khoản' ? 'Chuyển khoản' : 'Tiền mặt');
  });

  // Calculate Draft Subtotal
  const draftSubtotal = useMemo(() => {
    const items = draftOrder.items || [];
    return items.reduce((sum, item) => sum + (Number(item.price || 0) * Number(item.quantity || 1)), 0);
  }, [draftOrder.items]);

  // Calculate Bill Discount Amount
  const calculatedBillDiscountAmount = useMemo(() => {
    const val = Number(billDiscountValue) || 0;
    if (val <= 0 || billDiscountType === 'none') return 0;
    if (billDiscountType === 'fixed') {
      return Math.min(draftSubtotal, Math.round(val));
    }
    if (billDiscountType === 'percent') {
      const clampedPct = Math.min(100, Math.max(0, val));
      return Math.round((draftSubtotal * clampedPct) / 100);
    }
    return 0;
  }, [draftSubtotal, billDiscountType, billDiscountValue]);

  // Calculate Surcharge Amount
  const calculatedSurchargeAmount = useMemo(() => {
    const val = Number(billSurcharge) || 0;
    return val > 0 ? Math.round(val) : 0;
  }, [billSurcharge]);

  // Final Total for Draft
  const draftFinalTotal = useMemo(() => {
    return Math.max(0, draftSubtotal - calculatedBillDiscountAmount + calculatedSurchargeAmount);
  }, [draftSubtotal, calculatedBillDiscountAmount, calculatedSurchargeAmount]);

  // Handle Item Quantity +/-
  const handleItemQtyChange = (itemId: string, diff: number) => {
    setDraftOrder(prev => {
      const items = (prev.items || []).map(item => {
        if (item.id === itemId) {
          const newQty = Math.max(1, (item.quantity || 1) + diff);
          return { ...item, quantity: newQty };
        }
        return item;
      });
      return { ...prev, items };
    });
  };

  // Handle Item Size Switch (M / L / None)
  const handleItemSizeChange = (itemId: string, newSize: Size) => {
    setDraftOrder(prev => {
      const items = (prev.items || []).map(item => {
        if (item.id === itemId) {
          const menuItem = (menu || []).find(m => m.id === item.menuItemId);
          if (!menuItem) return { ...item, size: newSize };

          let targetBasePrice = item.baseUnitPrice ?? item.price;
          if (newSize === 'M' && typeof menuItem.priceM === 'number') targetBasePrice = menuItem.priceM;
          else if (newSize === 'L' && typeof menuItem.priceL === 'number') targetBasePrice = menuItem.priceL;
          else if (typeof menuItem.price === 'number') targetBasePrice = menuItem.price;

          const extraTopping = typeof item.extraToppingPricePerUnit === 'number'
            ? item.extraToppingPricePerUnit
            : (Array.isArray(item.selectedToppings)
                ? item.selectedToppings.reduce((sum, t) => sum + (t.price || 5000), 0)
                : (Array.isArray(item.toppings) ? item.toppings.length * 5000 : 0));

          const hotSurcharge = typeof item.hotSurchargePerUnit === 'number'
            ? item.hotSurchargePerUnit
            : (item.isHot && supportsHotOptionCategory(menuItem.category) ? HOT_DRINK_SURCHARGE : 0);

          const surcharge = typeof item.surchargePerUnit === 'number' && item.surchargePerUnit > 0
            ? item.surchargePerUnit
            : 0;

          const unitSubtotalBeforeDiscount = targetBasePrice + extraTopping + hotSurcharge + surcharge;
          let discountAmt = 0;
          if (typeof item.fixedDiscountPerUnit === 'number' && item.fixedDiscountPerUnit > 0) {
            discountAmt = item.fixedDiscountPerUnit;
          } else if (typeof item.discountPercentPerUnit === 'number' && item.discountPercentPerUnit > 0) {
            discountAmt = Math.round((unitSubtotalBeforeDiscount * item.discountPercentPerUnit) / 100);
          }

          const newPrice = Math.max(0, unitSubtotalBeforeDiscount - discountAmt);
          return {
            ...item,
            size: newSize,
            baseUnitPrice: targetBasePrice,
            discountAmountPerUnit: discountAmt,
            finalUnitPrice: newPrice,
            price: newPrice
          };
        }
        return item;
      });
      return { ...prev, items };
    });
  };

  // Handle Item Note Change
  const handleItemNoteChange = (itemId: string, note: string) => {
    setDraftOrder(prev => {
      const items = (prev.items || []).map(item => {
        if (item.id === itemId) {
          return { ...item, note };
        }
        return item;
      });
      return { ...prev, items };
    });
  };

  // Handle Remove Item
  const handleRemoveItem = (itemId: string) => {
    setDraftOrder(prev => {
      const items = (prev.items || []).filter(item => item.id !== itemId);
      return { ...prev, items };
    });
  };

  // Handle Adding Item from ProductModal
  const handleAddCartItemFromModal = (cartItem: CartItem) => {
    setDraftOrder(prev => {
      const items = [...(prev.items || []), cartItem];
      return { ...prev, items };
    });
    setModalProduct(null);
    toast.success(`Đã thêm ${cartItem.name} vào đơn!`);
  };

  // Quick Add for food items or items without choices
  const handleMenuItemClick = (menuItem: MenuItem) => {
    if (menuItem.status === 'out_of_stock') {
      toast.error(`Món "${menuItem.name}" hiện đang tạm hết hàng!`);
      return;
    }

    const isBeverage = ['TRÀ SỮA', 'TRÀ HOA QUẢ', 'SỮA TƯƠI & LATTE', 'CÀ PHÊ'].includes(menuItem.category);
    const hasSizeChoices = !!menuItem.priceM && !!menuItem.priceL;
    const hasModifierGroups = Array.isArray(menuItem.modifierGroupIds) && menuItem.modifierGroupIds.length > 0;

    // Quick Add for simple food item
    if (!isBeverage && !hasSizeChoices && !hasModifierGroups) {
      const itemPrice = menuItem.price || menuItem.priceL || menuItem.priceM || menuItem.unitPrice || 0;
      const cartItem: CartItem = {
        id: uuidv4(),
        menuItemId: menuItem.id,
        name: menuItem.name,
        description: menuItem.description || getComboDescription(menuItem),
        size: menuItem.priceL ? 'L' : 'None',
        price: itemPrice,
        baseUnitPrice: itemPrice,
        finalUnitPrice: itemPrice,
        quantity: 1,
        note: getDefaultItemNote(menuItem),
        toppings: [],
        selectedToppings: []
      };
      setDraftOrder(prev => ({
        ...prev,
        items: [...(prev.items || []), cartItem]
      }));
      toast.success(`Đã thêm ${menuItem.name} vào đơn`);
      return;
    }

    // Otherwise open the full ProductModal
    setModalProduct(menuItem);
  };

  // Filter Menu in memory (Fast debounce/search, capped at 12 items)
  const filteredMenu = useMemo(() => {
    const cleanSearch = (menuSearch || '').trim().toLowerCase();
    return (menu || [])
      .filter(item => {
        if (!item || item.isHidden || item.isArchived) return false;
        if (selectedCategory !== 'TẤT CẢ' && item.category !== selectedCategory) return false;
        if (cleanSearch) {
          const matchName = (item.name || '').toLowerCase().includes(cleanSearch);
          const matchCat = (item.category || '').toLowerCase().includes(cleanSearch);
          return matchName || matchCat;
        }
        return true;
      })
      .slice(0, 12);
  }, [menu, selectedCategory, menuSearch]);

  // Commit Save
  const handleSave = () => {
    const items = draftOrder.items || [];
    if (items.length === 0) {
      toast.error('Đơn hàng phải có ít nhất 1 món!');
      return;
    }

    const updatedPayload: Order = {
      ...draftOrder,
      items,
      subtotal: draftSubtotal,
      billDiscountType: billDiscountType !== 'none' ? billDiscountType : null,
      billDiscountValue: billDiscountType !== 'none' ? (Number(billDiscountValue) || 0) : 0,
      billDiscountAmount: calculatedBillDiscountAmount,
      billSurcharge: calculatedSurchargeAmount,
      orderNote: orderNote.trim(),
      note: orderNote.trim() || draftOrder.note || '',
      paymentMethod,
      total: draftFinalTotal,
      updatedAt: Date.now()
    };

    onSave(updatedPayload);
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <div className="bg-[var(--cream-light)] rounded-2xl max-w-5xl w-full shadow-2xl border border-[var(--brand)]/15 flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-[#2E2A26]">
          
          {/* Header Modal */}
          <div className="bg-[var(--brand)] text-white px-5 py-3.5 flex justify-between items-center shrink-0 border-b border-[var(--accent)]/20">
            <div>
              <div className="flex items-center gap-2.5">
                <Edit size={18} className="text-[var(--accent)]" />
                <h3 className="text-base sm:text-lg font-bold">
                  Chỉnh sửa đơn hàng <span className="uppercase text-[var(--accent)] font-mono">{order.code}</span>
                </h3>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-white/70">
                <span>{new Date(order.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • {new Date(order.createdAt).toLocaleDateString('vi-VN')}</span>
                <span>•</span>
                <span className={`font-semibold px-1.5 py-0.2 rounded text-[10px] ${
                  order.status === 'Đang làm' ? 'bg-amber-400 text-stone-900' :
                  order.status === 'Đã hoàn tất' ? 'bg-emerald-500 text-white' :
                  'bg-red-400 text-white'
                }`}>
                  {order.status}
                </span>
                {order.source && (
                  <span className="bg-white/10 px-1.5 py-0.2 rounded text-[10px] text-white/90">
                    {order.source}
                  </span>
                )}
              </div>
            </div>
            
            <button 
              onClick={onClose}
              className="text-white/70 hover:text-white text-2xl font-light p-1 leading-none transition-colors"
            >
              &times;
            </button>
          </div>

          {/* Modal Body - 2 Columns on Desktop */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            
            {/* LEFT COLUMN: Items in order (7 cols on lg) */}
            <div className="lg:col-span-7 flex flex-col space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--brand)]/10 pb-2">
                <h4 className="font-bold text-xs sm:text-sm text-[var(--brand)] uppercase tracking-wide flex items-center gap-1.5">
                  <FileText size={16} className="text-[var(--accent)]" /> Món trong đơn ({draftOrder.items?.length || 0})
                </h4>
                <span className="text-xs text-stone-500 font-medium">
                  Tạm tính: <strong className="text-[var(--brand)] font-mono">{formatCurrency(draftSubtotal)}</strong>
                </span>
              </div>

              {(!draftOrder.items || draftOrder.items.length === 0) ? (
                <div className="text-center py-12 text-stone-400 text-sm border-2 border-dashed border-stone-200 rounded-xl bg-white/50">
                  Chưa có món nào trong đơn. Vui lòng chọn thêm món từ menu bên phải.
                </div>
              ) : (
                <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 max-h-[460px]">
                  {draftOrder.items.map((item) => {
                    const menuItem = (menu || []).find(m => m.id === item.menuItemId);
                    const hasSizes = menuItem ? (menuItem.priceM !== undefined && menuItem.priceL !== undefined) : false;
                    const desc = item.description || getComboDescription({ id: item.menuItemId, name: item.name });

                    return (
                      <div 
                        key={item.id} 
                        className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-xs hover:border-[var(--brand)]/30 transition-all flex flex-col gap-2"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center flex-wrap gap-2">
                              <span className="font-bold text-sm text-stone-900 leading-snug">{item.name}</span>
                              
                              {/* Size Selector Switch */}
                              {hasSizes ? (
                                <div className="inline-flex rounded-md border border-stone-200 overflow-hidden text-[11px] shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleItemSizeChange(item.id, 'M')}
                                    className={`px-2 py-0.5 font-bold transition-colors ${
                                      item.size === 'M' ? 'bg-[var(--brand)] text-white' : 'bg-stone-50 text-stone-600 hover:bg-stone-100'
                                    }`}
                                  >
                                    M
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleItemSizeChange(item.id, 'L')}
                                    className={`px-2 py-0.5 font-bold transition-colors ${
                                      item.size === 'L' ? 'bg-[var(--brand)] text-white' : 'bg-stone-50 text-stone-600 hover:bg-stone-100'
                                    }`}
                                  >
                                    L
                                  </button>
                                </div>
                              ) : (
                                <span className="bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                                  {item.size === 'None' ? 'Tiêu chuẩn' : `Size ${item.size}`}
                                </span>
                              )}
                            </div>

                            {desc && (
                              <p className="text-[11px] text-stone-500 font-medium mt-0.5 line-clamp-1">
                                {desc}
                              </p>
                            )}

                            {/* Item Note Input */}
                            <div className="mt-1.5">
                              <input
                                type="text"
                                value={item.note || ''}
                                onChange={(e) => handleItemNoteChange(item.id, e.target.value)}
                                placeholder="Ghi chú món (ít đá, 50% đường...)"
                                className="w-full bg-stone-50 hover:bg-stone-100/80 focus:bg-white px-2 py-1 text-xs border border-stone-200/60 focus:border-[var(--accent)] rounded-lg outline-none text-stone-700 placeholder:italic"
                              />
                            </div>
                          </div>

                          {/* Item Quantity & Subtotal & Delete */}
                          <div className="flex flex-col items-end gap-2 shrink-0">
                            <div className="flex items-center gap-2">
                              {/* Quantity Stepper */}
                              <div className="flex items-center border border-stone-300 rounded-lg overflow-hidden bg-stone-50">
                                <button
                                  type="button"
                                  onClick={() => handleItemQtyChange(item.id, -1)}
                                  className="px-2 py-1 hover:bg-stone-200 active:bg-stone-300 text-stone-700 font-bold"
                                >
                                  <Minus size={11} />
                                </button>
                                <span className="px-2 text-xs font-bold text-stone-900 bg-white min-w-[22px] text-center">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleItemQtyChange(item.id, 1)}
                                  className="px-2 py-1 hover:bg-stone-200 active:bg-stone-300 text-stone-700 font-bold"
                                >
                                  <Plus size={11} />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item.id)}
                                className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded transition-colors"
                                title="Xóa món"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>

                            <span className="font-bold text-xs sm:text-sm text-[var(--brand)] font-mono">
                              {formatCurrency(item.price * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Add item from menu + Bill-level options (5 cols on lg) */}
            <div className="lg:col-span-5 flex flex-col space-y-4">
              
              {/* SECTION A: Add Item From Menu */}
              <div className="bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-xs flex flex-col space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs uppercase text-[var(--brand)] flex items-center gap-1.5">
                    <Plus size={14} className="text-[var(--accent)]" /> Thêm món từ Menu
                  </h4>
                  <span className="text-[10px] text-stone-400">Click để chọn</span>
                </div>

                {/* Category Filter Chips */}
                <div className="flex flex-wrap gap-1">
                  {CATEGORIES.map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`text-[10px] font-semibold px-2 py-1 rounded-md transition-colors ${
                        selectedCategory === cat
                          ? 'bg-[var(--brand)] text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {cat === 'SỮA TƯƠI & LATTE' ? 'Latte' : cat}
                    </button>
                  ))}
                </div>

                {/* Local Search Input */}
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Tìm món (gõ không dấu cũng được)"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-stone-200 bg-stone-50 focus:bg-white focus:border-[var(--accent)] outline-none"
                  />
                  <Search size={14} className="absolute left-2.5 top-2 text-stone-400" />
                  {menuSearch && (
                    <button
                      type="button"
                      onClick={() => setMenuSearch('')}
                      className="absolute right-2.5 top-1.5 text-xs text-stone-400 hover:text-stone-700"
                    >
                      &times;
                    </button>
                  )}
                </div>

                {/* Menu Item Quick List (Max 12 items) */}
                <div className="max-h-[160px] overflow-y-auto space-y-1 pr-0.5 divide-y divide-stone-100">
                  {filteredMenu.length === 0 ? (
                    <div className="text-center py-4 text-xs text-stone-400">
                      Không tìm thấy món phù hợp.
                    </div>
                  ) : (
                    filteredMenu.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleMenuItemClick(item)}
                        className="w-full text-left py-1.5 px-2 text-xs rounded hover:bg-[var(--cream)]/70 flex justify-between items-center transition-colors group"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-stone-800 truncate group-hover:text-[var(--brand)]">{item.name}</span>
                          {item.isFeatured && (
                            <span className="bg-[var(--accent)] text-white text-[8px] px-1 rounded font-bold">HOT</span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-[var(--brand)] font-bold shrink-0">
                          {item.price ? formatCurrency(item.price) :
                           item.priceM && item.priceL ? `${formatCurrency(item.priceM)} / ${formatCurrency(item.priceL)}` :
                           item.priceL ? formatCurrency(item.priceL) : ''}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* SECTION B: Bill-level Options */}
              <div className="bg-white p-3.5 rounded-xl border border-stone-200/90 shadow-xs space-y-3">
                <h4 className="font-bold text-xs uppercase text-[var(--brand)] flex items-center gap-1.5 border-b border-stone-100 pb-1.5">
                  <Tag size={14} className="text-[var(--accent)]" /> Tùy chọn toàn đơn
                </h4>

                {/* Ghi chú toàn đơn */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Ghi chú toàn đơn</label>
                  <input
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Ví dụ: Riêng đá, làm nhanh, ít ngọt cả đơn..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 focus:border-[var(--accent)] outline-none"
                  />
                </div>

                {/* Giảm giá toàn đơn */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">Giảm giá toàn đơn</label>
                  <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                    <button
                      type="button"
                      onClick={() => { setBillDiscountType('none'); setBillDiscountValue(''); }}
                      className={`py-1 text-[11px] font-bold rounded-md border transition-colors ${
                        billDiscountType === 'none'
                          ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      Không giảm
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillDiscountType('fixed')}
                      className={`py-1 text-[11px] font-bold rounded-md border transition-colors ${
                        billDiscountType === 'fixed'
                          ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      Giảm tiền
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillDiscountType('percent')}
                      className={`py-1 text-[11px] font-bold rounded-md border transition-colors ${
                        billDiscountType === 'percent'
                          ? 'bg-[var(--brand)] text-white border-[var(--brand)]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      Giảm %
                    </button>
                  </div>

                  {billDiscountType !== 'none' && (
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        value={billDiscountValue}
                        onChange={(e) => setBillDiscountValue(e.target.value)}
                        placeholder={billDiscountType === 'fixed' ? 'Nhập số tiền VNĐ...' : 'Nhập phần trăm %...'}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-amber-300 bg-amber-50/50 focus:border-[var(--accent)] outline-none font-bold"
                      />
                      <span className="absolute right-2.5 top-1.5 text-xs text-stone-500 font-bold">
                        {billDiscountType === 'fixed' ? 'đ' : '%'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Phụ thu & Hình thức thanh toán in 2 cols */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">Phụ thu toàn đơn</label>
                    <input
                      type="number"
                      min="0"
                      value={billSurcharge}
                      onChange={(e) => setBillSurcharge(e.target.value)}
                      placeholder="0đ"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 focus:border-[var(--accent)] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">Hình thức thanh toán</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full px-2 py-1.5 text-xs rounded-lg border border-stone-200 bg-white focus:border-[var(--accent)] outline-none font-medium"
                    >
                      <option value="Tiền mặt">Tiền mặt</option>
                      <option value="Chuyển khoản">Chuyển khoản</option>
                    </select>
                  </div>
                </div>

              </div>

            </div>

          </div>

          {/* Sticky Footer Modal */}
          <div className="bg-[var(--cream)] px-5 py-3.5 border-t border-[var(--brand)]/15 shrink-0 flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="flex items-center flex-wrap gap-4 text-xs sm:text-sm">
              <span className="text-stone-600">
                Tạm tính: <strong className="text-stone-900 font-mono">{formatCurrency(draftSubtotal)}</strong>
              </span>
              {calculatedBillDiscountAmount > 0 && (
                <span className="text-amber-800 font-medium">
                  Giảm giá: <strong className="font-mono">-{formatCurrency(calculatedBillDiscountAmount)}</strong>
                </span>
              )}
              {calculatedSurchargeAmount > 0 && (
                <span className="text-stone-700 font-medium">
                  Phụ thu: <strong className="font-mono">+{formatCurrency(calculatedSurchargeAmount)}</strong>
                </span>
              )}
              <div className="bg-white px-3 py-1 rounded-lg border border-[var(--brand)]/20 flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase text-[var(--brand)]">TỔNG:</span>
                <span className="text-base sm:text-lg font-black text-[var(--brand)] font-mono">
                  {formatCurrency(draftFinalTotal)}
                </span>
              </div>
            </div>

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl border border-stone-300 bg-white text-stone-700 font-bold hover:bg-stone-100 transition-colors text-xs text-center"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="flex-1 sm:flex-none px-6 py-2 rounded-xl bg-[var(--brand)] text-white font-bold hover:bg-[var(--brand-dark)] transition-colors text-xs text-center shadow-md active:scale-95 transition-transform"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Embedded ProductModal to pick modifiers when adding beverage from menu */}
      {modalProduct && (
        <ProductModal
          item={modalProduct}
          onClose={() => setModalProduct(null)}
          onAdd={handleAddCartItemFromModal}
        />
      )}
    </>
  );
}
