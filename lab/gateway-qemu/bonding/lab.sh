#!/bin/sh
# lab.sh [test names...]: bonding scenarios on the 6.12 guest, in the image of lab/kernel419.
root=$(cd "$(dirname "$0")/../../.." && (pwd -W 2>/dev/null || pwd))
MSYS_NO_PATHCONV=1 exec docker run --rm --network none --memory 1000m --cpus 2 --init -e HN_TIMEOUT -v "$root:/src:ro" --entrypoint sh homenet-kernel419-lab -c \
  'mkdir -p /tmp/payload/homenet-gateway && cp /src/lab/gateway-qemu/bonding/*.py /tmp/payload/homenet-gateway/ && exec sh /src/lab/kernel419/run.sh knew "python3 -u qualify_bonding.py $*"' lab "$@"
