# Hướng dẫn POS Trạm Tea & Coffee

## 1. Đưa app lên mạng (Vercel)

1. Vào [vercel.com](https://vercel.com) → đăng nhập bằng tài khoản GitHub chứa repo **postram**.
2. **Add New → Project** → chọn repo **postram** → **Deploy** (Vercel tự nhận Vite, không cần chỉnh gì).
3. Xong sẽ có link dạng `postram.vercel.app`. Mở link này trên máy bán hàng, có thể "Thêm vào màn hình chính".

Chưa làm bước 2 (Firebase) thì app vẫn dùng được, nhưng dữ liệu chỉ nằm trên **một máy, một trình duyệt**. Xoá dữ liệu trình duyệt là mất.

## 2. Bật đồng bộ nhiều máy (Firebase) — nên làm

1. Vào [console.firebase.google.com](https://console.firebase.google.com) bằng Gmail riêng của quán → **Tạo dự án** (tắt Google Analytics cũng được).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Authentication → Settings → Authorized domains → Add domain**: thêm `postram.vercel.app`.
4. **Build → Firestore Database → Create database** → chọn vị trí `asia-southeast1 (Singapore)` → **production mode**.
5. **Firestore → Rules**: dán toàn bộ nội dung file `firestore.rules` trong repo, **sửa danh sách email** thành Gmail của chủ quán và nhân viên → **Publish**.
   Chỉ những email trong danh sách mới xem/sửa được dữ liệu quán.
6. **Project settings (bánh răng) → General → Your apps → Web (</>)** → đặt tên → **Register app**. Firebase hiện đoạn `firebaseConfig = {...}`.
7. Copy các giá trị đó vào file `firebase-applet-config.json` trong repo (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId, measurementId) → commit. Vercel tự build lại.
8. Mở app → màn hình đăng nhập hiện ra → bấm **Đăng nhập bằng Google** bằng Gmail trong danh sách (email ngoài danh sách bị đăng xuất ngay). Lần đầu, menu có sẵn sẽ tự được đẩy lên Firebase.

> Gói Firebase miễn phí (Spark) đủ dùng cho 1 quán.

## 3. Sửa thông tin quán

| Muốn sửa | Sửa ở đâu |
|---|---|
| Tên quán, slogan, hotline, địa chỉ in trên hoá đơn, số bàn | `src/brand.ts` |
| QR chuyển khoản trên hoá đơn | `src/brand.ts` → `bankQr` (mã BIN ngân hàng, số tài khoản, tên chủ TK viết hoa không dấu) |
| Màu app | `src/index.css` (phần `:root`) |
| Logo trên thanh menu | thay file `public/logo.png` |
| Món, giá, topping, món tạm hết | **Trong app → tab Menu** (không cần sửa code) |

Mã BIN một số ngân hàng: Vietcombank 970436 · VietinBank 970415 · BIDV 970418 · Agribank 970405 · Techcombank 970407 · MB 970422 · ACB 970416 · VPBank 970432 · TPBank 970423 · Sacombank 970403.
Khi có `bankQr`, hoá đơn in QR có sẵn số tiền và mã đơn, khách quét bằng app ngân hàng nào cũng được.

## 4. In tem và hoá đơn

- Mở app bằng **Chrome**, trong tab riêng (không in được trong khung xem trước của AI Studio).
- **Tem cốc**: khổ 50×30mm. Mỗi ly 1 tem, đồ ăn 1 tem mỗi dòng.
- **Hoá đơn**: khổ 80mm.
- Lần đầu in: chọn đúng máy in, **Lề: Không**, **Tỉ lệ: 100%**, tắt "Đầu trang và chân trang". Chrome sẽ nhớ cho lần sau.

## 5. Hệ thống bàn

- **Tab Bàn**: 10 bàn. Trắng = trống, xanh = có khách đã trả đủ, vàng = đang có đơn **chưa trả**.
- **Khách vào**: bấm bàn trống → chọn món → chọn **Trả ngay** hoặc **Trả lúc về** → hoàn tất. In tem như bình thường (tem có ghi số bàn).
- **Khách gọi thêm**: bấm bàn → **Gọi thêm món**. Mỗi lần gọi là một đơn riêng (tem chỉ in món mới), tiền cộng dồn vào bàn.
- **Tính tiền**: bấm bàn → **Tính tiền** → chọn Tiền mặt / Chuyển khoản → in **một hoá đơn tổng** cho các đơn chưa trả của bàn.
- **Chuyển bàn**: chọn bàn trống. **Gộp bàn**: chọn bàn đang có khách, 2 bàn tính chung.
- **Khách về – dọn bàn**: chỉ bấm được khi bàn đã trả đủ. Tính tiền có tick "Khách về luôn" thì bàn tự dọn.
- Tab **Đơn hàng** có lọc **Chưa trả**; **Báo cáo** hiện số tiền chưa thu trong kỳ.
- Khách mua mang đi / đặt online: ở màn Bán hàng chọn nguồn **Mang về** hoặc **Online**, không cần chọn bàn.

## Dùng với Google AI Studio

Có thể nhập repo này vào AI Studio để sửa bằng lời như posborgo: sửa trong AI Studio → đồng bộ GitHub → Vercel tự cập nhật.
