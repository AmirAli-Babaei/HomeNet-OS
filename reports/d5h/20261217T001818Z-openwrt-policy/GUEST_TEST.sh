set -eu
export LC_ALL=C
trap 'nft delete table inet hn_policy 2>/dev/null || true; poweroff' EXIT
n=0; until command -v nft >/dev/null && ubus list system | grep -qx system; do n=$((n+1)); [ $n -lt 25 ]; sleep 1; done
[ -z "$(ip -4 route show default)" ]
[ -z "$(ip -6 route show default)" ]
[ -z "$(ls /sys/class/net | grep -vE '^(lo|br-lan)$')" ]
printf '%s\n' HN_751c797cfc642239_SAFE
ubus call system board | jsonfilter -e '@.release.version'
nft add table inet hn_policy
nft 'add chain inet hn_policy hn_output { type filter hook output priority -50; policy accept; }'
printf '%s\n' HN_751c797cfc642239_healthy_4
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip daddr 127.0.0.1 icmp type echo-request counter accept
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping -c 1 -W 1 127.0.0.1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
printf '%s\n' HN_751c797cfc642239_healthy_6
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip6 daddr ::1 icmpv6 type echo-request counter accept
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping6 -c 1 -W 1 ::1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
printf '%s\n' HN_751c797cfc642239_outage_4
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip daddr 127.0.0.1 icmp type echo-request counter drop
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping -c 1 -W 1 127.0.0.1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
printf '%s\n' HN_751c797cfc642239_outage_6
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip6 daddr ::1 icmpv6 type echo-request counter drop
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping6 -c 1 -W 1 ::1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
printf '%s\n' HN_751c797cfc642239_recovery_4
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip daddr 127.0.0.1 icmp type echo-request counter accept
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping -c 1 -W 1 127.0.0.1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
printf '%s\n' HN_751c797cfc642239_recovery_6
cat >/tmp/hn-apply.nft <<'HN_RULE'
flush chain inet hn_policy hn_output
add rule inet hn_policy hn_output oifname "lo" ip6 daddr ::1 icmpv6 type echo-request counter accept
HN_RULE
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; ping6 -c 1 -W 1 ::1 || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
nft delete table inet hn_policy
tables="$(nft list tables)"
! printf "%s\n" "$tables" | grep -qx "table inet hn_policy"
printf "%s\n" HN_751c797cfc642239_END
