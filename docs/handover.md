# Tài liệu bàn giao: Giặt Là Cô Ba

Người bàn giao: Đội nhận bàn giao (hỗ trợ bởi AI Agent)
Ngày: 31/12/2026

## App làm gì

Ứng dụng web quản lý và ghi phiếu giặt cho tiệm **Giặt Là Cô Ba**, gồm giao diện React (build ra `dist/`) và máy chủ HTTP Node.js (`server.js`) lưu dữ liệu vào SQLite:

- **Tạo phiếu giặt mới (`POST /api/orders`)**: Nhập tên khách, số điện thoại (10 số, bắt đầu bằng `0`), loại dịch vụ (`Giặt`: 15.000 đ/kg, `Giặt sấy`: 20.000 đ/kg, `Giặt ủi`: 30.000 đ/kg), số kg (`> 0` và `<= 100`), và tùy chọn **Giặt gấp** (`express`).
  - Từ **5 kg** trở lên được **giảm 10%**.
  - Nếu chọn **Giặt gấp**: cộng thêm **30%** sau khi đã giảm giá (nếu có), hẹn trả **trong ngày**, và hiển thị nhãn **GẤP** trên thẻ phiếu. Phiếu thường hẹn trả **sau 2 ngày**.
  - Màn hình hiển thị **Tạm tính** theo thời gian thực khớp với tổng tiền máy chủ lưu.
- **Theo dõi và chuyển trạng thái (`POST /api/orders/:id/status`)**: Chuyển phiếu qua các bước `Mới nhận` (`received`) → `Đang giặt` (`washing`) → `Chờ trả` (`ready`) → `Đã trả` (`delivered`), hoặc `Đã huỷ` (`cancelled`) từ trạng thái `Mới nhận`.
- **Tìm kiếm & lọc (`GET /api/orders`)**: Tìm theo tên khách hoặc số điện thoại (`q`) và lọc theo trạng thái (`status`).
- **Báo cáo nhanh trong ngày (`GET /api/report`)**: Hiển thị số phiếu đã trả và tổng doanh thu trong ngày hôm nay (theo `delivered_date`).

## Cách chạy và kiểm

### Yêu cầu môi trường
- Node.js `>= 22.13.0` (sử dụng module tích hợp sẵn `node:sqlite`). Đã kiểm chứng trên Node.js `v22.18.0`.

### Chạy ứng dụng
```bash
npm install
npm run build
npm start
```
- Mặc định máy chủ chạy tại `http://localhost:4310` (có thể đổi qua biến môi trường `PORT`).
- Cơ sở dữ liệu mặc định lưu tại `shop.db` trong thư mục dự án (có thể đổi qua biến môi trường `DB_PATH`).
- Nếu bảng `orders` đang rỗng, lần khởi động đầu tiên tự tạo 4 phiếu mẫu (`#1 Anh Dũng`, `#2 Chị Mai`, `#3 Bác Tâm`, `#4 Chị Hạnh`).

### Chế độ phát triển (tuỳ chọn)
- Terminal 1: `npm start` (backend cổng `4310`).
- Terminal 2: `npm run dev` (Vite dev server cổng `4311`, proxy `/api` sang `http://localhost:4310`).

### Chạy kiểm thử tự động
```bash
node --test
```
(Chạy toàn bộ các tệp kiểm thử trong `tests/orderPricing.test.js` và `tests/expressOrder.test.js` bằng `node:test`, dùng `DB_PATH` tạm trong `os.tmpdir()` nên không làm thay đổi `shop.db`.)

## Sơ đồ

### Kiến trúc tổng thể

