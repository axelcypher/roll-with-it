"""Draws the trimmings of the page of the DM into src/web/trim. Run: python3 scripts/trim.py"""
import random, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'web', 'trim'))
def w(n, vb, body, extra=''):
    a = vb.split()
    open(n, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{a[2]}" height="{a[3]}"{extra}>{body}</svg>\n')
r = random.Random(7)
# Masonry, only light and shade, so that it lies on dark and light
W, H, R = 288, 192, 32
b = ''
for row in range(H // R):
    x = -(row % 2) * 26 - r.randint(0, 8)
    first = x
    xs = [x]
    while xs[-1] < first + W - 40: xs.append(xs[-1] + r.randint(44, 66))
    xs.append(first + W)
    for i in range(len(xs) - 1):
        a, z = xs[i] + 1.5, xs[i + 1] - 1.5
        for off in (0, W):
            if z + off < 0 or a + off > W: continue
            A, Z, y = a + off, z + off, row * R + 1.5
            rr = random.Random(row * 99 + i)
            j = [rr.uniform(0, 2.2) for _ in range(8)]
            b += f'<path d="M{A+j[0]+2:.1f} {y+j[1]:.1f}L{Z-j[2]-2:.1f} {y+j[3]:.1f}L{Z-j[4]:.1f} {y+R-5:.1f}L{Z-4:.1f} {y+R-3-j[5]:.1f}L{A+j[6]+3:.1f} {y+R-3-j[7]:.1f}L{A+j[6]:.1f} {y+4:.1f}Z" fill="#fff" fill-opacity="{rr.choice([.012,.022,.035,.05]):.3f}"/>'
            b += f'<path d="M{A+3:.1f} {y+j[1]+1:.1f}L{Z-4:.1f} {y+j[3]+1:.1f}" stroke="#fff" stroke-opacity=".09" stroke-width="1.4"/><path d="M{A+4:.1f} {y+R-3-j[7]:.1f}L{Z-4:.1f} {y+R-3-j[5]:.1f}L{Z-j[4]:.1f} {y+5:.1f}" fill="none" stroke="#000" stroke-opacity=".34" stroke-width="2.4"/>'
            if rr.random() < .35:
                cx, cy = rr.uniform(A + 10, Z - 10), y + 3
                b += f'<path d="M{cx:.1f} {cy:.1f}l3 7l-4 5l3 6" fill="none" stroke="#000" stroke-opacity=".36" stroke-width="1.3"/>'
            for _ in range(3):
                b += f'<circle cx="{rr.uniform(A+5,Z-5):.1f}" cy="{rr.uniform(y+5,y+R-7):.1f}" r="{rr.uniform(.6,1.4):.1f}" fill="#000" fill-opacity=".25"/>'
w('mauer.svg', f'0 0 {W} {H}', b)
# Planks
W, H, R = 360, 144, 48
b = ''
for p in range(3):
    y = p * R
    b += f'<path d="M0 {y}H{W}V{y+R}H0Z" fill="{["#000","#fff","#000"][p]}" fill-opacity="{[.06,.018,0][p]}"/>'
    for k in range(7):
        yy = y + 5 + k * 6.2; d = r.uniform(-3, 3); e = r.uniform(-3, 3)
        b += f'<path d="M0 {yy:.1f}C60 {yy+d:.1f} 110 {yy-d:.1f} 180 {yy+e:.1f}S300 {yy-e:.1f} {W} {yy:.1f}" fill="none" stroke="{"#000" if k%2 else "#ffb060"}" stroke-opacity="{.3 if k%2 else .09}" stroke-width="{r.uniform(.8,1.8):.1f}"/>'
    kx, ky = r.uniform(50, 310), y + 24
    b += f'<g fill="none" stroke="#000" stroke-opacity=".34"><ellipse cx="{kx:.0f}" cy="{ky}" rx="13" ry="5"/><ellipse cx="{kx:.0f}" cy="{ky}" rx="8" ry="3"/><ellipse cx="{kx:.0f}" cy="{ky}" rx="3" ry="1.200" fill="#000" fill-opacity=".4"/></g>'
    b += f'<path d="M0 {y+1.2}H{W}" stroke="#ffc98a" stroke-opacity=".16" stroke-width="1.6"/><path d="M0 {y+R-1}H{W}" stroke="#000" stroke-opacity=".6" stroke-width="2.4"/>'
    jx = [96, 250, 170][p]
    b += f'<path d="M{jx} {y}V{y+R}" stroke="#000" stroke-opacity=".55" stroke-width="2"/>' + ''.join(f'<circle cx="{jx+s*8}" cy="{y+c}" r="2.2" fill="#0b0705" fill-opacity=".7"/><circle cx="{jx+s*8-.6}" cy="{y+c-.7}" r=".8" fill="#fff" fill-opacity=".3"/>' for s in (-1, 1) for c in (10, 37))
w('bohlen.svg', f'0 0 {W} {H}', b)
G = '<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#ffe3a1"/><stop offset=".45" stop-color="#d9973c"/><stop offset="1" stop-color="#7a4213"/></linearGradient><linearGradient id="e" x2="0" y2="1"><stop stop-color="#5d5560"/><stop offset=".5" stop-color="#39333c"/><stop offset="1" stop-color="#1c181e"/></linearGradient></defs>'
niet = lambda x, y, s=1: f'<circle cx="{x}" cy="{y}" r="{3*s}" fill="#120d0b"/><circle cx="{x}" cy="{y}" r="{2.3*s}" fill="url(#g)"/><circle cx="{x-.7*s}" cy="{y-.8*s}" r="{.8*s}" fill="#fff6dc"/>'
# Iron strip with rivets, repeats sideways
w('leiste.svg', '0 0 48 12', G + '<path d="M0 0H48V12H0Z" fill="#120d0b"/><path d="M0 1H48V11H0Z" fill="url(#e)"/><path d="M0 1.700H48" stroke="#8b8290" stroke-width="1"/><path d="M0 10.500H48" stroke="#000" stroke-opacity=".7"/><path d="M4 6L10 3.500L16 6L10 8.500ZM32 6L38 3.500L44 6L38 8.500Z" fill="none" stroke="#d9973c" stroke-width="1"/>' + niet(24, 6))
# Carved edge below the head
w('kante.svg', '0 0 32 10', G + '<path d="M0 0H32V10H0Z" fill="#150d08"/><path d="M0 1.200H32" stroke="url(#g)" stroke-width="0"/><path d="M0 1H32M0 9H32" stroke="#c98a35" stroke-width="1.4"/><path d="M0 7.500C4 7.500 5 2.500 8 2.500S12 7.500 16 7.500S21 2.500 24 2.500S28 7.500 32 7.500" fill="none" stroke="#e9b45c" stroke-width="1.5"/><circle cx="8" cy="6.300" r="1.200" fill="#b3271e"/><circle cx="24" cy="6.300" r="1.200" fill="#b3271e"/>')
# Frame of the board, nine slices, corners 40
def ecke(t): return f'<g transform="{t}"><path d="M0 0H40V9L31 12C22 13 13 22 12 31L9 40H0Z" fill="#120d0b"/><path d="M1.500 1.500H38V7.500L30 10.300C20 11.500 11.500 20 10.300 30L7.500 38H1.500Z" fill="url(#g)"/><path d="M4 4H33L29 7.500C18 9 9 18 7.500 29L4 33Z" fill="#6d3a12"/><path d="M6 26C6 16 16 6 26 6" fill="none" stroke="#ffe3a1" stroke-width="1.6"/><path d="M8 12C11 12 12 11 12 8" fill="none" stroke="#ffe3a1" stroke-width="1.400"/>' + niet(8, 8, 1.15) + '</g>'
w('rahmen.svg', '0 0 120 120', G + '<path fill-rule="evenodd" d="M0 0H120V120H0ZM9 9V111H111V9Z" fill="#120d0b"/><path fill-rule="evenodd" d="M1 1H119V119H1ZM7.500 7.500V112.500H112.500V7.500Z" fill="#4a2a13"/><path d="M1.500 1.500H118.500V118.500H1.500Z" fill="none" stroke="#8a5423" stroke-width="1"/><path d="M7.500 7.500H112.500V112.500H7.500Z" fill="none" stroke="#e0a042" stroke-width="1.500"/>' + ecke('') + ecke('matrix(-1 0 0 1 120 0)') + ecke('matrix(1 0 0 -1 0 120)') + ecke('matrix(-1 0 0 -1 120 120)'))
# Buttons: a plate with notched corners, nine slices, edge 16
def platte(n, fill, rim, inner, shine, dot):
    P = lambda i, c: f'M{i+c} {i}H{60-i-c}Q{60-i-c} {i+c} {60-i} {i+c}V{60-i-c}Q{60-i-c} {60-i-c} {60-i-c} {60-i}H{i+c}Q{i+c} {60-i-c} {i} {60-i-c}V{i+c}Q{i+c} {i+c} {i+c} {i}Z'
    w(n, '0 0 60 60', G + f'<defs><linearGradient id="f" x2="0" y2="1">{fill}</linearGradient></defs><path d="{P(0,8)}" fill="#0d0806"/><path d="{P(1.3,7.5)}" fill="{rim}"/><path d="{P(3.4,7)}" fill="#160d08"/><path d="{P(4.2,7)}" fill="url(#f)"/><path d="{P(6.6,6.5)}" fill="none" stroke="{inner}" stroke-width="1"/><path d="M14 5H46" stroke="{shine}" stroke-width="1.200"/>' + ''.join(f'<path d="M{x} {y-2.6}L{x+2.6} {y}L{x} {y+2.6}L{x-2.6} {y}Z" fill="{dot}"/>' for x in (5, 55) for y in (5, 55)))
platte('taste.svg', '<stop stop-color="#4a2d1a"/><stop offset=".5" stop-color="#33200f"/><stop offset="1" stop-color="#22140a"/>', 'url(#g)', '#8a5423', '#ffd58a66', '#ffcf7a')
platte('taste-los.svg', '<stop stop-color="#ffd987"/><stop offset=".5" stop-color="#f3a336"/><stop offset="1" stop-color="#d27717"/>', 'url(#g)', '#8f4b10', '#fff4d6', '#b3271e')
platte('taste-blut.svg', '<stop stop-color="#b53a28"/><stop offset=".5" stop-color="#8e2a1c"/><stop offset="1" stop-color="#641a11"/>', 'url(#g)', '#d9973c', '#ffb9a066', '#ffcf7a')
# Ribbon below the heroes, nine slices, ends 14
w('band.svg', '0 0 60 22', G + '<path d="M0 5H14V22H0L4 13.500Z" fill="#4d120c"/><path d="M60 5H46V22H60L56 13.500Z" fill="#4d120c"/><path d="M8 18L14 22V18ZM52 18L46 22V18Z" fill="#250704"/><path d="M8 0H52V18H8Z" fill="#8c2519"/><path d="M8 0H52V9H8Z" fill="#a23022"/><path d="M8 1.500H52M8 16.500H52" stroke="#e2a548" stroke-width="1.200"/>')
# Paper for messages, nine slices, edge 10
w('papier.svg', '0 0 60 40', '<path d="M2 3L7 1L14 3L30 1.500L46 3L54 1L58 4L59 14L57.500 26L59 36L53 39L44 37.500L30 39L14 37.500L6 39L1 36L2.500 26L1 14Z" fill="#2a1608"/><path d="M3 4.500L8 2.500L14 4.500L30 3L46 4.500L53 2.500L56.500 5L57.500 14L56 26L57.500 35L53 37.500L44 36L30 37.500L14 36L7 37.500L2.500 35L4 26L2.500 14Z" fill="#ecd6a6"/><path d="M3 30L4 26L2.500 14L3 4.500L8 2.500V37L7 37.500L2.500 35ZM57 30L56 26L57.500 14L56.500 5L53 2.500V37L57.500 35Z" fill="#cda768" fill-opacity=".6"/>')
