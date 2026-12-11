import { format } from 'date-fns';

let serverTimeOffset = 0;
let isSynced = false;

export function getSyncedTime(): number {
  return Date.now() + serverTimeOffset;
}

export function getSyncedDate(): Date {
  return new Date(getSyncedTime());
}

export function isTimeSynced(): boolean {
  return isSynced;
}

export function getTimeOffset(): number {
  return serverTimeOffset;
}

export async function syncTime() {
  const urlsToTry = [
    // 1. Akamai CDN Time Server (Extremely reliable, fully CORS-friendly, zero rate limit, returns epoch seconds in UTC)
    'https://time.akamai.com/',
    // 2. World Time API (JSON, unixtime)
    'https://worldtimeapi.org/api/timezone/Asia/Ho_Chi_Minh',
    // 3. Same-origin HEAD response (accurate if server headers include 'Date')
    typeof window !== 'undefined' ? window.location.origin + '/index.html?t=' + Date.now() : ''
  ].filter(Boolean);

  for (const url of urlsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      
      const isExternal = url.includes('akamai') || url.includes('worldtimeapi');
      const response = await fetch(url, { 
        method: isExternal ? 'GET' : 'HEAD',
        signal: controller.signal,
        headers: isExternal ? {} : { 'Cache-Control': 'no-cache' }
      });
      clearTimeout(timeoutId);

      if (!response.ok) continue;

      if (url.includes('akamai.com')) {
        const text = await response.text();
        const unixtimeSec = parseFloat(text.trim());
        if (!isNaN(unixtimeSec) && unixtimeSec > 1600000000) {
          const serverMs = unixtimeSec * 1000;
          serverTimeOffset = serverMs - Date.now();
          isSynced = true;
          console.log(`[TimeSync] Synced with Akamai. Offset: ${serverTimeOffset}ms (Correct Local Time: ${new Date(serverMs).toLocaleString()})`);
          break;
        }
      } else if (url.includes('worldtimeapi.org')) {
        const data = await response.json();
        if (data && typeof data.unixtime === 'number') {
          const serverMs = data.unixtime * 1000;
          serverTimeOffset = serverMs - Date.now();
          isSynced = true;
          console.log(`[TimeSync] Synced with WorldTimeAPI. Offset: ${serverTimeOffset}ms`);
          break;
        }
      } else {
        const dateHeader = response.headers.get('date');
        if (dateHeader) {
          const serverMs = new Date(dateHeader).getTime();
          if (!isNaN(serverMs)) {
            serverTimeOffset = serverMs - Date.now();
            isSynced = true;
            console.log(`[TimeSync] Synced with Same-Origin Host. Offset: ${serverTimeOffset}ms`);
            break;
          }
        }
      }
    } catch (err) {
      console.warn(`[TimeSync] Failed to sync with ${url}:`, err);
    }
  }
}

// Perform initial sync on load in browser environments
if (typeof window !== 'undefined') {
  syncTime();
  // Keep syncing periodically
  setInterval(syncTime, 5 * 60 * 1000);
}

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

export function formatDate(timestamp: number) {
  return format(new Date(timestamp), 'HH:mm - dd/MM/yyyy');
}

export function formatTime(timestamp: number) {
  return format(new Date(timestamp), 'HH:mm');
}

/**
 * Recursively removes all keys with undefined values from objects/arrays for safe Firestore writes.
 * Preserves false, 0, "", null, Date, and Firestore special values without altering schema.
 */
export function sanitizeForFirestore<T = any>(data: T): T {
  if (data === undefined) {
    return undefined as any;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  if (data instanceof Date) {
    return data;
  }
  // Preserve Firestore Timestamp or FieldValue objects
  if (typeof (data as any).toMillis === 'function' || typeof (data as any).isEqual === 'function') {
    return data;
  }
  // If array, recursively sanitize elements and omit any undefined elements
  if (Array.isArray(data)) {
    return data
      .filter(item => item !== undefined)
      .map(item => sanitizeForFirestore(item)) as any;
  }
  // Plain objects
  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      sanitized[key] = sanitizeForFirestore(value);
    }
  }
  return sanitized as T;
}