```mermaid
flowchart LR
    User["Nhân viên tiệm (Trình duyệt)"]

    subgraph DevMode["Chế độ Dev (tuỳ chọn)"]
        Vite["Vite Dev Server (cổng 4311) - src/App.jsx"]
    end

    subgraph Backend["Máy chủ Node.js (server.js - cổng 4310 / PORT)"]
        Static["Phục vụ file tĩnh - dist/"]
        API["REST API (/api/orders, /api/orders/:id/status, /api/report)"]
        SQLiteDriver["node:sqlite (DatabaseSync)"]
    end

    DB[("SQLite DB (shop.db / DB_PATH) - bảng orders")]

    User -->|"Dev: http://localhost:4311"| Vite
    Vite -->|"Proxy /api/*"| API
    User -->|"Production: http://localhost:4310"| Static
    User -->|"fetch /api/*"| API
    API --> SQLiteDriver
    SQLiteDriver <-->|"SQL + migration cột express"| DB
```

### Vòng đời của một phiếu giặt

```mermaid
stateDiagram-v2
    [*] --> received : "POST /api/orders hợp lệ\n(received_date = hôm nay,\npickup_date = hôm nay nếu express=true, ngược lại +2 ngày)"

    received --> washing : "POST /api/orders/:id/status {status: 'washing'}"
    received --> cancelled : "POST /api/orders/:id/status {status: 'cancelled'}"

    washing --> ready : "POST /api/orders/:id/status {status: 'ready'}"
    ready --> delivered : "POST /api/orders/:id/status {status: 'delivered'}\n(delivered_date = hôm nay)"

    delivered --> [*] : "Kết thúc (tính vào /api/report theo delivered_date)"
    cancelled --> [*] : "Kết thúc (không chuyển tiếp được)"
```

Ba điều agent giải thích mà tôi đã tự đối chiếu:

| Điều agent nói | Tôi kiểm bằng cách | Đúng hay sai |
|---|---|---|
| Server mặc định chạy ở cổng `4310` (`PORT \|\| 4310`), phục vụ UI từ `dist/` và lần đầu tạo 4 phiếu mẫu khi `orders` rỗng | Chạy `npm run build` và `node server.js`, mở `http://localhost:4310` trên Chrome và đọc kết quả DOM ban đầu | **Đúng** — Trang mở ở `http://localhost:4310` tiêu đề `Giặt Là Cô Ba`, báo `Hôm nay đã trả 1 phiếu, thu 45.000 đ` và hiện đủ 4 phiếu `#1`–`#4` |
| Dữ liệu lưu trong SQLite `shop.db` (`DB_PATH`), không dùng `data.json`, và API xuất CSV `/api/export` đã bị bỏ | Kiểm tra cây thư mục, chạy app thấy sinh ra `shop.db`, và đọc `server.js` dòng 109–111 (`/* xuat csv - bo roi ... */`) | **Đúng** — Không có `data.json` hay `/api/export` đang hoạt động |
| Công thức giá bị lệch ở biên `5 kg` giữa frontend (`src/App.jsx`: `w >= 5`) và backend (`server.js`: `weight > 5`) | Nhập thử `5 kg` `Giặt sấy` trên giao diện web (xem tạm tính rồi bấm `Lưu phiếu`) và đọc trực tiếp `server.js`, `src/App.jsx` | **Đúng** — Tạm tính hiện `90.000 đ`, nhưng bấm `Lưu phiếu` tạo phiếu `#5 Chị Lan` lưu thành `100.000 đ` |

## README cũ sai ở đâu

So với mã nguồn đang chạy tại commit gốc `e4b4927`:

