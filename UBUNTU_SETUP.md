# Hướng dẫn cài đặt YouTube Downloader trên Ubuntu

## 📋 Yêu cầu hệ thống

- Ubuntu 18.04 LTS trở lên
- Node.js 18.x trở lên
- FFmpeg
- Ít nhất 2GB RAM
- 10GB dung lượng ổ cứng trống

## 🚀 Cài đặt nhanh (Tự động)

### Bước 1: Clone repository
```bash
git clone <repository-url>
cd youtube-downloader
```

### Bước 2: Chạy script cài đặt tự động
```bash
chmod +x install-ubuntu.sh
sudo ./install-ubuntu.sh
```

### Bước 3: Khởi động service
```bash
sudo systemctl start y2tubex
sudo systemctl status y2tubex
```

## 🔧 Cài đặt thủ công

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

### Bước 4: Cài đặt dependencies khác
```bash
sudo apt install -y curl wget unzip build-essential python3
```

### Bước 5: Clone và cài đặt ứng dụng
```bash
git clone <repository-url>
cd youtube-downloader
npm install
```

### Bước 6: Tạo thư mục cần thiết
```bash
mkdir -p downloads subtitles temp logs bin
chmod 755 downloads subtitles temp logs bin
```

### Bước 7: Chạy setup script
```bash
node setup.js
```

### Bước 8: Khởi động ứng dụng
```bash
npm start
```

## 🔍 Kiểm tra cài đặt

### Kiểm tra Node.js
```bash
node --version  # Phải >= 18.0.0
npm --version
```

### Kiểm tra FFmpeg
```bash
ffmpeg -version
ffmpeg -codecs | grep mp3
```

### Kiểm tra ứng dụng
```bash
curl http://localhost:3000
```

## 🛠️ Xử lý lỗi thường gặp

### Lỗi 1: Permission denied
```bash
sudo chown -R $USER:$USER .
chmod +x install-ubuntu.sh
```

### Lỗi 2: FFmpeg not found
```bash
sudo apt install -y ffmpeg
# Hoặc cài đặt từ source
wget https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz
tar -xJf ffmpeg-release-amd64-static.tar.xz
sudo cp ffmpeg-*/ffmpeg /usr/local/bin/
```

### Lỗi 3: Port 3000 đã được sử dụng
```bash
sudo lsof -i :3000
sudo kill -9 <PID>
# Hoặc thay đổi port trong .env
```

### Lỗi 4: Memory limit
```bash
# Tăng memory limit cho Node.js
export NODE_OPTIONS="--max-old-space-size=4096"
```

### Lỗi 5: User www-data không tồn tại
```bash
sudo useradd -r -s /bin/false www-data
sudo usermod -aG www-data $USER
```

## 🔒 Bảo mật

### Tạo user riêng cho ứng dụng
```bash
sudo useradd -m -s /bin/bash y2tubex
sudo usermod -aG sudo y2tubex
```

### Cấu hình firewall
```bash
sudo ufw enable
sudo ufw allow 3000/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

### Cấu hình nginx (tùy chọn)
```bash
sudo apt install -y nginx
sudo cp nginx-config /etc/nginx/sites-available/y2tubex
sudo ln -s /etc/nginx/sites-available/y2tubex /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

## 📊 Monitoring

### Xem logs
```bash
# Systemd logs
sudo journalctl -u y2tubex -f

# Application logs
tail -f logs/combined.log
tail -f logs/error.log
```

### Kiểm tra status
```bash
sudo systemctl status y2tubex
ps aux | grep node
```

### Kiểm tra disk usage
```bash
du -sh downloads/
du -sh subtitles/
```

## 🔄 Cập nhật

### Cập nhật code
```bash
git pull origin main
npm install
sudo systemctl restart y2tubex
```

### Cập nhật dependencies
```bash
npm update
sudo systemctl restart y2tubex
```

## 🗑️ Gỡ cài đặt

### Gỡ bỏ service
```bash
sudo systemctl stop y2tubex
sudo systemctl disable y2tubex
sudo rm /etc/systemd/system/y2tubex.service
sudo systemctl daemon-reload
```

### Xóa files
```bash
sudo rm -rf /opt/y2tubex
sudo userdel y2tubex
```

## 📞 Hỗ trợ

Nếu gặp lỗi, vui lòng:
1. Kiểm tra logs: `sudo journalctl -u y2tubex -f`
2. Kiểm tra status: `sudo systemctl status y2tubex`
3. Tạo issue trên GitHub với thông tin lỗi chi tiết 