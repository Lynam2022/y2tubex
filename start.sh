#!/bin/bash

# Y2TubeX Startup Script
# Hướng dẫn chạy dự án YouTube Downloader trên Ubuntu

echo "🚀 Khởi động Y2TubeX YouTube Downloader..."

# Kiểm tra Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Lỗi: Node.js chưa được cài đặt"
    echo "Hãy chạy: curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash - && sudo apt install -y nodejs"
    exit 1
fi

# Kiểm tra FFmpeg
if ! command -v ffmpeg &> /dev/null; then
    echo "❌ Lỗi: FFmpeg chưa được cài đặt"
    echo "Hãy chạy: sudo apt install -y ffmpeg"
    exit 1
fi

# Kiểm tra yt-dlp
if ! command -v yt-dlp &> /dev/null; then
    echo "❌ Lỗi: yt-dlp chưa được cài đặt"
    echo "Hãy chạy: sudo apt install -y yt-dlp"
    exit 1
fi

# Tạo thư mục cần thiết
echo "📁 Tạo thư mục cần thiết..."
mkdir -p downloads subtitles temp thumbnails logs

# Đặt quyền truy cập
chmod 755 downloads subtitles temp thumbnails logs

# Kiểm tra dependencies
if [ ! -d "node_modules" ]; then
    echo "📦 Cài đặt dependencies..."
    npm install
fi

# Kiểm tra file .env
if [ ! -f ".env" ]; then
    echo "⚙️ Tạo file cấu hình .env..."
    cat > .env << EOF
# YouTube Downloader Configuration
PORT=3000
HOST=0.0.0.0
NODE_ENV=development

# API Keys (Add your keys here)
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
EOF
    echo "✅ File .env đã được tạo"
fi

# Hiển thị thông tin hệ thống
echo "📊 Thông tin hệ thống:"
echo "   Node.js: $(node --version)"
echo "   npm: $(npm --version)"
echo "   FFmpeg: $(ffmpeg -version | head -1)"
echo "   yt-dlp: $(yt-dlp --version)"
echo "   Port: 3000"
echo "   Host: 0.0.0.0"

# Khởi động server
echo "🌐 Khởi động server..."
echo "📱 Truy cập: http://localhost:3000"
echo "🛑 Nhấn Ctrl+C để dừng server"
echo ""

npm start 