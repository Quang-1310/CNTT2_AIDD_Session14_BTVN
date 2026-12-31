# Quản lý tiệm giặt — Giặt Là Cô Ba

Phần mềm web ghi nhận và theo dõi phiếu giặt cho tiệm **Giặt Là Cô Ba** (React + Node.js + SQLite).

## Yêu cầu

- Node.js `>= 22.13.0` (sử dụng module tích hợp sẵn `node:sqlite`).

## Cài đặt và chạy

```bash
npm install
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:4310`.

### Biến môi trường

- `PORT`: Cổng HTTP của máy chủ (mặc định `4310`).
- `DB_PATH`: Đường dẫn tệp cơ sở dữ liệu SQLite (mặc định `shop.db` trong thư mục dự án).

### Chế độ phát triển (tuỳ chọn)

Chạy đồng thời ở 2 terminal:

```bash
npm start       # Backend API tại http://localhost:4310
npm run dev     # Vite dev server tại http://localhost:4311 (proxy /api -> 4310)
```

### Chạy kiểm thử tự động

```bash
node --test
```

## Chức năng

- **Tạo phiếu giặt**: Nhập tên khách, số điện thoại (10 chữ số, bắt đầu bằng `0`), loại dịch vụ, số kg (`> 0` và `<= 100`) và tuỳ chọn **Giặt gấp** (`express`).
  - Bảng giá: **Giặt** `15.000 đ/kg`, **Giặt sấy** `20.000 đ/kg`, **Giặt ủi** `30.000 đ/kg`.
  - **Giảm giá**: Giảm `10%` cho đơn **từ 5 kg** trở lên.
  - **Giặt gấp**: Cộng thêm `30%` sau khi đã giảm giá (nếu có), hẹn trả **trong ngày**, hiển thị nhãn **GẤP** trên thẻ phiếu. Phiếu thường hẹn trả **sau 2 ngày**.
- **Tìm kiếm và lọc**: Tìm theo tên khách hoặc số điện thoại (`GET /api/orders?q=...&status=...`), lọc theo trạng thái.
- **Cập nhật trạng thái**: `Mới nhận` (`received`) → `Đang giặt` (`washing`) → `Chờ trả` (`ready`) → `Đã trả` (`delivered`), hoặc `Đã huỷ` (`cancelled`) từ trạng thái `Mới nhận`.
- **Báo cáo nhanh theo ngày**: Thống kê số phiếu đã trả và doanh thu theo ngày (`GET /api/report`, mặc định ngày hôm nay).

## Dữ liệu

- Dữ liệu lưu trong cơ sở dữ liệu **SQLite** tại `shop.db` (hoặc theo biến môi trường `DB_PATH`).
- Nếu bảng `orders` trống khi khởi động, máy chủ tự tạo 4 phiếu mẫu ban đầu.
- Khi nâng cấp từ phiên bản cũ chưa có cột `express`, máy chủ tự chạy `ALTER TABLE` bổ sung cột `express` với giá trị mặc định `0` (`false`), giữ nguyên toàn bộ dữ liệu và giá tiền của các phiếu cũ.

## Việc còn lại

- [ ] In phiếu
