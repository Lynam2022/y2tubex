# 🔄 Cập Nhật Code từ E:\y2tubex trên Ubuntu trong Cursor

## 📋 Các phương pháp cập nhật code

### **Phương pháp 1: Sử dụng WSL (Windows Subsystem for Linux)**

#### **Bước 1: Mở WSL trong Cursor**
```bash
# Mở Terminal trong Cursor (Ctrl + `)
# Chọn WSL Ubuntu từ dropdown terminal
```

#### **Bước 2: Mount thư mục Windows**
```bash
# Tạo mount point cho ổ E:
sudo mkdir -p /mnt/e

# Mount ổ E: (nếu chưa được mount tự động)
sudo mount -t drvfs E: /mnt/e

# Di chuyển đến thư mục dự án
cd /mnt/e/y2tubex
```

#### **Bước 3: Cập nhật code**
```bash
# Kiểm tra thư mục hiện tại
pwd
ls -la

# Cài đặt dependencies nếu cần
npm install

# Tạo thư mục cần thiết
mkdir -p downloads subtitles temp thumbnails logs
chmod 755 downloads subtitles temp thumbnails logs

# Cấp quyền cho scripts
chmod +x *.sh
```

#### **Bước 4: Chạy ứng dụng**
```bash
# Chạy script tự động
./update-and-run.sh

# Hoặc chạy thủ công
npm start
```

### **Phương pháp 2: Copy files sang WSL**

#### **Bước 1: Copy dự án sang WSL**
```bash
# Tạo thư mục trong WSL
mkdir -p ~/y2tubex

# Copy files từ Windows (từ PowerShell)
# Trong PowerShell:
cp -r E:\y2tubex\* \\wsl$\Ubuntu\home\$env:USERNAME\y2tubex\
```

#### **Bước 2: Chạy trong WSL**
```bash
# Di chuyển đến thư mục dự án
cd ~/y2tubex

# Cài đặt và chạy
npm install
npm start
```

### **Phương pháp 3: Sử dụng Git (Khuyến nghị)**

#### **Bước 1: Khởi tạo Git repository**
```bash
# Trong thư mục E:\y2tubex (Windows)
cd E:\y2tubex

# Khởi tạo Git
git init
git add .
git commit -m "Initial commit"

# Tạo repository trên GitHub/GitLab
# Sau đó push code
git remote add origin https://github.com/your-username/y2tubex.git
git push -u origin main
```

#### **Bước 2: Clone trên Ubuntu**
```bash
# Trong Ubuntu terminal
cd ~
git clone https://github.com/your-username/y2tubex.git
cd y2tubex

# Cài đặt và chạy
npm install
npm start
```

#### **Bước 3: Cập nhật code**
```bash
# Khi có thay đổi trên Windows
cd E:\y2tubex
git add .
git commit -m "Update code"
git push

# Trên Ubuntu
cd ~/y2tubex
git pull origin main
npm install  # nếu có dependencies mới
npm start
```

## 🛠️ Lệnh chi tiết cho Ubuntu

### **1. Cài đặt dependencies cơ bản**
```bash
# Cập nhật hệ thống
sudo apt update && sudo apt upgrade -y

# Cài đặt Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Cài đặt FFmpeg
sudo apt install -y ffmpeg

# Cài đặt yt-dlp
sudo apt install -y yt-dlp

# Cài đặt Git
sudo apt install -y git
```

### **2. Kiểm tra cài đặt**
```bash
# Kiểm tra phiên bản
node --version
npm --version
ffmpeg -version
yt-dlp --version
git --version
```

### **3. Cài đặt dự án**
```bash
# Di chuyển đến thư mục dự án
cd /mnt/e/y2tubex  # hoặc cd ~/y2tubex

# Cài đặt dependencies Node.js
npm install

# Tạo thư mục cần thiết
mkdir -p downloads subtitles temp thumbnails logs
chmod 755 downloads subtitles temp thumbnails logs
```

### **4. Tạo file cấu hình**
```bash
# Tạo file .env nếu chưa có
cat > .env << 'EOF'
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
```

### **5. Chạy ứng dụng**
```bash
# Phương pháp 1: Sử dụng script tự động
chmod +x update-and-run.sh
./update-and-run.sh

