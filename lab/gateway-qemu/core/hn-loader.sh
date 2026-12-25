#!/bin/sh
# Copy code from the read-only payload disk into the marked lab guest at boot.
# Replaces the rescue-ISO deployment: no guest network and no offline mount.
set -eu
test -f /etc/homenet-gateway-lab
grep -q QEMU /sys/class/dmi/id/sys_vendor
dev=/dev/disk/by-id/virtio-hnpayload
i=0; while [ ! -e "$dev" ] && [ "$i" -lt 20 ]; do i=$((i+1)); sleep 0.25; done
[ -e "$dev" ] || { echo HN_PAYLOAD_ABSENT; exit 0; }
[ "$(cat "/sys/block/$(basename "$(readlink -f "$dev")")/ro")" = 1 ]
rm -rf /opt/homenet-gateway.new
mkdir -p /opt/homenet-gateway.new
tar -xf "$dev" -C /opt/homenet-gateway.new --no-same-owner
(cd /opt/homenet-gateway.new && sha256sum -c --quiet SHA256SUMS)
rm -rf /opt/homenet-gateway
mv /opt/homenet-gateway.new /opt/homenet-gateway
echo HN_PAYLOAD_LOADED
