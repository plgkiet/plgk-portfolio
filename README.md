# PLGK · Portfolio

Portfolio của plgk (Phạm Lê Gia Kiệt): React 19 + Vite + three.js / @react-three/fiber + drei, cuộn mượt bằng Lenis.

```bash
npm install
npm run dev        # http://localhost:5230
npm run build      # bản tĩnh trong dist/
```

## Có gì
- **Loader**: đường viền logo tự vẽ, đếm 000 → 100, rèm kéo lên. Sau đó camera bay từ xa vào và logo 3D "đùn" khối từ mặt phẳng.
- **Logo 3D**: logo được trace từ `plgk_logo.png` ra polygon (`src/data/logo.json`), rồi đùn khối bằng `ExtrudeGeometry`. Logo đổi vị trí và tư thế theo từng section (`KEYS` trong `src/components/Scene.jsx`) và đổi màu theo dự án đang hover. Ở phần Capabilities, logo vỡ thành point cloud có tia quét kiểu LiDAR.
- **Hero**: kéo để xoay logo (có quán tính), click để logo vỡ ra rồi tự ráp lại.
- **Nền đường đồng mức**: vẽ bằng shader, các đường uốn quanh con trỏ.
- **Selected Work**: có 2 chế độ xem. *Danh sách*: hover hiện ảnh preview chạy theo chuột, click để mở rộng. *Quỹ đạo*: các card nằm trên helix 3D, scroll hoặc kéo để xoay, click để mở chi tiết.
- Thanh tiến trình cuộn, số section, chữ ký vẽ dần ở phần Liên hệ, con trỏ tuỳ biến, lớp grain.

## Sửa nội dung
- Dự án, nền tảng, link: `src/data/projects.js`. **Email `hello@plgk.dev` đang là email giả, cần thay bằng email thật.**
- Ảnh preview: `public/work/`. Dự án không có ảnh sẽ được tự vẽ một card theo màu `accent`.
- Logo: đổi file logo thì chạy lại `python3 scripts/trace-logo.py <logo.png> src/data/logo.json` (cần Pillow + numpy).

Token màu và font đặt tên theo `hungvuongconcert.com` (`--bg`, `--ink`, `--muted`, `--line`, `--gutter`).
