// Tạo nội dung QR chuyển khoản chuẩn VietQR (NAPAS) — app ngân hàng nào cũng quét được, tự điền sẵn số tiền.
import type { BankQrConfig } from './brand';

function tlv(id: string, value: string): string {
  return id + String(value.length).padStart(2, '0') + value;
}

function crc16(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildVietQrPayload(bank: BankQrConfig, amount?: number, note?: string): string {
  if (!bank?.bankBin || !bank?.accountNo) return '';
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bank.bankBin) + tlv('01', bank.accountNo)) + tlv('02', 'QRIBFTTA');
  let payload = tlv('00', '01') + tlv('01', amount && amount > 0 ? '12' : '11') + tlv('38', merchant) + tlv('53', '704');
  if (amount && amount > 0) payload += tlv('54', String(Math.round(amount)));
  payload += tlv('58', 'VN');
  const cleanNote = (note || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 25);
  if (cleanNote) payload += tlv('62', tlv('08', cleanNote));
  payload += '6304';
  return payload + crc16(payload);
}
