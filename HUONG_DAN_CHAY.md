# 🚀 Hướng dẫn chạy dự án Y2TubeX trên Ubuntu

## 📋 Yêu cầu hệ thống

- Ubuntu 18.04 LTS trở lên
- Node.js 18.x trở lên
- FFmpeg
- yt-dlp
- Ít nhất 2GB RAM
- 10GB dung lượng ổ cứng trống

## 🛠️ Cài đặt dependencies

### Bước 1: Cập nhật hệ thống
```bash
sudo apt update && sudo apt upgrade -y
```

### Bước 2: Cài đặt Node.js 18
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

### Bước 3: Cài đặt FFmpeg
```bash
sudo apt install -y ffmpeg
```

### Bước 4: Cài đặt yt-dlp
```bash
sudo apt install -y yt-dlp
```

### Bước 5: Cài đặt dependencies khác
```bash
sudo apt install -y curl wget unzip build-essential python3
```

## 🚀 Chạy dự án

### Phương pháp 1: Sử dụng script tự động (Khuyến nghị)
```bash
# Di chuyển đến thư mục dự án
cd /mnt/e/y2tubex

# Chạy script khởi động
./start.sh
```

### Phương pháp 2: Chạy thủ công
```bash
# Di chuyển đến thư mục dự án
cd /mnt/e/y2tubex

# Cài đặt dependencies Node.js
npm install

# Tạo thư mục cần thiết
mkdir -p downloads subtitles temp thumbnails logs
chmod 755 downloads subtitles temp thumbnails logs

# Khởi động server
npm start
```

## 🌐 Truy cập ứng dụng

Sau khi chạy thành công, mở trình duyệt và truy cập:
```
http://localhost:3000
```

## 📱 Tính năng chính

### ✅ Tải Video YouTube
- Hỗ trợ nhiều chất lượng (1080p, 720p, 480p, 360p)
- Định dạng MP4, WebM
- Tự động chọn định dạng tốt nhất

### ✅ Tải Âm thanh
- Chuyển đổi sang MP3 (128k, 192k, 320k)
- Chuyển đổi sang WAV
- Chất lượng cao

### ✅ Tải Phụ đề
- Hỗ trợ nhiều ngôn ngữ
- Định dạng SRT, VTT, TXT
- Phụ đề tự động và thủ công

### ✅ Giao diện đa ngôn ngữ
- Tiếng Việt, English, 中文, 日本語, 한국어
- Tự động phát hiện ngôn ngữ theo IP
- Giao diện responsive

## 🔧 Cấu hình nâng cao

### File .env
Tạo file `.env` trong thư mục gốc:
```env
# YouTube Downloader Configuration
PORT=3000
HOST=0.0.0.0
NODE_ENV=development

# API Keys (Tùy chọn)
YOUTUBE_API_KEY=your_youtube_api_key_here
RAPIDAPI_KEY=your_rapidapi_key_here

# Directory Configuration
DOWNLOAD_DIR=./downloads
SUBTITLE_DIR=./subtitles
THUMBNAIL_DIR=./thumbnails
LOG_DIR=./logs

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# FFmpeg Configuration
FFMPEG_THREADS=auto
FFMPEG_PRESET=medium
FFMPEG_CRF=23

# Logging Configuration
LOG_LEVEL=info
LOG_MAX_SIZE=20m
LOG_MAX_FILES=5

# Security
CORS_ORIGIN=http://localhost:3000
SESSION_SECRET=your_session_secret_here
```

## 🛠️ Xử lý lỗi thường gặp

### Lỗi 1: Permission denied
```bash
sudo chown -R $USER:$USER .
chmod +x start.sh
```

### Lỗi 2: Port 3000 đã được sử dụng
```bash
# Tìm process sử dụng port 3000
sudo lsof -i :3000

# Kill process
sudo kill -9 <PID>

# Hoặc thay đổi port trong .env
PORT=3001
```

### Lỗi 3: FFmpeg not found
```bash
sudo apt install -y ffmpeg
```

### Lỗi 4: yt-dlp not found
```bash
sudo apt install -y yt-dlp
```

### Lỗi 5: Node.js version
```bash
# Kiểm tra phiên bản
node --version

# Cài đặt Node.js 18 nếu cần
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

## 📊 Kiểm tra hoạt động

### Kiểm tra server
```bash
curl http://localhost:3000
```

### Kiểm tra logs
```bash
tail -f logs/combined.log
```

### Kiểm tra thư mục downloads
```bash
ls -la downloads/
```

## 🔄 Cập nhật dự án

### Cập nhật code
```bash
git pull origin main
npm install
```

### Cập nhật yt-dlp
```bash
sudo apt update
sudo apt install -y yt-dlp
```

## 🗑️ Dừng server

Nhấn `Ctrl+C` trong terminal đang chạy server.

## 📞 Hỗ trợ

Nếu gặp lỗi, hãy kiểm tra:
1. Logs trong thư mục `logs/`
2. Console trong terminal
3. Developer Tools trong trình duyệt

## 🎯 Lưu ý quan trọng

- ✅ Dự án đã được tối ưu hóa cho Ubuntu
- ✅ Hỗ trợ đa ngôn ngữ
- ✅ Giao diện responsive
- ✅ Xử lý lỗi toàn diện
- ✅ Rate limiting để tránh spam
- ✅ Tự động dọn dẹp file tạm

---

**Chúc bạn sử dụng Y2TubeX thành công! 🎉** 