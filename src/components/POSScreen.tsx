import React, { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../store';
import { MenuItem, OrderSource, CartItem, PaymentMethod, Size, isOrderPaid } from '../types';
import { Search, Trash2, Printer, Check, X, Sparkles, Ban, SlidersHorizontal, Plus, Tag, Banknote, CreditCard, Armchair, Clock } from 'lucide-react';
import { BRAND, HAS_TABLES, TABLE_IDS } from '../brand';
import { isActiveTableOrder } from '../store';
import { 
  formatCurrency, 
  getSyncedTime, 
  getComboDescription, 
  stripVietnameseDiacritics,
  mergeItemAndOrderNotes,
  getOrderProductionCounts,
  formatOrderCountBadge,
  buildPrintLabels,
  getDefaultItemNote,
  supportsHotOptionCategory,
  HOT_DRINK_SURCHARGE
} from '../utils';
import ProductModal from './ProductModal';
import toast from 'react-hot-toast';
import { LabelTemplate } from './LabelTemplate';
import { PrintPortal } from './PrintPortal';
import { v4 as uuidv4 } from 'uuid';

import { CATEGORIES } from '../data';

const STANDARD_CATEGORIES = ['TẤT CẢ', ...CATEGORIES];
const DEFAULT_SOURCE: OrderSource = BRAND.orderSources[0] || 'Online';
const DINE_IN: OrderSource = 'Tại quán';
const CAN_PRINT_NO_PRICE = BRAND.orderSources.includes('GrabFood');

interface POSScreenProps {
  /** Gọi sau khi hoàn tất đơn tại bàn (để quay lại màn Bàn) */
  onTableOrderDone?: () => void;
}

export default function POSScreen({ onTableOrderDone }: POSScreenProps) {
  const { 
    menu, 
    cart, 
    setCart,
    addToCart, 
    removeFromCart, 
    updateCartItem, 
    clearCart, 
    addOrder,
    orders,
    posTableId,
    setPosTableId
  } = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('TẤT CẢ');
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [mobileTab, setMobileTab] = useState<'menu' | 'cart'>('menu');

  // Order-Level Options State
  const [orderSource, setOrderSource] = useState<OrderSource>(() => (HAS_TABLES && posTableId ? DINE_IN : DEFAULT_SOURCE));
  // Trả tiền: 'now' = trả ngay, 'later' = trả lúc về (chỉ khi ngồi tại bàn)
  const [payTiming, setPayTiming] = useState<'now' | 'later'>('now');

  // Giỏ hàng trống thì đưa nguồn đơn về mặc định (tránh đơn sau bị ghi nhầm nguồn).
  useEffect(() => {
    if ((cart || []).length === 0 && !posTableId) {
      setOrderSource(DEFAULT_SOURCE);
    }
  }, [cart, posTableId]);

  // Chọn bàn từ màn Bàn ("Gọi thêm") thì tự chuyển sang Tại quán
  useEffect(() => {
    if (HAS_TABLES && posTableId) setOrderSource(DINE_IN);
  }, [posTableId]);

  const isDineIn = HAS_TABLES && orderSource === DINE_IN;

  // Bàn nào đang có khách / đang nợ
  const tableInfo = useMemo(() => {
    const info: Record<string, { occupied: boolean; unpaid: number }> = {};
    TABLE_IDS.forEach(t => { info[t] = { occupied: false, unpaid: 0 }; });
    (orders || []).forEach(o => {
      if (!isActiveTableOrder(o) || !info[o.tableId!]) return;
      info[o.tableId!].occupied = true;
      if (!isOrderPaid(o)) info[o.tableId!].unpaid += o.total || 0;
    });
    return info;
  }, [orders]);

  // Bàn đang có đơn chưa trả thì mặc định "Trả lúc về"
  useEffect(() => {
    if (isDineIn && posTableId && tableInfo[posTableId]?.unpaid > 0) setPayTiming('later');
  }, [isDineIn, posTableId]);
  const [orderNote, setOrderNote] = useState<string>('');
  const [billDiscountType, setBillDiscountType] = useState<'none' | 'fixed' | 'percent'>('none');
  const [billDiscountValue, setBillDiscountValue] = useState<number | string>('');
  const [billSurcharge, setBillSurcharge] = useState<number | string>('');
  const [showSurchargeInput, setShowSurchargeInput] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tiền mặt');
  const [isPrintingWithoutPrice, setIsPrintingWithoutPrice] = useState<boolean>(false);

  const menuMap = useMemo(() => {
    const map = new Map<string, MenuItem>();
    if (Array.isArray(menu)) {
      menu.forEach(item => {
        if (item && item.id) {
          map.set(item.id, item);
        }
      });
    }
    return map;
  }, [menu]);

  const getMenuItemForCartItem = (cartItem: CartItem): MenuItem | undefined => {
    if (!cartItem) return undefined;
    if (cartItem.menuItemId && menuMap.has(cartItem.menuItemId)) {
      return menuMap.get(cartItem.menuItemId);
    }
    const normName = (cartItem.name || '').trim().toLowerCase();
    if (!normName || !Array.isArray(menu)) return undefined;
    return menu.find(m => m && (m.name || '').trim().toLowerCase() === normName);
  };

  const handleCartItemSizeChange = (cartItem: CartItem, targetSize: 'M' | 'L') => {
    if (!cartItem || cartItem.size === targetSize) return;
    const menuItem = getMenuItemForCartItem(cartItem);
    if (!menuItem) return;

    const targetBasePrice = targetSize === 'M' ? menuItem.priceM : menuItem.priceL;
    if (typeof targetBasePrice !== 'number' || isNaN(targetBasePrice) || targetBasePrice <= 0) {
      return;
    }

    const extraTopping = typeof cartItem.extraToppingPricePerUnit === 'number'
      ? cartItem.extraToppingPricePerUnit
      : (Array.isArray(cartItem.selectedToppings)
          ? cartItem.selectedToppings.reduce((sum, t) => sum + (t.price || 5000), 0)
          : (Array.isArray(cartItem.toppings) ? cartItem.toppings.length * 5000 : 0));

    const hotSurcharge = typeof cartItem.hotSurchargePerUnit === 'number'
      ? cartItem.hotSurchargePerUnit
      : (cartItem.isHot && supportsHotOptionCategory(menuItem.category) ? HOT_DRINK_SURCHARGE : 0);

    const surcharge = typeof cartItem.surchargePerUnit === 'number' && cartItem.surchargePerUnit > 0
      ? cartItem.surchargePerUnit
      : 0;

    const unitSubtotalBeforeDiscount = targetBasePrice + extraTopping + hotSurcharge + surcharge;

    let discountAmt = 0;
    if (typeof cartItem.fixedDiscountPerUnit === 'number' && cartItem.fixedDiscountPerUnit > 0) {
      discountAmt = cartItem.fixedDiscountPerUnit;
    } else if (typeof cartItem.discountPercentPerUnit === 'number' && cartItem.discountPercentPerUnit > 0) {
      discountAmt = Math.round((unitSubtotalBeforeDiscount * cartItem.discountPercentPerUnit) / 100);
    }

    const newFinalUnitPrice = Math.max(0, unitSubtotalBeforeDiscount - discountAmt);

    updateCartItem(cartItem.id, {
      size: targetSize as Size,
      baseUnitPrice: targetBasePrice,
      discountAmountPerUnit: discountAmt,
      finalUnitPrice: newFinalUnitPrice,
      price: newFinalUnitPrice
    });
  };

  const categories = useMemo(() => {
    const existingCats = Array.from(new Set((menu || []).map(m => m?.category).filter(Boolean)));
    const merged = [...STANDARD_CATEGORIES];
    existingCats.forEach(c => {
      if (c && !merged.includes(c)) merged.push(c);
    });
    return merged;
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const safeMenu = Array.isArray(menu) ? menu : [];
    const term = searchTerm.trim().toLowerCase();
    const strippedTerm = stripVietnameseDiacritics(term);

    return safeMenu.filter(item => {
      if (!item) return false;
      // Don't show archived, inactive, out_of_stock, or hidden items
      if (item.isHidden || item.isArchived || item.status === 'archived' || item.status === 'out_of_stock' || item.isActive === false) return false;

      if (term) {
        const itemName = (item.name || '').toLowerCase();
        const strippedName = stripVietnameseDiacritics(item.name);
        const itemDesc = (item.description || getComboDescription(item) || '').toLowerCase();
        const strippedDesc = stripVietnameseDiacritics(itemDesc);
        const itemCategory = (item.category || '').toLowerCase();

        let match = 
          itemName.includes(term) ||
          strippedName.includes(strippedTerm) ||
          itemDesc.includes(term) ||
          strippedDesc.includes(strippedTerm) ||
          itemCategory.includes(term);

        if (!match) return false;
      }

      if (selectedCategory === 'TẤT CẢ') return true;
      return item.category === selectedCategory;
    });
  }, [menu, selectedCategory, searchTerm]);

  // Subtotal calculated from each item line total (finalUnitPrice * quantity)
  const orderSubtotal = useMemo(() => {
    return (cart || []).reduce((sum, item) => sum + ((item?.price || 0) * (item?.quantity || 1)), 0);
  }, [cart]);

  const totalCups = useMemo(() => {
    return (cart || []).reduce((sum, item) => sum + (item?.quantity || 0), 0);
  }, [cart]);

  // Bill-level discount calculation (applies ONCE to the entire order subtotal)
  const billDiscountAmount = useMemo(() => {
    const numVal = Number(billDiscountValue) || 0;
    if (numVal <= 0) return 0;
    if (billDiscountType === 'fixed') {
      return Math.min(orderSubtotal, Math.round(numVal));
    }
    if (billDiscountType === 'percent') {
      return Math.min(orderSubtotal, Math.round((orderSubtotal * numVal) / 100));
    }
    return 0;
  }, [orderSubtotal, billDiscountType, billDiscountValue]);

  // Bill-level surcharge calculation (applies ONCE to the entire order)
  const billSurchargeAmount = useMemo(() => {
    const numVal = Number(billSurcharge) || 0;
    return numVal > 0 ? Math.round(numVal) : 0;
  }, [billSurcharge]);

  // Final Total: orderSubtotal - billDiscountAmount + billSurchargeAmount
  const orderFinalTotal = useMemo(() => {
    return Math.max(0, orderSubtotal - billDiscountAmount + billSurchargeAmount);
  }, [orderSubtotal, billDiscountAmount, billSurchargeAmount]);

  const handleCompleteOrder = () => {
    if (cart.length === 0) return toast.error('Giỏ hàng trống');
    if (isDineIn && !posTableId) return toast.error('Chọn bàn cho khách ngồi tại quán');
    const payLater = isDineIn && payTiming === 'later';
    const tableId = isDineIn ? posTableId! : undefined;
    const newOrder = addOrder({
      items: [...cart],
      total: orderFinalTotal,
      status: 'Đã hoàn tất',
      note: orderNote.trim(),
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      customerNote: '',
      source: orderSource,
      subtotal: orderSubtotal,
      billDiscountType: billDiscountType !== 'none' ? billDiscountType : null,
      billDiscountValue: billDiscountType !== 'none' ? (Number(billDiscountValue) || 0) : 0,
      billDiscountAmount: billDiscountAmount,
      billSurcharge: billSurchargeAmount,
      orderNote: orderNote.trim(),
      paymentMethod: payLater ? '' : paymentMethod,
      ...(tableId ? { tableId, isPaid: !payLater } : {})
    });
    clearCart();

    // Reset order options
    setOrderNote('');
    setBillDiscountType('none');
    setBillDiscountValue('');
    setBillSurcharge('');
    setShowSurchargeInput(false);
    setPaymentMethod('Tiền mặt');
    setOrderSource(DEFAULT_SOURCE);
    setPayTiming('now');
    setPosTableId(null);

    if (tableId) {
      toast.success(payLater ? `Đã ghi đơn ${newOrder.code} vào Bàn ${tableId} (chưa thanh toán)` : `Đã hoàn tất đơn ${newOrder.code} – Bàn ${tableId}`);
      onTableOrderDone?.();
    } else {
      toast.success('Đã hoàn tất đơn hàng');
    }
  };

  const handlePrintTemp = () => {
    if (cart.length === 0) {
      toast.error('Giỏ hàng trống, không có tem để in');
      return;
    }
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
    setIsPrintingWithoutPrice(false);
    setTimeout(() => {
      window.print();
    }, 50);
  };

  const handlePrintTempNoPrice = () => {
    if (cart.length === 0) {
      toast.error('Giỏ hàng trống, không có tem để in');
      return;
    }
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
    // In tem không giá = đơn GrabFood: tự ghi nhận nguồn đơn để không phải chọn tay
    if (orderSource !== 'GrabFood') {
      setOrderSource('GrabFood');
      toast.success('Đã ghi nhận nguồn đơn: GrabFood');
    }
    setIsPrintingWithoutPrice(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        setIsPrintingWithoutPrice(false);
      }, 500);
    }, 50);
  };

  const handleItemClick = (item: MenuItem) => {
    if (item.status === 'out_of_stock') {
      toast.error(`Món "${item.name}" hiện đang tạm hết hàng!`);
      return;
    }

    const isBeverage = ['TRÀ SỮA', 'TRÀ HOA QUẢ', 'SỮA TƯƠI & LATTE', 'CÀ PHÊ'].includes(item.category);
    const hasSizeChoices = !!item.priceM && !!item.priceL;
    const hasModifierGroups = Array.isArray(item.modifierGroupIds) && item.modifierGroupIds.length > 0;

    // Quick Add for simple items (food items with no size options, no modifiers)
    if (!isBeverage && !hasSizeChoices && !hasModifierGroups) {
      const itemPrice = item.price || item.priceL || item.priceM || item.unitPrice || 0;
      const cartItem: CartItem = {
        id: uuidv4(),
        menuItemId: item.id,
        name: item.name,
        description: item.description || getComboDescription(item),
        size: item.priceL ? 'L' : 'None',
        price: itemPrice,
        baseUnitPrice: itemPrice,
        finalUnitPrice: itemPrice,
        quantity: 1,
        note: getDefaultItemNote(item),
        toppings: [],
        selectedToppings: []
      };
      addToCart(cartItem);
      toast.success(`Đã thêm ${item.name} vào đơn`);
      return;
    }

    setSelectedItem(item);
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] overflow-hidden bg-[var(--cream)]/30">
      {/* Mobile Switch Tabs */}
      <div className="lg:hidden flex border-b border-[#2E2A26]/10 bg-white shrink-0">
        <button
          onClick={() => setMobileTab('menu')}
          className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider text-center transition-colors ${
            mobileTab === 'menu'
              ? 'text-[var(--brand)] border-b-2 border-[var(--brand)] bg-[var(--brand)]/5'
              : 'text-[#2E2A26]/60'
          }`}
        >
          Menu Món
        </button>
        <button
          onClick={() => setMobileTab('cart')}
          className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider text-center transition-colors flex items-center justify-center gap-1.5 ${
            mobileTab === 'cart'
              ? 'text-[var(--brand)] border-b-2 border-[var(--brand)] bg-[var(--brand)]/5'
              : 'text-[#2E2A26]/60'
          }`}
        >
          <span>Giỏ Hàng</span>
          {cart.length > 0 && (
            <span className="px-1.5 py-0.2 bg-[var(--accent)] text-white rounded-full text-[10px]">
              {totalCups}
            </span>
          )}
        </button>
      </div>

      {/* Menu Area */}
      <section className={`w-full lg:w-[65%] flex flex-col border-r border-[#2E2A26]/10 h-full overflow-hidden ${
        mobileTab === 'menu' ? 'flex' : 'hidden lg:flex'
      }`}>
        {/* Search & Categories */}
        <div className="p-3 sm:p-4 flex flex-col gap-2.5 border-b border-[#2E2A26]/10 bg-white shrink-0 shadow-sm">
          <div className="relative">
            <input 
              type="text" 
              placeholder="Tìm kiếm món theo tên (gõ không dấu cũng được, VD: com tuoi)" 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-gray-200 bg-stone-50 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-[var(--brand)]"
            />
            <Search size={16} className="absolute left-3 top-3 text-gray-400" />
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-xs text-gray-400 hover:text-black"
              >
                Xóa
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 scrollbar-none [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] shrink-0 flex-nowrap">
            {categories.map(cat => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex-shrink-0 flex items-center justify-center ${
                    isSelected 
                      ? 'bg-[var(--brand)] text-white shadow-sm font-bold' 
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200/80 border border-stone-200/60'
                  }`}
                >
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Grid */}
        <div className="p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 overflow-y-auto pb-28 lg:pb-6 flex-1 content-start">
          {filteredMenu.map(item => {
            const isOutOfStock = item.status === 'out_of_stock';
            return (
              <div
                key={item.id}
                onClick={() => handleItemClick(item)}
                className={`bg-white p-3 rounded-xl border transition-all flex flex-col relative group text-left ${
                  isOutOfStock
                    ? 'opacity-60 bg-gray-50 border-gray-200 cursor-not-allowed'
                    : 'border-stone-200 shadow-sm hover:border-[var(--brand)] hover:shadow-md cursor-pointer'
                }`}
              >
                {/* Badges */}
                <div className="absolute top-2 right-2 flex flex-col gap-1 items-end z-10">
                  {isOutOfStock && (
                    <span className="bg-rose-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 shadow-sm">
                      <Ban size={10} /> TẠM HẾT
                    </span>
                  )}
                  {item.isFeatured && !isOutOfStock && (
                    <span className="bg-[var(--accent)] text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-sm flex items-center gap-0.5">
                      <Sparkles size={9} /> HOT
                    </span>
                  )}
                  {item.isRecommended && !item.isFeatured && !isOutOfStock && (
                    <span className="bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-sm">
                      ★ GỢI Ý
                    </span>
                  )}
                </div>

                <span className="text-[10px] text-[var(--brand)] font-bold uppercase tracking-wider mb-1">
                  {item.category}
                </span>

                <h3 className="font-bold text-sm text-gray-900 mb-1 line-clamp-2 leading-snug">
                  {item.name}
                </h3>

                {(() => {
                  const desc = item.description || getComboDescription(item);
                  if (!desc) return null;
                  return (
                    <p className="text-[11px] text-stone-500 font-medium leading-tight mb-2">
                      {desc}
                    </p>
                  );
                })()}

                <div className="mt-auto pt-2 border-t border-dashed border-stone-100 flex items-center justify-between text-xs font-bold text-[var(--accent)]">
                  {item.priceM && item.priceL ? (
                    <div className="flex gap-2">
                      <span className="text-gray-600 font-normal">M: <b className="text-[var(--brand)] font-mono">{formatCurrency(item.priceM)}</b></span>
                      <span className="text-gray-600 font-normal">L: <b className="text-[var(--brand)] font-mono">{formatCurrency(item.priceL)}</b></span>
                    </div>
                  ) : item.priceL ? (
                    <span className="text-[var(--brand)] font-mono font-bold">L: {formatCurrency(item.priceL)}</span>
                  ) : (
                    <span className="text-[var(--brand)] font-mono font-bold">{formatCurrency(item.price || 0)}</span>
                  )}
                </div>
              </div>
            );
          })}

          {filteredMenu.length === 0 && (
            <div className="col-span-full py-16 text-center text-gray-400">
              <p className="text-base font-semibold">Không tìm thấy món phù hợp</p>
              <p className="text-xs mt-1">Vui lòng thử tìm từ khóa khác hoặc chuyển danh mục.</p>
            </div>
          )}
        </div>
      </section>

      {/* Cart Area */}
      <section className={`w-full lg:w-[35%] bg-white flex flex-col ${
        mobileTab === 'cart'
          ? 'flex h-full pb-16 lg:pb-0'
          : 'hidden lg:flex border-l border-[#2E2A26]/10 shadow-lg h-full'
      }`}>
        <div className="p-3.5 border-b border-[#2E2A26]/10 flex justify-between items-center shadow-sm shrink-0 bg-stone-50/70">
          <div>
            <h2 className="font-bold uppercase tracking-wider text-xs text-[var(--brand)]">Đơn hàng hiện tại</h2>
            <span className="text-[11px] text-gray-500">
              {isDineIn && posTableId ? <b className="text-[var(--accent-dark)]">Bàn {posTableId}{tableInfo[posTableId]?.occupied ? ' • gọi thêm' : ''}</b> : BRAND.name}
            </span>
          </div>
          <span className="text-xs bg-emerald-100 text-emerald-900 px-2.5 py-1 rounded-full font-bold">
            Tổng: {totalCups} sản phẩm
          </span>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {(cart || []).map((item) => {
            const desc = item.description || getComboDescription({ id: item.menuItemId, name: item.name });
            const menuItem = getMenuItemForCartItem(item);
            const hasValidPriceM = typeof menuItem?.priceM === 'number' && !isNaN(menuItem.priceM) && menuItem.priceM > 0;
            const hasValidPriceL = typeof menuItem?.priceL === 'number' && !isNaN(menuItem.priceL) && menuItem.priceL > 0;
            const canSwitchSizeML = hasValidPriceM && hasValidPriceL;

            return (
              <div key={item.id} className="p-3 bg-stone-50/60 rounded-xl border border-stone-200/80 hover:border-stone-300 transition-all space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h4 className="font-bold text-sm text-gray-900 leading-tight">{item.name}</h4>
                    {desc && (
                      <p className="text-[11px] text-stone-500 font-medium leading-tight mt-0.5">
                        {desc}
                      </p>
                    )}
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {canSwitchSizeML ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCartItemSizeChange(item, 'M')}
                            className={`min-w-[28px] h-6 px-2 rounded-md text-xs font-bold border transition-all flex items-center justify-center cursor-pointer select-none active:scale-95 ${
                              item.size === 'M'
                                ? 'bg-[var(--brand)] text-white border-[var(--brand)] shadow-2xs'
                                : 'bg-white text-[var(--brand)] border-[var(--brand)] hover:bg-[var(--brand)]/10'
                            }`}
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCartItemSizeChange(item, 'L')}
                            className={`min-w-[28px] h-6 px-2 rounded-md text-xs font-bold border transition-all flex items-center justify-center cursor-pointer select-none active:scale-95 ${
                              item.size === 'L'
                                ? 'bg-[var(--brand)] text-white border-[var(--brand)] shadow-2xs'
                                : 'bg-white text-[var(--brand)] border-[var(--brand)] hover:bg-[var(--brand)]/10'
                            }`}
                          >
                            L
                          </button>
                        </div>
                      ) : (
                        item.size !== 'None' && (
                          <span className="text-[10px] bg-[var(--brand)] text-white px-1.5 py-0.2 rounded font-bold">
                            Size {item.size}
                          </span>
                        )
                      )}
                      {((item.extraToppingPricePerUnit && item.extraToppingPricePerUnit > 0) || 
                        (item.hotSurchargePerUnit && item.hotSurchargePerUnit > 0) ||
                        (item.fixedDiscountPerUnit && item.fixedDiscountPerUnit > 0) || 
                        (item.discountPercentPerUnit && item.discountPercentPerUnit > 0) || 
                        (item.discountAmountPerUnit && item.discountAmountPerUnit > 0) || 
                        (item.surchargePerUnit && item.surchargePerUnit > 0) ||
                        (item.baseUnitPrice !== undefined && item.baseUnitPrice !== item.price)) ? (
                        <span className="text-[11px] text-emerald-800 font-mono font-semibold bg-emerald-50/80 px-1.5 py-0.5 rounded border border-emerald-200/60">
                          Sau điều chỉnh: {formatCurrency(item.price)} / sp
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-500 font-mono">
                          {formatCurrency(item.price)} / sp
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-bold text-sm text-[var(--brand)] font-mono">
                    {formatCurrency(item.price * item.quantity)}
                  </span>
                </div>

              {item.note && (
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={item.note}
                    onChange={(e) => updateCartItem(item.id, { note: e.target.value })}
                    placeholder="Ghi chú món..."
                    className="w-full text-[11px] text-amber-900 bg-amber-50/80 pl-2 pr-6 py-1.5 rounded border border-amber-100/80 focus:border-[var(--brand)] focus:bg-white outline-none leading-relaxed font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => updateCartItem(item.id, { note: '' })}
                    title="Xóa ghi chú món"
                    className="absolute right-1.5 text-amber-700/60 hover:text-red-600 p-0.5 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              <div className="flex justify-between items-center pt-1 border-t border-stone-200/60">
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => updateCartItem(item.id, { quantity: Math.max(1, item.quantity - 1) })} 
                    className="w-6 h-6 rounded-md bg-white border border-gray-300 flex items-center justify-center font-bold text-xs hover:bg-gray-100 active:scale-95"
                  >
                    -
                  </button>
                  <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                  <button 
                    onClick={() => updateCartItem(item.id, { quantity: item.quantity + 1 })} 
                    className="w-6 h-6 rounded-md bg-[var(--brand)] text-white flex items-center justify-center font-bold text-xs hover:bg-emerald-900 active:scale-95"
                  >
                    +
                  </button>
                </div>
                <button 
                  onClick={() => removeFromCart(item.id)} 
                  className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1 p-1 hover:bg-red-50 rounded"
                >
                  <Trash2 size={13} /> Xóa
                </button>
              </div>
            </div>
            );
          })}

          {(cart || []).length === 0 && (
            <div className="text-center text-gray-400 py-12 flex flex-col items-center">
              <p className="text-sm font-semibold">Giỏ hàng đang trống</p>
              <p className="text-xs mt-1">Chọn món ở menu bên trái để thêm vào đơn</p>
            </div>
          )}

          {/* Tùy chọn toàn đơn (Order Options) */}
          {(cart || []).length > 0 && (
            <div className="mt-4 pt-4 border-t border-stone-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal size={13} className="text-[var(--brand)]" />
                  <span className="font-bold text-xs uppercase tracking-wider text-gray-700">Tùy chọn toàn đơn</span>
                </div>
                <select
                  value={orderSource}
                  onChange={(e) => {
                    const v = e.target.value as OrderSource;
                    setOrderSource(v);
                    if (v !== DINE_IN) { setPosTableId(null); setPayTiming('now'); }
                  }}
                  className="text-xs bg-stone-100 border border-stone-200 rounded-lg px-2 py-1 font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
                >
                  {BRAND.orderSources.map(src => (
                    <option key={src} value={src}>{src}</option>
                  ))}
                </select>
              </div>

              {/* Chọn bàn & thời điểm trả tiền (khách ngồi tại quán) */}
              {isDineIn && (
                <div className="rounded-xl border border-[var(--brand)]/20 bg-[var(--cream-light)] p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--brand)] uppercase tracking-wide">
                    <Armchair size={13} /> Chọn bàn
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {TABLE_IDS.map(t => {
                      const info = tableInfo[t];
                      const active = posTableId === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setPosTableId(active ? null : t)}
                          className={`relative h-10 rounded-lg text-sm font-black border transition-all cursor-pointer active:scale-95 ${
                            active
                              ? 'bg-[var(--brand)] text-white border-[var(--brand)] shadow-md'
                              : info?.unpaid > 0
                                ? 'bg-amber-50 text-amber-900 border-amber-300 hover:border-amber-500'
                                : info?.occupied
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:border-emerald-500'
                                  : 'bg-white text-stone-700 border-stone-200 hover:border-[var(--brand)]/50'
                          }`}
                          title={info?.unpaid > 0 ? `Chưa trả ${formatCurrency(info.unpaid)}` : info?.occupied ? 'Đang có khách' : 'Bàn trống'}
                        >
                          {t}
                          {info?.occupied && !active && (
                            <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${info.unpaid > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-semibold text-gray-600">Trả tiền:</span>
                    <div className="inline-flex rounded-lg p-0.5 bg-stone-100 border border-stone-200 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPayTiming('now')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1 cursor-pointer ${payTiming === 'now' ? 'bg-[var(--brand)] text-white shadow-xs font-semibold' : 'text-gray-600 hover:text-gray-900'}`}
                      >
                        <Check size={12} /> Trả ngay
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayTiming('later')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1 cursor-pointer ${payTiming === 'later' ? 'bg-amber-500 text-white shadow-xs font-semibold' : 'text-gray-600 hover:text-gray-900'}`}
                      >
                        <Clock size={12} /> Trả lúc về
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] text-stone-500 leading-snug">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1" />chưa trả tiền
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 ml-2.5 mr-1" />có khách (đã trả)
                  </p>
                </div>
              )}

              {/* Ghi chú áp dụng cho toàn đơn */}
              <div>
                <input
                  type="text"
                  placeholder="Ghi chú áp dụng cho toàn đơn (VD: Riêng đá, ít ngọt...)"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-stone-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[var(--brand)] bg-stone-50/50 placeholder:text-gray-400"
                />
              </div>

              {/* Giảm giá tổng bill */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1">
                    <Tag size={11} className="text-amber-700" /> Giảm giá toàn đơn:
                  </span>
                  <div className="inline-flex rounded-lg p-0.5 bg-stone-100 border border-stone-200 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setBillDiscountType('none');
                        setBillDiscountValue('');
                      }}
                      className={`px-2 py-0.5 rounded-md font-medium transition-all cursor-pointer ${
                        billDiscountType === 'none'
                          ? 'bg-white text-gray-900 shadow-xs font-semibold'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      Không giảm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBillDiscountType('fixed');
                      }}
                      className={`px-2 py-0.5 rounded-md font-medium transition-all cursor-pointer ${
                        billDiscountType === 'fixed'
                          ? 'bg-[var(--brand)] text-white shadow-xs font-semibold'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      Giảm tiền
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBillDiscountType('percent');
                      }}
                      className={`px-2 py-0.5 rounded-md font-medium transition-all cursor-pointer ${
                        billDiscountType === 'percent'
                          ? 'bg-[var(--brand)] text-white shadow-xs font-semibold'
                          : 'text-gray-500 hover:text-gray-900'
                      }`}
                    >
                      Giảm %
                    </button>
                  </div>
                </div>

                {billDiscountType === 'fixed' && (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        placeholder="Nhập số tiền giảm (VNĐ, VD: 5000)"
                        value={billDiscountValue}
                        onChange={(e) => setBillDiscountValue(e.target.value ? Math.max(0, parseInt(e.target.value, 10)) : '')}
                        className="w-full pl-2.5 pr-10 py-1.5 border border-amber-300 bg-amber-50/40 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-amber-500 text-gray-900 font-semibold"
                      />
                      <span className="absolute right-2.5 top-1.5 text-[11px] text-gray-500 font-medium pointer-events-none">
                        VNĐ
                      </span>
                    </div>
                    {billDiscountAmount > 0 && (
                      <span className="text-[11px] font-bold text-amber-800 font-mono whitespace-nowrap">
                        -{formatCurrency(billDiscountAmount)}
                      </span>
                    )}
                  </div>
                )}

                {billDiscountType === 'percent' && (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        placeholder="Nhập % giảm (VD: 10)"
                        value={billDiscountValue}
                        onChange={(e) => {
                          const val = e.target.value ? Math.min(100, Math.max(0, parseInt(e.target.value, 10))) : '';
                          setBillDiscountValue(val);
                        }}
                        className="w-full pl-2.5 pr-8 py-1.5 border border-amber-300 bg-amber-50/40 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-amber-500 text-gray-900 font-semibold"
                      />
                      <span className="absolute right-2.5 top-1.5 text-[11px] text-gray-500 font-bold pointer-events-none">
                        %
                      </span>
                    </div>
                    {billDiscountAmount > 0 && (
                      <span className="text-[11px] font-bold text-amber-800 font-mono whitespace-nowrap">
                        -{formatCurrency(billDiscountAmount)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Phụ thu toàn đơn (Collapsible / Toggle) */}
              <div>
                {!showSurchargeInput && !billSurcharge ? (
                  <button
                    type="button"
                    onClick={() => setShowSurchargeInput(true)}
                    className="text-[11px] text-gray-500 hover:text-stone-800 font-medium flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus size={12} /> Phụ thu toàn đơn
                  </button>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-gray-600">Phụ thu toàn đơn:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBillSurcharge('');
                          setShowSurchargeInput(false);
                        }}
                        className="text-[10px] text-gray-400 hover:text-red-500 cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        placeholder="Số tiền phụ thu (VNĐ, VD: 10000)"
                        value={billSurcharge}
                        onChange={(e) => setBillSurcharge(e.target.value ? Math.max(0, parseInt(e.target.value, 10)) : '')}
                        className="w-full pl-2.5 pr-10 py-1.5 border border-stone-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[var(--brand)] bg-stone-50/50"
                      />
                      <span className="absolute right-2.5 top-1.5 text-[11px] text-gray-500 font-medium pointer-events-none">
                        VNĐ
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Hình thức thanh toán */}
              {!(isDineIn && payTiming === 'later') && (
              <div className="pt-1 flex items-center justify-between border-t border-stone-100">
                <span className="text-[11px] font-semibold text-gray-600">Hình thức thanh toán:</span>
                <div className="inline-flex rounded-lg p-0.5 bg-stone-100 border border-stone-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('Tiền mặt')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1 cursor-pointer ${
                      paymentMethod === 'Tiền mặt'
                        ? 'bg-[var(--brand)] text-white shadow-xs font-semibold'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Banknote size={12} /> Tiền mặt
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('Chuyển khoản')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1 cursor-pointer ${
                      paymentMethod === 'Chuyển khoản'
                        ? 'bg-[var(--brand)] text-white shadow-xs font-semibold'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <CreditCard size={12} /> Chuyển khoản
                  </button>
                </div>
              </div>
              )}
            </div>
          )}
        </div>

        {/* Checkout bottom bar */}
        <div className="p-2.5 sm:p-3.5 bg-stone-100/90 border-t border-stone-200 space-y-2 sm:space-y-2.5 shrink-0">
          {(billDiscountAmount > 0 || billSurchargeAmount > 0) ? (
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính:</span>
                <span className="font-mono">{formatCurrency(orderSubtotal)}</span>
              </div>
              {billDiscountAmount > 0 && (
                <div className="flex justify-between text-amber-800 font-medium">
                  <span>Giảm toàn đơn{billDiscountType === 'percent' ? ` (${billDiscountValue}%)` : ''}:</span>
                  <span className="font-mono">-{formatCurrency(billDiscountAmount)}</span>
                </div>
              )}
              {billSurchargeAmount > 0 && (
                <div className="flex justify-between text-stone-700 font-medium">
                  <span>Phụ thu toàn đơn:</span>
                  <span className="font-mono">+{formatCurrency(billSurchargeAmount)}</span>
                </div>
              )}
              <div className="border-t border-stone-200 pt-1.5 flex justify-between items-baseline font-bold">
                <span className="text-gray-700 text-xs">TỔNG THANH TOÁN ({formatOrderCountBadge(getOrderProductionCounts(cart, menuMap))}):</span>
                <span className="text-xl text-[var(--brand)] font-mono">{formatCurrency(orderFinalTotal)}</span>
              </div>
            </div>
          ) : (
            <div className="flex justify-between items-baseline">
              <span className="text-xs font-semibold text-gray-600">TỔNG THANH TOÁN ({formatOrderCountBadge(getOrderProductionCounts(cart, menuMap))}):</span>
              <span className="text-xl font-bold text-[var(--brand)] font-mono">{formatCurrency(orderFinalTotal)}</span>
            </div>
          )}

          {/* Row 1: Print Actions (In tem & Tem không giá) - Hidden on Mobile, Visible on Desktop (md:grid) */}
          <div className={`hidden md:grid ${CAN_PRINT_NO_PRICE ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
            <button 
              type="button"
              onClick={handlePrintTemp}
              disabled={cart.length === 0}
              className="py-2.5 bg-white border border-[var(--brand)]/50 text-[var(--brand)] hover:bg-emerald-50 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer shadow-xs active:scale-98"
            >
              <Printer size={15} className="text-[var(--brand)]" /> <span>In tem</span>
            </button>
            {CAN_PRINT_NO_PRICE && (
            <button 
              type="button"
              onClick={handlePrintTempNoPrice}
              disabled={cart.length === 0}
              className="py-2.5 bg-white border border-[var(--accent)]/60 text-stone-800 hover:bg-amber-50 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer shadow-xs active:scale-98"
              title="In tem không hiển thị giá tiền"
            >
              <Tag size={15} className="text-[var(--accent)]" /> <span>Tem không giá</span>
            </button>
            )}
          </div>

          {/* Row 2: Complete Order CTA - Full width, 44-48px height on mobile */}
          <button 
            type="button"
            onClick={handleCompleteOrder}
            disabled={cart.length === 0}
            className="w-full min-h-[44px] sm:min-h-[48px] py-3 bg-[var(--brand)] hover:bg-emerald-950 text-white rounded-xl font-bold text-sm shadow-md active:scale-98 disabled:opacity-40 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check size={18} /> <span>{isDineIn && payTiming === 'later' ? `Ghi vào Bàn ${posTableId || '?'} (trả sau)` : 'Hoàn tất đơn'}</span>
          </button>
          <button 
            onClick={() => { clearCart(); setPosTableId(null); }}
            disabled={cart.length === 0}
            className="w-full py-1 text-[11px] text-red-600 font-semibold hover:underline disabled:opacity-40 cursor-pointer text-center"
          >
            Hủy đơn hiện tại
          </button>
        </div>
      </section>

      {selectedItem && (
        <ProductModal
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onAdd={(item) => {
            addToCart(item);
            setSelectedItem(null);
            toast.success(`Đã thêm ${item.name} vào đơn`);
          }}
        />
      )}

      {/* Hidden container for immediate label printing */}
      <PrintPortal>
        {buildPrintLabels({ items: cart, orderNote, tableId: isDineIn ? posTableId || undefined : undefined }, menuMap).map((lbl) => (
          <LabelTemplate
            key={lbl.id}
            labelData={lbl}
            orderDate={getSyncedTime()}
            isPreview={false}
            hidePrice={isPrintingWithoutPrice}
          />
        ))}
      </PrintPortal>

      {/* Mobile floating checkout bar */}
      {(cart || []).length > 0 && mobileTab === 'menu' && (
        <div className="lg:hidden fixed bottom-[70px] md:bottom-6 left-4 right-4 z-30 bg-[var(--brand)] text-white p-3 rounded-xl shadow-2xl flex justify-between items-center transition-all">
          <div className="flex flex-col">
            <span className="text-[9px] uppercase opacity-85 tracking-wider font-semibold text-[var(--cream)]">Đơn hiện tại</span>
            <span className="text-xs font-bold font-mono text-[var(--accent)]">
              {formatOrderCountBadge(getOrderProductionCounts(cart, menuMap))} • {formatCurrency(orderFinalTotal)}
            </span>
          </div>
          <button
            onClick={() => setMobileTab('cart')}
            className="bg-[var(--accent)] hover:bg-yellow-600 px-4 py-1.5 rounded-lg text-xs font-bold shadow-md transition-all active:scale-95 text-white"
          >
            Xem giỏ hàng →
          </button>
        </div>
      )}
    </div>
  );
}

