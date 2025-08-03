# Y2TubeX - YouTube Downloader

Ứng dụng web tải video YouTube, âm thanh MP3/WAV và phụ đề với chất lượng cao.

## 🚀 Tính năng

- **Tải video YouTube** - Hỗ trợ nhiều định dạng và chất lượng (1080p, 720p, 480p, 360p)
- **Tải âm thanh MP3/WAV** - Trích xuất audio với chất lượng cao
- **Tải phụ đề** - Hỗ trợ nhiều ngôn ngữ và định dạng (SRT, TXT, VTT)
- **Tải thumbnail** - Nhiều độ phân giải khác nhau
- **Đa ngôn ngữ** - Hỗ trợ 20+ ngôn ngữ
- **Giao diện responsive** - Tối ưu cho mobile và desktop
- **Chế độ sáng/tối** - Tùy chỉnh giao diện
- **Demo mode** - Hoạt động ngay cả khi không có backend

## 🛠️ Cách chạy

### Phương pháp 1: Mở trực tiếp (Đơn giản)
```bash
# Mở file index.html trong trình duyệt
start index.html
```

### Phương pháp 2: HTTP Server (Khuyến nghị)
```bash
# Sử dụng Python
python -m http.server 8000

# Hoặc sử dụng Node.js
npx live-server --port=3000

# Sau đó mở trình duyệt và truy cập:
# http://localhost:8000
```

### Phương pháp 3: VS Code Live Server
1. Cài đặt extension "Live Server" trong VS Code
2. Click chuột phải vào `index.html`
3. Chọn "Open with Live Server"

## 📁 Cấu trúc dự án

```
code giao/
├── index.html          # File HTML chính
├── script.js           # Logic JavaScript chính
├── styles.css          # CSS chính
├── styles1.1.css       # CSS bổ sung
├── js/
│   ├── language.js     # Quản lý đa ngôn ngữ
│   ├── theme.js        # Quản lý theme sáng/tối
│   └── i18n/           # File ngôn ngữ
│       ├── en.json     # Tiếng Anh
│       └── vi.json     # Tiếng Việt
└── assets/
    └── images/
        └── placeholder.png
```

## 🔧 Sửa lỗi đã thực hiện

### 1. Lỗi CORS và CDN
- ✅ Sửa các URL CDN bị lỗi
- ✅ Thay thế bằng CDN chính xác (cdnjs.cloudflare.com, cdn.jsdelivr.net)
- ✅ Thêm fallback cho các resource không tải được

### 2. Lỗi API calls
- ✅ Thêm demo mode khi không có backend
- ✅ Tạo dữ liệu mẫu cho metadata
- ✅ Mô phỏng progress download
- ✅ Xử lý lỗi API gracefully

### 3. Lỗi file i18n
- ✅ Tạo thư mục `js/i18n/`
- ✅ Thêm file ngôn ngữ `en.json` và `vi.json`
- ✅ Sửa đường dẫn fetch trong `language.js`

### 4. Lỗi Bootstrap và Font Awesome
- ✅ Sửa URL Bootstrap CSS/JS
- ✅ Sửa URL Font Awesome
- ✅ Thêm Flag Icons CSS

## 🎯 Cách sử dụng

1. **Tải Video:**
   - Dán link YouTube vào ô nhập liệu
   - Nhấn "Tải Ngay" để xem thông tin
   - Chọn chất lượng video
   - Nhấn "Tải Video"

2. **Tải Âm Thanh:**
   - Dán link YouTube vào ô nhập liệu
   - Nhấn "Tải Ngay" để xem thông tin
   - Chọn định dạng âm thanh (MP3/WAV)
   - Nhấn "Tải Âm Thanh"

3. **Tải Phụ Đề:**
   - Dán link YouTube vào ô nhập liệu
   - Nhấn "Tải Ngay" để xem thông tin
   - Chọn ngôn ngữ và định dạng phụ đề
   - Nhấn "Tải Phụ Đề"

4. **Tải Thumbnail:**
   - Dán link YouTube vào ô nhập liệu
   - Nhấn "Tải Ngay" để xem thông tin
   - Chọn độ phân giải thumbnail
   - Nhấn "Tải Thumbnail"

## 🌐 Hỗ trợ ngôn ngữ

- 🇺🇸 English
- 🇻🇳 Tiếng Việt
- 🇨🇳 中文(简体)
- 🇹🇼 中文(繁體)
- 🇯🇵 日本語
- 🇰🇷 한국어
- 🇹🇭 ไทย
- 🇮🇩 Bahasa Indonesia
- 🇲🇾 Bahasa Melayu
- 🇮🇳 हिन्दी
- 🇫🇷 Français
- 🇩🇪 Deutsch
- 🇪🇸 Español
- 🇮🇹 Italiano
- 🇵🇹 Português
- 🇷🇺 Русский
- 🇹🇷 Türkçe
- 🇸🇦 العربية

## ⚠️ Lưu ý

- Ứng dụng hiện tại chạy ở **Demo Mode** - không có backend thực tế
- Các tính năng download sẽ tạo file demo thay vì file thực
- Để có tính năng download thực tế, cần cấu hình backend API
- Đảm bảo có kết nối internet để tải các thư viện CDN

## 🔮 Tính năng tương lai

- [ ] Backend API thực tế
- [ ] Hỗ trợ nhiều nền tảng (TikTok, Instagram, Facebook)
- [ ] Tải playlist YouTube
- [ ] Chuyển đổi định dạng video
- [ ] Tải video với phụ đề nhúng
- [ ] Hỗ trợ proxy/VPN
- [ ] Tải video 4K/8K

## 📄 License

MIT License - Xem file LICENSE để biết thêm chi tiết.

## 🤝 Đóng góp

Mọi đóng góp đều được chào đón! Vui lòng tạo issue hoặc pull request.

---

**Lưu ý:** Ứng dụng này chỉ dành cho mục đích giáo dục và sử dụng cá nhân. Vui lòng tuân thủ điều khoản sử dụng của YouTube và các nền tảng khác. 