#!/bin/sh
# PID 1 of the throwaway guest. Prints HN_* lines on the serial console, then powers off.
export PATH=/usr/sbin:/usr/bin:/sbin:/bin PYTHONDONTWRITEBYTECODE=1
mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t devtmpfs dev /dev 2>/dev/null
mkdir -p /dev/pts /dev/shm; mount -t devpts pts /dev/pts; mount -t tmpfs run /run; mount -t tmpfs tmp /tmp
ip link set lo up
echo 3 > /proc/sys/kernel/printk
if tar -xf /dev/vdb -C /opt && cd /opt/homenet-gateway; then
  echo "HN_KERNEL $(uname -r)"
  sh ./guest-command
  echo "HN_EXIT $?"
else
  echo 'HN_EXIT 1'
fi
sync
echo o > /proc/sysrq-trigger
sleep 20
