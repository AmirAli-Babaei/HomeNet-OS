set -eu
export LC_ALL=C
owned=0
trap 'if [ "$owned" = 1 ]; then nft delete table inet hn_policy; fi; poweroff' EXIT
n=0; until command -v nft >/dev/null && ubus list system | grep -qx system; do n=$((n+1)); [ $n -lt 25 ]; sleep 1; done
r4="$(ip -4 route show default)"
r6="$(ip -6 route show default)"
[ -z "$r4" ] && [ -z "$r6" ] || exit 1
devices="$(ls /sys/class/net)"
echo "$devices" | grep -qx lo
if printf '%s\n' "$devices" | grep -qvE '^(lo|br-lan)$'; then exit 1; fi
printf '%s\n' HN_d5ce89fe60d32706_SAFE
ubus call system board | jsonfilter -e '@.release.version'
nft create table inet hn_policy
owned=1
nft 'add chain inet hn_policy hn_output { type filter hook output priority -50; policy accept; }'
apply_one() {
case "$2" in
4) match='ip daddr 127.0.0.1 icmp type echo-request'; target=127.0.0.1; ping=ping ;;
6) match='ip6 daddr ::1 icmpv6 type echo-request'; target=::1; ping=ping6 ;;
*) return 1 ;;
esac
case "$3" in accept|drop) ;; *) return 1 ;; esac
echo "$1"
printf '%s\n' 'flush chain inet hn_policy hn_output' >/tmp/hn-apply.nft
printf 'add rule inet hn_policy hn_output oifname "lo" %s counter %s\n' "$match" "$3" >>/tmp/hn-apply.nft
nft -c -f /tmp/hn-apply.nft
nft -f /tmp/hn-apply.nft
rc=0; "$ping" -c 1 -W 1 "$target" || rc=$?
echo HN_PING_RC=$rc
nft list chain inet hn_policy hn_output
}
apply_one HN_d5ce89fe60d32706_strict_healthy_4 4 accept
apply_one HN_d5ce89fe60d32706_strict_healthy_6 6 accept
apply_one HN_d5ce89fe60d32706_strict_outage_4 4 drop
apply_one HN_d5ce89fe60d32706_strict_outage_6 6 drop
apply_one HN_d5ce89fe60d32706_strict_recovery_4 4 accept
apply_one HN_d5ce89fe60d32706_strict_recovery_6 6 accept
apply_one HN_d5ce89fe60d32706_preferred_healthy_4 4 accept
apply_one HN_d5ce89fe60d32706_preferred_healthy_6 6 accept
apply_one HN_d5ce89fe60d32706_preferred_outage_4 4 accept
apply_one HN_d5ce89fe60d32706_preferred_outage_6 6 accept
apply_one HN_d5ce89fe60d32706_preferred_recovery_4 4 accept
apply_one HN_d5ce89fe60d32706_preferred_recovery_6 6 accept
nft delete table inet hn_policy
owned=0
tables="$(nft list tables)"
if printf "%s\n" "$tables" | grep -qx "table inet hn_policy"; then exit 1; fi
printf "%s\n" HN_d5ce89fe60d32706_END
