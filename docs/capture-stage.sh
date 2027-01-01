#!/usr/bin/env bash
# Stages a desktop for the pictures in docs/img. Runs INSIDE a throwaway
# `nixarchy-desktop` sandbox VM, never on a real desktop: it replaces the
# plugin, adds a user and starts an ssh server. AGENTS.md, "Retaking the
# captures", has the steps around it.
#
#   bash /mnt/host/capture-stage.sh
#
# The sandbox's shared folder (/mnt/host) must hold:
#   plugin/   this repository's build, copied with `cp -rL`
#   db.dump   optional: store records of the demo VMs, so they start without
#             downloading what the host's store already has
#
# Afterwards: demo-shell runs and demo-python is stopped here; on `workshop`, an
# invented second host (another user behind a second ssh server), demo-build
# runs and demo-web is stopped.
set -euo pipefail

# Before anything changes: a VM, nixarchy-vm's own share, its user, and no SSH
# files yet. A real desktop, or a sandbox already staged, fails this.
if ! systemd-detect-virt -q --vm ||
  [ "$(findmnt -n -o SOURCE,FSTYPE /mnt/host | tr -s ' ')" != "hostdir 9p" ] ||
  [ "$(id -un)" != dev ] || [ ! -d /mnt/host/plugin ] || [ -e ~/.ssh ]; then
  echo "refusing: this is not a fresh nixarchy-desktop sandbox" >&2
  exit 1
fi

bin=/run/current-system/sw/bin
ws=/var/lib/workshop
XDG_RUNTIME_DIR=/run/user/$(id -u)
# The console answers before the desktop is up.
for _ in $(seq 60); do
  omarchy-shell shell ping 2>/dev/null | grep -q ok && break
  sleep 1
done
HYPRLAND_INSTANCE_SIGNATURE=$(find "$XDG_RUNTIME_DIR/hypr" -mindepth 1 -maxdepth 1 -printf '%f\n' | head -n 1)
export XDG_RUNTIME_DIR HYPRLAND_INSTANCE_SIGNATURE

# shellcheck disable=SC2024  # the share is readable without sudo
if [ -f /mnt/host/db.dump ]; then sudo nix-store --load-db </mnt/host/db.dump; fi

# The plugin, swapped while the shell is stopped.
while quickshell kill -p "$OMARCHY_PATH/shell" --any-display >/dev/null 2>&1; do :; done
plugin=$HOME/.config/omarchy/plugins/nixarchy.microvm
rm -rf "$plugin"
cp -rL /mnt/host/plugin "$plugin"
chmod -R u+w "$plugin"
setsid -f omarchy-restart-shell >/dev/null 2>&1

# The second host. Its keys are not kept under /tmp: sshd refuses those.
sudo groupadd -r sshd
sudo useradd -r -g sshd -d /var/empty -s "$bin/nologin" sshd
sudo useradd -M -d /home/ws -s "$bin/bash" -G kvm -p '*' ws
sudo mkdir -p "$ws" /home/ws /var/empty
sudo loginctl enable-linger ws
# The ssh server starts from this session, so a login there is asked about `dev`.
sudo loginctl enable-linger dev
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -q -t ed25519 -N '' -C demo -f ~/.ssh/id_ed25519
sudo ssh-keygen -q -t ed25519 -N '' -f "$ws/hk"
sudo install -m 644 ~/.ssh/id_ed25519.pub "$ws/ak"
run=/run/user/$(id -u ws)
sudo tee "$ws/conf" >/dev/null <<CONF
Port 2201
ListenAddress 127.0.0.1
HostKey $ws/hk
AuthorizedKeysFile $ws/ak
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
SetEnv XDG_RUNTIME_DIR=$run DBUS_SESSION_BUS_ADDRESS=unix:path=$run/bus PATH=/run/wrappers/bin:$bin
PidFile $ws/pid
CONF
sudo "$(readlink -f "$bin/sshd")" -E "$ws/log" -f "$ws/conf"
printf 'Host workshop\n  HostName 127.0.0.1\n  Port 2201\n  User ws\nHost attic\n  HostName 192.0.2.7\n' >~/.ssh/config
echo "[127.0.0.1]:2201 $(cut -d' ' -f1,2 "$ws/hk.pub")" >~/.ssh/known_hosts

start() { nixarchy-vm run --detach --no-ssh-agent --no-gpg-agent "$1"; }
nixarchy-vm create demo-shell --template shell
nixarchy-vm create demo-python --template python
start demo-shell
# What that build downloaded serves the second host too.
sudo cp -rT ~/.cache /home/ws/.cache
sudo chown -R ws /home/ws
ssh -o BatchMode=yes workshop "set -e; $(declare -f start)
  nixarchy-vm create demo-build --template shell
  nixarchy-vm create demo-web --template node
  start demo-build"
echo staged
