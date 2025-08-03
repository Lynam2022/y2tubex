#!/bin/bash

# Ubuntu Setup Script for YouTube Subtitle Downloader
# This script installs all necessary dependencies for running the application on Ubuntu VPS

set -e  # Exit on any error

echo "🚀 Starting Ubuntu setup for YouTube Subtitle Downloader..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if running as root
if [[ $EUID -eq 0 ]]; then
   print_error "This script should not be run as root. Please run as a regular user with sudo privileges."
   exit 1
fi

# Update system packages
print_status "Updating system packages..."
sudo apt update && sudo apt upgrade -y
print_success "System packages updated"

# Install essential packages
print_status "Installing essential packages..."
sudo apt install -y curl wget git unzip software-properties-common apt-transport-https ca-certificates gnupg lsb-release
print_success "Essential packages installed"

# Install Node.js (LTS version)
print_status "Installing Node.js LTS..."
if ! command -v node &> /dev/null; then
    # Add NodeSource repository
    curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
    sudo apt install -y nodejs
    print_success "Node.js installed"
else
    print_warning "Node.js is already installed"
fi

# Install npm if not present
if ! command -v npm &> /dev/null; then
    print_status "Installing npm..."
    sudo apt install -y npm
    print_success "npm installed"
fi

# Install yt-dlp
print_status "Installing yt-dlp..."
if ! command -v yt-dlp &> /dev/null; then
    # Download and install yt-dlp
    sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
    sudo chmod a+rx /usr/local/bin/yt-dlp
    print_success "yt-dlp installed"
else
    print_warning "yt-dlp is already installed"
fi

# Install FFmpeg
print_status "Installing FFmpeg..."
if ! command -v ffmpeg &> /dev/null; then
    sudo apt install -y ffmpeg
    print_success "FFmpeg installed"
else
    print_warning "FFmpeg is already installed"
fi

# Install Python3 and pip (for some dependencies)
print_status "Installing Python3 and pip..."
sudo apt install -y python3 python3-pip
print_success "Python3 and pip installed"

# Install additional system dependencies
print_status "Installing additional system dependencies..."
sudo apt install -y build-essential python3-dev
print_success "Additional dependencies installed"

# Create application directory if it doesn't exist
APP_DIR="$HOME/y2tubex"
if [ ! -d "$APP_DIR" ]; then
    print_status "Creating application directory..."
    mkdir -p "$APP_DIR"
    print_success "Application directory created: $APP_DIR"
fi

# Navigate to application directory
cd "$APP_DIR"

# Install Node.js dependencies
print_status "Installing Node.js dependencies..."
if [ -f "package.json" ]; then
    npm install
    print_success "Node.js dependencies installed"
else
    print_warning "package.json not found. Please ensure you're in the correct directory."
fi

# Create necessary directories
print_status "Creating necessary directories..."
mkdir -p logs downloads subtitles temp thumbnails
print_success "Directories created"

# Set proper permissions
print_status "Setting proper permissions..."
chmod 755 logs downloads subtitles temp thumbnails
print_success "Permissions set"

# Create environment file if it doesn't exist
if [ ! -f ".env" ]; then
    print_status "Creating .env file..."
    cat > .env << EOF
# YouTube API Key (optional but recommended)
# YOUTUBE_API_KEY=your_youtube_api_key_here

# Server Configuration
PORT=3000
NODE_ENV=production

# Logging Configuration
LOG_LEVEL=info
LOG_MAX_SIZE=10m
LOG_MAX_FILES=14

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# File Storage
MAX_FILE_SIZE_MB=100
CLEANUP_INTERVAL_HOURS=24
EOF
    print_success ".env file created"
else
    print_warning ".env file already exists"
fi

# Create systemd service file for auto-start
print_status "Creating systemd service file..."
sudo tee /etc/systemd/system/y2tubex.service > /dev/null << EOF
[Unit]
Description=YouTube Subtitle Downloader
After=network.target

[Service]
Type=simple
User=$USER
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
EOF

# Reload systemd and enable service
sudo systemctl daemon-reload
sudo systemctl enable y2tubex.service
print_success "Systemd service created and enabled"

# Create firewall rules (if ufw is active)
if command -v ufw &> /dev/null && sudo ufw status | grep -q "Status: active"; then
    print_status "Configuring firewall..."
    sudo ufw allow 3000/tcp
    print_success "Firewall configured"
