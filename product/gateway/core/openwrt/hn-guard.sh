#!/bin/sh
# hn-guard.sh on|off|clean. Fail-closed hold of LAN traffic, and removal of the core's rules.
#   on     drop everything forwarded and all DNS to the router; SSH, panel and DHCP stay open
#   off    lift that hold
#   clean  delete every chain, hook, ipset, queue and routing rule of the core; other programs' stay
# The hold is in mangle, which netfilter visits before filter: rule order there cannot bypass it.
s=; command -v iptables-legacy >/dev/null && s=-legacy
bad=0

on() {
  for t in iptables ip6tables; do
    "$t$s-restore" -w 5 --noflush <<R || bad=1
*mangle
:HOMENET_HOLD - [0:0]
:HOMENET_HOLD_DNS - [0:0]
-A HOMENET_HOLD -j DROP
-A HOMENET_HOLD_DNS ! -i lo -p udp --dport 53 -j DROP
-A HOMENET_HOLD_DNS ! -i lo -p tcp --dport 53 -j DROP
COMMIT
R
    for h in 'FORWARD HOMENET_HOLD' 'INPUT HOMENET_HOLD_DNS'; do
      "$t$s" -w 5 -t mangle -C "${h% *}" -j "${h#* }" 2>/dev/null || "$t$s" -w 5 -t mangle -I "${h% *}" 1 -j "${h#* }" || bad=1
    done
  done
  [ $bad = 0 ] && return
  # Without the rules, do not route at all. The core turns routing on again when it is ready.
  echo 0 > /proc/sys/net/ipv4/ip_forward
  echo 0 > /proc/sys/net/ipv6/conf/all/forwarding
}

off() {
  for t in iptables ip6tables; do
    for h in 'FORWARD HOMENET_HOLD' 'INPUT HOMENET_HOLD_DNS'; do
      while "$t$s" -w 5 -t mangle -C "${h% *}" -j "${h#* }" 2>/dev/null; do "$t$s" -w 5 -t mangle -D "${h% *}" -j "${h#* }" || { bad=1; break; }; done
      "$t$s" -w 5 -t mangle -F "${h#* }" 2>/dev/null && { "$t$s" -w 5 -t mangle -X "${h#* }" || bad=1; }
    done
  done
}

clean() {
  for t in iptables ip6tables; do
    "$t$s-save" | awk '
      /^\*/ { print }
      /^:HN_|^:HNC_/ { c = substr($1, 2); print ":" c " - [0:0]"; gone[n++] = c }
      /^-A [A-Z]+ -j HN_/ { sub(/^-A/, "-D"); hook[m++] = $0 }
      /^COMMIT/ { for (i = 0; i < m; i++) print hook[i]; for (i = 0; i < n; i++) print "-X " gone[i]; n = m = 0; print }' | "$t$s-restore" -w 5 --noflush || bad=1
  done
  sets=$(ipset list -n 2>/dev/null | grep '^HNQ_')
  for x in $sets HN_PORTS; do ipset destroy "$x" 2>/dev/null; done
  for d in /sys/class/net/*; do
    d=${d##*/}
    # Our queue on an uplink, by its handle; the kernel then puts its default one back.
    tc qdisc show dev "$d" root 2>/dev/null | grep -q ' 4e1: ' && tc qdisc del dev "$d" root
    # Before the links: a redirect to a missing device drops everything on the LAN.
    { tc filter show dev "$d" ingress; tc filter show dev "$d" egress; } 2>/dev/null | grep -q hnifb && tc qdisc del dev "$d" clsact
  done
  for d in hnifbd hnifbu hnwg1 hnwg2 hnwg3 hnwg4 hnwg5 hnwg6 hnwg7 hnwg8 hnifbw1 hnifbw2 hnifbw3 hnifbw4 hnifbw5 hnifbw6 hnifbw7 hnifbw8; do ip link del "$d" 2>/dev/null; done
  for f in -4 -6; do
    # A rule is ours only if priority, kind and table all match; mwan3 or netifd may share a priority.
    ip $f rule show | awk '
      { p = $1; sub(/:$/, "", p); t = $NF; own = t >= 101 && t <= 108 || t >= 117 && t <= 124 }
      own && (p == 50 && / oif / || p == 60 && $2 == "from" && NF == 5 || p == 70 && / fwmark 0x[0-9a-f]+ lookup / || p == 80 && / uidrange /) {
        sub(/^[0-9]+:[ \t]*/, ""); gsub(/\[detached\] /, ""); print "pref " p " " $0 }' | while read -r r; do
      # shellcheck disable=SC2086 # the rule is a list of words
      ip $f rule del $r
      # Only a table that one of our rules named.
      ip $f route flush table "${r##* }" 2>/dev/null
    done
  done
}

case "$1" in on|off|clean) "$1" ;; *) echo 'usage: hn-guard.sh on|off|clean' >&2; exit 2 ;; esac
exit $bad
