import React from 'react';
import { LogIn, RefreshCw } from 'lucide-react';
import { BRAND } from '../brand';
import { useAppStore } from '../store';

/** Màn hình đầu tiên: phải đăng nhập Google bằng tài khoản được cấp quyền mới vào được POS. */
export default function LoginScreen() {
  const { authChecked, loadingSync, cloudConfigured, signIn } = useAppStore();
  const [logoError, setLogoError] = React.useState(false);
  const busy = !authChecked || loadingSync;

  return (
    <div className="min-h-screen w-full bg-[var(--cream)] flex items-center justify-center p-5 font-sans text-[#2E2A26]">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-[var(--accent)]/25 px-7 py-9 text-center">
        <div className="w-24 h-24 mx-auto mb-5 rounded-2xl bg-[var(--cream)] border border-[var(--accent)]/40 flex items-center justify-center overflow-hidden">
          {!logoError ? (
            <img src={BRAND.logo} alt={BRAND.name} onError={() => setLogoError(true)} className="max-w-[84px] max-h-[84px] object-contain" />
          ) : (
            <span className="text-3xl font-black text-[var(--brand)]">{BRAND.name.charAt(0)}</span>
          )}
        </div>

        <h1 className="text-xl font-bold text-[var(--brand)] tracking-wide">{BRAND.name}</h1>
        <p className="text-xs text-stone-500 mt-1 mb-7">{BRAND.slogan}</p>

        {!cloudConfigured ? (
          <p className="text-sm text-red-600">Chưa cấu hình Firebase nên chưa đăng nhập được.</p>
        ) : busy ? (
          <div className="flex items-center justify-center gap-2 py-3 text-sm text-stone-500">
            <RefreshCw size={16} className="animate-spin" />
            <span>{authChecked ? 'Đang kiểm tra quyền truy cập…' : 'Đang kiểm tra đăng nhập…'}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={signIn}
            className="w-full flex items-center justify-center gap-2 bg-[var(--brand)] hover:bg-[var(--brand-dark)] text-white font-bold text-sm py-3 rounded-xl shadow-md active:scale-[0.98] transition-transform"
          >
            <LogIn size={17} />
            <span>Đăng nhập bằng Google</span>
          </button>
        )}

        <p className="text-[11px] text-stone-400 mt-6 leading-relaxed">
          Chỉ tài khoản Gmail đã được cấp quyền mới dùng được POS này.
        </p>
      </div>
    </div>
  );
}
