import React from 'react';
import { formatDate, PrintLabelItem } from '../utils';
import { BRAND } from '../brand';

export interface LabelTemplateProps {
  labelData?: PrintLabelItem;
  // Legacy props compatibility fallback
  orderCode?: string;
  orderDate?: number;
  itemName?: string;
  itemSize?: string;
  itemPrice?: number;
  itemNote?: string;
  copyIndex?: number;
  totalQuantity?: number;
  isFood?: boolean;
  drinkIndex?: number;
  totalDrinkQuantity?: number;
  hasFoodInOrder?: boolean;
  foodIndex?: number;
  totalFoodLabels?: number;
  isPreview?: boolean;
  hidePrice?: boolean;
}

/**
 * Clean & Format Label Price:
 * e.g. 35000 -> "35.000đ" with NO underline and clean typography.
 */
export function formatLabelPrice(price?: number): string {
  if (typeof price !== 'number' || isNaN(price) || price <= 0) return '';
  return `${price.toLocaleString('vi-VN')}đ`;
}

/**
 * Parses and cleans item notes for rapid, high-legibility barista preparation.
 * Groups ice & sugar into a single prominent line (e.g. "50% đá • 70% đường")
 * Normalizes "Topping: X" to "Thêm X".
 */
export function parseLabelNotes(note?: string, specialInstruction?: string): string[] {
  if (!note || !note.trim()) return [];

  // Split by comma, semicolon, newline, or pipe
  const rawParts = note
    .split(/[,;\n|]+/)
    .map(p => p.trim())
    .filter(Boolean);

  if (rawParts.length === 0) return [];

  const iceParts: string[] = [];
  const sugarParts: string[] = [];
  const toppingParts: string[] = [];
  const otherParts: string[] = [];
  const normSpecial = (specialInstruction || '').trim().toLowerCase();

  for (let part of rawParts) {
    // Standardize "Topping: X" or "Toppings: X" -> "Thêm X"
    part = part.replace(/^Toppings?:\s*/i, 'Thêm ');

    // Skip if already identical to the dedicated specialInstruction line
    if (normSpecial && part.toLowerCase() === normSpecial) {
      continue;
    }
    
    // Check if it's an ice or hot temperature option
    if (
      /^uống nóng(\s*\+?\s*\d+\s*k)?$/i.test(part) ||
      (/đá/i.test(part) && 
      (/^(không|riêng|uống|\d+%\s*)đá/i.test(part) || /nhiều đá|ít đá|đá riêng/i.test(part)))
    ) {
      if (/^uống nóng/i.test(part)) {
        part = part.replace(/\+\s*5k/i, '+5K');
      }
      iceParts.push(part);
    } 
    // Check if it's a sugar option
    else if (
      /đường|ngọt/i.test(part) && 
      (/^(không|\d+%\s*)đường/i.test(part) || /ít ngọt|ngọt vừa|nhiều đường|ít đường/i.test(part))
    ) {
      sugarParts.push(part);
    } 
    // Check if it's a topping line ("Thêm ...")
    else if (/^Thêm\s+/i.test(part)) {
      toppingParts.push(part);
    }
    else {
      otherParts.push(part);
    }
  }

  const result: string[] = [];

  // 1. Ice & Sugar grouped together prominently
  const iceSugar = [...iceParts, ...sugarParts].join(' • ');
  if (iceSugar) {
    result.push(iceSugar);
  }

  // 2. Toppings (if there are also other notes or a dedicated special instruction and multiple toppings, group toppings onto 1 line so notes beneath are never cut off)
  if (toppingParts.length > 0) {
    if ((otherParts.length > 0 || Boolean(normSpecial)) && toppingParts.length > 1) {
      result.push(toppingParts.join(' • '));
    } else {
      for (const top of toppingParts) {
        result.push(top);
      }
    }
  }

  // 3. Default Item Note (e.g. "Một miếng cóc • Một ngụm trà") and Custom Notes
  for (const other of otherParts) {
    result.push(other);
  }

  // Ensure if there are more than 3 lines, trailing lines are combined into line 3 so nothing is ever lost on print
  if (result.length > 3) {
    return [result[0], result[1], result.slice(2).join(' • ')];
  }

  return result;
}

