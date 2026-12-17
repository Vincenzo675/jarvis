#!/usr/bin/env bash
set -e

echo "Updating apt and installing system dependencies..."
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y git ffmpeg curl build-essential python3

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  echo "Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "Node: $(node -v) | npm: $(npm -v)"

echo "Installing npm dependencies..."
npm install

if ! command -v pm2 >/dev/null 2>&1; then
  echo "Installing pm2 globally..."
  sudo npm install -g pm2
fi

if [ ! -f config.env ]; then
  cat << 'EOF' > config.env
SESSION_ID=Jarvis;your_session_id_here
SUDO=91xxxxxxxxxx
WORK_TYPE=private
HANDLERS=^[.,!]
VPS=true
AUTO_UPDATE=false
EOF
  echo "Created config.env — edit it with your SESSION_ID and SUDO before starting."
fi

echo "Setup complete! Run 'npm run dev' to test or 'npm start' to run with pm2."
