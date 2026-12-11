/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BRAND, HAS_TABLES } from './brand';
import { 
  Coffee, 
  ListOrdered, 
  Printer, 
  BarChart3, 
  MenuSquare, 
  Cloud, 
  CloudOff, 
  RefreshCw, 
  LogIn, 
  LogOut, 
  ShoppingBag,
  LayoutGrid
} from 'lucide-react';
import POSScreen from './components/POSScreen';
import OrdersScreen from './components/OrdersScreen';
import ReportsScreen from './components/ReportsScreen';
import MenuAdminScreen from './components/MenuAdminScreen';
import TablesScreen from './components/TablesScreen';
import LoginScreen from './components/LoginScreen';
import { useAppStore } from './store';
import { getSyncedDate, isTimeSynced, getTimeOffset } from './utils';

type Tab = 'POS' | 'TABLES' | 'ORDERS' | 'REPORTS' | 'MENU';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>(HAS_TABLES ? 'TABLES' : 'POS');
  const [showSyncModal, setShowSyncModal] = useState(false);
  const { user, loadingSync, signIn, signOutUser } = useAppStore();
  const goToPOS = React.useCallback(() => setActiveTab('POS'), []);

  // Chưa đăng nhập bằng tài khoản được cấp quyền: chỉ thấy màn hình đăng nhập.
  if (!user) return <LoginScreen />;

  return (
    <div className="flex flex-col h-screen bg-[var(--cream)] font-sans text-[#2E2A26] overflow-hidden">
      {/* Header Navigation */}
      <header className="bg-[var(--brand)] text-white px-3 sm:px-4 md:px-6 h-[56px] sm:h-[62px] md:h-[68px] flex justify-between items-center border-b border-[var(--brand-dark)]/80 shadow-xs z-20 sticky top-0 shrink-0 select-none">
        
        {/* LEFT: Brand Logo & Title */}
        <BrandLogo />

        {/* CENTER: Desktop Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-1.5 overflow-x-auto scrollbar-hide py-1">
          {HAS_TABLES && <NavButton active={activeTab === 'TABLES'} onClick={() => setActiveTab('TABLES')} label="Bàn" />}
          <NavButton active={activeTab === 'POS'} onClick={() => setActiveTab('POS')} label="Bán hàng" />
          <NavButton active={activeTab === 'ORDERS'} onClick={() => setActiveTab('ORDERS')} label="Đơn hàng" />
          <NavButton active={activeTab === 'REPORTS'} onClick={() => setActiveTab('REPORTS')} label="Báo cáo" />
          <NavButton active={activeTab === 'MENU'} onClick={() => setActiveTab('MENU')} label="Menu" />
        </nav>

        {/* RIGHT: System Status & Cloud Sync (Desktop) */}
        <div className="hidden md:flex items-center gap-3 lg:gap-3.5">
          {/* Cloud Sync Status Block */}
          {loadingSync ? (
            <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 px-2.5 py-1 rounded-full text-xs text-amber-300 font-medium">
              <RefreshCw size={13} className="animate-spin" />
              <span>Đang tải...</span>
            </div>
          ) : user ? (
            <div className="flex items-center gap-2">
              {/* Status Pill */}
              <div className="flex items-center gap-1.5 bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-full text-xs font-semibold shadow-2xs">
                <Cloud size={13} className="text-emerald-400" />
                <span>Đã đồng bộ</span>
              </div>

              {/* User email & disconnect action */}
              <div className="flex items-center gap-1.5 bg-black/20 border border-white/5 px-2 py-0.5 rounded-lg text-[11px] text-stone-300">
                <span className="text-stone-300/80 truncate max-w-[110px]" title={user.email || ''}>
                  {user.email}
                </span>
                <button 
                  type="button"
                  onClick={signOutUser} 
                  title="Đăng xuất"
                  className="text-stone-400 hover:text-red-300 hover:bg-red-950/40 p-0.5 rounded transition-colors"
                >
                  <LogOut size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 relative group">
              <span className="text-[10px] text-stone-300 font-medium hidden lg:inline-block">
                Chế độ offline
              </span>
              <button 
                type="button"
                onClick={signIn}
                className="flex items-center gap-1.5 bg-[var(--accent)] hover:bg-amber-600 font-bold text-white text-xs px-3 py-1.5 rounded-lg transition-transform active:scale-95 shadow-xs whitespace-nowrap"
              >
                <LogIn size={13} />
                <span>Đồng bộ Realtime</span>
              </button>

              {window.self !== window.top && (
                <div className="absolute right-0 top-full mt-2 hidden group-hover:block bg-[var(--brand-dark)] border border-emerald-700/60 text-stone-100 text-[11px] p-2.5 rounded-lg shadow-xl w-64 text-left z-50 leading-relaxed">
                  💡 <strong className="text-[var(--accent)]">Mẹo:</strong> Nếu trình duyệt chặn Pop-up Google, hãy bấm nút <strong>"Mở tab mới" (↗)</strong> ở góc trên bên phải khung Preview để đăng nhập bình thường!
                </div>
              )}
            </div>
          )}

          {/* Isolated Live Time Clock */}
          <ServerClock />
        </div>

        {/* RIGHT: Mobile Sync Indicator (<= 768px) */}
        <div className="md:hidden flex items-center gap-1.5 shrink-0">
          {loadingSync ? (
            <span className="flex items-center gap-1 text-[11px] bg-white/10 text-yellow-300 px-2 py-0.5 rounded-full">
              <RefreshCw size={11} className="animate-spin" />
              <span>Đang tải</span>
            </span>
          ) : user ? (
            <button 
              type="button"
              onClick={() => setShowSyncModal(true)}
              className="flex items-center gap-1.5 text-[11px] bg-emerald-950/70 text-emerald-300 px-2.5 py-1 rounded-full border border-emerald-500/30 active:scale-95 transition-transform font-semibold shadow-2xs"
            >
              <Cloud size={12} className="text-emerald-400" />
              <span>Đã đồng bộ</span>
            </button>
          ) : (
            <button 
              type="button"
              onClick={signIn}
              className="flex items-center gap-1 text-[11px] bg-[var(--accent)] hover:bg-amber-600 text-white px-2.5 py-1 rounded-full font-bold shadow-xs active:scale-95 transition-transform"
            >
              <LogIn size={11} />
              <span>Đồng bộ</span>
            </button>
          )}
        </div>

      </header>

      {/* Main Content Area */}
      <main className="flex flex-1 overflow-hidden pb-[60px] md:pb-0">
        {activeTab === 'TABLES' && HAS_TABLES && <TablesScreen onOrderMore={goToPOS} />}
        {activeTab === 'POS' && <POSScreen onTableOrderDone={HAS_TABLES ? () => setActiveTab('TABLES') : undefined} />}
        {activeTab === 'ORDERS' && <OrdersScreen />}
        {activeTab === 'REPORTS' && <ReportsScreen />}
        {activeTab === 'MENU' && <MenuAdminScreen />}
      </main>

      {/* Fixed Bottom Navigation for Mobile (<=768px) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--brand)] text-white border-t border-[var(--accent)]/30 shadow-2xl flex items-center justify-around h-[58px] px-1 pb-safe">
        {HAS_TABLES && (
          <MobileNavItem
            active={activeTab === 'TABLES'}
            onClick={() => setActiveTab('TABLES')}
            icon={<LayoutGrid size={18} />}
            label="Bàn"
          />
        )}
        <MobileNavItem 
          active={activeTab === 'POS'} 
          onClick={() => setActiveTab('POS')}
          icon={<ShoppingBag size={18} />}
          label="Bán hàng"
        />
        <MobileNavItem 
          active={activeTab === 'ORDERS'} 
          onClick={() => setActiveTab('ORDERS')}
          icon={<ListOrdered size={18} />}
          label="Đơn hàng"
        />
        <MobileNavItem 
          active={activeTab === 'REPORTS'} 
          onClick={() => setActiveTab('REPORTS')}
          icon={<BarChart3 size={18} />}
          label="Báo cáo"
        />
        <MobileNavItem 
          active={activeTab === 'MENU'} 
          onClick={() => setActiveTab('MENU')}
          icon={<MenuSquare size={18} />}
          label="Menu"
        />
      </nav>

      {/* Sync Status Popup on Mobile */}
      {showSyncModal && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setShowSyncModal(false)}
        >
          <div 
            className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-stone-200 text-center animate-in fade-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <Cloud size={24} />
            </div>
            <h3 className="font-bold text-base text-stone-900 mb-1">Đã đồng bộ</h3>
            <p className="text-xs text-stone-500 mb-4 truncate" title={user?.email || ''}>
              Tài khoản: <strong>{user?.email || 'Chưa đăng nhập'}</strong>
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowSyncModal(false)}
                className="flex-1 py-2 px-3 rounded-xl border border-stone-200 text-stone-700 font-bold text-xs hover:bg-stone-50"
              >
                Đóng
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    signOutUser();
                    setShowSyncModal(false);
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-red-600 text-white font-bold text-xs hover:bg-red-700 shadow-xs"
                >
                  Đăng xuất
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function BrandLogo() {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 min-w-0 select-none">
      {/* Logo */}
      <div className="h-[40px] sm:h-[44px] lg:h-[48px] min-w-[40px] px-1 rounded-xl bg-[var(--cream)] flex items-center justify-center overflow-hidden shrink-0 border border-[var(--accent)]/45 shadow-2xs">
        {!imgError ? (
          <img
            src={BRAND.logo}
            alt={BRAND.fullName}
            onError={() => setImgError(true)}
            className="h-[34px] sm:h-[38px] lg:h-[42px] w-auto max-w-[96px] object-contain block select-none"
            loading="eager"
          />
        ) : (
          <span className="font-black text-sm lg:text-base text-[var(--brand)] px-2">
            {BRAND.name.charAt(0)}
          </span>
        )}
      </div>

      {/* Brand Typography */}
      <div className="min-w-0 flex flex-col justify-center">
        <h1 className="text-xs sm:text-sm md:text-[15px] lg:text-[17px] font-bold tracking-wide text-[var(--cream-light)] leading-tight truncate">
          {BRAND.name}
        </h1>
        <p className="text-[8px] sm:text-[9px] lg:text-[10px] text-white/75 font-medium uppercase tracking-wider leading-none mt-0.5 truncate hidden xs:block">
          {BRAND.slogan}
        </p>
      </div>
    </div>
  );
}

