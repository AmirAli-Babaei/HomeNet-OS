#!/bin/sh
# lab.sh <k419|knew> [test names...]: run the packet-level suite in the throwaway guest.
# lab.sh router: run the packaged OpenWrt service on 4.19 (router_sim.py).
# lab.sh caps-k419|caps-knew: try each kernel capability and print the matrix (capabilities.py).
# lab.sh cost-k419|cost-knew: memory, rules, time of the core; with "speed": throughput with many devices (resources.py).
# lab.sh stress-k419|stress-knew [minutes] [seed]: random changes and faults (stress.py).
# lab.sh long-k419|long-knew [minutes] [seed]: downloads that never stop while everything around them changes (longrun.py).
# lab.sh latency-k419|latency-knew [rounds] [seconds] [htb]: where slow answers on a full line lose their time (latency_trace.py).
# lab.sh multipath: one connection over three uplinks without MPTCP (lab/multipath).
k=$1; shift
root=$(cd "$(dirname "$0")/../.." && (pwd -W 2>/dev/null || pwd))
case $k in
  k419) f=qualify419.py ;;
  router) k=k419 f=router_sim.py ;;
  multipath) k=k419 f=qualify_multipath.py ;;
  caps-*) k=${k#caps-} f=capabilities.py ;;
  cost-*) k=${k#cost-} f=resources.py ;;
  long-*) k=${k#long-} f=longrun.py ;;
  stress-*) k=${k#stress-} f=stress.py ;;
  latency-*) k=${k#latency-} f=latency_trace.py ;;
  *) f=qualify.py ;;
esac
MSYS_NO_PATHCONV=1 exec docker run --rm --network none --memory 1000m --cpus 2 --init --name "homenet-kernel419-$k-$$-$(date +%s)" -e HN_TIMEOUT -v "$root:/src:ro" --entrypoint sh homenet-kernel419-lab /src/lab/kernel419/run.sh "$k" "python3 -u $f $*"