export function LabelTemplate(props: LabelTemplateProps) {
  const {
    labelData,
    isPreview = false,
    hidePrice = false
  } = props;

  // Resolve normalized attributes from labelData or fallback props
  const orderCode = labelData?.orderCode ?? props.orderCode;
  const orderDate = labelData?.orderDate ?? props.orderDate;
  const itemName = labelData?.itemName ?? props.itemName ?? 'Sản phẩm';
  const itemSize = labelData?.itemSize ?? props.itemSize ?? 'None';
  const itemPrice = labelData?.itemPrice ?? props.itemPrice ?? 0;
  const itemNote = labelData?.itemNote ?? props.itemNote;
  const isFood = labelData?.isFood ?? props.isFood ?? false;
  const specialInstruction = labelData?.specialInstruction ?? '';
  const tableId = labelData?.tableId;
  
  // Drink numbering sequence
  const drinkIndex = labelData?.drinkIndex ?? props.drinkIndex ?? ((props.copyIndex ?? 0) + 1);
  const totalDrinkQuantity = labelData?.totalDrinkQuantity ?? props.totalDrinkQuantity ?? (props.totalQuantity ?? 1);
  const hasFoodInOrder = labelData?.hasFoodInOrder ?? props.hasFoodInOrder ?? false;

  // Food numbering sequence
  const foodIndex = labelData?.foodIndex ?? props.foodIndex ?? 1;
  const totalFoodLabels = labelData?.totalFoodLabels ?? props.totalFoodLabels ?? 1;

  // Format order code without "Đơn #" or "#" prefix
  const cleanOrderCode = orderCode ? orderCode.replace(/^#/, '').replace(/^Đơn\s*#?/i, '').trim() : '';
  
  // Format time (HH:mm)
  const timeStr = orderDate 
    ? formatDate(orderDate).split(' ')[0] 
    : '';

  // Parse notes for barista
  const noteLines = parseLabelNotes(itemNote, specialInstruction);
  const isDenseWithInstruction = Boolean(specialInstruction) && noteLines.length >= 3;

  // Compact size & sequence string (Body)
  let sizeSequenceText = '';
  if (!isFood) {
    // Beverage item: e.g. "Size L • Ly 1/3" or "Ly 1/3"
    const hasSize = itemSize && itemSize !== 'None' && itemSize.trim() !== '';
    const cupSeq = `Ly ${drinkIndex}/${totalDrinkQuantity}`;
    sizeSequenceText = hasSize ? `Size ${itemSize} • ${cupSeq}` : cupSeq;
  } else {
    // Food item:
    // If order has multiple food labels: "Đồ ăn 1/2"
    // If order has only 1 food label: do not show "Đồ ăn 1/1", leave empty so name "5 × Nem phô mai" shines
    if (totalFoodLabels > 1) {
      sizeSequenceText = `Đồ ăn ${foodIndex}/${totalFoodLabels}`;
    } else {
      sizeSequenceText = '';
    }
  }

  // Price formatting without any text-decoration
  const priceDisplay = !hidePrice ? formatLabelPrice(itemPrice) : '';

  // Adaptive font sizing for long product names (e.g. 2 lines wrap safe)
  const nameLength = (itemName || '').length;
  const nameFontSizeClass = isDenseWithInstruction
    ? 'text-[12.5px] leading-[1.15]'
    : nameLength > 34 
      ? 'text-[11.5px] leading-[1.18]' 
      : (nameLength > 24 ? 'text-[12.5px] leading-[1.2]' : 'text-[13.5px] leading-[1.22]');

  // Construct footer text:
  // 1. Tem nước CÓ đồ ăn: "BT030 • 19:08 • Có đồ ăn"
  // 2. Tem nước KHÔNG CÓ đồ ăn: "BT030 • 19:08"
  // 3. Tem đồ ăn: "BT030 • 19:08" (Không lặp chữ Đồ ăn)
  const footerSegments: string[] = [];
  if (tableId) footerSegments.push(`BÀN ${tableId}`);
  if (cleanOrderCode) footerSegments.push(cleanOrderCode);
  if (timeStr) footerSegments.push(timeStr);

  if (!isFood && hasFoodInOrder) {
    footerSegments.push('Có đồ ăn');
  }

  const footerText = footerSegments.join(' • ') || BRAND.name;

  // Check if second row (Size/Sequence or Price) has any content
  const hasSecondRow = Boolean(sizeSequenceText || (!hidePrice && priceDisplay));

  return (
    <div 
      className={`w-[50mm] h-[30mm] max-w-[50mm] max-h-[30mm] overflow-hidden bg-white text-black font-sans box-border flex flex-col justify-between mx-auto relative select-none ${
        isPreview ? 'border border-gray-400 shadow-md mb-2 rounded-xs' : 'break-after-page'
      }`}
      style={{ 
        padding: '1.4mm 2.8mm 1.2mm 2.5mm',
        pageBreakAfter: isPreview ? 'auto' : 'always',
        pageBreakInside: 'avoid',
        breakInside: 'avoid'
      }}
    >
      {/* Print Specific CSS Rules */}
      {!isPreview && (
        <style>{`
          @media print {
            @page {
              size: 50mm 30mm !important;
              margin: 0 !important;
            }
            body {
              background: white !important;
              color: black !important;
              margin: 0 !important;
              padding: 0 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
          }
        `}</style>
      )}

      {/* 1. Header: tên quán */}
      <div className="text-center border-b border-black pb-[1px] mb-[1.5px] shrink-0">
        <div className="font-bold text-[10px] leading-tight uppercase tracking-wider text-black">
          {BRAND.name}
        </div>
      </div>
      
      {/* 2. Main Body: Product Name + Size/Price + Preparation Notes */}
      <div className="flex-1 flex flex-col justify-start overflow-hidden min-h-0">
        
        {/* TÊN MÓN: Largest & Most Prominent */}
        <div 
          className={`font-black text-black tracking-tight line-clamp-2 ${nameFontSizeClass}`}
          style={{ wordBreak: 'break-word' }}
        >
          {itemName}
        </div>
        
        {/* SIZE / SỐ THỨ TỰ TEM & GIÁ (Single Compact Row) */}
        {hasSecondRow && (
          <div
            className={`flex justify-between items-baseline text-[10.5px] leading-tight font-bold text-black shrink-0 ${
              isDenseWithInstruction ? 'mt-[1px] mb-[0.5px]' : 'mt-[1.8px] mb-[1.2px]'
            }`}
          >
            <span className="truncate pr-1">
              {sizeSequenceText}
            </span>
            {!hidePrice && priceDisplay ? (
              <span 
                className="font-extrabold text-black shrink-0 tracking-tight text-[10px] pl-1.5"
                style={{ textDecoration: 'none', borderBottom: 'none' }}
              >
                {priceDisplay}
              </span>
            ) : null}
          </div>
        )}
        
        {/* GHI CHÚ PHA CHẾ: Highly legible, bold, auto-collapsing */}
        {noteLines.length > 0 && (
          <div className={`${isDenseWithInstruction ? 'mt-[0.5px] space-y-[0.5px]' : 'mt-[1px] space-y-[0.8px]'} overflow-hidden`}>
            {noteLines.slice(0, 3).map((line, idx) => (
              <div 
                key={idx} 
                className={`font-bold ${
                  isDenseWithInstruction ? 'text-[9px] leading-[1.14]' : 'text-[9.8px] leading-[1.2]'
                } text-black truncate tracking-tight`}
              >
                {line}
              </div>
            ))}
          </div>
        )}

        {/* DÒNG HƯỚNG DẪN RIÊNG Ở GẦN CUỐI TEM  */}
        {specialInstruction && (
          <div
            className={`mt-auto pb-[0.5px] font-extrabold ${
              isDenseWithInstruction ? 'text-[9px] leading-[1.14]' : 'text-[9.3px] leading-[1.18]'
            } text-black tracking-tight truncate shrink-0`}
          >
            {specialInstruction}
          </div>
        )}

      </div>
      
      {/* 3. Footer: Order Code • Time • (Có đồ ăn if applicable) */}
      <div className="flex justify-between items-baseline text-[9px] leading-tight pt-[1.2px] border-t border-black font-semibold text-black mt-auto shrink-0">
        <div className="font-bold truncate max-w-full">
          {footerText}
        </div>
      </div>

    </div>
  );
}
