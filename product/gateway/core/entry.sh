#!/bin/sh
# Started by hn-core.service inside the marked lab guest.
set -u
cd /opt/homenet-gateway
python3 -c "import zipfile;zipfile.ZipFile('Xray-linux-64.zip').extract('xray','.')" && chmod 755 xray
mode=$(cat mode)
case "$mode" in
  qualify*) python3 -u qualify.py ${mode#qualify} ; echo HN_EXIT $? ; sync ; systemctl --no-block poweroff ;;
  n1) python3 -u hn_n1_lab.py ; echo HN_EXIT $? ; sync ; systemctl --no-block poweroff ;;
  observer) python3 -u hn_mptcp_observer_probe.py ; echo HN_EXIT $? ; sync ; systemctl --no-block poweroff ;;
  bonding*) python3 -u qualify_bonding.py ${mode#bonding} ; echo HN_EXIT $? ; sync ; systemctl --no-block poweroff ;;
  serve) python3 -u hn_service.py ; echo HN_EXIT $? ; sync ; systemctl --no-block poweroff ;;
  *) echo HN_BAD_MODE ; systemctl --no-block poweroff ;;
esac
