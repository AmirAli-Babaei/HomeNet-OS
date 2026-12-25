#!/bin/sh
# build-image.sh <k419|knew>: kernel, small initrd and ext4 root for one kernel.
set -eu
k=$1; src=/work/$k; out=/vm/$k
mkdir -p "$out"
ver=$(ls "$src/modules" | sort -V | tail -1)
cp "$src/boot/vmlinuz-$ver" "$out/vmlinuz"
dst=/work/root/lib/modules
rm -rf "$dst"; mkdir -p "$dst/$ver/kernel/drivers/net"
for d in net lib crypto arch; do cp -a "$src/modules/$ver/kernel/$d" "$dst/$ver/kernel/" 2>/dev/null || true; done
for m in ifb veth wireguard dummy tun; do
  find "$src/modules/$ver" -name "$m.ko*" -exec cp {} "$dst/$ver/kernel/drivers/net/" \;
done
cp "$src/modules/$ver"/modules.* "$dst/$ver/"
depmod -b /work/root "$ver"
# Initrd: only what is needed to mount the ext4 root.
i=/work/initrd; rm -rf "$i"; mkdir -p "$i/bin" "$i/lib/modules/$ver" "$i/dev" "$i/proc" "$i/root"
cp /bin/busybox "$i/bin/busybox"
: > "$i/order"
for m in virtio_pci virtio_blk ext4; do
  modprobe -d /work/pick --show-depends "$m" >/dev/null 2>&1 || { mkdir -p /work/pick/lib; rm -rf /work/pick/lib/modules; ln -s "$src/modules" /work/pick/lib/modules; }
  modprobe -d /work/pick -S "$ver" --show-depends "$m" | awk '$1=="insmod"{print $2}' | while read -r f; do
    b=$(basename "$f"); cp -n "$f" "$i/lib/modules/$ver/$b"; grep -qx "$b" "$i/order" || echo "$b" >> "$i/order"
  done
done
for f in "$i/lib/modules/$ver"/*.xz; do [ -e "$f" ] && unxz "$f"; done
sed -i 's/\.xz$//' "$i/order"
cat > "$i/init" <<I
#!/bin/busybox sh
/bin/busybox mount -t proc proc /proc
/bin/busybox mount -t devtmpfs dev /dev
while read -r m; do /bin/busybox insmod /lib/modules/$ver/\$m; done < /order
/bin/busybox mount -t ext4 /dev/vda /root
exec /bin/busybox switch_root /root /guest-init
I
chmod 755 "$i/init"
(cd "$i" && find . | cpio -o -H newc --quiet | gzip -1) > "$out/initrd.gz"
size=$(( $(du -sm /work/root | cut -f1) + 120 ))
mkfs.ext4 -q -d /work/root "$out/root.ext4" "${size}M"
rm -rf /work/pick
