# ساختار Backup — 2026-12-21

SHA256 `ce32f15352dd9fee57a9b112b91b4988ff63e20e09a524ba952ed4d28afe6601`؛ 84 عضو، شمار انواع {'file': 82, 'link': 2}. gzip/tar قابل خواندن است. اسکن نشانگرهای کلید و schema بدون نمایش مقادیر؛ نبود نشانگر اثبات نبود داده حساس نیست. امضا، رمزنگاری داخلی و بازیابی UNKNOWN. هیچ فایل از آرشیو روی دیسک استخراج یا اجرا نشد.

| عضو | نوع | بایت | schema | حساسیت احتمالی | نشانگر امضا/گواهی | شناسه |
|---|---|---:|---|---|---|---|
| `etc/asound.conf` | file | 90 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/collectd.conf` | link | 0 | UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |
| `etc/config/aee` | file | 60 | UCI: interface | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/collectd` | file | 4054 | UCI: globals | network | no text marker | UNKNOWN |
| `etc/config/ddns` | file | 778 | UCI: ddns, service | credential, network | no text marker | UNKNOWN |
| `etc/config/dhcp` | file | 806 | UCI: dhcp, dnsmasq, odhcpd | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/dropbear` | file | 111 | UCI: dropbear | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/easycwmp` | file | 836 | UCI: acs, device, local | credential | no text marker | UNKNOWN |
| `etc/config/firewall` | file | 2800 | UCI: defaults, forwarding, include, rule, zone | network | no text marker | UNKNOWN |
| `etc/config/igmpproxy` | file | 313 | UCI: igmpproxy, phyint | network | no text marker | UNKNOWN |
| `etc/config/led_ctrld` | file | 61 | UCI: setting | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/luci` | file | 862 | UCI: core, extern, internal | credential, network | no text marker | UNKNOWN |
| `etc/config/luci_statistics` | file | 3906 | UCI: collectd_iptables_match, statistics | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/mdlog` | file | 316 | UCI: mdlog | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/modemd` | file | 686 | UCI: fotaupgrade, logininfo, manufacture, modemd, mqtt, webinfo, wpsinfo | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/netagent` | file | 28 | UCI: netagent | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/network` | file | 797 | UCI: globals, interface | network | no text marker | UNKNOWN |
| `etc/config/ntpclient` | file | 449 | UCI: ntpclient, ntpdrift, ntpserver | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/omcproxy` | file | 146 | UCI: proxy | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/openvpn` | file | 13368 | UCI: openvpn | credential, network | no text marker | UNKNOWN |
| `etc/config/openvpn_recipes` | file | 2578 | UCI: openvpn_recipe | credential | no text marker | UNKNOWN |
| `etc/config/qos` | file | 1522 | UCI: class, classgroup, classify, default, interface, reclassify | network | no text marker | UNKNOWN |
| `etc/config/rpcd` | file | 167 | UCI: login, rpcd | credential | no text marker | UNKNOWN |
| `etc/config/scd` | file | 106 | UCI: setting | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/set_defaust_ssid_passwd_flage` | file | 0 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/speech_property` | file | 35 | UCI: speech_property | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/system` | file | 1982 | UCI: led, system, timeserver | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/turin` | file | 1129 | UCI: list, mpdp, pdn, turin, voip | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/ucitrack` | file | 947 | UCI: dhcp, dropbear, firewall, fstab, httpd, luci_splash, luci_statistics, network, ntpclient, odhcpd, olsr, qos, samba, system, tinyproxy, upnpd, vnstat, wireless | network | no text marker | UNKNOWN |
| `etc/config/udpxy` | file | 367 | UCI: udpxy | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/uhttpd` | file | 732 | UCI: cert, uhttpd | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/upnpd` | file | 714 | UCI: perm_rule, upnpd | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/usb` | file | 258 | UCI: usb | identifier | no text marker | marker |
| `etc/config/vnstat` | file | 65 | UCI: vnstat | UNKNOWN | no text marker | UNKNOWN |
| `etc/config/vpnbypass` | file | 140 | UCI: vpnbypass | UNKNOWN | no text marker | UNKNOWN |
| `etc/dropbear/dropbear_rsa_host_key` | file | 805 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/easy-rsa/openssl-easyrsa.cnf` | link | 0 | UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |
| `etc/ethernet_cfg.txt` | file | 388 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/group` | file | 228 | text-like | network | no text marker | UNKNOWN |
| `etc/hosts` | file | 183 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/inittab` | file | 1264 | text-like | identifier | no text marker | marker |
| `etc/luci-uploads/.placeholder` | file | 0 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/map/1905d.cfg` | file | 563 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/map/mapd_cfg` | file | 1441 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/map/mapd_default.cfg` | file | 1417 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/map/mapd_user.cfg` | file | 41 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/map/wts_bss_info_config` | file | 1080 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/opkg/keys/2f8b0b98e08306bf` | file | 118 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/opkg/keys/e03da2f2955f294c` | file | 92 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/opkg/keys/f94b9dd6febac963` | file | 118 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/passwd` | file | 430 | text-like | network | no text marker | UNKNOWN |
| `etc/profile` | file | 1902 | text-like | credential | no text marker | UNKNOWN |
| `etc/rc.local` | file | 233 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/shadow` | file | 317 | text-like | network | no text marker | UNKNOWN |
| `etc/shells` | file | 9 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/sysctl.conf` | file | 118 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/uhttpd.crt` | file | 931 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/uhttpd.key` | file | 1708 | text-like | UNKNOWN | marker | UNKNOWN |
| `etc/wireless/l1profile.dat` | file | 1030 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2p` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2p-2g` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2p-2g-e5` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2p-5g` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2p-5g-e5` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2pF5` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/e2pG5` | file | 131072 | binary-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7615e-sku-bf.dat` | file | 4456 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7615e-sku.dat` | file | 8673 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.1.dat` | file | 6255 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.1_guest.dat` | file | 6442 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.2.dat` | file | 6287 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.2_guest.dat` | file | 6490 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.dbdc.b0.dat` | file | 6299 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.dbdc.b1.5gl.dat` | file | 6361 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.dbdc.b1.dat` | file | 6355 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.slt.b0.dat` | file | 5969 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/mt7915.slt.b1.dat` | file | 5968 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/version` | file | 4 | text-like | UNKNOWN | no text marker | UNKNOWN |
| `etc/wireless/mediatek/wifi_cert.1.dat` | file | 6586 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/mediatek/wifi_cert.2.dat` | file | 6629 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/sigma_test/wifi_cert_b0.dat` | file | 6338 | text-like | network | no text marker | UNKNOWN |
| `etc/wireless/sigma_test/wifi_cert_b1.dat` | file | 6339 | text-like | network | no text marker | UNKNOWN |
| `etc/uhttpd.key` | file | 1708 | text-like | UNKNOWN | marker | UNKNOWN |
| `etc/uhttpd.crt` | file | 931 | binary-like | UNKNOWN | no text marker | UNKNOWN |