| Mục trong `README.md` cũ | Nội dung README cũ | Thực tế trong mã nguồn |
|---|---|---|
| Lệnh chạy (`README.md:8`) | `npm run server` | Không có script `server`. `package.json:6-8` định nghĩa `"start": "node server.js"`, `"dev": "vite --port 4311 --strictPort"`, `"build": "vite build"`. |
| Cổng truy cập (`README.md:10`) | `Mo http://localhost:3000` | Máy chủ chạy tại cổng `4310` (`server.js:9`, `PORT \|\| 4310`). Chế độ dev Vite chạy ở `4311` (`package.json:7`, `vite.config.js:4`). |
| Điều kiện giảm giá (`README.md:15`) | `Giam 10% cho don tu 10 kg` | Trong code giảm 10% từ `5 kg` (`src/App.jsx` dùng `>= 5`; trước khi sửa lỗi #7, `server.js` viết nhầm `> 5`). |
| Danh sách trạng thái (`README.md:16`) | `dang nhan -> dang giat -> da tra` | Thực tế có **5 trạng thái** (`src/App.jsx:4`, `server.js:93-95`): `Mới nhận` (`received`) → `Đang giặt` (`washing`) → `Chờ trả` (`ready`) → `Đã trả` (`delivered`), và nhánh `Đã huỷ` (`cancelled`) từ `Mới nhận`. |
| Xuất CSV (`README.md:17`) | `Xuat file CSV doanh thu cuoi thang` | Đã bỏ: `/api/export` bị comment trong `server.js:110-112`, giao diện không có nút xuất CSV; chỉ có `GET /api/report` trả JSON doanh thu theo ngày. |
| Nơi lưu dữ liệu (`README.md:21`) | `Luu trong file data.json, muon xoa du lieu thi xoa file nay.` | Lưu trong cơ sở dữ liệu **SQLite** `shop.db` (hoặc `DB_PATH` trong `server.js:10`), dùng `node:sqlite`. |

## Phiếu lỗi #7

- **Cách tái hiện:**
  1. Chạy app bản gốc (`npm run build && npm start`), mở `http://localhost:4310`.
  2. Nhập tên khách `Chị Lan`, SĐT `0901000555`, chọn dịch vụ `Giặt sấy`, nhập số kg `5`. Trên màn hình hiện `Tạm tính: 90.000 đ` (ảnh: [bug7-preview-90k.png](evidence/bug7-preview-90k.png)).
  3. Bấm `Lưu phiếu`. Thông báo trả về `Đã lưu phiếu #5, thành tiền 100.000 đ` và thẻ phiếu `#5` lưu `100.000 đ` (ảnh: [bug7-saved-100k.png](evidence/bug7-saved-100k.png)).
- **Nguyên nhân (lời của tôi):**
  Theo bảng giá dán ở quầy, đơn từ 5 kg trở lên phải được giảm 10%. Phần tính tạm tính trên giao diện (`src/App.jsx`) viết đúng điều kiện `>= 5` nên báo khách `90.000 đ`, nhưng hàm `calc(service, weight)` ở máy chủ (`server.js`) lại viết thiếu dấu bằng thành `weight > 5`. Vì vậy mọi đơn nặng đúng `5 kg` không được giảm 10% khi lưu xuống cơ sở dữ liệu.
- **Đã sửa gì:**
  - Commit `7b2a132`: Sửa đúng 1 dòng trong `server.js` hàm `calc` từ `if (weight > 5) t = t - t * 0.1;` thành `if (weight >= 5) t = t - t * 0.1;`, và thêm bộ kiểm thử `tests/orderPricing.test.js`.
- **Test đỏ trước, xanh sau (dán kết quả):**

Kết quả chạy `node --test tests/orderPricing.test.js` **TRƯỚC khi sửa** (đỏ — fail 3/5):
```text
TAP version 13
# Subtest: POST /api/orders pricing rules
    # Subtest: 5 kg wash_dry applies 10% discount (90000)
    not ok 1 - 5 kg wash_dry applies 10% discount (90000)
      ---
      error: |-
        Expected values to be strictly equal:
        100000 !== 90000
      ...
    # Subtest: 5 kg wash applies 10% discount (67500)
    not ok 2 - 5 kg wash applies 10% discount (67500)
      ---
      error: |-
        Expected values to be strictly equal:
        75000 !== 67500
      ...
    # Subtest: 5 kg wash_iron applies 10% discount (135000)
    not ok 3 - 5 kg wash_iron applies 10% discount (135000)
      ---
      error: |-
        Expected values to be strictly equal:
        150000 !== 135000
      ...
    # Subtest: 4 kg wash_dry has no discount (80000)
    ok 4 - 4 kg wash_dry has no discount (80000)
    # Subtest: 6 kg wash_dry applies 10% discount (108000)
    ok 5 - 6 kg wash_dry applies 10% discount (108000)
    1..5
not ok 1 - POST /api/orders pricing rules
# tests 5
# pass 2
# fail 3
```

Kết quả chạy `node --test tests/orderPricing.test.js` **SAU khi sửa** (xanh — pass 5/5, không sửa file test):
```text
TAP version 13
# Subtest: POST /api/orders pricing rules
    ok 1 - 5 kg wash_dry applies 10% discount (90000)
    ok 2 - 5 kg wash applies 10% discount (67500)
    ok 3 - 5 kg wash_iron applies 10% discount (135000)
    ok 4 - 4 kg wash_dry has no discount (80000)
    ok 5 - 6 kg wash_dry applies 10% discount (108000)
1..1
# tests 5
# suites 1
# pass 5
# fail 0
```

- **Phiếu đã lưu sai trước đó: xử lý thế nào, ai quyết:**
  - Trong `shop.db` hiện có phiếu `#4 Chị Hạnh` (5 kg giặt sấy, `total = 100000`, `received`) và phiếu `#5 Chị Lan` (tạo lúc tái hiện lỗi trên web, `total = 100000`, `received`).
  - Không tự ý sửa dữ liệu cũ trong mã migration để đảm bảo nguyên tắc bảo toàn dữ liệu lịch sử.
  - **Cô Ba (chủ tiệm)** là người quyết định xử lý đối với khách bị tính nhầm trước đó (giảm trừ/hoàn `10.000 đ` khi trả đồ cho chị Hạnh hoặc đối soát lại toàn bộ phiếu `5 kg` cũ trong sổ/DB để điều chỉnh thủ công nếu cần).

## Yêu cầu đổi: giặt gấp

- **Đã đổi gì (Commit `7657969`):**
  - `server.js`:
    - Thêm cột `express INTEGER NOT NULL DEFAULT 0` vào bảng `orders` và chạy migration an toàn lúc khởi động (`PRAGMA table_info(orders)` → nếu thiếu cột `express` thì chạy `ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0`).
    - Cập nhật `toJson(r)` trả về thêm trường `express: Boolean(r.express)`.
    - Cập nhật `calc(service, weight, isExpress = false)`: giảm 10% nếu `weight >= 5`, sau đó nhân `1.3` nếu `isExpress` là `true`, rồi `Math.round(t)`.
    - Cập nhật `POST /api/orders`: nhận `express` (`true`/`false`, bỏ trống là `false`); hẹn trả `day(0)` nếu gấp, `day(2)` nếu thường.
  - `src/App.jsx` & `src/style.css`:
    - Thêm ô đánh dấu **Giặt gấp** vào form (reset về `false` sau khi lưu).
    - Cập nhật công thức tạm tính khớp với `server.js` (giảm 10% từ 5 kg trước, cộng 30% sau).
    - Hiển thị huy hiệu chữ **GẤP** trên thẻ phiếu khi `o.express` là `true`.
  - `tests/expressOrder.test.js`:
    - Kiểm thử `3 kg` giặt sấy gấp = `78.000`, `5 kg` giặt sấy gấp = `117.000`, mặc định bỏ trống `express` là `false` (`+2` ngày), `GET /api/orders` trả về `express`, và migration trên bản sao DB cũ có sẵn dữ liệu.
- **Dữ liệu cũ được giữ bằng cách nào, tôi đã thử ra sao:**
  - Trước khi chạy bản mới trên `shop.db`, đã sao lưu `shop.db` sang `shop.db.bak`.
  - Khi chạy server mới: `ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0` chỉ thêm cột mới với giá trị mặc định `0` (`false`), không sửa `total`, `pickup_date`, `received_date`, `delivered_date` của các bản ghi cũ.
  - Đã thử nghiệm bằng cả hai cách:
    1. Chạy bộ test tự động `node --test` (11/11 pass, trong đó suite `Legacy shop.db migration compatibility` xác nhận DB schema cũ giữ nguyên toàn bộ đơn cũ với `express: false` và tạo được đơn gấp mới).
    2. Chạy `npm run build` rồi chạy `server.js` trực tiếp trên `shop.db` thật qua trình duyệt Chrome: xác nhận 5 phiếu cũ `#1`–`#5` còn nguyên giá trị cũ và không có nhãn `GẤP`; tạo mới phiếu `#6 Chú Bình` (5 kg `Giặt sấy` + `Giặt gấp`) hiển thị tạm tính `117.000 đ`, lưu `117.000 đ`, hẹn trả trong ngày `31/12/2026` và có nhãn `GẤP` (ảnh: [express-order-verified.png](evidence/express-order-verified.png)).
- **Cách quay lại bản trước:**
  1. Dừng tiến trình Node (`server.js`).
  2. Khôi phục dữ liệu từ bản dự phòng: chép đè `shop.db.bak` về `shop.db` (ví dụ PowerShell: `Copy-Item shop.db.bak shop.db -Force`).
  3. Quay mã nguồn về trước commit thay đổi (ví dụ `git checkout 7b2a132` hoặc `git checkout e4b4927`, hoặc `git revert 7657969`), sau đó chạy lại `npm run build && npm start`.

## Rủi ro và nợ kỹ thuật (chưa làm)

Các điểm dưới đây được phát hiện qua rà soát và phiên review độc lập sau khi hoàn tất 2 thay đổi, được giữ lại chưa sửa để tránh vượt phạm vi nhiệm vụ:

1. **Nhân đôi công thức tính tiền (`server.js` và `src/App.jsx`)**: Bảng giá, ngưỡng giảm 10% và hệ số +30% vẫn được viết lặp lại ở hai nơi (`calc()` ở server và `preview` ở `App.jsx`). Sau này cần tách thành một module dùng chung (shared module) để tránh lặp lại lỗi lệch giá như phiếu #7.
2. **Dữ liệu seed mặc định của `#4 Chị Hạnh` trong `server.js`**: Bản ghi mẫu `'Chị Hạnh'` (`5 kg`, `wash_dry`) vẫn giữ cứng `total = 100000` để phản ánh đúng dữ liệu lịch sử trong phiếu #7. Nếu dùng để khởi tạo DB mới hoàn toàn cho môi trường khác cần cân nhắc sửa hoặc tách dữ liệu mẫu.
3. **Validation đầu vào & lệch nhẹ giữa UI và API**:
   - `POST /api/orders` dùng `b.express === true` nên các giá trị sai kiểu như `"true"` hay `1` sẽ âm thầm bị coi là `false` thay vì trả `400`.
   - `src/App.jsx` vẫn tính tạm tính khi `weight > 100` dù API chặn `w > 100`.
   - `body(req)` nuốt lỗi `JSON.parse` thành `{}` và không giới hạn kích thước body.
   - `GET /api/orders` gọi `.toLowerCase()` và `.indexOf()` trên `customer`/`phone` chưa kiểm tra `null`.
4. **Sắp xếp/lọc phiếu gấp & UX thao tác**:
   - Danh sách phiếu vẫn sắp xếp `ORDER BY id DESC`; chưa ưu tiên đưa phiếu `GẤP` đang chờ làm lên đầu hoặc thêm bộ lọc riêng cho phiếu gấp.
   - `src/App.jsx`: `load()` chưa kiểm tra `r.ok`/`.catch()`, chưa có debounce/abort khi gõ tìm kiếm `q`, chưa khoá nút khi đang gọi `move()`.
5. **Phụ thuộc build `dist/` và độ phủ kiểm thử**:
   - `dist/` nằm trong `.gitignore`: nếu triển khai mới chỉ `npm install && npm start` mà quên `npm run build`, server sẽ trả `404 Chưa có giao diện`.
   - `package.json` chưa có script `"test": "node --test"`; hiện mới có test API & migration (chưa có test tự động cho UI React, chưa test các dịch vụ `wash`/`wash_iron` với `express`, chưa test làm tròn thập phân lẻ hay `PRAGMA busy_timeout` khi khởi động đồng thời).
   - `day(n)` phụ thuộc múi giờ hệ điều hành của máy chạy server.
