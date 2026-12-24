# Gateway recovery

1. Stop the dedicated guest using its automatic poweroff or the loopback QMP shutdown helper. Confirm QEMU has exited and the `gateway.running` lock is gone. Never remove a lock merely to bypass an active process.
2. Keep the existing working QCOW2 and official ISO. `vm.cjs snapshot` creates a named internal snapshot with the disk offline. Use `qemu-img snapshot -l lab/gateway-qemu/gateway.qcow2` to list snapshots. Restoring a snapshot replaces current guest state; take a new offline snapshot first and select the intended ID explicitly. No physical modem restore is involved.
3. If only project source needs correction, use `update-guest.cjs` on the offline dedicated disk; it validates the marker, expected virtual disk size, Debian ID and source hash. It uses no guest NAT.
4. If the guest cannot boot and snapshot is not available, keep the old QCOW2 under a separate name and prepare a new one with the verified ISO. Do not overwrite any historical report or original device artifact.
5. Cleanup of namespace state is guest-only. The Python runner records created names and terminates its child processes before removal. Standalone cleanup rejects unowned resources or live processes.
