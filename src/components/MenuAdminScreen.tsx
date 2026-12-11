import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAppStore } from '../store';
import { CATEGORIES, INITIAL_TOPPINGS } from '../data';
import { MenuItem, ToppingItem, ItemStatus } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { formatCurrency } from '../utils';
import { stripVietnameseDiacritics, sanitizeForFirestore, cleanMenuItemPayload } from '../utils';
import { BRAND } from '../brand';
import { 
  Edit2, Plus, Star, Sparkles, ShieldCheck, Download, 
  CheckCircle2, AlertTriangle, Search, SlidersHorizontal, 
  Layers, X, GripVertical, ChevronUp, ChevronDown, 
  Archive, RotateCcw, Flame, Wrench, Check, Filter
} from 'lucide-react';
import toast from 'react-hot-toast';

type StatusFilterType = 'all' | 'active' | 'out_of_stock' | 'archived';

interface EditItemFormState {
  id?: string;
  name: string;
  category: string;
  priceType: 'sized' | 'single';
  priceM?: number | '';
  priceL?: number | '';
  price?: number | '';
  isFeatured: boolean;
  isRecommended: boolean;
  status: ItemStatus;
  sortOrder?: number;
  toppingPolicy: 'all' | 'selected' | 'none';
  allowedToppingIds: string[];
}

