#!/bin/sh
# Guest-only, remove lab names after the dedicated offline guest guard.
set -eu
test -f /etc/homenet-gateway-lab
test "$(id -u)" = 0
test "$(ls /sys/class/net | tr '\n' ' ')" = 'lo '
test -z "$(ip -4 route show default)"
test -z "$(ip -6 route show default)"
test -f /run/homenet-gateway-owned
for n in hn_lan_client hn_wan_dsl hn_wan_fiber hn_wan_d5h hn_gateway; do
  if ip netns list | awk '{print $1}' | grep -Fxq "$n"; then
    grep -Fxq "$n" /run/homenet-gateway-owned
    # Refuse to remove a live namespace with running processes.
    test -z "$(ip netns pids "$n")"
    ip netns del "$n"
  fi
done
test -z "$(ip netns list)"
rm -f /run/homenet-gateway-owned
