#!/bin/sh
# Read-only check of an OpenWrt-based modem before any HomeNet work. It writes nothing,
# loads nothing and prints no serial, IMEI, MAC, address or password.
# Running it on any device needs the owner's approval and a change to AGENTS.md first.
row() { printf '%-28s %s\n' "$1" "$2"; }
row kernel "$(uname -r) $(uname -m)"
row board "$(cat /tmp/sysinfo/board_name 2>/dev/null || echo unknown)"
row compatible "$(tr '\0' ' ' < /proc/device-tree/compatible 2>/dev/null || echo unknown)"
row memory_kb "$(awk '/^MemTotal/{t=$2}/^MemAvailable/{a=$2}END{print "total=" t " available=" a}' /proc/meminfo)"
row overlay_free_kb "$(df -k /overlay 2>/dev/null | awk 'NR==2{print $4}')"
row mtd_partitions "$(grep -c '^mtd' /proc/mtd 2>/dev/null)"
echo '--- flash map (name size)'
awk '/^mtd/{gsub(/"/,"",$4); print $4, $2}' /proc/mtd 2>/dev/null
echo '--- kernel options'
config=$(zcat /proc/config.gz 2>/dev/null)
for o in NF_TABLES NF_TABLES_INET NFT_TPROXY NFT_QUOTA NAMESPACES NET_NS IP_MULTIPLE_TABLES IPV6_MULTIPLE_TABLES NF_CONNTRACK NF_CONNTRACK_MARK \
  IP_NF_FILTER IP_NF_NAT IP6_NF_FILTER IP_NF_TARGET_MASQUERADE NETFILTER_XT_TARGET_REDIRECT NET_CLS_FLOWER NET_SCH_CAKE MPTCP INET_DIAG \
  IP_NF_MANGLE IP6_NF_MANGLE IP6_NF_NAT NETFILTER_XT_CONNMARK NETFILTER_XT_SET NETFILTER_XT_MATCH_STATISTIC \
  NETFILTER_XT_MATCH_ADDRTYPE NETFILTER_XT_TARGET_TCPMSS IP_SET_LIST_SET IP_SET_BITMAP_PORT IFB NET_CLS_U32 NET_CLS_MATCHALL NET_ACT_MIRRED \
  NET_SCH_INGRESS NET_SCH_HTB NET_SCH_FQ_CODEL TUN WIREGUARD NETFILTER_XT_TARGET_TPROXY; do
  v=$(printf '%s\n' "$config" | sed -n "s/^CONFIG_$o=//p")
  [ -n "$config" ] || v=unknown
  row "$o" "${v:-off}"
done
echo '--- extra modules'
for m in xt_TPROXY wireguard sch_cake hw_nat mtk_warp mt_wifi; do row "$m" "$(grep -q "^$m " /proc/modules && echo loaded || echo not_loaded)"; done
row note 'not_loaded does not prove that hw_nat is off: it may be built into the kernel'
echo '--- programs'
# busybox has a smaller "ip" without the rules that keep the router's own traffic on its link.
row ip_uidrange "$(ip rule help 2>&1 | grep -q uidrange && echo yes || echo no)"
offload=unknown
command -v uci >/dev/null && offload=off
for o in flow_offloading flow_offloading_hw; do [ "$(uci -q get "firewall.@defaults[0].$o" 2>/dev/null)" != 1 ] || offload=on; done
row flow_offloading "$offload"
for p in nft ss iptables-legacy iptables ip6tables ipset tc ip conntrack wg xray dnsmasq python3 setpriv ubus swconfig; do row "$p" "$(command -v "$p" >/dev/null && echo yes || echo no)"; done