/**
 * Builds a clean, strictly-typed MenuItem object with zero undefined keys.
 */
export function cleanMenuItemPayload(item: any): any {
  if (!item) return item;
  const payload: Record<string, any> = {
    id: String(item.id || ''),
    name: String(item.name || '').trim(),
    category: String(item.category || 'TRÀ SỮA').trim(),
    isHidden: Boolean(item.isHidden)
  };

  if (typeof item.priceM === 'number' && !isNaN(item.priceM)) payload.priceM = item.priceM;
  if (typeof item.priceL === 'number' && !isNaN(item.priceL)) payload.priceL = item.priceL;
  if (typeof item.price === 'number' && !isNaN(item.price)) payload.price = item.price;
  if (typeof item.unitPrice === 'number' && !isNaN(item.unitPrice)) payload.unitPrice = item.unitPrice;
  if (typeof item.description === 'string' && item.description.trim()) payload.description = item.description.trim();
  if (typeof item.isFeatured === 'boolean') payload.isFeatured = item.isFeatured;
  if (typeof item.isRecommended === 'boolean') payload.isRecommended = item.isRecommended;
  if (typeof item.isHighlight === 'boolean') payload.isHighlight = item.isHighlight;
  if (item.status) payload.status = item.status;
  if (typeof item.isActive === 'boolean') payload.isActive = item.isActive;
  if (typeof item.isArchived === 'boolean') payload.isArchived = item.isArchived;
  if (typeof item.sortOrder === 'number') payload.sortOrder = item.sortOrder;
  if (item.toppingPolicy) payload.toppingPolicy = item.toppingPolicy;
  if (Array.isArray(item.allowedToppingIds)) payload.allowedToppingIds = item.allowedToppingIds;
  if (typeof item.createdAt === 'number') payload.createdAt = item.createdAt;
  if (typeof item.updatedAt === 'number') payload.updatedAt = item.updatedAt;

  return sanitizeForFirestore(payload);
}

/** Bỏ dấu tiếng Việt để tìm kiếm không dấu. */
export function stripVietnameseDiacritics(str?: string | null): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Mô tả ngắn của món (nếu có). */
export function getComboDescription(item?: { description?: string; [k: string]: any } | null): string {
  return item?.description || '';
}

/** Ghi chú in sẵn cho từng món: các quán này không dùng. */
export function getDefaultItemNote(_item?: unknown): string {
  return '';
}

/**
 * Merges item-level notes and order-level notes without duplicating identical notes (case-insensitive).
 */
export function mergeItemAndOrderNotes(itemNote?: string, orderNote?: string): string {
  const parts: string[] = [];
  
  if (itemNote && itemNote.trim()) {
    const itemParts = itemNote.split(',').map(s => s.trim()).filter(Boolean);
    parts.push(...itemParts);
  }
  
  if (orderNote && orderNote.trim()) {
    const orderParts = orderNote.split(',').map(s => s.trim()).filter(Boolean);
    orderParts.forEach(op => {
      const alreadyExists = parts.some(p => p.toLowerCase() === op.toLowerCase());
      if (!alreadyExists) {
        parts.push(op);
      }
    });
  }
  
  return parts.join(', ');
}

// -------------------------------------------------------------
// POS - PRODUCTION & LABEL CLASSIFICATION ENGINE
// -------------------------------------------------------------

export const FOOD_CATEGORY = 'ĂN VẶT';
export const DRINK_CATEGORIES = new Set(['TRÀ SỮA', 'TRÀ HOA QUẢ', 'SỮA TƯƠI & LATTE', 'CÀ PHÊ']);
export const HOT_DRINK_SURCHARGE = 5000;
export const MILK_TEA_HOT_SURCHARGE = HOT_DRINK_SURCHARGE;

export function isMilkTeaCategory(category?: string | null): boolean {
  if (!category) return false;
  const norm = String(category)
    .normalize('NFC')
    .trim()
    .toUpperCase();
  if (norm === 'TRÀ SỮA') return true;
  const noAccent = norm
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
    .trim();
  return noAccent === 'TRA SUA';
}