const ServerClock = React.memo(function ServerClock() {
  const [time, setTime] = useState<Date>(() => getSyncedDate());

  React.useEffect(() => {
    const timer = setInterval(() => {
      setTime(getSyncedDate());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const synced = isTimeSynced();
  const offset = getTimeOffset();

  return (
    <div className="hidden xl:flex flex-col text-right border-l border-white/10 pl-3.5 justify-center">
      <div className="flex items-center justify-end gap-1.5 leading-tight">
        <span 
          title={synced ? `Giờ hệ thống đã đồng bộ chuẩn với máy chủ. Độ lệch: ${offset}ms` : "Đang kiểm tra tín hiệu đồng bộ giờ..."}
          className={`w-2 h-2 rounded-full ${synced ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}
        />
        <span className="text-xs font-mono font-medium text-stone-200">
          {time.toLocaleString('vi-VN', {hour: '2-digit', minute:'2-digit', second: '2-digit', day:'2-digit', month:'2-digit'})}
        </span>
      </div>
      <span className="text-[10px] text-stone-400 leading-none mt-0.5">
        Thu ngân: <strong className="text-stone-300 font-semibold">Admin</strong>
      </span>
    </div>
  );
});

function NavButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 sm:px-3.5 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap select-none ${
        active 
          ? 'bg-white/15 text-white shadow-2xs border border-white/10' 
          : 'text-stone-300 hover:text-white hover:bg-white/5 border border-transparent'
      }`}
    >
      {label}
    </button>
  );
}

function MobileNavItem({ 
  label, 
  icon, 
  active, 
  onClick 
}: { 
  label: string; 
  icon: React.ReactNode; 
  active: boolean; 
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center flex-1 h-full min-h-[44px] py-1 transition-all select-none ${
        active 
          ? 'text-[var(--accent)] font-bold scale-105' 
          : 'text-white/70 hover:text-white font-medium'
      }`}
    >
      <div className="relative">
        {icon}
        {active && (
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[var(--accent)]"></span>
        )}
      </div>
      <span className="text-[10px] leading-tight mt-1 truncate max-w-[64px]">{label}</span>
    </button>
  );
}

