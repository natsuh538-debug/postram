import { useState, useCallback } from 'react';
import { BRAND } from './brand';

// Lưu dữ liệu trên máy (localStorage). Khoá được gắn tiền tố theo quán để 2 POS không lẫn dữ liệu nếu mở chung trình duyệt.
export function useLocalStorage<T>(key: string, initialValue: T) {
  const fullKey = `${BRAND.storagePrefix}_${key}`;
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initialValue;
    try {
      const item = window.localStorage.getItem(fullKey);
      if (!item) return initialValue;
      const parsed = JSON.parse(item);
      return parsed !== null && parsed !== undefined ? parsed : initialValue;
    } catch (error) {
      console.warn(`Lỗi đọc localStorage "${fullKey}":`, error);
      return initialValue;
    }
  });

  const setValue = useCallback((value: T | ((val: T) => T)) => {
    setStoredValue(prev => {
      const valueToStore = value instanceof Function ? value(prev) : value;
      try {
        window.localStorage.setItem(fullKey, JSON.stringify(valueToStore));
      } catch (error) {
        console.warn(`Lỗi ghi localStorage "${fullKey}":`, error);
      }
      return valueToStore;
    });
  }, [fullKey]);

  return [storedValue, setValue] as const;
}
