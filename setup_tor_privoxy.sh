#!/bin/bash

# ===== SETUP TOR & PRIVOXY FOR Y2TUBEX =====
# Script cài đặt và cấu hình Tor + Privoxy tự động
# Sử dụng: bash setup_tor_privoxy.sh

set -e  # Dừng nếu có lỗi

# Màu sắc cho output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Hàm log với màu
log() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

step() {
    echo -e "${BLUE}[STEP]${NC} $1"
}

# Kiểm tra quyền sudo
check_sudo() {
    if [ "$EUID" -ne 0 ]; then
        error "Script này cần quyền sudo để cài đặt Tor và Privoxy"
        error "Sử dụng: sudo bash setup_tor_privoxy.sh"
        exit 1
    fi
}

# Cài đặt Tor và Privoxy
install_tor_privoxy() {
    step "Cài đặt Tor và Privoxy..."
    
    # Cập nhật package list
    log "Cập nhật package list..."
    apt-get update
    
    # Cài đặt Tor và Privoxy
    log "Cài đặt Tor và Privoxy..."
    apt-get install -y tor privoxy
    
    log "✅ Cài đặt hoàn tất"
}

# Cấu hình Tor
configure_tor() {
    step "Cấu hình Tor..."
    
    # Backup file cấu hình gốc
    if [ -f /etc/tor/torrc ]; then
        cp /etc/tor/torrc /etc/tor/torrc.backup
        log "Đã backup file cấu hình Tor gốc"
    fi
    
    # Tạo cấu hình Tor mới
    cat > /etc/tor/torrc << 'EOF'
# Cấu hình Tor cho Y2TubeX
SocksPort 9050
DataDirectory /var/lib/tor
PidFile /var/run/tor/tor.pid

# Cho phép kết nối từ Privoxy
SocksListenAddress 127.0.0.1

# Cấu hình thay đổi IP tự động
MaxCircuitDirtiness 600
NewCircuitPeriod 600

# Cấu hình exit node (tùy chọn)
# ExitNodes {us},{ca},{gb}
# StrictNodes 1

# Log để debug
Log notice file /var/log/tor/notices.log
EOF

    log "✅ Cấu hình Tor hoàn tất"
}

# Cấu hình Privoxy
configure_privoxy() {
    step "Cấu hình Privoxy..."
    
    # Backup file cấu hình gốc
    if [ -f /etc/privoxy/config ]; then
        cp /etc/privoxy/config /etc/privoxy/config.backup
        log "Đã backup file cấu hình Privoxy gốc"
    fi
    
    # Tạo cấu hình Privoxy mới
    cat > /etc/privoxy/config << 'EOF'
# Privoxy configuration cho Y2TubeX
confdir /etc/privoxy
logdir /var/log/privoxy

# Kết nối với Tor SOCKS proxy
forward-socks5 / 127.0.0.1:9050 .

# Cấu hình port HTTP proxy
listen-address 127.0.0.1:8118

# Log để debug
logfile logfile
debug 1

# Tắt quảng cáo và tracking
filterfile default.filter
actionsfile match-all.action
actionsfile default.action

# Cấu hình bảo mật
toggle 1
enable-remote-toggle 0
enable-edit-actions 0
enforce-blocks 0
buffer-limit 4096
EOF

    log "✅ Cấu hình Privoxy hoàn tất"
}

# Tạo thư mục logs
create_log_dirs() {
    step "Tạo thư mục logs..."
    
    mkdir -p /var/log/tor
    mkdir -p /var/log/privoxy
    
    # Cấp quyền
    chown -R debian-tor:debian-tor /var/log/tor
    chown -R privoxy:privoxy /var/log/privoxy
    
    log "✅ Thư mục logs đã tạo"
}

# Khởi động dịch vụ
start_services() {
    step "Khởi động dịch vụ..."
    
    # Khởi động Tor
    log "Khởi động Tor..."
    systemctl start tor
    systemctl enable tor
    
    # Khởi động Privoxy
    log "Khởi động Privoxy..."
    systemctl start privoxy
    systemctl enable privoxy
    
    # Đợi dịch vụ khởi động
    sleep 5
    
    log "✅ Dịch vụ đã khởi động"
}

