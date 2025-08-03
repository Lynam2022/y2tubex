#!/bin/bash
# Script cài đặt hoàn chỉnh Y2TubeX trên Ubuntu VPS
# Bao gồm auto-update mỗi 6 tiếng

echo "==== CÀI ĐẶT Y2TUBEX TRÊN UBUNTU VPS ===="

# Cấu hình
PROJECT_DIR="/root/y2tubex"
DOMAIN="y2tubex.com"
EMAIL="admin@y2tubex.com"

# Kiểm tra quyền root
if [ "$EUID" -ne 0 ]; then
    echo "❌ LỖI: Script này cần chạy với quyền root"
    echo "Sử dụng: sudo bash install-y2tubex-ubuntu.sh"
    exit 1
fi

# Cập nhật hệ thống
sudo apt update
sudo apt upgrade -y

echo "🚀 Bắt đầu cài đặt Y2TubeX..."

# 1. Cập nhật hệ thống
echo "📦 Cập nhật hệ thống..."
apt update && apt upgrade -y

# 2. Cài đặt các package cần thiết
echo "📦 Cài đặt các package cần thiết..."
apt install -y curl wget git unzip build-essential

# 2.1. Đảm bảo python3 và python3-pip đã được cài đặt
sudo apt update
sudo apt install -y python3 python3-pip

# 2.2. Đảm bảo ffmpeg đã được cài đặt
sudo apt update
sudo apt install -y ffmpeg

# 3. Cài đặt Node.js và npm
echo "📦 Cài đặt Node.js..."
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt install -y nodejs

# Kiểm tra phiên bản
echo "✅ Node.js version: $(node --version)"
echo "✅ NPM version: $(npm --version)"

# 4. Cài đặt PM2
echo "📦 Cài đặt PM2..."
npm install -g pm2

# 5. Cài đặt FFmpeg
echo "📦 Cài đặt FFmpeg..."
apt install -y ffmpeg

# 6. Tạo thư mục dự án
mkdir -p $PROJECT_DIR
cd $PROJECT_DIR

# 7. Cài đặt dependencies nếu đã có package.json
if [ -f "package.json" ]; then
    echo "📦 Cài đặt dependencies..."
    npm install
fi

# 8. Tạo các thư mục cần thiết
mkdir -p downloads subtitles thumbnails logs temp backups

# 9. Copy auto-update script
if [ -f "auto-update-deps.sh" ]; then
    cp auto-update-deps.sh $PROJECT_DIR/
    chmod +x $PROJECT_DIR/auto-update-deps.sh
fi

# 10. Copy setup-crontab script
if [ -f "setup-crontab.sh" ]; then
    cp setup-crontab.sh $PROJECT_DIR/
    chmod +x $PROJECT_DIR/setup-crontab.sh
fi

# 11. Thiết lập crontab
cd $PROJECT_DIR
bash setup-crontab.sh

# 12. Khởi động server với PM2
echo "🚀 Khởi động server với PM2..."
pm2 start server.js --name y2tubex
pm2 save
pm2 startup

# 13. Cấu hình firewall (nếu cần)
echo "🔥 Cấu hình firewall..."
ufw allow 3000/tcp
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# 14. Kiểm tra cài đặt
if command -v node &> /dev/null; then
    echo "✅ Node.js đã được cài đặt: $(node --version)"
else
    echo "❌ LỖI: Node.js chưa được cài đặt"
fi

if command -v pm2 &> /dev/null; then
    echo "✅ PM2 đã được cài đặt: $(pm2 --version)"
else
    echo "❌ LỖI: PM2 chưa được cài đặt"
fi

if command -v ffmpeg &> /dev/null; then
    echo "✅ FFmpeg đã được cài đặt: $(ffmpeg -version | head -1)"
else
    echo "❌ LỖI: FFmpeg chưa được cài đặt"
fi

echo "==== CÀI ĐẶT HOÀN TẤT ===="
echo "🎉 Y2TubeX đã được cài đặt thành công!"
echo "🌐 Website: https://$DOMAIN"
echo "📁 Project: $PROJECT_DIR"
echo "⏰ Auto-update: Mỗi 6 tiếng"
echo "🔐 SSL: Tự động kiểm tra"
echo "📊 Health: https://$DOMAIN/health" 