import React, { createContext, useContext, ReactNode } from 'react';
import { MenuItem, Order, CartItem, ToppingItem, PaymentMethod, isOrderPaid } from './types';
import { useLocalStorage } from './useLocalStorage';
import { INITIAL_MENU, INITIAL_TOPPINGS, CATEGORIES } from './data';
import { v4 as uuidv4 } from 'uuid';
import { db, auth, firebaseReady, signInWithGoogle, logOut, logFirestoreError } from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { getSyncedTime, getSyncedDate, sanitizeForFirestore, cleanMenuItemPayload } from './utils';
import { collection, onSnapshot, doc, setDoc, getDocs, writeBatch, query, where, limit } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { BRAND } from './brand';

// Chỉ tải đơn trong khoảng này khi đồng bộ (báo cáo kỳ cũ sẽ tự tải thêm).
export const ORDER_SYNC_WINDOW_DAYS = 45;
const getOrderSyncCutoffMs = () => Date.now() - ORDER_SYNC_WINDOW_DAYS * 24 * 60 * 60 * 1000;

interface AppState {
  menu: MenuItem[];
  setMenu: (menu: MenuItem[]) => void;
  toppings: ToppingItem[];
  setToppings: (toppings: ToppingItem[]) => void;
  addTopping: (topping: Omit<ToppingItem, 'id'> & { id?: string }) => void;
  updateTopping: (id: string, updates: Partial<ToppingItem>) => void;
  deleteTopping: (id: string) => void;
  orders: Order[];
  cart: CartItem[];
  setCart: (cart: CartItem[]) => void;
  addToCart: (item: CartItem) => void;
  removeFromCart: (cartItemId: string) => void;
  updateCartItem: (cartItemId: string, updates: Partial<CartItem>) => void;
  clearCart: () => void;
  addOrder: (order: Omit<Order, 'id' | 'code' | 'createdAt'>) => Order;
  updateOrderStatus: (orderId: string, status: Order['status']) => void;
  updateOrder: (orderId: string, updatedOrder: Order) => void;
  // Hệ thống bàn
  getTableOrders: (tableId: string) => Order[];
  payTableOrders: (tableId: string, paymentMethod: PaymentMethod, clearAfter: boolean) => Order[];
  moveTable: (fromTableId: string, toTableId: string) => void;
  clearTable: (tableId: string) => void;
  posTableId: string | null;          // bàn đang chọn ở màn Bán hàng
  setPosTableId: (tableId: string | null) => void;
  // Đồng bộ Firebase
  user: User | null;
  loadingSync: boolean;
  cloudConfigured: boolean;
  /** false cho tới khi biết chắc đã đăng nhập hay chưa (tránh nháy màn đăng nhập). */
  authChecked: boolean;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  ensureOrdersLoadedFrom: (startMs: number) => Promise<void>;
}

const AppContext = createContext<AppState | undefined>(undefined);

const isCloudOn = () => firebaseReady && !!auth?.currentUser;

const initialIds = INITIAL_MENU.map(m => m.id);