export default function MenuAdminScreen() {
  const { 
    menu, 
    setMenu, 
    toppings, 
    setToppings, 
    addTopping, 
    updateTopping, 
    orders
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<'menu' | 'toppings'>('menu');
  const [selectedCategory, setSelectedCategory] = useState<string>('TẤT CẢ');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('all');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Edit Modal State
  const [editingItem, setEditingItem] = useState<EditItemFormState | null>(null);
  const [initialItemState, setInitialItemState] = useState<EditItemFormState | null>(null);
  const [editingTopping, setEditingTopping] = useState<any>(null);

  // Archive Confirm Modal State
  const [archiveTargetItem, setArchiveTargetItem] = useState<MenuItem | null>(null);

  // System Tools dropdown state
  const [showToolsDropdown, setShowToolsDropdown] = useState(false);
  const toolsDropdownRef = useRef<HTMLDivElement>(null);

  // Drag & drop state
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);


  // Close tools dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (toolsDropdownRef.current && !toolsDropdownRef.current.contains(event.target as Node)) {
        setShowToolsDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filterCategories = useMemo(() => {
    return ['TẤT CẢ', ...CATEGORIES];
  }, []);

  // Calculate status counts for filter badges
  const statusCounts = useMemo(() => {
    const safeMenu = Array.isArray(menu) ? menu : [];
    let active = 0;
    let outOfStock = 0;
    let archived = 0;

    safeMenu.forEach(item => {
      if (!item) return;
      if (item.status === 'archived' || item.isArchived || item.isHidden) {
        archived++;
      } else if (item.status === 'out_of_stock') {
        outOfStock++;
      } else {
        active++;
      }
    });

    return {
      all: active + outOfStock,
      active,
      out_of_stock: outOfStock,
      archived
    };
  }, [menu]);

  // Filtered menu items based on Search, Category, and Status
  const filteredMenuItems = useMemo(() => {
    const safeMenu = Array.isArray(menu) ? menu : [];
    const term = searchTerm.trim().toLowerCase();
    const strippedTerm = stripVietnameseDiacritics(term);

    return safeMenu.filter(item => {
      if (!item) return false;

      // 1. Status Filter
      const isArchived = item.status === 'archived' || item.isArchived || item.isHidden;
      const isOutOfStock = item.status === 'out_of_stock';
      const isActive = !isArchived && !isOutOfStock;

      if (statusFilter === 'all') {
        // "Tất cả": Shows active and out_of_stock (non-archived items)
        if (isArchived) return false;
      } else if (statusFilter === 'active') {
        if (!isActive) return false;
      } else if (statusFilter === 'out_of_stock') {
        if (!isOutOfStock) return false;
      } else if (statusFilter === 'archived') {
        if (!isArchived) return false;
      }

      // 2. Category Filter
      if (selectedCategory !== 'TẤT CẢ' && item.category !== selectedCategory) {
        return false;
      }

      // 3. Search Term Filter (Name, No-accent, ID, Category)
      if (term) {
        const name = (item.name || '').toLowerCase();
        const strippedName = stripVietnameseDiacritics(name);
        const id = (item.id || '').toLowerCase();
        const cat = (item.category || '').toLowerCase();
        const strippedCat = stripVietnameseDiacritics(cat);

        const match = 
          name.includes(term) ||
          strippedName.includes(strippedTerm) ||
          id.includes(term) ||
          cat.includes(term) ||
          strippedCat.includes(strippedTerm);

        if (!match) return false;
      }

      return true;
    });
  }, [menu, selectedCategory, statusFilter, searchTerm]);

  // Manual Backup Export
  const handleExportBackup = () => {
    const backup = {
      appName: `POS ${BRAND.fullName}`,
      exportedAt: new Date().toISOString(),
      data: {
        menu: (Array.isArray(menu) ? menu : []).map(cleanMenuItemPayload),
        toppings: (Array.isArray(toppings) ? toppings : []).map(sanitizeForFirestore),
        orders: (Array.isArray(orders) ? orders : []).map(sanitizeForFirestore)
      }
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `saoluu-${BRAND.storagePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Đã tải xuống file sao lưu JSON an toàn!');
    setShowToolsDropdown(false);
  };

  // Open Edit Modal for an existing item
  const handleOpenEditItem = (item: MenuItem) => {
    // Smart price detection:
    // If item has priceM > 0 and priceL > 0, priceType is 'sized'
    // If item only has price or priceL without priceM, priceType is 'single'
    const hasBothSizes = (typeof item.priceM === 'number' && item.priceM > 0) && (typeof item.priceL === 'number' && item.priceL > 0);
    const priceType: 'sized' | 'single' = hasBothSizes ? 'sized' : 'single';

    const formState: EditItemFormState = {
      id: item.id,
      name: item.name || '',
      category: item.category || 'TRÀ SỮA',
      priceType: priceType,
      priceM: item.priceM !== undefined ? item.priceM : '',
      priceL: item.priceL !== undefined ? item.priceL : '',
      price: item.price !== undefined ? item.price : (item.priceL || item.priceM || ''),
      isFeatured: !!item.isFeatured,
      isRecommended: !!item.isRecommended,
      status: (item.status || (item.isArchived || item.isHidden ? 'archived' : 'active')) as ItemStatus,
      sortOrder: item.sortOrder,
      toppingPolicy: item.toppingPolicy || (item.category === 'ĂN VẶT' ? 'none' : 'all'),
      allowedToppingIds: Array.isArray(item.allowedToppingIds) ? [...item.allowedToppingIds] : []
    };

    setEditingItem(formState);
    setInitialItemState(JSON.parse(JSON.stringify(formState)));
  };

  // Open Create Item Modal
  const handleOpenCreateItem = () => {
    const defaultCategory = selectedCategory !== 'TẤT CẢ' ? selectedCategory : 'TRÀ SỮA';
    const isFood = defaultCategory === 'ĂN VẶT';
    
    const formState: EditItemFormState = {
      name: '',
      category: defaultCategory,
      priceType: isFood ? 'single' : 'sized',
      priceM: isFood ? '' : 25000,
      priceL: isFood ? '' : 30000,
      price: isFood ? 20000 : 25000,
      isFeatured: false,
      isRecommended: false,
      status: 'active',
      toppingPolicy: isFood ? 'none' : 'all',
      allowedToppingIds: []
    };

    setEditingItem(formState);
    setInitialItemState(JSON.parse(JSON.stringify(formState)));
  };

  const isAllowedToppingsEqual = (a: string[] = [], b: string[] = []) => {
    if (a.length !== b.length) return false;
    const setA = new Set(a);
    return b.every(id => setA.has(id));
  };

  // Check if form is dirty (modified from initial state)
  const isFormDirty = useMemo(() => {
    if (!editingItem || !initialItemState) return false;
    return (
      editingItem.name.trim() !== initialItemState.name.trim() ||
      editingItem.category !== initialItemState.category ||
      editingItem.priceType !== initialItemState.priceType ||
      editingItem.priceM !== initialItemState.priceM ||
      editingItem.priceL !== initialItemState.priceL ||
      editingItem.price !== initialItemState.price ||
      editingItem.isFeatured !== initialItemState.isFeatured ||
      editingItem.isRecommended !== initialItemState.isRecommended ||
      editingItem.status !== initialItemState.status ||
      editingItem.toppingPolicy !== initialItemState.toppingPolicy ||
      !isAllowedToppingsEqual(editingItem.allowedToppingIds, initialItemState.allowedToppingIds)
    );
  }, [editingItem, initialItemState]);

  // Validate form
  const isFormValid = useMemo(() => {
    if (!editingItem) return false;
    if (!editingItem.name.trim()) return false;

    if (editingItem.priceType === 'single') {
      const p = Number(editingItem.price);
      if (isNaN(p) || p <= 0) return false;
    } else {
      const pm = Number(editingItem.priceM);
      const pl = Number(editingItem.priceL);
      if (isNaN(pm) || pm <= 0 || isNaN(pl) || pl <= 0) return false;
    }

    // If 'selected' policy is chosen, at least 1 topping must be selected
    if (editingItem.toppingPolicy === 'selected' && editingItem.allowedToppingIds.length === 0) {
      return false;
    }

    return true;
  }, [editingItem]);

  // Save Item
  const handleSaveItem = () => {
    if (!editingItem || !isFormValid) return;

    const trimmedName = editingItem.name.trim();
    let priceM: number | undefined = undefined;
    let priceL: number | undefined = undefined;
    let price: number = 0;

    if (editingItem.priceType === 'sized') {
      priceM = Number(editingItem.priceM) || 0;
      priceL = Number(editingItem.priceL) || 0;
      price = priceM || priceL;
    } else {
      price = Number(editingItem.price) || 0;
      priceL = price;
    }

    const isArchived = editingItem.status === 'archived';
    const toppingPolicy = editingItem.toppingPolicy;
    const allowedToppingIds = toppingPolicy === 'selected' ? editingItem.allowedToppingIds : undefined;

    const safeMenu = Array.isArray(menu) ? menu : [];

    if (editingItem.id) {
      // Update existing item strictly preserving ID
      const updatedMenu = safeMenu.map(m => {
        if (m.id === editingItem.id) {
          const updated: MenuItem = {
            ...m,
            name: trimmedName,
            category: editingItem.category,
            priceM,
            priceL,
            price,
            isFeatured: editingItem.isFeatured,
            isRecommended: editingItem.isRecommended,
            isHighlight: editingItem.isFeatured,
            status: editingItem.status,
            isActive: !isArchived,
            isArchived: isArchived,
            isHidden: isArchived,
            toppingPolicy: toppingPolicy,
            allowedToppingIds: allowedToppingIds
          };
          return updated;
        }
        return m;
      });

      setMenu(updatedMenu);
      toast.success(`Đã cập nhật món "${trimmedName}"`);
    } else {
      // Create new item
      const newId = `item_${uuidv4().slice(0, 8)}`;
      const itemsInCat = safeMenu.filter(m => m && m.category === editingItem.category);
      const newSortOrder = itemsInCat.length + 1;

      const newItem: MenuItem = {
        id: newId,
        name: trimmedName,
        category: editingItem.category,
        priceM,
        priceL,
        price,
        isFeatured: editingItem.isFeatured,
        isRecommended: editingItem.isRecommended,
        isHighlight: editingItem.isFeatured,
        status: editingItem.status,
        isActive: !isArchived,
        isArchived: isArchived,
        isHidden: isArchived,
        sortOrder: newSortOrder,
        toppingPolicy: toppingPolicy,
        allowedToppingIds: allowedToppingIds,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      setMenu([newItem, ...safeMenu]);
      toast.success(`Đã thêm món mới "${trimmedName}"`);
    }

    setEditingItem(null);
    setInitialItemState(null);
  };

  // Quick Action: Toggle HOT
  const toggleItemFeatured = (item: MenuItem) => {
    const nextVal = !item.isFeatured;
    const safeMenu = Array.isArray(menu) ? menu : [];
    setMenu(safeMenu.map(m => m.id === item.id ? { ...m, isFeatured: nextVal, isHighlight: nextVal } : m));
    toast.success(nextVal ? `Đã bật HOT cho "${item.name}"` : `Đã tắt HOT cho "${item.name}"`);
  };

  // Quick Action: Toggle Gợi ý
  const toggleItemRecommended = (item: MenuItem) => {
    const nextVal = !item.isRecommended;
    const safeMenu = Array.isArray(menu) ? menu : [];
    setMenu(safeMenu.map(m => m.id === item.id ? { ...m, isRecommended: nextVal } : m));
    toast.success(nextVal ? `Đã bật Gợi ý cho "${item.name}"` : `Đã tắt Gợi ý cho "${item.name}"`);
  };

  // Quick Action: Toggle Status between 'active' and 'out_of_stock'
  const toggleItemStatus = (item: MenuItem) => {
    const nextStatus: ItemStatus = item.status === 'out_of_stock' ? 'active' : 'out_of_stock';
    const safeMenu = Array.isArray(menu) ? menu : [];
    setMenu(safeMenu.map(m => m.id === item.id ? { ...m, status: nextStatus, isActive: nextStatus === 'active' } : m));
    toast.success(
      nextStatus === 'active' 
        ? `Món "${item.name}" đã mở bán lại trên POS` 
        : `Món "${item.name}" đã chuyển sang Tạm hết`
    );
  };

  // Quick Action: Confirm Archive
  const handleConfirmArchive = () => {
    if (!archiveTargetItem) return;
    const safeMenu = Array.isArray(menu) ? menu : [];
    setMenu(safeMenu.map(m => m.id === archiveTargetItem.id ? { 
      ...m, 
      status: 'archived', 
      isArchived: true, 
      isHidden: true, 
      isActive: false 
    } : m));
    toast.success(`Món "${archiveTargetItem.name}" đã được chuyển sang Lưu trữ`);
    setArchiveTargetItem(null);
  };

  // Quick Action: Restore from Archive
  const handleRestoreFromArchive = (item: MenuItem) => {
    const safeMenu = Array.isArray(menu) ? menu : [];
    setMenu(safeMenu.map(m => m.id === item.id ? { 
      ...m, 
      status: 'active', 
      isArchived: false, 
      isHidden: false, 
      isActive: true 
    } : m));
    toast.success(`Đã khôi phục món "${item.name}" về trạng thái Đang bán`);
  };

  // Drag & Drop Reordering Logic (Within the same Category)
  const handleReorderWithinCategory = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;

    const safeMenu = Array.isArray(menu) ? menu : [];
    const sourceItem = safeMenu.find(m => m.id === sourceId);
    const targetItem = safeMenu.find(m => m.id === targetId);

    if (!sourceItem || !targetItem) return;
    if (sourceItem.category !== targetItem.category) {
      toast.error('Chỉ có thể sắp xếp thứ tự món trong cùng một danh mục');
      return;
    }

    const cat = sourceItem.category;
    // Get all items in this category in current order
    const catItems = safeMenu.filter(m => m && m.category === cat);
    
    const sourceIndex = catItems.findIndex(m => m.id === sourceId);
    const targetIndex = catItems.findIndex(m => m.id === targetId);

    if (sourceIndex === -1 || targetIndex === -1) return;

    const reorderedCatItems = [...catItems];
    const [moved] = reorderedCatItems.splice(sourceIndex, 1);
    reorderedCatItems.splice(targetIndex, 0, moved);

    // Assign sortOrder 1, 2, 3... to the category items
    const updatedMap = new Map<string, MenuItem>();
    reorderedCatItems.forEach((item, index) => {
      updatedMap.set(item.id, { ...item, sortOrder: index + 1 });
    });

    const updatedFullMenu = safeMenu.map(item => updatedMap.get(item.id) || item);
    setMenu(updatedFullMenu);
    toast.success(`Đã cập nhật thứ tự món trong "${cat}"`);
  };

  // Move Item Up / Down by 1 position (Touch/accessible alternative to D&D)
  const handleMoveStep = (item: MenuItem, direction: 'up' | 'down') => {
    const safeMenu = Array.isArray(menu) ? menu : [];
    const cat = item.category;
    const catItems = safeMenu.filter(m => m && m.category === cat);
    const idx = catItems.findIndex(m => m.id === item.id);

    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= catItems.length) return;

    const targetItem = catItems[targetIdx];
    handleReorderWithinCategory(item.id, targetItem.id);
  };

  // Topping Management
  const handleSaveTopping = (topping: any) => {
    if (!topping.name || !topping.name.trim()) {
      toast.error('Vui lòng nhập tên topping');
      return;
    }
    if (topping.id) {
      updateTopping(topping.id, {
        name: topping.name.trim(),
        price: Number(topping.price) || 5000,
        isActive: topping.isActive !== undefined ? topping.isActive : true
      });
      toast.success('Đã cập nhật topping');
    } else {
      addTopping({
        name: topping.name.trim(),
        price: Number(topping.price) || 5000,
        isActive: true,
        isArchived: false,
        sortOrder: (toppings || []).length + 1
      });
      toast.success('Đã thêm topping mới');
    }
    setEditingTopping(null);
  };

  const toggleToppingActive = (topping: ToppingItem) => {
    updateTopping(topping.id, { isActive: !topping.isActive });
  };

  return (
    <div className="p-3 sm:p-5 max-w-7xl mx-auto w-full h-[calc(100vh-64px)] flex flex-col overflow-hidden bg-stone-50/40">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-3 shrink-0">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--brand)] flex items-center gap-2">
            <span>Quản Lý Menu & Topping</span>
            <span className="text-xs bg-[var(--brand)]/10 text-[var(--brand)] px-2.5 py-0.5 rounded-full font-semibold border border-[var(--brand)]/20">
              V2 Chuẩn Hóa
            </span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Quản lý thực đơn, kéo thả thứ tự hiển thị trên POS, trạng thái mở bán và topping modifier
          </p>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {/* System Tools Dropdown Menu */}
          <div className="relative" ref={toolsDropdownRef}>
            <button
              type="button"
              onClick={() => setShowToolsDropdown(prev => !prev)}
              className="flex items-center gap-1.5 bg-white border border-stone-300 text-stone-700 px-3 py-1.5 rounded-xl font-semibold hover:bg-stone-50 transition-all text-xs shadow-sm cursor-pointer"
              title="Công cụ hệ thống & sao lưu dữ liệu"
            >
              <Wrench size={14} className="text-stone-500" />
              <span>Công cụ hệ thống</span>
              <ChevronDown size={13} className={`text-stone-400 transition-transform ${showToolsDropdown ? 'rotate-180' : ''}`} />
            </button>

            {showToolsDropdown && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-stone-200 rounded-xl shadow-xl z-50 p-1.5 text-xs space-y-1 animate-fade-in">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="w-full flex items-center gap-2 px-3 py-2 text-stone-700 hover:bg-stone-100 rounded-lg text-left font-medium transition-colors cursor-pointer"
                >
                  <Download size={15} className="text-stone-500" />
                  <div>
                    <div className="font-bold text-stone-800">Tải Sao lưu JSON</div>
                    <div className="text-[10px] text-stone-500">Xuất toàn bộ đơn & menu POS</div>
                  </div>
                </button>

              </div>
            )}
          </div>

          {/* Primary Action Button */}
          {activeTab === 'menu' ? (
            <button 
              type="button"
              onClick={handleOpenCreateItem}
              className="flex items-center gap-1.5 bg-[var(--brand)] hover:bg-emerald-950 text-white px-3.5 py-1.5 rounded-xl font-bold transition-all text-xs shadow-sm cursor-pointer"
            >
              <Plus size={15} /> Thêm món mới
            </button>
          ) : (
            <button 
              type="button"
              onClick={() => setEditingTopping({ name: '', price: 5000, isActive: true })}
              className="flex items-center gap-1.5 bg-[var(--brand)] hover:bg-emerald-950 text-white px-3.5 py-1.5 rounded-xl font-bold transition-all text-xs shadow-sm cursor-pointer"
            >
              <Plus size={15} /> Thêm Topping
            </button>
          )}
        </div>
      </div>

      {/* Tabs switch */}
      <div className="flex border-b border-stone-200 bg-white rounded-t-xl px-2 pt-2 gap-2 shrink-0">
        <button
          onClick={() => setActiveTab('menu')}
          className={`px-4 py-2 text-xs font-bold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'menu'
              ? 'bg-stone-50 text-[var(--brand)] border-t-2 border-[var(--brand)] shadow-sm font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Layers size={14} /> Danh sách Món ({(menu || []).length})
        </button>
        <button
          onClick={() => setActiveTab('toppings')}
          className={`px-4 py-2 text-xs font-bold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'toppings'
              ? 'bg-stone-50 text-[var(--brand)] border-t-2 border-[var(--brand)] shadow-sm font-extrabold'
              : 'text-stone-500 hover:text-stone-800'
          }`}
        >
          <Sparkles size={14} /> Topping Modifier ({(toppings || []).length})
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 bg-white border border-stone-200 rounded-b-xl shadow-sm flex flex-col overflow-hidden">
        {activeTab === 'menu' && (
          <>
            {/* Search, Category & Status Filter Bar */}
            <div className="p-3 border-b border-stone-100 bg-stone-50/70 flex flex-col gap-2.5 shrink-0">
              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
                {/* Search input */}
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Tìm theo tên món, tên không dấu, mã ID (vd: com tuoi, ca phe)..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
                  />
                  <Search size={14} className="absolute left-2.5 top-2 text-stone-400" />
                  {searchTerm && (
                    <button
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-600"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* Status Filter Segmented Pills */}
                <div className="flex items-center gap-1 bg-white border border-stone-200 p-0.5 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === 'all'
                        ? 'bg-[var(--brand)] text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    Tất cả ({statusCounts.all})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('active')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === 'active'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    Đang bán ({statusCounts.active})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('out_of_stock')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === 'out_of_stock'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-amber-700 hover:bg-amber-50'
                    }`}
                  >
                    Tạm hết ({statusCounts.out_of_stock})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('archived')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      statusFilter === 'archived'
                        ? 'bg-stone-700 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    Lưu trữ ({statusCounts.archived})
                  </button>
                </div>
              </div>

              {/* Category Filter Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
                <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
                  <Filter size={12} /> Danh mục:
                </span>
                {filterCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`whitespace-nowrap px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-[var(--brand)] text-white shadow-sm'
                        : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Menu Items Table / Cards */}
            <div className="flex-1 overflow-y-auto">
              {filteredMenuItems.length === 0 ? (
                <div className="p-8 text-center text-stone-400 text-xs">
                  Không tìm thấy món ăn/đồ uống phù hợp với bộ lọc hiện tại.
                </div>
              ) : (
                <>
                  <table className="w-full text-left border-collapse hidden md:table">
                    <thead>
                      <tr className="bg-stone-100/70 border-b border-stone-200 text-stone-600 text-[11px] uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                        <th className="p-2.5 text-center w-10">Thứ tự</th>
                        <th className="p-2.5 text-center w-12">HOT</th>
                        <th className="p-2.5 text-center w-12">Gợi ý</th>
                        <th className="p-2.5">Tên món & Mã Hệ thống</th>
                        <th className="p-2.5">Danh mục</th>
                        <th className="p-2.5">Giá bán</th>
                        <th className="p-2.5 text-center">Trạng thái</th>
                        <th className="p-2.5 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-xs">
                      {filteredMenuItems.map(item => {
                        const isArchived = item.status === 'archived' || item.isArchived || item.isHidden;
                        const isOutOfStock = item.status === 'out_of_stock';
                        const isDragged = draggedItemId === item.id;
                        const isDragOver = dragOverItemId === item.id;

                        return (
                          <tr 
                            key={item.id} 
                            draggable={!isArchived}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', item.id);
                              setDraggedItemId(item.id);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragOverItemId !== item.id) {
                                setDragOverItemId(item.id);
                              }
                            }}
                            onDragLeave={() => {
                              if (dragOverItemId === item.id) {
                                setDragOverItemId(null);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const sourceId = e.dataTransfer.getData('text/plain') || draggedItemId;
                              if (sourceId && sourceId !== item.id) {
                                handleReorderWithinCategory(sourceId, item.id);
                              }
                              setDraggedItemId(null);
                              setDragOverItemId(null);
                            }}
                            onDragEnd={() => {
                              setDraggedItemId(null);
                              setDragOverItemId(null);
                            }}
                            className={`transition-colors ${
                              isDragged ? 'opacity-40 bg-stone-100' : ''
                            } ${
                              isDragOver ? 'bg-emerald-50 border-y-2 border-emerald-600' : ''
                            } ${
                              isArchived 
                                ? 'bg-stone-50/70 text-stone-400 opacity-75' 
                                : isOutOfStock 
                                  ? 'bg-amber-50/30 text-stone-500' 
                                  : 'hover:bg-stone-50/80'
                            }`}
                          >
                            {/* Drag Handle & Step Move */}
                            <td className="p-2.5 text-center">
                              <div className="flex items-center justify-center gap-0.5">
                                <div 
                                  className="cursor-grab active:cursor-grabbing text-stone-400 hover:text-[var(--brand)] p-1 rounded transition-colors"
                                  title="Kéo thả để đổi thứ tự hiển thị trong cùng danh mục trên POS"
                                >
                                  <GripVertical size={16} />
                                </div>
                                <div className="flex flex-col">
                                  <button
                                    type="button"
                                    onClick={() => handleMoveStep(item, 'up')}
                                    className="text-stone-400 hover:text-[var(--brand)] p-0.5"
                                    title="Di chuyển lên"
                                  >
                                    <ChevronUp size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveStep(item, 'down')}
                                    className="text-stone-400 hover:text-[var(--brand)] p-0.5"
                                    title="Di chuyển xuống"
                                  >
                                    <ChevronDown size={11} />
                                  </button>
                                </div>
                              </div>
                            </td>

                            {/* HOT toggle */}
                            <td className="p-2.5 text-center">
                              <button 
                                type="button"
                                onClick={() => toggleItemFeatured(item)}
                                title={item.isFeatured ? 'Đang bật HOT Nổi bật. Bấm để tắt.' : 'Bấm để bật nhãn HOT Nổi bật'}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  item.isFeatured ? 'text-[var(--accent)] bg-amber-50' : 'text-stone-300 hover:text-stone-500'
                                }`}
                              >
                                <Flame size={16} />
                              </button>
                            </td>

                            {/* Gợi ý toggle */}
                            <td className="p-2.5 text-center">
                              <button 
                                type="button"
                                onClick={() => toggleItemRecommended(item)}
                                title={item.isRecommended ? 'Đang bật Gợi ý. Bấm để tắt.' : 'Bấm để bật Gợi ý tư vấn'}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  item.isRecommended ? 'text-emerald-600 bg-emerald-50' : 'text-stone-300 hover:text-stone-500'
                                }`}
                              >
                                <Star size={16} fill={item.isRecommended ? 'currentColor' : 'none'} />
                              </button>
                            </td>

                            {/* Name and ID */}
                            <td className="p-2.5 font-bold text-stone-900">
                              <div className="flex items-center gap-1.5">
                                <span className={isArchived ? 'line-through text-stone-400' : ''}>{item.name}</span>
                                {item.isFeatured && (
                                  <span className="bg-amber-100 text-amber-900 text-[9px] px-1.5 py-0.2 rounded font-bold border border-amber-200">
                                    HOT
                                  </span>
                                )}
                                {item.isRecommended && (
                                  <span className="bg-emerald-100 text-emerald-900 text-[9px] px-1.5 py-0.2 rounded font-bold border border-emerald-200">
                                    GỢI Ý
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-stone-400 font-mono">ID: {item.id}</span>
                                {item.toppingPolicy === 'none' && (
                                  <span className="text-[9px] px-1.5 py-0.2 bg-stone-100 text-stone-500 rounded font-medium">
                                    Không topping
                                  </span>
                                )}
                                {item.toppingPolicy === 'selected' && (
                                  <span className="text-[9px] px-1.5 py-0.2 bg-amber-100 text-amber-900 rounded font-semibold">
                                    {item.allowedToppingIds?.length || 0} topping riêng
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Category */}
                            <td className="p-2.5">
                              <span className="bg-stone-100 text-stone-700 font-semibold px-2 py-0.5 rounded text-[11px]">
                                {item.category}
                              </span>
                            </td>

                            {/* Price */}
                            <td className="p-2.5 font-mono font-semibold text-[var(--brand)]">
                              {item.priceM && item.priceL ? (
                                <span>M: {formatCurrency(item.priceM)} | L: {formatCurrency(item.priceL)}</span>
                              ) : item.priceL ? (
                                <span>{formatCurrency(item.priceL)}</span>
                              ) : (
                                <span>{formatCurrency(item.price || 0)}</span>
                              )}
                            </td>

                            {/* Status pill */}
                            <td className="p-2.5 text-center">
                              {isArchived ? (
                                <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
                                  Lưu trữ
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => toggleItemStatus(item)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-all ${
                                    isOutOfStock 
                                      ? 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-200' 
                                      : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-200'
                                  }`}
                                  title="Bấm để chuyển đổi nhanh giữa Đang bán và Tạm hết"
                                >
                                  {isOutOfStock ? 'Tạm hết' : 'Đang bán'}
                                </button>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="p-2.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditItem(item)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors inline-flex items-center gap-1 font-semibold cursor-pointer"
                                  title="Chỉnh sửa chi tiết món"
                                >
                                  <Edit2 size={13} /> Sửa
                                </button>

                                {isArchived ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreFromArchive(item)}
                                    className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors inline-flex items-center gap-1 font-semibold cursor-pointer"
                                    title="Khôi phục về danh sách bán"
                                  >
                                    <RotateCcw size={13} /> Mở lại
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setArchiveTargetItem(item)}
                                    className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors inline-flex items-center gap-1 font-semibold cursor-pointer"
                                    title="Chuyển sang Lưu trữ (không xóa dữ liệu)"
                                  >
                                    <Archive size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Mobile Card list */}
                  <div className="md:hidden p-3 space-y-2.5">
                    {filteredMenuItems.map(item => {
                      const isArchived = item.status === 'archived' || item.isArchived || item.isHidden;
                      const isOutOfStock = item.status === 'out_of_stock';

                      return (
                        <div 
                          key={item.id} 
                          className={`p-3 bg-white border rounded-xl space-y-2 ${
                            isArchived 
                              ? 'border-dashed border-stone-300 opacity-75' 
                              : isOutOfStock 
                                ? 'border-amber-200 bg-amber-50/10' 
                                : 'border-stone-200'
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="text-[10px] text-stone-500 font-bold uppercase">{item.category}</span>
                              <h4 className="font-bold text-sm text-stone-900">{item.name}</h4>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-stone-400 font-mono">ID: {item.id}</span>
                                {item.toppingPolicy === 'none' && (
                                  <span className="text-[9px] px-1.5 py-0.2 bg-stone-100 text-stone-500 rounded font-medium">
                                    Không topping
                                  </span>
                                )}
                                {item.toppingPolicy === 'selected' && (
                                  <span className="text-[9px] px-1.5 py-0.2 bg-amber-100 text-amber-900 rounded font-semibold">
                                    {item.allowedToppingIds?.length || 0} topping riêng
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button 
                                type="button" 
                                onClick={() => toggleItemFeatured(item)}
                                className={`p-1.5 rounded-lg ${item.isFeatured ? 'text-[var(--accent)] bg-amber-50' : 'text-stone-300'}`}
                              >
                                <Flame size={16} />
                              </button>
                              <button 
                                type="button" 
                                onClick={() => toggleItemRecommended(item)}
                                className={`p-1.5 rounded-lg ${item.isRecommended ? 'text-emerald-600 bg-emerald-50' : 'text-stone-300'}`}
                              >
                                <Star size={16} fill={item.isRecommended ? 'currentColor' : 'none'} />
                              </button>
                            </div>
                          </div>

                          <div className="flex justify-between items-center text-xs font-mono font-bold text-[var(--brand)] bg-stone-50 p-2 rounded-lg">
                            <span>
                              {item.priceM && item.priceL 
                                ? `M: ${formatCurrency(item.priceM)} - L: ${formatCurrency(item.priceL)}` 
                                : formatCurrency(item.priceL || item.price || 0)}
                            </span>
                            {isArchived ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 text-stone-600">
                                Lưu trữ
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleItemStatus(item)}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isOutOfStock ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isOutOfStock ? 'Tạm hết' : 'Đang bán'}
                              </button>
                            )}
                          </div>

                          <div className="flex justify-between items-center pt-1 border-t border-stone-100">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveStep(item, 'up')}
                                className="px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded text-[10px] text-stone-600 font-bold"
                              >
                                ↑ Lên
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveStep(item, 'down')}
                                className="px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded text-[10px] text-stone-600 font-bold"
                              >
                                ↓ Xuống
                              </button>
                            </div>

                            <div className="flex items-center gap-2">
                              {isArchived ? (
                                <button
                                  type="button"
                                  onClick={() => handleRestoreFromArchive(item)}
                                  className="text-emerald-700 font-bold text-xs flex items-center gap-1 p-1"
                                >
                                  <RotateCcw size={12} /> Mở lại
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setArchiveTargetItem(item)}
                                  className="text-stone-400 hover:text-stone-600 font-bold text-xs flex items-center gap-1 p-1"
                                >
                                  <Archive size={12} /> Lưu trữ
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenEditItem(item)}
                                className="text-blue-600 font-bold text-xs flex items-center gap-1 p-1"
                              >
                                <Edit2 size={12} /> Sửa
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {/* Topping Modifier Tab */}
        {activeTab === 'toppings' && (
          <div className="flex-1 overflow-y-auto p-4">
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                <Sparkles size={16} className="text-[var(--accent)] shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Quy chuẩn Topping Modifier:</strong> Topping được quản lý riêng và áp dụng cho các món đồ uống (Trà sữa, Trà hoa quả, Sữa tươi, Cà phê) với mức giá chuẩn <b>5.000đ/loại</b>. Nhân viên có thể bật/tắt khi nguyên liệu tạm hết mà không ảnh hưởng tới menu chính.
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {(toppings || []).map(top => (
                  <div 
                    key={top.id} 
                    className={`p-3.5 bg-white border rounded-xl shadow-xs flex items-center justify-between transition-all ${
                      top.isActive ? 'border-stone-200 hover:border-[var(--brand)]' : 'border-dashed border-stone-300 opacity-60 bg-stone-50'
                    }`}
                  >
                    <div>
                      <h4 className="font-bold text-sm text-stone-900">{top.name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-mono font-bold text-[var(--brand)]">
                          +{formatCurrency(top.price || 5000)}
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono">ID: {top.id}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleToppingActive(top)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          top.isActive 
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' 
                            : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                        }`}
                      >
                        {top.isActive ? 'Còn' : 'Hết'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTopping({ ...top })}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                      >
                        <Edit2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Improved Edit / Create Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh] border border-stone-200">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-stone-200 bg-stone-50/70 shrink-0">
              <h3 className="text-base font-bold text-[var(--brand)] flex items-center gap-2">
                <Edit2 size={16} />
                <span>{editingItem.id ? 'Chỉnh sửa món' : 'Thêm món mới'}</span>
              </h3>
              <button 
                type="button"
                onClick={() => setEditingItem(null)} 
                className="p-1 text-stone-400 hover:text-stone-700 hover:bg-stone-200 rounded-full transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            
            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto text-xs">
              {/* 1. Tên món */}
              <div>
                <label className="block font-bold text-stone-800 mb-1">
                  Tên món <span className="text-rose-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={editingItem.name} 
                  onChange={e => setEditingItem({ ...editingItem, name: e.target.value })} 
                  placeholder="VD: Trà sữa Cốm tươi, Cà phê đen..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-[var(--brand)] focus:outline-none" 
                  autoFocus
                />
              </div>
              
              {/* 2. System ID (Read-only) */}
              <div>
                <label className="block font-bold text-stone-700 mb-1">Mã ID Hệ thống</label>
                <div className="p-2 bg-stone-100 border border-stone-200 rounded-lg flex items-center justify-between">
                  <span className="font-mono font-bold text-stone-700">
                    {editingItem.id || 'Tự động tạo khi lưu (vd: item_xxxx)'}
                  </span>
                  <span className="text-[10px] bg-stone-200 text-stone-600 px-2 py-0.5 rounded font-semibold">
                    Read-only • Bảo toàn lịch sử đơn
                  </span>
                </div>
              </div>

              {/* 3. Nhóm danh mục */}
              <div>
                <label className="block font-bold text-stone-800 mb-1">Nhóm danh mục</label>
                <select 
                  value={editingItem.category} 
                  onChange={e => setEditingItem({ ...editingItem, category: e.target.value })} 
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-[var(--brand)] bg-white focus:outline-none"
                >
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* 4. Smart Price Type & Inputs */}
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                <div className="flex justify-between items-center">
                  <label className="block font-bold text-stone-800">Kiểu giá bán</label>
                  <div className="flex bg-stone-200 p-0.5 rounded-lg text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setEditingItem({ ...editingItem, priceType: 'single' })}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        editingItem.priceType === 'single'
                          ? 'bg-white text-[var(--brand)] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Một giá duy nhất
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItem({ ...editingItem, priceType: 'sized' })}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        editingItem.priceType === 'sized'
                          ? 'bg-white text-[var(--brand)] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Có 2 Size (M / L)
                    </button>
                  </div>
                </div>

                {editingItem.priceType === 'single' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Giá bán (VNĐ) <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="number" 
                      value={editingItem.price !== '' ? editingItem.price : ''} 
                      onChange={e => setEditingItem({ 
                        ...editingItem, 
                        price: e.target.value !== '' ? Number(e.target.value) : '' 
                      })} 
                      placeholder="VD: 20000, 55000..."
                      className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs bg-white focus:ring-1 focus:ring-[var(--brand)] focus:outline-none font-mono font-bold text-[var(--brand)]" 
                    />
                    <p className="text-[10px] text-stone-400 mt-1">
                      Áp dụng cho đồ ăn vặt hoặc đồ uống bán đồng giá không phân chia size M / L
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Size M (VNĐ) <span className="text-rose-500">*</span>
                        </label>
                        <input 
                          type="number" 
                          value={editingItem.priceM !== '' ? editingItem.priceM : ''} 
                          onChange={e => setEditingItem({ 
                            ...editingItem, 
                            priceM: e.target.value !== '' ? Number(e.target.value) : '' 
                          })} 
                          placeholder="VD: 25000, 35000"
                          className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs bg-white focus:ring-1 focus:ring-[var(--brand)] focus:outline-none font-mono font-bold text-[var(--brand)]" 
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Size L (VNĐ) <span className="text-rose-500">*</span>
                        </label>
                        <input 
                          type="number" 
                          value={editingItem.priceL !== '' ? editingItem.priceL : ''} 
                          onChange={e => setEditingItem({ 
                            ...editingItem, 
                            priceL: e.target.value !== '' ? Number(e.target.value) : '' 
                          })} 
                          placeholder="VD: 30000, 40000"
                          className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs bg-white focus:ring-1 focus:ring-[var(--brand)] focus:outline-none font-mono font-bold text-[var(--brand)]" 
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-stone-400">
                      Áp dụng cho trà sữa & đồ uống có phân chia kích cỡ M và L
                    </p>
                  </div>
                )}
              </div>

              {/* 5. Cấu hình Topping mua thêm */}
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 space-y-3">
                <div className="flex justify-between items-center">
                  <label className="block font-bold text-stone-800">Cấu hình Topping mua thêm</label>
                  {editingItem.toppingPolicy === 'selected' && (
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      editingItem.allowedToppingIds.length > 0 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : 'bg-rose-100 text-rose-700'
                    }`}>
                      Đã chọn {editingItem.allowedToppingIds.length} topping
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingItem({ ...editingItem, toppingPolicy: 'all' })}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      editingItem.toppingPolicy === 'all'
                        ? 'border-[var(--brand)] bg-[var(--brand)]/5 text-[var(--brand)] font-bold shadow-xs'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <div className="text-xs font-bold">Toàn bộ topping</div>
                    <div className="text-[10px] text-stone-400 font-normal">Mặc định cho đồ uống</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingItem({ ...editingItem, toppingPolicy: 'selected' })}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      editingItem.toppingPolicy === 'selected'
                        ? 'border-[var(--brand)] bg-[var(--brand)]/5 text-[var(--brand)] font-bold shadow-xs'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <div className="text-xs font-bold">Chỉ topping đã chọn</div>
                    <div className="text-[10px] text-stone-400 font-normal">Quy định danh sách riêng</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingItem({ ...editingItem, toppingPolicy: 'none' })}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      editingItem.toppingPolicy === 'none'
                        ? 'border-[var(--brand)] bg-[var(--brand)]/5 text-[var(--brand)] font-bold shadow-xs'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <div className="text-xs font-bold">Không áp dụng</div>
                    <div className="text-[10px] text-stone-400 font-normal">Đồ ăn / cà phê truyền thống</div>
                  </button>
                </div>

                {/* Topping Checklist when toppingPolicy === 'selected' */}
                {editingItem.toppingPolicy === 'selected' && (
                  <div className="pt-2 border-t border-stone-200 space-y-2">
                    <div className="flex justify-between items-center text-[11px] text-stone-600">
                      <span>Chọn các topping được phép bán kèm món này:</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allActiveIds = (toppings || []).filter(t => !t.isArchived).map(t => t.id);
                            setEditingItem({ ...editingItem, allowedToppingIds: allActiveIds });
                          }}
                          className="text-[10px] text-emerald-800 hover:underline font-semibold cursor-pointer"
                        >
                          Chọn tất cả
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => setEditingItem({ ...editingItem, allowedToppingIds: [] })}
                          className="text-[10px] text-stone-500 hover:underline cursor-pointer"
                        >
                          Bỏ chọn hết
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1.5 bg-white rounded-lg border border-stone-200">
                      {(toppings || []).filter(t => !t.isArchived).map(top => {
                        const isChecked = editingItem.allowedToppingIds.includes(top.id);
                        return (
                          <label
                            key={top.id}
                            className={`flex items-center justify-between p-2 rounded-md border text-xs cursor-pointer transition-all ${
                              isChecked
                                ? 'border-[var(--accent)] bg-amber-50/70 text-stone-900 font-semibold shadow-xs'
                                : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate pr-1">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEditingItem({
                                      ...editingItem,
                                      allowedToppingIds: [...editingItem.allowedToppingIds, top.id]
                                    });
                                  } else {
                                    setEditingItem({
                                      ...editingItem,
                                      allowedToppingIds: editingItem.allowedToppingIds.filter(id => id !== top.id)
                                    });
                                  }
                                }}
                                className="rounded text-[var(--brand)] focus:ring-[var(--brand)] cursor-pointer"
                              />
                              <span className="truncate">{top.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] text-stone-400 font-mono">+{formatCurrency(top.price || 5000)}</span>
                              {!top.isActive && (
                                <span className="text-[9px] px-1 py-0.2 bg-rose-100 text-rose-700 rounded font-medium">Hết</span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {editingItem.allowedToppingIds.length === 0 && (
                      <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-700 flex items-center gap-1.5 font-medium">
                        <span>⚠️</span>
                        <span>Vui lòng chọn ít nhất 1 topping hoặc chuyển sang &quot;Không áp dụng topping&quot;.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 6. HOT & Gợi ý */}
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 space-y-2.5">
                <label className="block font-bold text-stone-800">Nhãn hiển thị</label>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={!!editingItem.isFeatured} 
                      onChange={e => setEditingItem({ ...editingItem, isFeatured: e.target.checked })}
                      className="w-4 h-4 text-[var(--brand)] rounded mt-0.5 cursor-pointer"
                    />
                    <div>
                      <div className="font-bold text-amber-900 flex items-center gap-1">
                        <Flame size={13} className="text-amber-600" />
                        <span>HOT / Nổi bật</span>
                      </div>
                      <p className="text-[10px] text-stone-500">Hiển thị nhãn nổi bật trên màn bán hàng</p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-1 border-t border-stone-200/60">
                    <input 
                      type="checkbox" 
                      checked={!!editingItem.isRecommended} 
                      onChange={e => setEditingItem({ ...editingItem, isRecommended: e.target.checked })}
                      className="w-4 h-4 text-[var(--brand)] rounded mt-0.5 cursor-pointer"
                    />
                    <div>
                      <div className="font-bold text-emerald-900 flex items-center gap-1">
                        <Star size={13} className="text-emerald-600" fill="currentColor" />
                        <span>Món Gợi ý</span>
                      </div>
                      <p className="text-[10px] text-stone-500">Đánh dấu món nhân viên nên ưu tiên tư vấn</p>
                    </div>
                  </label>
                </div>
              </div>

              {/* 7. Trạng thái bán (3 clear states) */}
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                <label className="block font-bold text-stone-800">Trạng thái món</label>
                <div className="space-y-1.5">
                  <label className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                    editingItem.status === 'active' 
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-bold' 
                      : 'bg-white border-stone-200 text-stone-700'
                  }`}>
                    <input
                      type="radio"
                      name="item_status"
                      value="active"
                      checked={editingItem.status === 'active'}
                      onChange={() => setEditingItem({ ...editingItem, status: 'active' })}
                      className="text-[var(--brand)]"
                    />
                    <div>
                      <div>🟢 Đang bán</div>
                      <div className="text-[10px] text-stone-500 font-normal">Xuất hiện trên POS bình thường</div>
                    </div>
                  </label>

                  <label className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                    editingItem.status === 'out_of_stock' 
                      ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold' 
                      : 'bg-white border-stone-200 text-stone-700'
                  }`}>
                    <input
                      type="radio"
                      name="item_status"
                      value="out_of_stock"
                      checked={editingItem.status === 'out_of_stock'}
                      onChange={() => setEditingItem({ ...editingItem, status: 'out_of_stock' })}
                      className="text-amber-600"
                    />
                    <div>
                      <div>🟡 Tạm hết</div>
                      <div className="text-[10px] text-stone-500 font-normal">Tạm ẩn khỏi POS khi hết nguyên liệu</div>
                    </div>
                  </label>

                  <label className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                    editingItem.status === 'archived' 
                      ? 'bg-stone-200 border-stone-400 text-stone-900 font-bold' 
                      : 'bg-white border-stone-200 text-stone-700'
                  }`}>
                    <input
                      type="radio"
                      name="item_status"
                      value="archived"
                      checked={editingItem.status === 'archived'}
                      onChange={() => setEditingItem({ ...editingItem, status: 'archived' })}
                      className="text-stone-600"
                    />
                    <div>
                      <div>⚪ Lưu trữ</div>
                      <div className="text-[10px] text-stone-500 font-normal">Ẩn khỏi POS và menu chính, bảo toàn lịch sử đơn cũ</div>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div className="p-4 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2 shrink-0">
              <button 
                type="button" 
                onClick={() => setEditingItem(null)} 
                className="px-4 py-2 border border-stone-300 rounded-xl text-stone-700 font-semibold text-xs hover:bg-white transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button 
                type="button" 
                onClick={handleSaveItem}
                disabled={!isFormDirty || !isFormValid}
                className={`px-5 py-2 rounded-xl font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 ${
                  !isFormDirty || !isFormValid
                    ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                    : 'bg-[var(--brand)] hover:bg-emerald-950 text-white cursor-pointer'
                }`}
              >
                <Check size={14} /> Lưu món
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Archive Confirmation Dialog */}
      {archiveTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-5 border border-stone-200 space-y-3.5">
            <div className="flex items-center gap-2.5 text-amber-800">
              <Archive size={22} className="text-amber-600 shrink-0" />
              <h3 className="text-base font-bold text-stone-900">Xác nhận chuyển sang Lưu Trữ</h3>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              Bạn có chắc chắn muốn chuyển món <b className="text-stone-900 font-bold">"{archiveTargetItem.name}"</b> (ID: <code className="font-mono text-[11px] bg-stone-100 px-1 py-0.5 rounded">{archiveTargetItem.id}</code>) vào danh sách Lưu trữ không?
            </p>

            <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl text-[11px] text-stone-600 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span>Bảo toàn 100% dữ liệu lịch sử</span>
              </div>
              <p>Món sẽ không xuất hiện trên màn POS, nhưng tất cả các đơn hàng cũ và báo cáo doanh thu lịch sử vẫn hiển thị chính xác tên và giá của món này.</p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setArchiveTargetItem(null)}
                className="px-4 py-2 border border-stone-300 rounded-xl text-stone-700 font-semibold text-xs hover:bg-stone-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmArchive}
                className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs shadow-sm cursor-pointer"
              >
                Xác nhận Lưu Trữ
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Edit Topping Modal */}
      {editingTopping && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col p-5 border border-stone-200">
            <h3 className="text-base font-bold text-[var(--brand)] mb-3">
              {editingTopping.id ? 'Sửa Topping' : 'Thêm Topping Mới'}
            </h3>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-stone-700 mb-1">Tên Topping *</label>
                <input
                  type="text"
                  value={editingTopping.name}
                  onChange={e => setEditingTopping({ ...editingTopping, name: e.target.value })}
                  placeholder="VD: Trân châu đen, Kem phô mai..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-[var(--brand)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Giá phụ thu (+VNĐ)</label>
                <input
                  type="number"
                  value={editingTopping.price}
                  onChange={e => setEditingTopping({ ...editingTopping, price: Number(e.target.value) })}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-[var(--brand)] focus:outline-none font-mono font-bold"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editingTopping.isActive !== false}
                  onChange={e => setEditingTopping({ ...editingTopping, isActive: e.target.checked })}
                  className="w-4 h-4 text-[var(--brand)] rounded"
                />
                <span className="font-semibold text-stone-700">Đang có sẵn (Active)</span>
              </label>
            </div>

            <div className="flex gap-2 justify-end mt-4 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setEditingTopping(null)}
                className="px-3.5 py-1.5 border border-stone-300 rounded-lg text-stone-600 font-semibold text-xs hover:bg-stone-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleSaveTopping(editingTopping)}
                className="px-4 py-1.5 bg-[var(--brand)] text-white rounded-lg font-bold text-xs hover:bg-emerald-950 cursor-pointer"
              >
                Lưu Topping
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
