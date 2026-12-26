"""Whole IP packets through one hn_multipath stream: UDP, DNS, QUIC, ICMP, IPv6. An experiment, LAB_ONLY.

    hn_tun.py client DEVICE PORT           connect to the multipath client on this machine
    hn_tun.py server DEVICE ADDRESS PORT   take the stream that the multipath server brings

hn_multipath carries bytes in order, so one missing chunk holds up every packet behind it, and a TCP connection inside
runs on top of TCP. What does not fit into a short buffer is dropped, as a router would. Addresses and routes of the
TUN device are the caller's business."""
import asyncio
import fcntl
import os
import socket
import struct
import sys

LENGTH, BUFFER, MTU = struct.Struct('!H'), 128 << 10, 65535
counts = {'in': 0, 'out': 0, 'dropped': 0}


def device(name):
    fd = os.open('/dev/net/tun', os.O_RDWR | os.O_NONBLOCK)
    fcntl.ioctl(fd, 0x400454ca, struct.pack('16sH22x', name.encode(), 0x1001))  # TUNSETIFF, IFF_TUN | IFF_NO_PI
    return fd


async def carry(fd, reader, writer):
    """Both ways until the stream ends."""
    loop = asyncio.get_running_loop()
    writer.get_extra_info('socket').setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def send():
        try:
            packet = os.read(fd, MTU)
        except (BlockingIOError, OSError):
            return
        if writer.transport.get_write_buffer_size() > BUFFER:
            counts['dropped'] += 1
        else:
            counts['out'] += 1
            writer.write(LENGTH.pack(len(packet)) + packet)
    loop.add_reader(fd, send)
    try:
        while True:
            size, = LENGTH.unpack(await reader.readexactly(2))
            packet = await reader.readexactly(size)
            try:
                os.write(fd, packet)
                counts['in'] += 1
            except OSError:  # not an IP packet, or the device is down
                counts['dropped'] += 1
    except (EOFError, OSError):
        pass
    finally:
        loop.remove_reader(fd)
        writer.transport.abort()


async def main(argv):
    fd = device(argv[1])
    print('HN_TUN_READY', flush=True)
    if argv[0] == 'server':
        busy = asyncio.Lock()

        async def serve(reader, writer):
            async with busy:
                await carry(fd, reader, writer)
        await (await asyncio.start_server(serve, argv[2], int(argv[3]))).serve_forever()
    while True:
        try:
            await carry(fd, *await asyncio.open_connection('127.0.0.1', int(argv[2])))
        except OSError:
            pass
        await asyncio.sleep(.5)


if __name__ == '__main__':
    if len(sys.argv) < 4 or sys.argv[1] not in ('client', 'server'):
        sys.exit(__doc__)
    asyncio.run(main(sys.argv[1:]))