# Kiểm tra dịch vụ
check_services() {
    step "Kiểm tra dịch vụ..."
    
    # Kiểm tra Tor
    if systemctl is-active --quiet tor; then
        log "✅ Tor đang chạy"
    else
        error "❌ Tor không chạy"
        return 1
    fi
    
    # Kiểm tra Privoxy
    if systemctl is-active --quiet privoxy; then
        log "✅ Privoxy đang chạy"
    else
        error "❌ Privoxy không chạy"
        return 1
    fi
    
    return 0
}

# Test kết nối
test_connection() {
    step "Test kết nối..."
    
    # Test Tor SOCKS
    log "Test Tor SOCKS..."
    if curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s https://check.torproject.org/ | grep -q "Congratulations"; then
        log "✅ Tor SOCKS hoạt động"
    else
        warn "⚠️ Tor SOCKS không hoạt động"
    fi
    
    # Test Privoxy HTTP
    log "Test Privoxy HTTP..."
    if curl -x 127.0.0.1:8118 -s https://check.torproject.org/ | grep -q "Congratulations"; then
        log "✅ Privoxy HTTP hoạt động"
    else
        warn "⚠️ Privoxy HTTP không hoạt động"
    fi
    
    # Test IP
    log "Test IP hiện tại..."
    IP=$(curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s https://ipinfo.io/ip 2>/dev/null || echo "Không thể lấy IP")
    log "IP hiện tại: $IP"
}

# Tạo script tiện ích
create_utility_scripts() {
    step "Tạo script tiện ích..."
    
    # Script đổi IP
    cat > /usr/local/bin/tor-new-ip << 'EOF'
#!/bin/bash
echo "🔄 Đang đổi IP Tor..."
sudo systemctl reload tor
sleep 5
echo "📍 IP mới:"
curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s https://ipinfo.io/ip
echo ""
EOF

    chmod +x /usr/local/bin/tor-new-ip
    
    # Script kiểm tra trạng thái
    cat > /usr/local/bin/tor-status << 'EOF'
#!/bin/bash
echo "🔍 Trạng thái Tor và Privoxy:"
echo "Tor: $(systemctl is-active tor)"
echo "Privoxy: $(systemctl is-active privoxy)"
echo "IP hiện tại: $(curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s https://ipinfo.io/ip 2>/dev/null || echo 'Không thể lấy IP')"
EOF

    chmod +x /usr/local/bin/tor-status
    
    log "✅ Script tiện ích đã tạo"
    log "Sử dụng: tor-new-ip (đổi IP), tor-status (kiểm tra trạng thái)"
}

# Hiển thị thông tin
show_info() {
    echo ""
    echo "🎉 CÀI ĐẶT HOÀN TẤT!"
    echo "=================="
    echo "📋 Thông tin cấu hình:"
    echo "   - Tor SOCKS: 127.0.0.1:9050"
    echo "   - Privoxy HTTP: 127.0.0.1:8118"
    echo ""
    echo "🔧 Lệnh tiện ích:"
    echo "   - tor-new-ip: Đổi IP Tor"
    echo "   - tor-status: Kiểm tra trạng thái"
    echo ""
    echo "📝 Để test với yt-dlp:"
    echo "   yt-dlp --proxy http://127.0.0.1:8118 --get-title 'https://youtu.be/Yz1kAomhtJ8'"
    echo ""
    echo "⚠️ Lưu ý: Đảm bảo Tor và Privoxy đang chạy trước khi sử dụng"
    echo ""
}

# Hàm chính
main() {
    echo "🚀 Bắt đầu cài đặt Tor và Privoxy cho Y2TubeX..."
    echo "================================================"
    
    # Kiểm tra quyền
    check_sudo
    
    # Cài đặt
    install_tor_privoxy
    
    # Cấu hình
    configure_tor
    configure_privoxy
    
    # Tạo thư mục
    create_log_dirs
    
    # Khởi động dịch vụ
    start_services
    
    # Kiểm tra
    if check_services; then
        # Test kết nối
        test_connection
        
        # Tạo script tiện ích
        create_utility_scripts
        
        # Hiển thị thông tin
        show_info
    else
        error "❌ Cài đặt thất bại. Vui lòng kiểm tra logs:"
        error "   - Tor: journalctl -u tor -f"
        error "   - Privoxy: journalctl -u privoxy -f"
        exit 1
    fi
}

# Chạy hàm chính
main "$@"