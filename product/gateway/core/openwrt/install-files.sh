#!/bin/sh
# install-files.sh <root>: the one list of what the package contains. Used by Makefile and the lab.
set -eu
here=$(cd "$(dirname "$0")" && pwd); root=$1
mkdir -p "$root/usr/lib/homenet" "$root/usr/sbin" "$root/etc/init.d" "$root/etc/hotplug.d/iface" "$root/etc/homenet" "$root/etc/uci-defaults" "$root/lib/upgrade/keep.d"
for f in hn_autorate hn_backend hn_config hn_core hn_health hn_openwrt hn_platform hn_probe hn_render hn_shape hn_vpn hn_xtables; do
  cp "$here/../$f.py" "$root/usr/lib/homenet/"
done
cp "$here/hn_router.py" "$here/hn-guard.sh" "$here/../hn-preflight.sh" "$here/files/homenet-restore" "$root/usr/lib/homenet/"
chmod 644 "$root"/usr/lib/homenet/*
cp "$here/homenet-setup" "$root/usr/sbin/homenet-setup"; chmod 755 "$root/usr/sbin/homenet-setup"
cp "$here/files/homenet-core.init" "$root/etc/init.d/homenet-core"; chmod 755 "$root/etc/init.d/homenet-core"
cp "$here/files/homenet-core.hotplug" "$root/etc/hotplug.d/iface/90-homenet-core"; chmod 644 "$root/etc/hotplug.d/iface/90-homenet-core"
cp "$here/files/homenet.keep" "$root/lib/upgrade/keep.d/homenet-core"; chmod 644 "$root/lib/upgrade/keep.d/homenet-core"
chmod 700 "$root/etc/homenet"
cp "$here/files/router.json" "$root/etc/homenet/router.json"; chmod 600 "$root/etc/homenet/router.json"
