import React, { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PrintPortalProps {
  children: ReactNode;
}

export function PrintPortal({ children }: PrintPortalProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="print-area">
      {children}
    </div>,
    document.body
  );
}