# Phương pháp 2: Chạy thủ công
npm start

# Phương pháp 3: Chạy với nodemon (development)
npm run dev
```

## 🔄 Script tự động cập nhật

### **Tạo script cập nhật tự động**
```bash
# Tạo file update-script.sh
cat > update-script.sh << 'EOF'
#!/bin/bash

echo "🔄 Cập nhật Y2TubeX từ E:\y2tubex"

# Di chuyển đến thư mục dự án
cd /mnt/e/y2tubex

# Kiểm tra xem có thay đổi không
if [ -d ".git" ]; then
    echo "📥 Pull code mới nhất từ Git..."
    git pull origin main
fi

# Cài đặt dependencies mới
echo "📦 Cài đặt dependencies..."
npm install

# Tạo thư mục cần thiết
echo "📁 Tạo thư mục cần thiết..."
mkdir -p downloads subtitles temp thumbnails logs
chmod 755 downloads subtitles temp thumbnails logs

# Cấp quyền cho scripts
chmod +x *.sh

echo "✅ Cập nhật hoàn tất!"
echo "🚀 Chạy: npm start"
EOF

# Cấp quyền thực thi
chmod +x update-script.sh
```

### **Sử dụng script cập nhật**
```bash
# Chạy script cập nhật
./update-script.sh

# Sau đó chạy ứng dụng
npm start
```

## 🔧 Xử lý lỗi thường gặp

### **Lỗi Permission denied**
```bash
# Sửa quyền truy cập
sudo chown -R $USER:$USER /mnt/e/y2tubex
chmod +x *.sh
```

### **Lỗi Mount ổ E:**
```bash
# Kiểm tra mount
df -h

# Mount thủ công nếu cần
sudo mount -t drvfs E: /mnt/e
```

### **Lỗi Git**
```bash
# Cấu hình Git
git config --global user.name "Your Name"
git config --global user.email "your.email@example.com"

# Tạo SSH key nếu cần
ssh-keygen -t rsa -b 4096 -C "your.email@example.com"
```

### **Lỗi Node.js version**
```bash
# Cài đặt Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

## 📊 Monitoring và Debug

### **Kiểm tra logs**
```bash
# Xem log real-time
tail -f logs/combined.log

# Xem log lỗi
tail -f logs/error.log
```

### **Kiểm tra process**
```bash
# Xem process đang chạy
ps aux | grep node

# Kiểm tra port
netstat -tulpn | grep :3000
```

### **Restart ứng dụng**
```bash
# Dừng server (Ctrl+C)
# Sau đó chạy lại
npm start
```

## 🌐 Truy cập ứng dụng

### **Từ localhost**
```
http://localhost:3000
```

### **Từ Windows (WSL)**
```bash
# Tìm IP của WSL
ip addr show eth0

# Truy cập từ Windows
http://<WSL_IP>:3000
```

## 🚀 Lệnh nhanh (One-liners)

### **Cập nhật và chạy nhanh**
```bash
cd /mnt/e/y2tubex && npm install && npm start
```

### **Cập nhật Git và chạy**
```bash
cd /mnt/e/y2tubex && git pull origin main && npm install && npm start
```

### **Restart nhanh**
```bash
pkill -f "node server.js" && cd /mnt/e/y2tubex && npm start
```

## 📝 Workflow hàng ngày

### **Khi có thay đổi code trên Windows:**
```bash
# 1. Lưu file trên Windows
# 2. Trên Ubuntu terminal:
cd /mnt/e/y2tubex
npm install  # nếu có dependencies mới
npm start
```

### **Khi sử dụng Git:**
```bash
# 1. Commit và push trên Windows
# 2. Trên Ubuntu:
cd /mnt/e/y2tubex
git pull origin main
npm install
npm start
```

## 🆘 Hỗ trợ

Nếu gặp lỗi, hãy:

1. Kiểm tra logs: `tail -f logs/combined.log`
2. Kiểm tra phiên bản: `node --version`, `ffmpeg -version`
3. Kiểm tra port: `sudo lsof -i :3000`
4. Restart ứng dụng: `npm start`
5. Kiểm tra quyền: `ls -la`
6. Kiểm tra mount: `df -h` 