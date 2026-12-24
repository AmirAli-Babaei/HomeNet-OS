#!/bin/bash
# This file is the beginning of a guest-only, generated autorun.
set -Eeuo pipefail
[[ -e /sys/firmware/qemu_fw_cfg || -e /sys/class/dmi/id/product_name ]] || exit 33
grep -qw 'homenet4b=__NONCE__' /proc/cmdline || exit 34
[[ -c /dev/ttyS1 ]] || exit 35
stty -F /dev/ttyS1 115200 raw -echo
exec > /dev/ttyS1 2>&1
finish() {
  rc=$?
  trap - EXIT
  echo "HN __NONCE__ EXIT $rc"
  sleep 2
  systemctl --no-block poweroff || true
}
trap finish EXIT
trap 'echo "failed at line $LINENO"' ERR
echo 'HN __NONCE__ START'
export LC_ALL=C
uname -srmo
[[ $EUID -eq 0 ]]
for cmd in ip tc nft iperf3 python3 unshare bash base64; do command -v "$cmd"; done
ip -V
tc -V
nft --version
iperf3 --version
python3 -V
check_outer() {
  ip -brief link
  local net=(/sys/class/net/*)
  [[ ${#net[@]} == 1 && ${net[0]} == /sys/class/net/lo ]]
  local v4 v6
  v4=$(ip -4 route show table all)
  v6=$(ip -6 route show table all)
  printf 'IPv4 routes %s\nIPv6 routes %s\n' "$v4" "$v6"
  [[ "$v4$v6" != *default* ]]
  [[ $(cat /sys/block/vda/ro) == 1 && $(cat /sys/block/sr0/ro) == 1 ]]
  if grep -Eq ' - (9p|virtiofs|cifs|nfs4?|vboxsf|fuse.vmhgfs-fuse) ' /proc/self/mountinfo; then exit 36; fi
}
check_outer
echo 'HN __NONCE__ ISOLATION'
# All probes are in new Linux namespaces in a disposable guest. No packets generated.
unshare --mount --propagation private --net bash -euo pipefail <<'PROBE'
ip link add labA type veth peer name labB
ip addr add 192.0.2.1/30 dev labA
ip -6 addr add 2001:db8:4b::1/64 dev labA nodad
ip address show dev labA
tc qdisc add dev labA root handle 1: htb default 10
tc class add dev labA parent 1: classid 1:10 htb rate 20mbit ceil 20mbit
tc -s class show dev labA
nft add table inet hncheck
nft 'add chain inet hncheck fwd { type filter hook forward priority 0; policy drop; }'
nft add rule inet hncheck fwd iifname labA counter drop
nft list table inet hncheck
ip netns add hnprobe
trap 'ip netns del hnprobe' EXIT
ip link set labB netns hnprobe
ip -n hnprobe link show dev labB
PROBE
check_outer
echo 'HN __NONCE__ PROBE_OK'
