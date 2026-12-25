#!/bin/sh
# lab.sh <k419|knew> [test names...]: run the packet-level suite in the throwaway guest.
k=$1; shift
root=$(cd "$(dirname "$0")/../.." && (pwd -W 2>/dev/null || pwd))
[ "$k" = k419 ] && f=qualify419.py || f=qualify.py
MSYS_NO_PATHCONV=1 exec docker run --rm --network none --memory 1000m --cpus 2 --init --name "homenet-kernel419-$k-$$-$(date +%s)" -e HN_TIMEOUT -v "$root:/src:ro" homenet-kernel419-lab "$k" "python3 -u $f $*"