fi

# Create startup script
print_status "Creating startup script..."
cat > start.sh << 'EOF'
#!/bin/bash

# YouTube Subtitle Downloader Startup Script

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}🚀 Starting YouTube Subtitle Downloader...${NC}"

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed. Please run install-ubuntu.sh first.${NC}"
    exit 1
fi

# Check if yt-dlp is installed
if ! command -v yt-dlp &> /dev/null; then
    echo -e "${YELLOW}⚠️  yt-dlp is not installed. Some features may not work.${NC}"
fi

# Check if FFmpeg is installed
if ! command -v ffmpeg &> /dev/null; then
    echo -e "${YELLOW}⚠️  FFmpeg is not installed. Some features may not work.${NC}"
fi

# Create necessary directories
mkdir -p logs downloads subtitles temp thumbnails

# Start the application
echo -e "${GREEN}✅ Starting server on port 3000...${NC}"
node server.js
EOF

chmod +x start.sh
print_success "Startup script created"

# Create stop script
print_status "Creating stop script..."
cat > stop.sh << 'EOF'
#!/bin/bash

# YouTube Subtitle Downloader Stop Script

GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}🛑 Stopping YouTube Subtitle Downloader...${NC}"

# Stop the service
sudo systemctl stop y2tubex.service

# Kill any remaining Node.js processes
pkill -f "node server.js" || true

echo -e "${GREEN}✅ Service stopped${NC}"
EOF

chmod +x stop.sh
print_success "Stop script created"

# Create status script
print_status "Creating status script..."
cat > status.sh << 'EOF'
#!/bin/bash

# YouTube Subtitle Downloader Status Script

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}📊 YouTube Subtitle Downloader Status${NC}"
echo "=================================="

# Check service status
if sudo systemctl is-active --quiet y2tubex.service; then
    echo -e "${GREEN}✅ Service is running${NC}"
else
    echo -e "${RED}❌ Service is not running${NC}"
fi

# Check port
if netstat -tuln | grep -q ":3000 "; then
    echo -e "${GREEN}✅ Port 3000 is listening${NC}"
else
    echo -e "${YELLOW}⚠️  Port 3000 is not listening${NC}"
fi

# Check dependencies
echo ""
echo "Dependencies:"
if command -v node &> /dev/null; then
    echo -e "${GREEN}✅ Node.js: $(node --version)${NC}"
else
    echo -e "${RED}❌ Node.js: Not installed${NC}"
fi

if command -v yt-dlp &> /dev/null; then
    echo -e "${GREEN}✅ yt-dlp: $(yt-dlp --version)${NC}"
else
    echo -e "${RED}❌ yt-dlp: Not installed${NC}"
fi

if command -v ffmpeg &> /dev/null; then
    echo -e "${GREEN}✅ FFmpeg: $(ffmpeg -version | head -n1 | cut -d' ' -f3)${NC}"
else
    echo -e "${RED}❌ FFmpeg: Not installed${NC}"
fi

# Show logs
echo ""
echo "Recent logs:"
tail -n 5 logs/combined.log 2>/dev/null || echo "No logs found"
EOF

chmod +x status.sh
print_success "Status script created"

# Create log rotation configuration
print_status "Configuring log rotation..."
sudo tee /etc/logrotate.d/y2tubex > /dev/null << EOF
$APP_DIR/logs/*.log {
    daily
    missingok
    rotate 14
    compress
    delaycompress
    notifempty
    create 644 $USER $USER
    postrotate
        systemctl reload y2tubex.service > /dev/null 2>&1 || true
    endscript
}
EOF
print_success "Log rotation configured"

# Final setup instructions
echo ""
echo -e "${GREEN}🎉 Setup completed successfully!${NC}"
echo ""
echo -e "${BLUE}Next steps:${NC}"
echo "1. Edit .env file to configure your settings:"
echo "   nano .env"
echo ""
echo "2. Start the service:"
echo "   ./start.sh"
echo "   # or use systemd:"
echo "   sudo systemctl start y2tubex.service"
echo ""
echo "3. Check status:"
echo "   ./status.sh"
echo ""
echo "4. View logs:"
echo "   tail -f logs/combined.log"
echo ""
echo -e "${YELLOW}The application will be available at: http://your-server-ip:3000${NC}"
echo ""
echo -e "${GREEN}✅ Setup completed!${NC}" 