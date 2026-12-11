import React, { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../store';
import { MenuItem, CartItem } from '../types';
import { 
  startOfDay, 
  endOfDay, 
  subDays, 
  startOfWeek, 
  endOfWeek, 
  subWeeks, 
  startOfMonth, 
  endOfMonth, 
  subMonths 
} from 'date-fns';
import { formatCurrency, getSyncedDate } from '../utils';
import { 
  Coffee, 
  UtensilsCrossed, 
  Clock, 
  DollarSign, 
  ShoppingBag, 
  Layers, 
  CreditCard, 
  Search,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  BarChart2,
  Info,
  ChevronRight,
  Send,
  Eye,
  Download,
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import toast from 'react-hot-toast';
import ReportCategoryModal, { DetailedCategoryItem } from './ReportCategoryModal';
import { BRAND } from '../brand';
import { isOrderPaid } from '../types';
import { firebaseReady } from '../firebase';


type DateFilterType = 'Hôm nay' | 'Hôm qua' | 'Tuần này' | 'Tháng này' | 'Tùy chọn';
type ItemTabType = 'TẤT CẢ' | 'ĐỒ UỐNG' | 'ĐỒ ĂN';

const FOOD_CATEGORY = 'ĂN VẶT';
const DRINK_CATEGORIES = new Set(['TRÀ SỮA', 'TRÀ HOA QUẢ', 'SỮA TƯƠI & LATTE', 'CÀ PHÊ']);

interface ItemClassification {
  isFood: boolean;
  category: string;
}

/**
 * Classifies an order item into Food (ĂN VẶT) or Drink (TRÀ SỮA, TRÀ HOA QUẢ, SỮA TƯƠI & LATTE, CÀ PHÊ).
 * Safe against missing/legacy fields and archived menu items.
 */
function classifyOrderItem(item: CartItem, menuMap: Map<string, MenuItem>): ItemClassification {
  if (!item) return { isFood: false, category: 'TRÀ SỮA' };

  // 1. Snapshot category in item if present
  if ((item as any).category) {
    const cat = String((item as any).category).trim().toUpperCase();
    if (cat === FOOD_CATEGORY || cat === 'AN VAT') {
      return { isFood: true, category: 'ĂN VẶT' };
    }
    if (DRINK_CATEGORIES.has(cat)) {
      return { isFood: false, category: cat };
    }
  }

  // 2. Lookup in current menu by menuItemId or item.id
  const lookupId = item.menuItemId || item.id;
  if (lookupId) {
    const menuItem = menuMap.get(lookupId);
    if (menuItem && menuItem.category) {
      const cat = menuItem.category.trim().toUpperCase();
      if (cat === FOOD_CATEGORY) {
        return { isFood: true, category: 'ĂN VẶT' };
      }
      return { isFood: false, category: menuItem.category };
    }
  }

  // 3. Fallback by ID prefix
  const idStr = String(lookupId || '').toLowerCase();
  if (idStr.startsWith('av_')) return { isFood: true, category: 'ĂN VẶT' };
  if (idStr.startsWith('ts_')) return { isFood: false, category: 'TRÀ SỮA' };
  if (idStr.startsWith('hq_')) return { isFood: false, category: 'TRÀ HOA QUẢ' };
  if (idStr.startsWith('st_')) return { isFood: false, category: 'SỮA TƯƠI & LATTE' };
  if (idStr.startsWith('cp_')) return { isFood: false, category: 'CÀ PHÊ' };

  // 4. Fallback by name analysis (null-safe and accent-insensitive)
  const nameNorm = (item.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (
    nameNorm.includes('nem') ||
    nameNorm.includes('banh mi') ||
    nameNorm.includes('combo') ||
    nameNorm.includes('an vat') ||
    nameNorm.includes('khoai') ||
    nameNorm.includes('xuc xich') ||
    nameNorm.includes('pho mai')
  ) {
    return { isFood: true, category: 'ĂN VẶT' };
  }

  // Default to Beverage
  return { isFood: false, category: 'TRÀ SỮA' };
}

interface ItemAggregatedStat {
  name: string;
  isFood: boolean;
  category: string;
  qty: number;
  nominalRevenue: number;
}

export default function ReportsScreen() {
  const { orders, menu, toppings, ensureOrdersLoadedFrom, loadingSync, user } = useAppStore();

  // Filter States
  const [filter, setFilter] = useState<DateFilterType>('Hôm nay');
  const [startDate, setStartDate] = useState<string>(() => getSyncedDate().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState<string>(() => getSyncedDate().toISOString().split('T')[0]);

  // Table Tabs & Search
  const [activeItemTab, setActiveItemTab] = useState<ItemTabType>('TẤT CẢ');
  const [tableSearch, setTableSearch] = useState<string>('');

  // Category Detail Modal State (DRINK or FOOD)
  const [selectedDetailCategory, setSelectedDetailCategory] = useState<'DRINK' | 'FOOD' | null>(null);


  // Full Firestore Read-Only Backup State
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [backupStatusText, setBackupStatusText] = useState('');

  const handleBackupAllData = async () => {
    if (isBackingUp) return;

    setIsBackingUp(true);
    setBackupProgress(2);
    setBackupStatusText('Khởi tạo tiến trình đọc dữ liệu (chỉ đọc)...');

    const collectionsToBackup: Array<{ key: string; label: string; fallbackData: any[] }> = [
      { key: 'orders', label: 'Đơn hàng (orders)', fallbackData: orders || [] },
      { key: 'menu', label: 'Thực đơn (menu)', fallbackData: menu || [] },
      { key: 'toppings', label: 'Topping (toppings)', fallbackData: toppings || [] }
    ];

    try {
      const backupCollectionsData: Record<string, any[]> = {};
      const counts: Record<string, number> = {};
      const totalCols = collectionsToBackup.length;

      for (let i = 0; i < totalCols; i++) {
        const col = collectionsToBackup[i];
        const startPct = Math.round((i / totalCols) * 90);
        setBackupProgress(Math.max(5, startPct));
        setBackupStatusText(`Đang đọc ${col.label}... (${i + 1}/${totalCols})`);

        // Allow UI to paint progress bar clearly
        await new Promise(resolve => setTimeout(resolve, 120));

        try {
          // STRICTLY READ-ONLY: Only getDocs() is used. Never write, update, or delete.
          if (!firebaseReady || !user) throw new Error('Chưa đồng bộ Cloud');
          const snapshot = await getDocs(collection(db, col.key));
          const docs = snapshot.docs.map(docSnap => ({
            id: docSnap.id,
            ...docSnap.data()
          }));
          backupCollectionsData[col.key] = docs;
          counts[col.key] = docs.length;
        } catch (firestoreErr) {
          console.warn(`[Backup Read-Only] Không đọc được trực tiếp từ Firestore cho collection ${col.key}, dùng bản sao hiện tại:`, firestoreErr);
          const safeFallback = Array.isArray(col.fallbackData) ? col.fallbackData : [];
          backupCollectionsData[col.key] = safeFallback;
          counts[col.key] = safeFallback.length;
        }

        const endPct = Math.round(((i + 1) / totalCols) * 92);
        setBackupProgress(endPct);
        setBackupStatusText(`Đã đọc xong ${col.label}: ${counts[col.key]} bản ghi (${i + 1}/${totalCols})`);
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      setBackupProgress(96);
      setBackupStatusText('Đang đóng gói file JSON...');
      await new Promise(resolve => setTimeout(resolve, 120));

      const now = getSyncedDate();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const fileName = `backup-${BRAND.storagePrefix}-${dateStr}.json`;

      const fullBackupPayload = {
        backupInfo: {
          appName: `POS ${BRAND.fullName}`,
          exportedAt: now.toISOString(),
          exportedDate: dateStr,
          mode: 'READ_ONLY',
          collections: collectionsToBackup.map(c => c.key),
          counts
        },
        orders: backupCollectionsData.orders || [],
        menu: backupCollectionsData.menu || [],
        toppings: backupCollectionsData.toppings || []
      };

      const jsonString = JSON.stringify(fullBackupPayload, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setBackupProgress(100);
      setBackupStatusText(`Hoàn tất! Đã tải về ${fileName}`);
      toast.success(`Đã sao lưu thành công file ${fileName}`);

      setTimeout(() => {
        setIsBackingUp(false);
        setBackupProgress(0);
        setBackupStatusText('');
      }, 1500);
    } catch (err: any) {
      console.error('Lỗi khi sao lưu dữ liệu:', err);
      toast.error('Có lỗi xảy ra khi đọc dữ liệu sao lưu.');
      setIsBackingUp(false);
      setBackupProgress(0);
      setBackupStatusText('');
    }
  };


  // Active Date Filter Label for Modals & Badges
  const activeDateRangeLabel = useMemo(() => {
    if (filter === 'Hôm nay') return 'Hôm nay';
    if (filter === 'Hôm qua') return 'Hôm qua';
    if (filter === 'Tuần này') return 'Tuần này';
    if (filter === 'Tháng này') return 'Tháng này';
    if (startDate === endDate) return startDate;
    return `${startDate} đến ${endDate}`;
  }, [filter, startDate, endDate]);

  // Hourly Chart Tooltip Interaction States (Hover and Click/Tap)
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const activeHour = hoveredHour !== null ? hoveredHour : selectedHour;

  // Dismiss tooltip on outside click/tap
  useEffect(() => {
    if (selectedHour === null) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('#hourly-sales-chart-card')) {
        setSelectedHour(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [selectedHour]);

  // Fast Menu Map for O(1) Lookups
  const menuMap = useMemo(() => {
    const map = new Map<string, MenuItem>();
    (menu || []).forEach(item => {
      if (item && item.id) {
        map.set(item.id, item);
      }
    });
    return map;
  }, [menu]);

  // Compute Active Time Ranges & Previous Comparison Range
  const dateRanges = useMemo(() => {
    const now = getSyncedDate();

    if (filter === 'Hôm nay') {
      const curStart = startOfDay(now).getTime();
      const curEnd = endOfDay(now).getTime();
      const prevDay = subDays(now, 1);
      const prevStart = startOfDay(prevDay).getTime();
      const prevEnd = endOfDay(prevDay).getTime();
      return { curStart, curEnd, prevStart, prevEnd, prevLabel: 'so với hôm qua' };
    }

    if (filter === 'Hôm qua') {
      const yesterday = subDays(now, 1);
      const curStart = startOfDay(yesterday).getTime();
      const curEnd = endOfDay(yesterday).getTime();
      const dayBefore = subDays(now, 2);
      const prevStart = startOfDay(dayBefore).getTime();
      const prevEnd = endOfDay(dayBefore).getTime();
      return { curStart, curEnd, prevStart, prevEnd, prevLabel: 'so với ngày trước' };
    }

    if (filter === 'Tuần này') {
      const curStart = startOfWeek(now, { weekStartsOn: 1 }).getTime();
      const curEnd = endOfWeek(now, { weekStartsOn: 1 }).getTime();
      const prevWeek = subWeeks(now, 1);
      const prevStart = startOfWeek(prevWeek, { weekStartsOn: 1 }).getTime();
      const prevEnd = endOfWeek(prevWeek, { weekStartsOn: 1 }).getTime();
      return { curStart, curEnd, prevStart, prevEnd, prevLabel: 'so với tuần trước' };
    }

    if (filter === 'Tháng này') {
      const curStart = startOfMonth(now).getTime();
      const curEnd = endOfMonth(now).getTime();
      const prevMonth = subMonths(now, 1);
      const prevStart = startOfMonth(prevMonth).getTime();
      const prevEnd = endOfMonth(prevMonth).getTime();
      return { curStart, curEnd, prevStart, prevEnd, prevLabel: 'so với tháng trước' };
    }

    // 'Tùy chọn'
    const s = startDate ? new Date(startDate) : now;
    const e = endDate ? new Date(endDate) : now;
    const curStart = startOfDay(s).getTime();
    const curEnd = endOfDay(e).getTime();
    const duration = Math.max(86400000, curEnd - curStart + 1);
    const prevStart = curStart - duration;
    const prevEnd = curStart - 1;
    return { curStart, curEnd, prevStart, prevEnd, prevLabel: 'so với kỳ trước' };
  }, [filter, startDate, endDate]);

  // Kỳ báo cáo cũ hơn mốc đồng bộ (45 ngày) thì tải thêm đúng khoảng đơn còn thiếu từ Firestore
  useEffect(() => {
    const earliest = Math.min(dateRanges.curStart, dateRanges.prevStart);
    if (Number.isFinite(earliest)) {
      ensureOrdersLoadedFrom(earliest);
    }
  }, [dateRanges, ensureOrdersLoadedFrom, loadingSync]);

  // Đơn tại bàn khách chưa trả (đã tính vào doanh thu, chưa thu tiền)
  const unpaidInfo = useMemo(() => {
    const { curStart, curEnd } = dateRanges;
    const list = (Array.isArray(orders) ? orders : []).filter(o => {
      if (!o || o.status !== 'Đã hoàn tất' || isOrderPaid(o)) return false;
      const t = Number(o.createdAt) || 0;
      return t >= curStart && t <= curEnd;
    });
    return { count: list.length, total: list.reduce((sum, o) => sum + (Number(o.total) || 0), 0) };
  }, [orders, dateRanges]);

  // Single-pass Aggregation of Current and Previous Period
  const reportData = useMemo(() => {
    const safeOrders = Array.isArray(orders) ? orders : [];
    const { curStart, curEnd, prevStart, prevEnd } = dateRanges;

    // Filter current period orders (strictly excluding merged source orders)
    const periodOrders = safeOrders.filter(order => {
      if (!order || order.isMerged || order.mergedIntoOrderId) return false;
      const t = Number(order.createdAt) || (order.createdAt ? new Date(order.createdAt).getTime() : 0);
      return t >= curStart && t <= curEnd;
    });

    // Filter previous period orders (for growth comparison, strictly excluding merged source orders)
    const prevPeriodOrders = safeOrders.filter(order => {
      if (!order || order.isMerged || order.mergedIntoOrderId) return false;
      const t = Number(order.createdAt) || (order.createdAt ? new Date(order.createdAt).getTime() : 0);
      return t >= prevStart && t <= prevEnd && order.status === 'Đã hoàn tất';
    });

    const prevCompletedRevenue = prevPeriodOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    // Current period counts
    const totalOrders = periodOrders.length;
    const completedOrdersList = periodOrders.filter(o => o.status === 'Đã hoàn tất');
    const completedOrders = completedOrdersList.length;
    const cancelledOrders = periodOrders.filter(o => o.status === 'Đã huỷ').length;
    const processingOrders = periodOrders.filter(o => o.status === 'Đang làm').length;

    let totalRevenue = 0;
    let totalDrinkRevenue = 0;
    let totalFoodRevenue = 0;
    let totalDrinkCups = 0;
    let totalFoodQuantity = 0;

    const itemStatsMap = new Map<string, ItemAggregatedStat>();
    const detailedDrinkMap = new Map<string, DetailedCategoryItem>();
    const detailedFoodMap = new Map<string, DetailedCategoryItem>();

    const hourlyMap = new Map<number, { 
      hour: number; 
      count: number; 
      revenue: number; 
      drinkRevenue: number; 
      foodRevenue: number; 
    }>();
    
    for (let h = 0; h < 24; h++) {
      hourlyMap.set(h, { hour: h, count: 0, revenue: 0, drinkRevenue: 0, foodRevenue: 0 });
    }

    const sourceMap = new Map<string, { source: string; count: number; revenue: number }>();
    const paymentMap = new Map<string, { method: string; count: number; revenue: number }>();

    completedOrdersList.forEach(order => {
      const items = Array.isArray(order.items) ? order.items : [];
      let orderDrinkSubtotal = 0;
      let orderFoodSubtotal = 0;

      const orderLineItems: Array<{
        qty: number;
        lineTotal: number;
        isFood: boolean;
        category: string;
        sizeKey: 'M' | 'L' | 'other';
        itemName: string;
      }> = [];

      // 1. Process Items in this completed order
      items.forEach(item => {
        if (!item) return;
        const qty = Math.max(1, Number(item.quantity) || 1);
        const unitPrice = Number(item.price) || Number(item.finalUnitPrice) || 0;
        const lineTotal = unitPrice * qty;

        const { isFood, category } = classifyOrderItem(item, menuMap);

        let sizeKey: 'M' | 'L' | 'other' = 'other';
        const rawSize = String(item.size || '').trim().toUpperCase();
        if (rawSize === 'M') sizeKey = 'M';
        else if (rawSize === 'L') sizeKey = 'L';

        if (isFood) {
          totalFoodQuantity += qty;
          orderFoodSubtotal += lineTotal;
        } else {
          totalDrinkCups += qty;
          orderDrinkSubtotal += lineTotal;
        }

        // Aggregate for legacy Item Table
        const itemName = String(item.name || 'Món không tên').trim();
        if (!itemStatsMap.has(itemName)) {
          itemStatsMap.set(itemName, {
            name: itemName,
            isFood,
            category,
            qty: 0,
            nominalRevenue: 0
          });
        }
        const stat = itemStatsMap.get(itemName)!;
        stat.qty += qty;
        stat.nominalRevenue += lineTotal;

        orderLineItems.push({
          qty,
          lineTotal,
          isFood,
          category,
          sizeKey,
          itemName
        });
      });

      // 2. Pro-Rata allocation of billDiscount & billSurcharge to guarantee exact category revenue balance
      const orderPreAdjSubtotal = orderDrinkSubtotal + orderFoodSubtotal;
      const orderFinalTotal = typeof order.total === 'number'
        ? order.total
        : Math.max(0, orderPreAdjSubtotal - (order.billDiscountAmount || 0) + (order.billSurcharge || 0));

      totalRevenue += orderFinalTotal;

      let orderDrinkRevenue = 0;
      let orderFoodRevenue = 0;

      if (orderPreAdjSubtotal > 0) {
        const drinkRatio = orderDrinkSubtotal / orderPreAdjSubtotal;
        orderDrinkRevenue = Math.round(orderFinalTotal * drinkRatio);
        orderFoodRevenue = orderFinalTotal - orderDrinkRevenue; // exact reconciliation
      } else {
        orderDrinkRevenue = orderFinalTotal;
        orderFoodRevenue = 0;
      }

      totalDrinkRevenue += orderDrinkRevenue;
      totalFoodRevenue += orderFoodRevenue;

      // 3. Pro-rata allocate revenue to individual drink & food items for exact reconciliation
      let allocatedDrinkRevSum = 0;
      let allocatedFoodRevSum = 0;

      const drinkLines = orderLineItems.filter(l => !l.isFood);
      const foodLines = orderLineItems.filter(l => l.isFood);

      drinkLines.forEach((li, idx) => {
        let itemRev = 0;
        if (orderDrinkSubtotal > 0) {
          if (idx === drinkLines.length - 1) {
            itemRev = orderDrinkRevenue - allocatedDrinkRevSum;
          } else {
            itemRev = Math.round(li.lineTotal * (orderDrinkRevenue / orderDrinkSubtotal));
            allocatedDrinkRevSum += itemRev;
          }
        } else {
          itemRev = 0;
        }

        if (!detailedDrinkMap.has(li.itemName)) {
          detailedDrinkMap.set(li.itemName, {
            name: li.itemName,
            isFood: false,
            category: li.category,
            qty: 0,
            revenue: 0,
            sizeM: 0,
            sizeL: 0,
            sizeOther: 0
          });
        }
        const dStat = detailedDrinkMap.get(li.itemName)!;
        dStat.qty += li.qty;
        dStat.revenue += itemRev;
        if (li.sizeKey === 'M') dStat.sizeM += li.qty;
        else if (li.sizeKey === 'L') dStat.sizeL += li.qty;
        else dStat.sizeOther += li.qty;
      });

      foodLines.forEach((li, idx) => {
        let itemRev = 0;
        if (orderFoodSubtotal > 0) {
          if (idx === foodLines.length - 1) {
            itemRev = orderFoodRevenue - allocatedFoodRevSum;
          } else {
            itemRev = Math.round(li.lineTotal * (orderFoodRevenue / orderFoodSubtotal));
            allocatedFoodRevSum += itemRev;
          }
        } else {
          itemRev = 0;
        }

        if (!detailedFoodMap.has(li.itemName)) {
          detailedFoodMap.set(li.itemName, {
            name: li.itemName,
            isFood: true,
            category: li.category,
            qty: 0,
            revenue: 0,
            sizeM: 0,
            sizeL: 0,
            sizeOther: 0
          });
        }
        const fStat = detailedFoodMap.get(li.itemName)!;
        fStat.qty += li.qty;
        fStat.revenue += itemRev;
        if (li.sizeKey === 'M') fStat.sizeM += li.qty;
        else if (li.sizeKey === 'L') fStat.sizeL += li.qty;
        else fStat.sizeOther += li.qty;
      });

      // 4. Hourly Stats with Stacked Drink/Food breakdown
      const orderTime = Number(order.createdAt) || (order.createdAt ? new Date(order.createdAt).getTime() : 0);
      const d = new Date(orderTime);
      const hour = d.getHours();
      if (hourlyMap.has(hour)) {
        const slot = hourlyMap.get(hour)!;
        slot.count += 1;
        slot.revenue += orderFinalTotal;
        slot.drinkRevenue += orderDrinkRevenue;
        slot.foodRevenue += orderFoodRevenue;
      }

      // 5. Source Stats
      const src = order.source ? String(order.source).trim() : 'Không xác định';
      if (!sourceMap.has(src)) {
        sourceMap.set(src, { source: src, count: 0, revenue: 0 });
      }
      const srcStat = sourceMap.get(src)!;
      srcStat.count += 1;
      srcStat.revenue += orderFinalTotal;

      // 6. Payment Method Stats
      const rawPm = order.paymentMethod ? String(order.paymentMethod).trim() : '';
      const pm = rawPm || 'Chưa xác định';
      if (!paymentMap.has(pm)) {
        paymentMap.set(pm, { method: pm, count: 0, revenue: 0 });
      }
      const pmStat = paymentMap.get(pm)!;
      pmStat.count += 1;
      pmStat.revenue += orderFinalTotal;
    });

    // Detailed Drink & Food Breakdown arrays
    const drinkBreakdown = Array.from(detailedDrinkMap.values()).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
    const foodBreakdown = Array.from(detailedFoodMap.values()).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);

    // Revenue Percentage calculation
    const drinkRevenuePercent = totalRevenue > 0 ? (totalDrinkRevenue / totalRevenue) * 100 : 0;
    const foodRevenuePercent = totalRevenue > 0 ? (totalFoodRevenue / totalRevenue) * 100 : 0;

    // AOV (Average Order Value)
    const aov = completedOrders > 0 ? Math.round(totalRevenue / completedOrders) : 0;

    // Growth comparison %
    let growthPercent: number | null = null;
    if (prevCompletedRevenue > 0) {
      growthPercent = ((totalRevenue - prevCompletedRevenue) / prevCompletedRevenue) * 100;
    }

    // Top Selling Drink & Food
    const allItemsList = Array.from(itemStatsMap.values());
    const drinkItems = allItemsList
      .filter(i => !i.isFood)
      .sort((a, b) => b.qty - a.qty || b.nominalRevenue - a.nominalRevenue);
    const foodItems = allItemsList
      .filter(i => i.isFood)
      .sort((a, b) => b.qty - a.qty || b.nominalRevenue - a.nominalRevenue);

    const topDrink = drinkItems.length > 0 ? drinkItems[0] : null;
    const topFood = foodItems.length > 0 ? foodItems[0] : null;

    // Peak Hour (Hour with highest completed revenue)
    const activeHourly = Array.from(hourlyMap.values());
    const hoursWithSales = activeHourly.filter(h => h.count > 0);
    const peakHour = hoursWithSales.length > 0
      ? [...hoursWithSales].sort((a, b) => b.revenue - a.revenue || b.count - a.count)[0]
      : null;

    // Filter hourly stats to active operating range (default 07:00 to 23:00, or expands if there are sales)
    const salesHours = hoursWithSales.map(h => h.hour);
    const minH = salesHours.length > 0 ? Math.min(7, Math.min(...salesHours)) : 7;
    const maxH = salesHours.length > 0 ? Math.max(23, Math.max(...salesHours)) : 23;
    const displayedHourlyStats = activeHourly.filter(h => h.hour >= minH && h.hour <= maxH);

    // Source & Payment arrays sorted
    const sourceStats = Array.from(sourceMap.values()).sort((a, b) => b.revenue - a.revenue);
    const paymentStats = Array.from(paymentMap.values()).sort((a, b) => b.revenue - a.revenue);

    // Check if there is genuine recorded payment method data (not 100% "Chưa xác định")
    const hasRealPaymentData = paymentStats.some(pm => pm.method !== 'Chưa xác định' && pm.count > 0);

    return {
      totalRevenue,
      totalDrinkRevenue,
      totalFoodRevenue,
      drinkRevenuePercent,
      foodRevenuePercent,
      totalDrinkCups,
      totalFoodQuantity,
      totalOrders,
      completedOrders,
      cancelledOrders,
      processingOrders,
      aov,
      prevCompletedRevenue,
      growthPercent,
      topDrink,
      topFood,
      peakHour,
      hourlyStats: displayedHourlyStats,
      sourceStats,
      paymentStats,
      hasRealPaymentData,
      allItemsList,
      drinkItems,
      foodItems,
      drinkBreakdown,
      foodBreakdown
    };
  }, [orders, dateRanges, menuMap]);

  // Filter and Search Table Items
  const filteredTableItems = useMemo(() => {
    let list: ItemAggregatedStat[] = [];
    if (activeItemTab === 'ĐỒ UỐNG') {
      list = reportData.drinkItems;
    } else if (activeItemTab === 'ĐỒ ĂN') {
      list = reportData.foodItems;
    } else {
      list = [...reportData.allItemsList].sort((a, b) => b.qty - a.qty || b.nominalRevenue - a.nominalRevenue);
    }

    const cleanSearch = tableSearch.trim().toLowerCase();
    if (cleanSearch) {
      list = list.filter(i => (i.name || '').toLowerCase().includes(cleanSearch) || (i.category || '').toLowerCase().includes(cleanSearch));
    }
    return list;
  }, [activeItemTab, tableSearch, reportData]);

  // Max hourly revenue for chart scaling
  const maxHourlyRevenue = useMemo(() => {
    const revs = reportData.hourlyStats.map(h => h.revenue);
    const max = Math.max(...revs, 0);
    return max > 0 ? max : 1;
  }, [reportData.hourlyStats]);

  return (
    <div className="p-3 sm:p-5 h-full flex flex-col max-w-6xl mx-auto w-full overflow-y-auto pb-12 text-[#2E2A26]">
      
      {/* Header & Date Range Filter */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3.5 mb-4 shrink-0">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[var(--brand)] tracking-tight flex items-center gap-2">
            <BarChart2 className="text-[var(--accent)]" size={24} />
            Báo cáo Kinh doanh
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Phân tích chuyên sâu doanh thu, số ly nước, món ăn và xu hướng bán hàng
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5 bg-white p-1 rounded-2xl border border-stone-200 shadow-xs">
            {(['Hôm nay', 'Hôm qua', 'Tuần này', 'Tháng này', 'Tùy chọn'] as DateFilterType[]).map(f => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 text-xs rounded-xl font-bold transition-all ${
                  filter === f 
                    ? 'bg-[var(--brand)] text-white shadow-xs' 
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Full Read-Only Data Backup Button */}
          <button
            type="button"
            onClick={handleBackupAllData}
            disabled={isBackingUp}
            className={`px-3.5 py-1.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all border ${
              isBackingUp
                ? 'bg-stone-100 text-stone-500 border-stone-200 cursor-wait'
                : 'bg-[var(--brand)] hover:bg-[var(--brand-dark)] text-white border-[var(--brand)] cursor-pointer'
            }`}
            title="Chỉ đọc toàn bộ dữ liệu trên Firestore và tải về máy dưới dạng file JSON"
          >
            {isBackingUp ? (
              <Loader2 size={13} className="animate-spin text-[var(--accent)]" />
            ) : (
              <Download size={13} className="text-[var(--accent)]" />
            )}
            <span>{isBackingUp ? `Đang sao lưu (${backupProgress}%)` : 'Sao lưu toàn bộ dữ liệu'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar when Reading Firestore Collections */}
      {isBackingUp && (
        <div className="bg-white p-3.5 rounded-2xl border border-[var(--brand)]/25 shadow-xs mb-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--brand)]">
              {backupProgress >= 100 ? (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              ) : (
                <Loader2 size={15} className="animate-spin text-[var(--accent)] shrink-0" />
              )}
              <span>{backupStatusText}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                Chỉ đọc (Read-only)
              </span>
              <span className="text-xs font-black font-mono text-[var(--brand)]">
                {backupProgress}%
              </span>
            </div>
          </div>
          <div className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden border border-stone-200/70">
            <div
              className="h-full bg-gradient-to-r from-[var(--brand)] to-[var(--accent)] transition-all duration-200 rounded-full"
              style={{ width: `${Math.min(100, Math.max(0, backupProgress))}%` }}
            />
          </div>
        </div>
      )}


      {/* Custom Date Range Picker (if 'Tùy chọn' is selected) */}
      {filter === 'Tùy chọn' && (
        <div className="flex flex-wrap items-center gap-3 bg-white p-3.5 rounded-2xl border border-stone-200 shadow-xs mb-4 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">Từ ngày:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-stone-200 focus:border-[var(--accent)] outline-none text-stone-800 font-semibold bg-stone-50"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">Đến ngày:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-stone-200 focus:border-[var(--accent)] outline-none text-stone-800 font-semibold bg-stone-50"
            />
          </div>
        </div>
      )}

      {/* ROW KPI 1: Doanh thu • Tổng đơn • AOV */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
        
        {/* KPI 1: DOANH THU */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-[var(--brand)]/30 transition-all sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span>Doanh thu thuần</span>
            <div className="w-7 h-7 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)] flex items-center justify-center">
              <DollarSign size={16} />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[var(--brand)] font-mono tracking-tight">
            {formatCurrency(reportData.totalRevenue)}
          </div>
          {unpaidInfo.count > 0 && (
            <div className="mt-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              Trong đó chưa thu: {formatCurrency(unpaidInfo.total)} ({unpaidInfo.count} đơn tại bàn)
            </div>
          )}
          <div className="mt-2 text-xs flex items-center gap-1 font-medium">
            {reportData.growthPercent !== null ? (
              reportData.growthPercent > 0 ? (
                <span className="inline-flex items-center text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-bold">
                  <ArrowUpRight size={13} className="mr-0.5" />
                  +{reportData.growthPercent.toFixed(1)}% {dateRanges.prevLabel}
                </span>
              ) : reportData.growthPercent < 0 ? (
                <span className="inline-flex items-center text-red-700 bg-red-50 px-2 py-0.5 rounded-md font-bold">
                  <ArrowDownRight size={13} className="mr-0.5" />
                  {reportData.growthPercent.toFixed(1)}% {dateRanges.prevLabel}
                </span>
              ) : (
                <span className="inline-flex items-center text-stone-600 bg-stone-100 px-2 py-0.5 rounded-md font-bold">
                  0.0% {dateRanges.prevLabel}
                </span>
              )
            ) : (
              <span className="text-stone-400">Chưa có dữ liệu kỳ trước</span>
            )}
          </div>
        </div>

        {/* KPI 2: TỔNG ĐƠN */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-[var(--brand)]/30 transition-all">
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span>Tổng số đơn</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <ShoppingBag size={16} />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-stone-900 font-mono tracking-tight">
            {reportData.totalOrders} <span className="text-sm font-semibold text-stone-500">đơn</span>
          </div>
          <div className="mt-2 text-xs text-stone-500 font-medium flex items-center gap-2">
            <span className="text-emerald-700 font-semibold">{reportData.completedOrders} thành công</span>
            <span>•</span>
            <span className="text-red-600 font-semibold">{reportData.cancelledOrders} đã hủy</span>
          </div>
        </div>

        {/* KPI 3: GIÁ TRỊ TB / ĐƠN (AOV) */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-[var(--brand)]/30 transition-all">
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span>Giá trị TB / Đơn (AOV)</span>
            <div className="w-7 h-7 rounded-lg bg-[var(--accent)]/15 text-[var(--accent-dark)] flex items-center justify-center">
              <Sparkles size={16} />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-[var(--accent-dark)] font-mono tracking-tight">
            {formatCurrency(reportData.aov)}
          </div>
          <div className="mt-2 text-xs text-stone-400 font-medium">
            Tính trên {reportData.completedOrders} đơn hoàn tất
          </div>
        </div>

      </div>

      {/* ROW KPI 2: Đồ uống • Đồ ăn • Trạng thái đơn */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
        
        {/* KPI 4: ĐỒ UỐNG (Clickable) */}
        <div 
          onClick={() => setSelectedDetailCategory('DRINK')}
          className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-[var(--brand)]/50 hover:shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer group select-none"
          title="Bấm để xem chi tiết đồ uống bán ra"
        >
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span className="flex items-center gap-1.5 text-emerald-800 group-hover:text-[var(--brand)] transition-colors">
              <Coffee size={15} /> Đồ uống
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
                Trà sữa & Cà phê
              </span>
              <span className="text-[10px] text-emerald-700 font-bold flex items-center group-hover:translate-x-0.5 transition-transform">
                Chi tiết <ChevronRight size={11} className="inline ml-0.5" />
              </span>
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-800 font-mono tracking-tight">
            {reportData.totalDrinkCups} <span className="text-sm font-semibold text-emerald-600">ly</span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xs text-stone-600 font-medium flex justify-between">
              <span>Doanh thu nước:</span>
              <strong className="font-mono text-[var(--brand)]">{formatCurrency(reportData.totalDrinkRevenue)}</strong>
            </div>
            <div className="text-[11px] text-stone-500 font-medium flex justify-between">
              <span>Tỷ trọng doanh thu:</span>
              <strong className="text-emerald-700 font-bold">{reportData.drinkRevenuePercent.toFixed(1)}%</strong>
            </div>
          </div>
        </div>

        {/* KPI 5: ĐỒ ĂN (Clickable) */}
        <div 
          onClick={() => setSelectedDetailCategory('FOOD')}
          className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-[var(--accent)]/60 hover:shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer group select-none"
          title="Bấm để xem chi tiết đồ ăn bán ra"
        >
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span className="flex items-center gap-1.5 text-amber-800 group-hover:text-amber-900 transition-colors">
              <UtensilsCrossed size={15} /> Đồ ăn vặt
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-amber-700 font-bold flex items-center group-hover:translate-x-0.5 transition-transform">
                Chi tiết <ChevronRight size={11} className="inline ml-0.5" />
              </span>
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-800 font-mono tracking-tight">
            {reportData.totalFoodQuantity} <span className="text-sm font-semibold text-amber-600">món</span>
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-xs text-stone-600 font-medium flex justify-between">
              <span>Doanh thu đồ ăn:</span>
              <strong className="font-mono text-[var(--brand)]">{formatCurrency(reportData.totalFoodRevenue)}</strong>
            </div>
            <div className="text-[11px] text-stone-500 font-medium flex justify-between">
              <span>Tỷ trọng doanh thu:</span>
              <strong className="text-amber-700 font-bold">{reportData.foodRevenuePercent.toFixed(1)}%</strong>
            </div>
          </div>
        </div>

        {/* KPI 6: TRẠNG THÁI ĐƠN */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between hover:border-stone-400 transition-all sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-stone-500 text-xs font-bold uppercase tracking-wider mb-1.5">
            <span>Trạng thái đơn hàng</span>
            <div className="w-7 h-7 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
              <Layers size={16} />
            </div>
          </div>
          <div className="flex items-center gap-3.5 my-auto">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-emerald-500 shrink-0"></div>
              <div>
                <div className="text-base font-black text-stone-900 font-mono leading-none">
                  {reportData.completedOrders}
                </div>
                <div className="text-[11px] text-stone-500 font-medium mt-0.5">Thành công</div>
              </div>
            </div>

            <div className="h-7 w-px bg-stone-200"></div>

            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500 shrink-0"></div>
              <div>
                <div className="text-base font-black text-stone-900 font-mono leading-none">
                  {reportData.cancelledOrders}
                </div>
                <div className="text-[11px] text-stone-500 font-medium mt-0.5">Đã hủy</div>
              </div>
            </div>

            {reportData.processingOrders > 0 && (
              <>
                <div className="h-7 w-px bg-stone-200"></div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-amber-400 shrink-0"></div>
                  <div>
                    <div className="text-base font-black text-stone-900 font-mono leading-none">
                      {reportData.processingOrders}
                    </div>
                    <div className="text-[11px] text-stone-500 font-medium mt-0.5">Đang làm</div>
                  </div>
                </div>
              </>
            )}
          </div>
          <div className="mt-2 text-xs text-stone-400 font-medium">
            Tỷ lệ hoàn tất: {reportData.totalOrders > 0 ? Math.round((reportData.completedOrders / reportData.totalOrders) * 100) : 0}%
          </div>
        </div>

      </div>

      {/* ROW KPI 3: Top Insights (Đồ uống bán chạy • Món ăn bán chạy • Khung giờ tốt nhất) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        
        {/* Insight 1: ĐỒ UỐNG BÁN CHẠY */}
        <div className="bg-[var(--cream-light)] p-3.5 rounded-2xl border border-[var(--brand)]/15 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center shrink-0">
            <Coffee size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase text-stone-500 tracking-wider">Đồ uống bán chạy nhất</div>
            <div className="text-sm font-bold text-stone-900 truncate mt-0.5">
              {reportData.topDrink ? reportData.topDrink.name : 'Chưa có dữ liệu'}
            </div>
            <div className="text-xs font-semibold text-emerald-800 font-mono mt-0.5">
              {reportData.topDrink 
                ? `${reportData.topDrink.qty} ly • ${formatCurrency(reportData.topDrink.nominalRevenue)}`
                : 'Chưa có ly nước nào'}
            </div>
          </div>
        </div>

        {/* Insight 2: MÓN ĂN BÁN CHẠY */}
        <div className="bg-[var(--cream-light)] p-3.5 rounded-2xl border border-[var(--brand)]/15 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
            <UtensilsCrossed size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase text-stone-500 tracking-wider">Món ăn bán chạy nhất</div>
            <div className="text-sm font-bold text-stone-900 truncate mt-0.5">
              {reportData.topFood ? reportData.topFood.name : 'Chưa có dữ liệu'}
            </div>
            <div className="text-xs font-semibold text-amber-800 font-mono mt-0.5">
              {reportData.topFood 
                ? `${reportData.topFood.qty} món • ${formatCurrency(reportData.topFood.nominalRevenue)}`
                : 'Chưa có món ăn nào'}
            </div>
          </div>
        </div>

        {/* Insight 3: KHUNG GIỜ TỐT NHẤT */}
        <div className="bg-[var(--cream-light)] p-3.5 rounded-2xl border border-[var(--brand)]/15 shadow-xs flex items-center gap-3 sm:col-span-2 lg:col-span-1">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase text-stone-500 tracking-wider">Khung giờ bán tốt nhất</div>
            <div className="text-sm font-bold text-stone-900 truncate mt-0.5 font-mono">
              {reportData.peakHour 
                ? `${String(reportData.peakHour.hour).padStart(2, '0')}:00 - ${String((reportData.peakHour.hour + 1) % 24).padStart(2, '0')}:00`
                : 'Chưa có dữ liệu'}
            </div>
            <div className="text-xs font-semibold text-[var(--brand)] font-mono mt-0.5">
              {reportData.peakHour 
                ? `${formatCurrency(reportData.peakHour.revenue)} • ${reportData.peakHour.count} đơn`
                : 'Chưa có giao dịch'}
            </div>
          </div>
        </div>

      </div>

      {/* SECTION: Doanh thu theo khung giờ (Compact Stacked Bar Chart) */}
      <div 
        id="hourly-sales-chart-card" 
        className="bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/90 shadow-xs mb-4 relative overflow-visible w-full min-w-0"
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-bold text-xs sm:text-sm text-[var(--brand)] uppercase tracking-wide flex items-center gap-2">
              <Clock size={16} className="text-[var(--accent)]" /> Doanh thu theo khung giờ
            </h3>
            <p className="text-[10px] sm:text-[11px] text-stone-400 mt-0.5">Phân bổ doanh thu theo giờ hoạt động của quán (07h - 23h)</p>
          </div>

          {/* Chart Legend */}
          <div className="flex items-center gap-3 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--brand)]"></span>
              <span className="text-stone-600">Đồ uống</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--accent)]"></span>
              <span className="text-stone-600">Đồ ăn</span>
            </div>
          </div>
        </div>

        {/* Stacked Bar Chart Container */}
        <div className="h-36 sm:h-40 pt-2 flex items-end gap-0.5 sm:gap-1.5 md:gap-2 border-b border-stone-200 pb-1.5 overflow-visible relative w-full min-w-0">
          {reportData.hourlyStats.map(slot => {
            const heightPercent = maxHourlyRevenue > 0 ? (slot.revenue / maxHourlyRevenue) * 100 : 0;
            const isPeak = reportData.peakHour && reportData.peakHour.hour === slot.hour && slot.revenue > 0;
            const hasData = slot.count > 0 || slot.revenue > 0;
            const isActive = activeHour === slot.hour && hasData;
            
            const drinkRatio = slot.revenue > 0 ? (slot.drinkRevenue / slot.revenue) * 100 : 100;
            const foodRatio = slot.revenue > 0 ? (slot.foodRevenue / slot.revenue) * 100 : 0;

            const firstSafeHour = 9;
            const lastSafeHour = 20;

            return (
              <div 
                key={slot.hour} 
                className={`flex-1 min-w-0 h-full flex flex-col justify-end items-center relative select-none ${
                  hasData ? 'cursor-pointer' : 'cursor-default'
                }`}
                onMouseEnter={() => {
                  if (hasData) setHoveredHour(slot.hour);
                }}
                onMouseLeave={() => {
                  setHoveredHour(null);
                }}
                onTouchStart={() => {
                  if (hasData) {
                    setSelectedHour(prev => prev === slot.hour ? null : slot.hour);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasData) {
                    setSelectedHour(prev => prev === slot.hour ? null : slot.hour);
                  }
                }}
              >
                {/* Floating Tooltip */}
                {isActive && (
                  <div 
                    className={`absolute bottom-full mb-2.5 z-50 pointer-events-none transition-all duration-150 animate-in fade-in zoom-in-95 ${
                      slot.hour <= firstSafeHour 
                        ? 'left-0 origin-bottom-left' 
                        : slot.hour >= lastSafeHour
                        ? 'right-0 origin-bottom-right'
                        : 'left-1/2 -translate-x-1/2 origin-bottom'
                    }`}
                  >
                    <div className="bg-[var(--cream-light)] border border-[#E5DED0] rounded-xl p-2.5 sm:p-3 shadow-xl whitespace-nowrap min-w-[150px] max-w-[210px] text-left">
                      {/* Tooltip Header: Time & Orders */}
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5DED0] pb-1 mb-1">
                        <span className="text-xs font-black text-stone-900 font-mono">
                          {String(slot.hour).padStart(2, '0')}:00 – {String(slot.hour).padStart(2, '0')}:59
                        </span>
                        <span className="text-[10px] font-bold text-stone-600 bg-white px-1.5 py-0.2 rounded border border-[#E5DED0] shadow-2xs">
                          {slot.count} đơn
                        </span>
                      </div>

                      {/* Drink Revenue */}
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
                        <span className="text-stone-600 font-medium">Đồ uống:</span>
                        <strong className="font-mono font-bold text-[var(--brand)]">
                          {formatCurrency(slot.drinkRevenue)}
                        </strong>
                      </div>

                      {/* Food Revenue */}
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                        <span className="text-stone-600 font-medium">Đồ ăn:</span>
                        <strong className="font-mono font-bold text-[var(--accent)]">
                          {formatCurrency(slot.foodRevenue)}
                        </strong>
                      </div>

                      {/* Total Revenue */}
                      <div className="border-t border-[#E5DED0] pt-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-stone-800 font-bold">Tổng:</span>
                        <strong className="font-mono font-black text-xs text-[var(--brand)]">
                          {formatCurrency(slot.revenue)}
                        </strong>
                      </div>
                    </div>

                    {/* Pointer Caret */}
                    <div 
                      className={`w-2.5 h-2.5 bg-[var(--cream-light)] border-r border-b border-[#E5DED0] rotate-45 -mt-1.5 ${
                        slot.hour <= firstSafeHour 
                          ? 'ml-3' 
                          : slot.hour >= lastSafeHour
                          ? 'ml-auto mr-3'
                          : 'mx-auto'
                      }`}
                    />
                  </div>
                )}

                {/* Stacked Bar */}
                {slot.revenue === 0 ? (
                  <div className="w-full bg-stone-100 rounded-t-xs h-1" />
                ) : (
                  <div 
                    className={`w-full rounded-t-md overflow-hidden flex flex-col justify-end transition-all duration-200 ${
                      isActive 
                        ? 'ring-2 ring-[var(--accent)] ring-offset-1 scale-[1.04] z-20 shadow-xs' 
                        : isPeak 
                        ? 'ring-2 ring-[var(--accent)]/80 ring-offset-1' 
                        : 'hover:brightness-105'
                    }`}
                    style={{ height: `${Math.max(6, heightPercent)}%` }}
                  >
                    {/* Top segment: Food */}
                    {foodRatio > 0 && (
                      <div 
                        className="w-full bg-[var(--accent)] transition-all"
                        style={{ height: `${foodRatio}%` }}
                      />
                    )}
                    {/* Bottom segment: Drink */}
                    {drinkRatio > 0 && (
                      <div 
                        className="w-full bg-[var(--brand)] transition-all"
                        style={{ height: `${drinkRatio}%` }}
                      />
                    )}
                  </div>
                )}

                {/* Hour Label */}
                <span className={`text-[8px] sm:text-[10px] font-mono mt-1 select-none leading-none ${
                  isActive 
                    ? 'font-black text-[var(--accent)]' 
                    : isPeak 
                    ? 'font-black text-[var(--brand)]' 
                    : 'text-stone-400'
                }`}>
                  <span className="sm:hidden">
                    {slot.hour % 2 === 1 || slot.hour === 7 || slot.hour === 23 || isActive || isPeak ? `${slot.hour}h` : ''}
                  </span>
                  <span className="hidden sm:inline">
                    {slot.hour}h
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION: Chi tiết món bán ra (Tabs: TẤT CẢ • ĐỒ UỐNG • ĐỒ ĂN) */}
      <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs overflow-hidden mb-4 flex flex-col">
        
        {/* Table Header Controls */}
        <div className="p-3.5 border-b border-stone-200 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-stone-50/50">
          <div className="flex items-center gap-1.5">
            {(['TẤT CẢ', 'ĐỒ UỐNG', 'ĐỒ ĂN'] as ItemTabType[]).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveItemTab(tab)}
                className={`px-3.5 py-1.5 text-xs rounded-xl font-bold transition-all ${
                  activeItemTab === tab
                    ? 'bg-[var(--brand)] text-white shadow-xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                {tab === 'TẤT CẢ' ? `Tất cả (${reportData.allItemsList.length})` :
                 tab === 'ĐỒ UỐNG' ? `Đồ uống (${reportData.drinkItems.length})` :
                 `Đồ ăn (${reportData.foodItems.length})`}
              </button>
            ))}
          </div>

          {/* Search box for table */}
          <div className="relative min-w-[200px] sm:w-64">
            <input
              type="text"
              placeholder="Tìm tên món trong bảng..."
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white focus:border-[var(--accent)] outline-none"
            />
            <Search size={14} className="absolute left-2.5 top-2 text-stone-400" />
            {tableSearch && (
              <button
                type="button"
                onClick={() => setTableSearch('')}
                className="absolute right-2.5 top-1.5 text-xs text-stone-400 hover:text-stone-700"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        {/* Table Body */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-100/60 text-stone-600 font-bold uppercase text-[11px] tracking-wider">
                <th className="p-3 pl-4">Tên món</th>
                {activeItemTab === 'TẤT CẢ' && (
                  <th className="p-3 text-center">Phân nhóm</th>
                )}
                <th className="p-3 text-center">
                  {activeItemTab === 'ĐỒ UỐNG' ? 'Số ly' :
                   activeItemTab === 'ĐỒ ĂN' ? 'Số món' : 'Số lượng'}
                </th>
                <th className="p-3 text-right">Doanh thu</th>
                {activeItemTab !== 'TẤT CẢ' && (
                  <th className="p-3 text-right pr-4">Tỷ trọng</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredTableItems.length === 0 ? (
                <tr>
                  <td colSpan={activeItemTab === 'TẤT CẢ' ? 4 : 4} className="p-8 text-center text-stone-400 text-xs sm:text-sm">
                    Chưa có dữ liệu bán hàng trong khoảng thời gian này.
                  </td>
                </tr>
              ) : (
                filteredTableItems.map(item => {
                  const baseTotal = item.isFood ? reportData.totalFoodQuantity : reportData.totalDrinkCups;
                  const ratio = baseTotal > 0 ? Math.round((item.qty / baseTotal) * 100) : 0;

                  return (
                    <tr key={item.name} className="hover:bg-stone-50/80 transition-colors">
                      <td className="p-3 pl-4 font-bold text-stone-900">
                        {item.name}
                      </td>

                      {activeItemTab === 'TẤT CẢ' && (
                        <td className="p-3 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.isFood 
                              ? 'bg-amber-100 text-amber-900 border border-amber-200' 
                              : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                          }`}>
                            {item.isFood ? 'Đồ ăn' : 'Đồ uống'}
                          </span>
                        </td>
                      )}

                      <td className="p-3 text-center font-bold text-stone-800 font-mono">
                        {item.qty} <span className="text-[11px] font-normal text-stone-500">{item.isFood ? 'món' : 'ly'}</span>
                      </td>

                      <td className="p-3 text-right font-mono font-bold text-[var(--brand)]">
                        {formatCurrency(item.nominalRevenue)}
                      </td>

                      {activeItemTab !== 'TẤT CẢ' && (
                        <td className="p-3 text-right pr-4">
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-xs font-mono font-bold text-stone-600 min-w-[32px] text-right">
                              {ratio}%
                            </span>
                            <div className="w-16 h-2 bg-stone-100 rounded-full overflow-hidden shrink-0 border border-stone-200">
                              <div 
                                className={`h-full ${item.isFood ? 'bg-[var(--accent)]' : 'bg-[var(--brand)]'}`}
                                style={{ width: `${Math.min(100, Math.max(0, ratio))}%` }}
                              />
                            </div>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION: Nguồn đơn & Hình thức thanh toán */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        
        {/* Nguồn đơn (Channels / Sources) */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col">
          <h3 className="font-bold text-xs sm:text-sm text-[var(--brand)] uppercase tracking-wide flex items-center gap-2 mb-3 border-b border-stone-100 pb-2">
            <ShoppingBag size={16} className="text-[var(--accent)]" /> Nguồn đơn hàng
          </h3>
          
          {reportData.sourceStats.length === 0 ? (
            <div className="py-6 text-center text-xs text-stone-400 my-auto">
              Chưa có dữ liệu nguồn đơn.
            </div>
          ) : (
            <div className="space-y-2.5 my-auto">
              {reportData.sourceStats.map(src => {
                const pct = reportData.totalRevenue > 0 
                  ? Math.round((src.revenue / reportData.totalRevenue) * 100) 
                  : (reportData.completedOrders > 0 ? Math.round((src.count / reportData.completedOrders) * 100) : 0);

                return (
                  <div key={src.source} className="flex flex-col gap-1">
                    <div className="flex justify-between items-center text-xs font-semibold">
                      <span className="text-stone-800">{src.source}</span>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-stone-500">{src.count} đơn ({pct}%)</span>
                        <strong className="text-[var(--brand)]">{formatCurrency(src.revenue)}</strong>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden border border-stone-200/60">
                      <div 
                        className="h-full bg-[var(--brand)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hình thức thanh toán (Payment Methods) */}
        <div className="bg-white p-4 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col">
          <h3 className="font-bold text-xs sm:text-sm text-[var(--brand)] uppercase tracking-wide flex items-center gap-2 mb-3 border-b border-stone-100 pb-2">
            <CreditCard size={16} className="text-[var(--accent)]" /> Hình thức thanh toán
          </h3>

          {!reportData.hasRealPaymentData ? (
            <div className="py-6 px-4 text-center my-auto flex flex-col items-center justify-center text-stone-400 space-y-1.5">
              <Info size={20} className="text-stone-300 mb-0.5" />
              <p className="text-xs text-stone-500 font-medium">
                Dữ liệu thanh toán sẽ được thống kê từ các đơn mới có lưu hình thức thanh toán.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 my-auto">
              {reportData.paymentStats.map(pm => {
                const pct = reportData.totalRevenue > 0 
                  ? Math.round((pm.revenue / reportData.totalRevenue) * 100) 
                  : 0;

                return (
                  <div key={pm.method} className="flex flex-col gap-1">
                    <div className="flex justify-between items-center text-xs font-semibold">
                      <span className="text-stone-800">{pm.method}</span>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-stone-500">{pm.count} đơn ({pct}%)</span>
                        <strong className="text-[var(--brand)]">{formatCurrency(pm.revenue)}</strong>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden border border-stone-200/60">
                      <div 
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>

      {/* Category Details Modal (ĐỒ UỐNG / ĐỒ ĂN) */}
      {selectedDetailCategory && (
        <ReportCategoryModal
          isOpen={Boolean(selectedDetailCategory)}
          onClose={() => setSelectedDetailCategory(null)}
          type={selectedDetailCategory}
          dateFilterLabel={activeDateRangeLabel}
          totalQuantity={selectedDetailCategory === 'DRINK' ? reportData.totalDrinkCups : reportData.totalFoodQuantity}
          totalRevenue={selectedDetailCategory === 'DRINK' ? reportData.totalDrinkRevenue : reportData.totalFoodRevenue}
          items={selectedDetailCategory === 'DRINK' ? reportData.drinkBreakdown : reportData.foodBreakdown}
        />
      )}



    </div>
  );
}
