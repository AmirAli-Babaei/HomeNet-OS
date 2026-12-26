#!/bin/sh
# run.sh <k419|knew> <guest shell command>. /src is the read-only repository.
# Exits 0 only if the guest command did and no test failed. HN_TIMEOUT: seconds, default 1200.
set -eu
k=$1; shift
t=/tmp/payload/homenet-gateway; mkdir -p "$t"
cp /src/product/gateway/core/*.py /src/product/gateway/core/hn-preflight.sh "$t/"
cp -r /src/product/gateway/core/openwrt "$t/"
cp /src/lab/kernel419/*.py "$t/" 2>/dev/null || true
cp /src/lab/multipath/*.py /src/lab/gateway-qemu/bonding/*.py "$t/" 2>/dev/null || true
busybox unzip -q -o /src/lab/gateway-qemu/phase6b/Xray-linux-64.zip xray -d "$t"; chmod 755 "$t/xray"
printf '%s\n' "$*" > "$t/guest-command"
tar -cf /tmp/payload.tar -C /tmp/payload homenet-gateway
log=/tmp/console.log
{ code=0; timeout --foreground -k 10 "${HN_TIMEOUT:-1200}" qemu-system-x86_64 -machine pc -accel tcg,thread=multi -cpu max -smp 2 -m 640 -nic none -nographic -no-reboot \
  -kernel "/vm/$k/vmlinuz" -initrd "/vm/$k/initrd.gz" -append 'console=ttyS0 quiet panic=1 net.ifnames=0' \
  -drive "file=/vm/$k/root.ext4,format=raw,if=virtio,snapshot=on" -drive file=/tmp/payload.tar,format=raw,if=virtio,readonly=on || code=$?
  echo "$code" > /tmp/code; } 2>&1 | tee "$log"
code=$(cat /tmp/code)
[ "$code" = 0 ] || { echo "HN_VM_FAILED $code (124: timeout)"; exit "$code"; }
tr -d '\r' < "$log" > /tmp/lines
grep -q 'HN_EXIT 0$' /tmp/lines || exit 1
if grep 'HN_RESULT ' /tmp/lines | grep -Evq '"passed": [1-9][0-9]*, "failed": \[\]'; then exit 1; fi