export function sortMenuItems(items: MenuItem[] = []): MenuItem[] {
  const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
  return [...safeItems].sort((a, b) => {
    const catA = CATEGORIES.indexOf(a.category);
    const catB = CATEGORIES.indexOf(b.category);
    const ra = catA === -1 ? 999 : catA;
    const rb = catB === -1 ? 999 : catB;
    if (ra !== rb) return ra - rb;

    if (a.sortOrder !== undefined && b.sortOrder !== undefined && a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    if (a.sortOrder !== undefined && b.sortOrder === undefined) return -1;
    if (a.sortOrder === undefined && b.sortOrder !== undefined) return 1;

    const idxA = initialIds.indexOf(a.id);
    const idxB = initialIds.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return (a.name || '').localeCompare(b.name || '', 'vi');
  });
}

export function parseTimestampToMs(ts: any): number {
  if (ts === null || ts === undefined) return Date.now();
  if (typeof ts === 'object') {
    if ('seconds' in ts) return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1000000);
    if ('_seconds' in ts) return ts._seconds * 1000 + Math.floor((ts._nanoseconds || 0) / 1000000);
    if (ts instanceof Date) return ts.getTime();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (!isNaN(parsed)) return parsed;
    const num = Number(ts);
    if (!isNaN(num)) return num;
  }
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export function sanitizeOrder(o: any): Order {
  if (!o) return o;
  return {
    ...o,
    createdAt: parseTimestampToMs(o.createdAt),
    items: Array.isArray(o.items) ? o.items : []
  } as Order;
}

export function getStandardDayString(dateInput: Date | number): string {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  if (!d || isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function getYearMonthDayNumber(dateInput: Date | number): number {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  if (!d || isNaN(d.getTime())) return 0;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

const CODE_RE = new RegExp(`${BRAND.orderPrefix}(\\d+)`, 'i');

export function getCodeNumber(code: string): number {
  const match = (code || '').match(CODE_RE);
  return match ? parseInt(match[1], 10) : 0;
}

export function sortOrders(items: Order[] = []): Order[] {
  const safeItems = Array.isArray(items) ? items : [];
  return [...safeItems]
    .filter(Boolean)
    .map(sanitizeOrder)
    .sort((a, b) => {
      const dateA = getYearMonthDayNumber(a.createdAt);
      const dateB = getYearMonthDayNumber(b.createdAt);
      if (dateB !== dateA) return dateB - dateA;
      const codeA = getCodeNumber(a.code);
      const codeB = getCodeNumber(b.code);
      if (codeB !== codeA) return codeB - codeA;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
}

/** Đơn đang gắn với bàn (khách chưa về): chưa huỷ, chưa dọn bàn. */
export function isActiveTableOrder(o: Order | null | undefined, tableId?: string): boolean {
  if (!o || !o.tableId || o.tableCleared || o.status === 'Đã huỷ') return false;
  return tableId === undefined || o.tableId === tableId;
}

function mergeById<T extends { id: string }>(remote: T[], local: T[]): T[] {
  const ids = new Set(remote.map(r => r.id));
  return [...remote, ...local.filter(l => l && !ids.has(l.id))];
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [rawMenu, setMenuState] = useLocalStorage<MenuItem[]>('menu', INITIAL_MENU);
  const menu = React.useMemo(() => sortMenuItems(rawMenu), [rawMenu]);
  const setMenu = React.useCallback((next: MenuItem[] | ((prev: MenuItem[]) => MenuItem[])) => {
    setMenuState(prev => sortMenuItems(typeof next === 'function' ? next(prev) : next));
  }, [setMenuState]);

  const [rawOrders, setOrdersState] = useLocalStorage<Order[]>('orders', []);
  const orders = rawOrders;
  const setOrders = React.useCallback((next: Order[] | ((prev: Order[]) => Order[])) => {
    setOrdersState(prev => sortOrders(typeof next === 'function' ? next(prev) : next));
  }, [setOrdersState]);

  const [cart, setCart] = useLocalStorage<CartItem[]>('cart', []);
  const [posTableId, setPosTableId] = useLocalStorage<string | null>('posTable', null);
  const [rawToppings, setToppingsState] = useLocalStorage<ToppingItem[]>('toppings', INITIAL_TOPPINGS);
  const toppings = React.useMemo(() => {
    const safe = Array.isArray(rawToppings) ? rawToppings.filter(Boolean) : [];
    return [...safe].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  }, [rawToppings]);
  const setToppings = React.useCallback((next: ToppingItem[]) => setToppingsState(next), [setToppingsState]);

  const [user, setUser] = React.useState<User | null>(null);
  const [authChecked, setAuthChecked] = React.useState(!firebaseReady);
  const [loadingSync, setLoadingSync] = React.useState(false);
  const ordersLoadedFromRef = React.useRef<number | null>(null);

  const menuRef = React.useRef(menu);
  const ordersRef = React.useRef(orders);
  const toppingsRef = React.useRef(toppings);
  React.useEffect(() => { menuRef.current = menu; }, [menu]);
  React.useEffect(() => { ordersRef.current = orders; }, [orders]);
  React.useEffect(() => { toppingsRef.current = toppings; }, [toppings]);

  // ---------- Đồng bộ Firebase ----------
  React.useEffect(() => {
    if (!firebaseReady) return;
    let activeSnapshots: (() => void)[] = [];

    let authEventId = 0;
    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      const myEvent = ++authEventId;
      activeSnapshots.forEach(unsub => unsub());
      activeSnapshots = [];
      if (!currentUser) {
        setUser(null);
        setLoadingSync(false);
        setAuthChecked(true);
        return;
      }

      setLoadingSync(true);
      // 0. Kiểm tra quyền: email không nằm trong danh sách của quy tắc Firestore thì đăng xuất ngay.
      //    Mất mạng (lỗi khác permission-denied) thì vẫn cho vào, vì tài khoản đã từng được kiểm tra.
      try {
        await getDocs(query(collection(db, 'menu'), limit(1)));
      } catch (e: any) {
        if (e?.code === 'permission-denied') {
          if (myEvent !== authEventId) return;
          toast.error(`Tài khoản ${currentUser.email || ''} không có quyền dùng POS ${BRAND.name}.`, { duration: 8000 });
          setLoadingSync(false);
          await logOut().catch(() => {});
          return;
        }
      }
      if (myEvent !== authEventId) return;
      setUser(currentUser);
      setAuthChecked(true);
      let ok = 0;
      try {
        // 1. Menu: Cloud trống (lần đầu dùng) thì đẩy menu có sẵn lên.
        try {
          const snap = await getDocs(collection(db, 'menu'));
          const remote: MenuItem[] = [];
          snap.forEach(d => remote.push(d.data() as MenuItem));
          if (remote.length === 0) {
            const batch = writeBatch(db);
            const local = menuRef.current.length > 0 ? menuRef.current : INITIAL_MENU;
            local.forEach(item => batch.set(doc(db, 'menu', item.id), cleanMenuItemPayload(item)));
            await batch.commit();
          } else {
            setMenu(remote);
          }
          ok++;
        } catch (e) { logFirestoreError(e, 'đọc', 'menu'); }

        // 2. Topping
        try {
          const snap = await getDocs(collection(db, 'toppings'));
          const remote: ToppingItem[] = [];
          snap.forEach(d => remote.push(d.data() as ToppingItem));
          if (remote.length === 0) {
            const batch = writeBatch(db);
            const local = toppingsRef.current.length > 0 ? toppingsRef.current : INITIAL_TOPPINGS;
            local.forEach(t => batch.set(doc(db, 'toppings', t.id), sanitizeForFirestore(t)));
            await batch.commit();
          } else {
            setToppingsState(remote);
          }
          ok++;
        } catch (e) { logFirestoreError(e, 'đọc', 'toppings'); }

        // 3. Đơn hàng: gộp đơn trên Cloud với đơn tạo lúc offline, đẩy đơn offline lên.
        try {
          const cutoffMs = getOrderSyncCutoffMs();
          const snap = await getDocs(query(collection(db, 'orders'), where('createdAt', '>=', cutoffMs)));
          ordersLoadedFromRef.current = cutoffMs;
          const remote: Order[] = [];
          snap.forEach(d => remote.push(sanitizeOrder(d.data())));
          const remoteIds = new Set(remote.map(o => o.id));
          const localOnly = ordersRef.current.map(sanitizeOrder).filter(o => o && !remoteIds.has(o.id));
          for (const o of localOnly) {
            if ((o.createdAt || 0) >= cutoffMs) {
              await setDoc(doc(db, 'orders', o.id), sanitizeForFirestore(o)).catch(err => logFirestoreError(err, 'ghi', `orders/${o.id}`));
            }
          }
          setOrders([...remote, ...localOnly]);
          ok++;
        } catch (e) { logFirestoreError(e, 'đọc', 'orders'); }

        if (ok === 3) toast.success('Đồng bộ dữ liệu thành công!');
        else if (ok > 0) toast(`Đồng bộ được một phần (${ok}/3).`);
        else toast.error('Không kết nối được Cloud. Kiểm tra quyền Firestore (xem HUONG_DAN.md).');

        // 4. Lắng nghe thay đổi realtime từ các máy khác
        activeSnapshots.push(onSnapshot(collection(db, 'menu'), snap => {
          const items: MenuItem[] = [];
          snap.forEach(d => items.push(d.data() as MenuItem));
          if (!snap.empty) setMenu(items);
        }, err => logFirestoreError(err, 'nghe', 'menu')));

        activeSnapshots.push(onSnapshot(collection(db, 'toppings'), snap => {
          const items: ToppingItem[] = [];
          snap.forEach(d => items.push(d.data() as ToppingItem));
          if (!snap.empty) setToppingsState(items);
        }, err => logFirestoreError(err, 'nghe', 'toppings')));

        activeSnapshots.push(onSnapshot(
          query(collection(db, 'orders'), where('createdAt', '>=', ordersLoadedFromRef.current ?? getOrderSyncCutoffMs())),
          snap => {
            const remote: Order[] = [];
            snap.forEach(d => remote.push(sanitizeOrder(d.data())));
            setOrders(prev => {
              // Giữ các đơn cũ hơn mốc đồng bộ đã tải thêm cho báo cáo
              const byId = new Map<string, Order>();
              (Array.isArray(prev) ? prev : []).forEach(o => o && byId.set(o.id, o));
              remote.forEach(o => byId.set(o.id, o));
              return Array.from(byId.values());
            });
          },
          err => logFirestoreError(err, 'nghe', 'orders')
        ));
      } catch (error) {
        console.error('Lỗi khởi tạo đồng bộ:', error);
        toast.error('Gặp lỗi khi đồng bộ dữ liệu.');
      } finally {
        setLoadingSync(false);
      }
    });

    return () => {
      unsubAuth();
      activeSnapshots.forEach(unsub => unsub());
    };
  }, []);

  const signIn = async () => {
    if (!firebaseReady) {
      toast.error('Chưa cấu hình Firebase. App đang lưu dữ liệu trên máy này. Xem HUONG_DAN.md để bật đồng bộ.', { duration: 7000 });
      return;
    }
    const loaderId = toast.loading('Đang kết nối tài khoản Google...');
    try {
      await signInWithGoogle();
      toast.dismiss(loaderId);
    } catch (e: any) {
      const errMsg = e?.message || String(e);
      if (errMsg.includes('popup') || window.self !== window.top) {
        toast.error('Trình duyệt chặn cửa sổ đăng nhập Google. Hãy mở app trong tab mới rồi thử lại.', { id: loaderId, duration: 9000 });
      } else {
        toast.error('Lỗi đăng nhập: ' + errMsg, { id: loaderId });
      }
    }
  };

  const signOutUser = async () => {
    try {
      await logOut();
      toast.success('Đã đăng xuất.');
    } catch {
      toast.error('Lỗi khi đăng xuất.');
    }
  };

  // Tải thêm đơn cũ hơn mốc đã đồng bộ (dùng cho báo cáo kỳ cũ)
  const loadingOlderOrdersRef = React.useRef(false);
  const ensureOrdersLoadedFrom = React.useCallback(async (startMs: number) => {
    const loadedFrom = ordersLoadedFromRef.current;
    if (!isCloudOn() || loadedFrom === null || !Number.isFinite(startMs) || startMs >= loadedFrom) return;
    if (loadingOlderOrdersRef.current) return;
    loadingOlderOrdersRef.current = true;
    try {
      const snap = await getDocs(query(collection(db, 'orders'), where('createdAt', '>=', startMs), where('createdAt', '<', loadedFrom)));
      const older: Order[] = [];
      snap.forEach(d => older.push(sanitizeOrder(d.data())));
      ordersLoadedFromRef.current = startMs;
      if (older.length > 0) setOrders(prev => mergeById(prev, older));
    } catch (e) {
      logFirestoreError(e, 'đọc', 'orders (cũ)');
    } finally {
      loadingOlderOrdersRef.current = false;
    }
  }, []);

  // ---------- Menu & topping ----------
  const triggerMenuSet = (newMenu: MenuItem[]) => {
    const cleaned = (Array.isArray(newMenu) ? newMenu : []).map(cleanMenuItemPayload);
    const oldIds = menuRef.current.map(m => m?.id).filter(Boolean);
    setMenu(cleaned);
    if (isCloudOn()) {
      const batch = writeBatch(db);
      cleaned.forEach(item => batch.set(doc(db, 'menu', item.id), cleanMenuItemPayload(item)));
      const newIds = new Set(cleaned.map(m => m.id));
      oldIds.filter(id => !newIds.has(id)).forEach(id => batch.delete(doc(db, 'menu', id)));
      batch.commit().catch(e => logFirestoreError(e, 'ghi', 'menu'));
    }
  };

  const saveTopping = (t: ToppingItem) => {
    if (isCloudOn()) setDoc(doc(db, 'toppings', t.id), sanitizeForFirestore(t)).catch(e => logFirestoreError(e, 'ghi', `toppings/${t.id}`));
  };

  const addTopping = (data: Omit<ToppingItem, 'id'> & { id?: string }) => {
    const t: ToppingItem = {
      ...data,
      id: data.id || `top_${uuidv4().slice(0, 8)}`,
      isActive: data.isActive ?? true,
      isArchived: data.isArchived ?? false,
      price: data.price || 5000
    };
    setToppingsState([...toppings, t]);
    saveTopping(t);
  };

  const updateTopping = (id: string, updates: Partial<ToppingItem>) => {
    setToppingsState(toppings.map(t => {
      if (t.id !== id) return t;
      const u = { ...t, ...updates };
      saveTopping(u);
      return u;
    }));
  };

  const deleteTopping = (id: string) => updateTopping(id, { isArchived: true, isActive: false });

  // ---------- Giỏ hàng ----------
  const addToCart = (item: CartItem) => setCart(prev => [...prev, item]);
  const removeFromCart = (id: string) => setCart(prev => prev.filter(c => c.id !== id));
  const updateCartItem = (id: string, updates: Partial<CartItem>) => setCart(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  const clearCart = () => setCart([]);

  // ---------- Đơn hàng ----------
  const saveOrder = (o: Order) => {
    if (isCloudOn()) setDoc(doc(db, 'orders', o.id), sanitizeForFirestore(o)).catch(e => logFirestoreError(e, 'ghi', `orders/${o.id}`));
  };

  const saveOrdersBatch = (list: Order[]) => {
    if (!isCloudOn() || list.length === 0) return;
    const batch = writeBatch(db);
    list.forEach(o => batch.set(doc(db, 'orders', o.id), sanitizeForFirestore(o)));
    batch.commit().catch(e => logFirestoreError(e, 'ghi', 'orders (nhiều đơn)'));
  };

  /** Sửa nhiều đơn cùng lúc (dùng cho thao tác bàn). Trả về các đơn đã sửa. */
  const patchOrders = (ids: string[], patch: (o: Order) => Order): Order[] => {
    const idSet = new Set(ids);
    const changed: Order[] = [];
    const next = ordersRef.current.map(o => {
      if (!o || !idSet.has(o.id)) return o;
      const u = { ...patch(o), updatedAt: getSyncedTime() };
      changed.push(u);
      return u;
    });
    ordersRef.current = next;
    setOrders(next);
    saveOrdersBatch(changed);
    return changed;
  };

  const addOrder = (orderData: Omit<Order, 'id' | 'code' | 'createdAt'>) => {
    const todayStr = getStandardDayString(getSyncedDate());
    let maxNum = 0;
    ordersRef.current.forEach(o => {
      if (o && getStandardDayString(o.createdAt) === todayStr) maxNum = Math.max(maxNum, getCodeNumber(o.code));
    });
    const code = `${BRAND.orderPrefix}${String(maxNum + 1).padStart(3, '0')}`;

    const newOrder: Order = { ...orderData, id: uuidv4(), code, createdAt: getSyncedTime() };
    if (newOrder.isPaid !== false && !newOrder.paidAt) newOrder.paidAt = newOrder.createdAt;
    ordersRef.current = [newOrder, ...ordersRef.current];
    setOrders(ordersRef.current);
    saveOrder(newOrder);
    return newOrder;
  };

  const updateOrderStatus = (orderId: string, status: Order['status']) => {
    patchOrders([orderId], o => ({ ...o, status }));
  };

  const updateOrder = (orderId: string, updatedOrder: Order) => {
    patchOrders([orderId], () => updatedOrder);
  };

  // ---------- Bàn ----------
  const getTableOrders = (tableId: string) =>
    ordersRef.current.filter(o => isActiveTableOrder(o, tableId)).sort((a, b) => a.createdAt - b.createdAt);

  const payTableOrders = (tableId: string, paymentMethod: PaymentMethod, clearAfter: boolean) => {
    const list = getTableOrders(tableId);
    const unpaidIds = list.filter(o => !isOrderPaid(o)).map(o => o.id);
    const now = getSyncedTime();
    const paid = patchOrders(unpaidIds, o => ({ ...o, isPaid: true, paidAt: now, paymentMethod }));
    if (clearAfter) patchOrders(list.map(o => o.id), o => ({ ...o, tableCleared: true }));
    return paid;
  };

  const moveTable = (fromTableId: string, toTableId: string) => {
    if (fromTableId === toTableId) return;
    patchOrders(getTableOrders(fromTableId).map(o => o.id), o => ({ ...o, tableId: toTableId }));
  };

  const clearTable = (tableId: string) => {
    const list = getTableOrders(tableId);
    if (list.some(o => !isOrderPaid(o))) {
      toast.error(`Bàn ${tableId} còn đơn chưa thanh toán.`);
      return;
    }
    patchOrders(list.map(o => o.id), o => ({ ...o, tableCleared: true }));
  };

  return (
    <AppContext.Provider value={{
      menu, setMenu: triggerMenuSet,
      toppings, setToppings, addTopping, updateTopping, deleteTopping,
      orders,
      cart, setCart, addToCart, removeFromCart, updateCartItem, clearCart,
      addOrder, updateOrderStatus, updateOrder,
      getTableOrders, payTableOrders, moveTable, clearTable, posTableId, setPosTableId,
      user, loadingSync, authChecked, cloudConfigured: firebaseReady, signIn, signOutUser,
      ensureOrdersLoadedFrom
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore() {
  const context = useContext(AppContext);
  if (context === undefined) throw new Error('useAppStore must be used within an AppProvider');
  return context;
}
