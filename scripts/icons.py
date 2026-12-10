import struct,zlib
from pathlib import Path
def chunk(t,d):
    return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
for n in (192,512):
    rows=[]
    for y in range(n):
        row=bytearray([0])
        for x in range(n):
            X=x*512/n; Y=y*512/n
            mic=(192<=X<=320 and 159<=Y<=251) or ((X-256)**2+(Y-159)**2<=64**2) or ((X-256)**2+(Y-251)**2<=64**2)
            arc=(Y>=261 and abs(((X-256)**2+(Y-261)**2)**.5-106)<12) or (245<=Y<=261 and (abs(X-150)<12 or abs(X-362)<12))
            stand=(abs(X-256)<12 and 367<=Y<=427) or (abs(Y-427)<12 and 196<=X<=316)
            row.extend((255,255,255) if mic or arc or stand else (119,97,207))
        rows.append(row)
    Path(f'public/icon-{n}.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows)))+chunk(b'IEND',b''))
