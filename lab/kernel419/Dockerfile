# Isolated lab: a software-emulated QEMU guest inside an unprivileged container.
# The guest boots Linux 4.19 (the kernel series of the D5H and X28 vendor firmware) or a
# current kernel; nothing here touches the host network, a device or a real interface.
FROM debian:buster-slim AS k419
RUN printf 'deb http://archive.debian.org/debian buster main\ndeb http://archive.debian.org/debian buster-backports main\ndeb http://archive.debian.org/debian-security buster/updates main\n' > /etc/apt/sources.list \
 && echo 'Acquire::Check-Valid-Until "false";' > /etc/apt/apt.conf.d/99archive \
 && apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends linux-image-4.19.0-27-amd64 linux-headers-4.19.0-27-amd64 dkms wireguard-dkms
RUN dkms status && find /lib/modules -name 'wireguard.ko*' | grep -q .

FROM debian:trixie-slim AS knew
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends linux-image-amd64

FROM debian:trixie-slim AS root
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends \
    python3 iproute2 iptables ipset nftables conntrack dnsmasq-base wireguard-tools iperf3 tcpdump openssl kmod util-linux procps busybox-static \
 && useradd -r -M -s /usr/sbin/nologin hnxray && (id dnsmasq || useradd -r -M -s /usr/sbin/nologin dnsmasq) \
 && touch /etc/homenet-gateway-lab && rm -rf /usr/share/doc /usr/share/locale /var/lib/apt/lists/*
COPY lab/kernel419/guest-init.sh /guest-init
RUN chmod 755 /guest-init

FROM debian:trixie-slim
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends qemu-system-x86 e2fsprogs kmod cpio xz-utils busybox-static && rm -rf /var/lib/apt/lists/*
COPY --from=root / /work/root
COPY --from=k419 /boot /work/k419/boot
COPY --from=k419 /lib/modules /work/k419/modules
COPY --from=knew /boot /work/knew/boot
COPY --from=knew /usr/lib/modules /work/knew/modules
COPY lab/kernel419/build-image.sh lab/kernel419/run.sh /
RUN sh /build-image.sh k419 && sh /build-image.sh knew && rm -rf /work
ENTRYPOINT ["sh", "/run.sh"]
