export type Size = 'M' | 'L' | 'None';

export type ItemStatus = 'active' | 'out_of_stock' | 'archived';

export type ToppingPolicy = 'all' | 'selected' | 'none';

export interface ToppingItem {
  id: string;
  name: string;
  price: number; // 5000đ
  isActive: boolean;
  isArchived: boolean;
  sortOrder?: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  description?: string;
  priceM?: number;
  priceL?: number;
  price?: number; // Used for "None" size or fixed prices ignoring sizes
  unitPrice?: number;
  isHidden: boolean;
  isHighlight?: boolean;
  isFeatured?: boolean;
  isRecommended?: boolean;
  status?: ItemStatus;
  isActive?: boolean;
  isArchived?: boolean;
  sortOrder?: number;
  modifierGroupIds?: string[];
  toppingPolicy?: ToppingPolicy;
  allowedToppingIds?: string[];
  createdAt?: number;
  updatedAt?: number;
}

export interface CartItem {
  id: string; // unique for each instance in cart
  menuItemId: string;
  name: string;
  description?: string;
  size: Size;
  price: number;
  quantity: number;
  note: string;
  toppings?: string[];
  selectedToppings?: { id: string; name: string; price: number }[];
  baseUnitPrice?: number;
  extraToppingPricePerUnit?: number;
  hotSurchargePerUnit?: number;
  fixedDiscountPerUnit?: number;
  discountPercentPerUnit?: number;
  discountAmountPerUnit?: number;
  surchargePerUnit?: number;
  finalUnitPrice?: number;
  iceOption?: string;
  sugarOption?: string;
  isHot?: boolean;
  manualNote?: string;
}

export type OrderStatus = 'Đang làm' | 'Đã hoàn tất' | 'Đã huỷ';
export type OrderSource = 'Online' | 'GrabFood' | 'Tại quán' | 'Mang về' | 'Khác';
export type PaymentMethod = 'Tiền mặt' | 'Chuyển khoản';

export interface Order {
  id: string;
  code: string;
  createdAt: number;
  items: CartItem[];
  total: number;
  status: OrderStatus;
  note: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerNote?: string;
  source: OrderSource;
  // Bill-level fields
  subtotal?: number;
  billDiscountType?: 'fixed' | 'percent' | null;
  billDiscountValue?: number;
  billDiscountAmount?: number;
  billSurcharge?: number;
  orderNote?: string;
  paymentMethod?: PaymentMethod | string;
  updatedAt?: number;
  // Hệ thống bàn (chỉ dùng khi BRAND.tableCount > 0)
  tableId?: string;        // số bàn, VD "3"
  isPaid?: boolean;        // false = khách chưa trả tiền (trả lúc về). Không có = đã trả
  paidAt?: number;
  tableCleared?: boolean;  // true = khách đã về, bàn đã dọn
  // Trường cũ của tính năng gộp đơn (không còn dùng, giữ để màn hình cũ không lỗi)
  isMerged?: boolean;
  mergedIntoOrderId?: string;
  mergedOrderIds?: string[];
  mergedOrderHistory?: any[];
}

/** Đơn đã thanh toán chưa (đơn cũ không có trường isPaid coi như đã trả). */
export function isOrderPaid(order: Pick<Order, 'isPaid'> | null | undefined): boolean {
  return !order || order.isPaid !== false;
}