export function supportsHotOptionCategory(category?: string | null): boolean {
  if (!category) return false;
  const norm = String(category)
    .normalize('NFC')
    .trim()
    .toUpperCase();
  if (norm === 'TRÀ SỮA' || norm === 'SỮA TƯƠI & LATTE' || norm === 'CÀ PHÊ') {
    return true;
  }
  const noAccent = norm
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ')
    .trim();
  return (
    noAccent === 'TRA SUA' ||
    noAccent === 'SUA TUOI & LATTE' ||
    noAccent === 'SUA TUOI VA LATTE' ||
    noAccent === 'CA PHE'
  );
}

/**
 * Classifies an item as Beverage or Food using category as primary source,
 * with robust menu resolution and safe name/prefix fallback.
 */
export function classifyOrderItem(
  item: any, 
  menuMap?: Map<string, any>
): { isFood: boolean; category: string } {
  if (!item) return { isFood: false, category: 'TRÀ SỮA' };

  // 1. Snapshot category in item if present
  if (item.category) {
    const cat = String(item.category).trim().toUpperCase();
    if (cat === FOOD_CATEGORY || cat === 'AN VAT') {
      return { isFood: true, category: 'ĂN VẶT' };
    }
    if (DRINK_CATEGORIES.has(cat)) {
      return { isFood: false, category: cat };
    }
  }

  // 2. Lookup in current menu by menuItemId or item.id
  const lookupId = item.menuItemId || item.id;
  if (lookupId && menuMap) {
    const menuItem = menuMap.get(lookupId);
    if (menuItem && menuItem.category) {
      const cat = String(menuItem.category).trim().toUpperCase();
      if (cat === FOOD_CATEGORY || cat === 'AN VAT') {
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

export interface OrderProductionCounts {
  drinkQuantity: number;
  foodQuantity: number;
  foodLabelCount: number;
  totalItemsQuantity: number;
}

/**
 * Calculates distinct drink quantity (cups), actual food quantity, and food label count.
 * Completely safe with null/undefined values.
 */
export function getOrderProductionCounts(
  items?: any[], 
  menuMap?: Map<string, any>
): OrderProductionCounts {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      drinkQuantity: 0,
      foodQuantity: 0,
      foodLabelCount: 0,
      totalItemsQuantity: 0
    };
  }

  let drinkQuantity = 0;
  let foodQuantity = 0;
  let foodLabelCount = 0;

  for (const item of items) {
    if (!item) continue;
    const qty = typeof item.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    const { isFood } = classifyOrderItem(item, menuMap);

    if (isFood) {
      foodQuantity += qty;
      foodLabelCount += 1; // 1 label per line item regardless of quantity
    } else {
      drinkQuantity += qty; // 1 label per cup
    }
  }

  return {
    drinkQuantity,
    foodQuantity,
    foodLabelCount,
    totalItemsQuantity: drinkQuantity + foodQuantity
  };
}

/**
 * Formats badge text for orders screen cards:
 * - "6 ly • 1 món ăn"
 * - "6 ly"
 * - "4 món ăn"
 * - "0 sản phẩm"
 */
export function formatOrderCountBadge(
  counts: OrderProductionCounts | { drinkQuantity: number; foodQuantity: number }
): string {
  const { drinkQuantity, foodQuantity } = counts;

  if (drinkQuantity > 0 && foodQuantity > 0) {
    return `${drinkQuantity} ly • ${foodQuantity} món ăn`;
  }
  if (drinkQuantity > 0) {
    return `${drinkQuantity} ly`;
  }
  if (foodQuantity > 0) {
    return `${foodQuantity} món ăn`;
  }
  return '0 sản phẩm';
}

export interface PrintLabelItem {
  id: string;
  productId?: string;
  orderCode?: string;
  orderDate?: number;
  itemName: string;
  itemSize?: string;
  itemPrice: number;
  itemNote?: string;
  specialInstruction?: string;
  isFood: boolean;
  category: string;
  drinkIndex?: number;       // 1-based (e.g. 1 of 6)
  totalDrinkQuantity?: number; // Total cups in order (e.g. 6)
  hasFoodInOrder: boolean;   // true if order also has food
  foodIndex?: number;        // 1-based (e.g. 1 of 3)
  totalFoodLabels?: number;  // Total food line item labels (e.g. 3)
  quantity: number;          // item line quantity (e.g. 2 for 2 × Nem phô mai)
  tableId?: string;          // số bàn (nếu khách ngồi tại quán)
}

/**
 * Single Unified Builder for Thermal Labels:
 * - Drinks: 1 label per cup with continuous sequence Ly 1/X -> Ly X/X, unit price, "Có đồ ăn" flag if order has food.
 * - Food: 1 label per line item with format "Q × Item Name", line total price, index "Đồ ăn 1/Y".
 */
export function buildPrintLabels(
  order: {
    id?: string;
    code?: string;
    createdAt?: number;
    items?: any[];
    note?: string;
    orderNote?: string;
    tableId?: string;
  } | null | undefined,
  menuMap?: Map<string, any>
): PrintLabelItem[] {
  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    return [];
  }

  const combinedOrderNote = order.orderNote || order.note || '';
  const counts = getOrderProductionCounts(order.items, menuMap);
  const { drinkQuantity, foodLabelCount } = counts;
  const hasFoodInOrder = counts.foodQuantity > 0;

  const labels: PrintLabelItem[] = [];
  let currentDrinkSeq = 0;
  let currentFoodLabelIdx = 0;

  for (let i = 0; i < order.items.length; i++) {
    const item = order.items[i];
    if (!item) continue;

    const qty = typeof item.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    const { isFood, category } = classifyOrderItem(item, menuMap);
    let itemMergedNote = mergeItemAndOrderNotes(item.note, combinedOrderNote);
    const hasHotSurcharge =
      (typeof item.hotSurchargePerUnit === 'number' && item.hotSurchargePerUnit > 0) ||
      Boolean(item.isHot && supportsHotOptionCategory(category));
    if (hasHotSurcharge && itemMergedNote) {
      itemMergedNote = itemMergedNote
        .split(',')
        .map(part => {
          const trimmed = part.trim();
          if (/^uống nóng$/i.test(trimmed)) return 'Uống nóng +5K';
          return trimmed;
        })
        .filter(Boolean)
        .join(', ');
    }
    const unitPrice = typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0;
    const productId = item.menuItemId || item.id;
    const specialInstruction = '';

    if (!isFood) {
      // DRINK: 1 label PER CUP
      for (let c = 0; c < qty; c++) {
        currentDrinkSeq += 1;
        labels.push({
          id: `drink_${item.id || i}_${c}_${currentDrinkSeq}`,
          productId,
          orderCode: order.code,
          tableId: order.tableId,
          orderDate: order.createdAt,
          itemName: item.name || 'Đồ uống',
          itemSize: item.size || 'None',
          itemPrice: unitPrice, // Unit price for single cup
          itemNote: itemMergedNote,
          ...(specialInstruction ? { specialInstruction } : {}),
          isFood: false,
          category,
          drinkIndex: currentDrinkSeq,
          totalDrinkQuantity: drinkQuantity,
          hasFoodInOrder,
          quantity: 1
        });
      }
    } else {
      // FOOD: ONLY 1 label PER LINE ITEM
      currentFoodLabelIdx += 1;
      const formattedFoodName = qty > 1 ? `${qty} × ${item.name || 'Món ăn'}` : (item.name || 'Món ăn');
      const lineTotalPrice = unitPrice * qty; // Total line price for food

      labels.push({
        id: `food_${item.id || i}_${currentFoodLabelIdx}`,
        productId,
        orderCode: order.code,
        tableId: order.tableId,
        orderDate: order.createdAt,
        itemName: formattedFoodName,
        itemSize: item.size || 'None',
        itemPrice: lineTotalPrice, // Total price for the batch
        itemNote: itemMergedNote,
        ...(specialInstruction ? { specialInstruction } : {}),
        isFood: true,
        category,
        foodIndex: currentFoodLabelIdx,
        totalFoodLabels: foodLabelCount,
        hasFoodInOrder: false,
        quantity: qty
      });
    }
  }

  return labels;
}

