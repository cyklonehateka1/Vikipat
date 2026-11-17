#!/usr/bin/env bash
# Run once, as root, on a fresh Contabo VPS (Ubuntu 22.04/24.04):
#   ssh root@<VPS_IP> 'bash -s' < deploy/01-provision-vps.sh
#
# Hardens the box and installs Docker. Does NOT touch the app or DNS —
# that's deploy/02-setup-app.sh, run afterwards as the deploy user.
set -Eeuo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run this as root." >&2
  exit 1
fi

DEPLOY_USER=${DEPLOY_USER:-deploy}
APP_DIR=${APP_DIR:-/opt/vikipat}
BACKUP_DIR=${BACKUP_DIR:-/opt/vikipat-backups}
TIMEZONE=${TIMEZONE:-UTC}
SWAP_FILE=/swapfile
SWAP_SIZE_MB=${SWAP_SIZE_MB:-2048}

# The contabo_vps key pair's public half — this is the only key that will
# be able to log in once this script disables password authentication.
SSH_PUBLIC_KEY=${SSH_PUBLIC_KEY:-"ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGOjJo0XMAtr6amRJRf+i0FaQdRC1reLdE+PLTRe0qwf emmanuelhateka@Emmanuels-MacBook-Pro.local"}

echo "== Base packages =="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg ufw fail2ban unattended-upgrades \
  rsync openssl git htop ncdu logrotate dnsutils

echo "== Timezone =="
timedatectl set-timezone "$TIMEZONE"

echo "== Swap =="
if ! swapon --show | grep -q .; then
  fallocate -l "${SWAP_SIZE_MB}M" "$SWAP_FILE"
  chmod 600 "$SWAP_FILE"
  mkswap "$SWAP_FILE"
  swapon "$SWAP_FILE"
  grep -q "$SWAP_FILE" /etc/fstab || echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
  echo "vm.swappiness=10" > /etc/sysctl.d/98-swap.conf
else
  echo "Swap already configured, skipping."
fi

echo "== Kernel hardening =="
cat > /etc/sysctl.d/99-hardening.conf <<'EOF'
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.secure_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.tcp_syncookies = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
kernel.dmesg_restrict = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
EOF
sysctl --system >/dev/null

echo "== Automatic security updates =="
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
sed -i 's#//Unattended-Upgrade::Automatic-Reboot "false";#Unattended-Upgrade::Automatic-Reboot "false";#' \
  /etc/apt/apt.conf.d/50unattended-upgrades 2>/dev/null || true

echo "== Docker =="
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
ARCH=$(dpkg --print-architecture)
echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker fail2ban unattended-upgrades

echo "== fail2ban =="
cat > /etc/fail2ban/jail.local <<'EOF'
[sshd]
enabled = true
maxretry = 4
findtime = 10m
bantime = 1h
EOF
systemctl restart fail2ban

echo "== Deploy user =="
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi
usermod -aG sudo,docker "$DEPLOY_USER"

SUDO_PASSWORD=$(openssl rand -base64 18)
echo "${DEPLOY_USER}:${SUDO_PASSWORD}" | chpasswd

install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0700 "/home/${DEPLOY_USER}/.ssh"
printf '%s\n' "$SSH_PUBLIC_KEY" > "/home/${DEPLOY_USER}/.ssh/authorized_keys"
chown "$DEPLOY_USER:$DEPLOY_USER" "/home/${DEPLOY_USER}/.ssh/authorized_keys"
chmod 600 "/home/${DEPLOY_USER}/.ssh/authorized_keys"

if ! grep -q "ssh-ed25519\|ssh-rsa" "/home/${DEPLOY_USER}/.ssh/authorized_keys"; then
  echo "No valid key landed in authorized_keys — aborting before touching sshd." >&2
  exit 1
fi

install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0750 "$APP_DIR"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0750 "$BACKUP_DIR"

cat > /etc/cron.d/vikipat-backup <<EOF
17 2 * * * ${DEPLOY_USER} APP_DIR=${APP_DIR} BACKUP_DIR=${BACKUP_DIR} ${APP_DIR}/deploy/backup.sh >> ${BACKUP_DIR}/backup.log 2>&1
EOF
chmod 0644 /etc/cron.d/vikipat-backup

echo "== SSH hardening =="
cat > /etc/ssh/sshd_config.d/99-hardening.conf <<EOF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
X11Forwarding no
MaxAuthTries 4
ClientAliveInterval 300
ClientAliveCountMax 2
AllowUsers ${DEPLOY_USER}
EOF
sshd -t
systemctl reload ssh

echo "== Firewall =="
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

cat <<EOF

============================================================
VPS provisioned.

  Deploy user:        ${DEPLOY_USER}
  Local sudo password (NOT for SSH login, only for 'sudo' once
  you're in): ${SUDO_PASSWORD}

Password SSH login and root login are now DISABLED. The only way in
is the contabo_vps key:

  ssh -i ~/.ssh/contabo_vps ${DEPLOY_USER}@<this-server-ip>

VERIFY THAT WORKS IN A NEW TERMINAL BEFORE YOU CLOSE THIS SESSION.
If it fails, this session is still open — fix sshd_config before
disconnecting. If you do get locked out, Contabo's web console
(VNC/rescue mode in their customer panel) can still get you in.

Next: run deploy/02-setup-app.sh as ${DEPLOY_USER}.
============================================================
EOF
