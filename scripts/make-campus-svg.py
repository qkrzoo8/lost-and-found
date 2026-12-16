# 입체(아이소메트릭) 캠퍼스 일러스트 SVG 생성기. 실행: python3 scripts/make-campus-svg.py public/img/campus.svg
import math, random, sys
random.seed(7)
C, S = math.cos(math.radians(30)), math.sin(math.radians(30))
U = 34  # 한 칸 크기
OX, OY = 430, 120
def P(x, y, z=0):
    return (OX + (x - y) * C * U, OY + (x + y) * S * U - z * U)
def poly(pts, fill, extra=''):
    return '<polygon points="%s" fill="%s" %s/>' % (' '.join('%.1f,%.1f' % p for p in pts), fill, extra)
def shade(hexc, f):
    h = hexc.lstrip('#'); r, g, b = [int(h[i:i+2], 16) for i in (0, 2, 4)]
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(c * f))) for c in (r, g, b))
def box(x, y, w, d, h, top, z0=0, side=None):
    side = side or top
    out = []
    out.append(poly([P(x, y + d, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)], shade(side, .86)))  # 앞(왼쪽 아래)
    out.append(poly([P(x + w, y, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x + w, y, z0 + h)], shade(side, .72)))  # 오른쪽
    out.append(poly([P(x, y, z0 + h), P(x + w, y, z0 + h), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)], top))
    return out
W, D = 12, 9
items = []  # (정렬키, svg)
# 땅: 흙 옆면 + 잔디 타일
base = []
base.append(poly([P(0, D, 0), P(W, D, 0), P(W, D, -.9), P(0, D, -.9)], '#7a5a3c'))
base.append(poly([P(W, 0, 0), P(W, D, 0), P(W, D, -.9), P(W, 0, -.9)], '#5e442c'))
for i in range(W):
    for j in range(D):
        g = random.choice(['#a7d86e', '#9fd166', '#afdd78', '#99cb60'])
        base.append(poly([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], g))
# 길
road = '#d9d4c7'
base.append(poly([P(0, 4.2), P(W, 4.2), P(W, 5.1), P(0, 5.1)], road))
base.append(poly([P(6.1, 0), P(7, 0), P(7, D), P(6.1, D)], road))
for k in range(0, W, 1):
    base.append(poly([P(k + .2, 4.62), P(k + .6, 4.62), P(k + .6, 4.68), P(k + .2, 4.68)], '#ffffff', 'opacity=".8"'))
# 연못
pond = [P(9.2, 6.0), P(10.8, 5.9), P(11.4, 6.8), P(10.9, 8.2), P(9.6, 8.4), P(8.9, 7.3)]
base.append(poly(pond, '#7cc8e8'))
base.append(poly([P(9.6, 6.4), P(10.5, 6.3), P(10.4, 6.6), P(9.7, 6.7)], '#bfe6f5'))
def building(x, y, w, d, h, wall, roof, windows=True, label=None):
    out = box(x, y, w, d, h, roof, side=wall)
    if windows:
        for fz in range(1, int(h * 2)):
            z = fz * .5
            for k in range(int(w * 2)):
                a = x + .15 + k * .5
                out.append(poly([P(a, y + d, z - .05), P(a + .25, y + d, z - .05), P(a + .25, y + d, z + .18), P(a, y + d, z + .18)], '#6c8fb3', 'opacity=".75"'))
            for k in range(int(d * 2)):
                b = y + .15 + k * .5
                out.append(poly([P(x + w, b, z - .05), P(x + w, b + .25, z - .05), P(x + w, b + .25, z + .18), P(x + w, b, z + .18)], '#5a7899', 'opacity=".75"'))
    return out
def tree(x, y, s=1):
    cx, cy = P(x, y, 0)
    out = ['<rect x="%.1f" y="%.1f" width="5" height="%.1f" fill="#7a5a3c"/>' % (cx - 2.5, cy - 16 * s, 16 * s)]
    g = random.choice(['#3f9a4a', '#4cab55', '#358a40'])
    out.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/>' % (cx, cy - 24 * s, 13 * s, g))
    out.append('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/>' % (cx - 5 * s, cy - 29 * s, 7 * s, shade(g, 1.2)))
    return out
def pin(x, y, z, color='#d7f36b'):
    cx, cy = P(x, y, z)
    return ['<g transform="translate(%.1f %.1f)"><ellipse cx="0" cy="%.1f" rx="8" ry="3.5" fill="#000" opacity=".18"/>'
            '<path d="M0 0 C-11 -14 -13 -20 -13 -26 A13 13 0 1 1 13 -26 C13 -20 11 -14 0 0Z" fill="%s" stroke="#16271f" stroke-width="2"/>'
            '<circle cx="0" cy="-26" r="5" fill="#16271f"/></g>' % (cx, cy, z and 0 or 0, color)]
objs = []
objs.append((1 + 1, building(0.6, 0.6, 3.2, 2.6, 2.2, '#f2ebdd', '#e3dccd')))      # 중앙도서관
objs.append((8 + 1, building(7.8, 0.7, 3.4, 2.2, 3.0, '#ffffff', '#e9eef2')))       # 공학관
objs.append((1 + 6, building(0.8, 5.9, 2.6, 2.4, 1.5, '#e48a68', '#d27a59')))       # 학생회관(붉은 벽돌)
objs.append((4.4 + 6.5, building(4.0, 6.0, 1.6, 2.2, 1.0, '#f5d58a', '#eac772')))  # 작은 건물
for (x, y) in [(4.8, .6), (5.3, 1.6), (4.5, 2.8), (11.3, 3.4), (8.2, 3.4), (0.4, 3.6), (3.8, 8.5), (7.6, 8.4), (11.4, .6), (2.5, 3.6), (8.6, 5.6), (5.2, 3.6)]:
    objs.append((x + y, tree(x, y, random.uniform(.85, 1.15))))
objs.sort(key=lambda t: t[0])
pins = pin(2.2, 1.9, 2.2) + pin(9.5, 1.8, 3.0, '#ffffff') + pin(2.1, 7.1, 1.5) + pin(6.6, 4.6, 0, '#ffffff')
body = base + [s for _, o in objs for s in o] + pins
minx, miny, maxx, maxy = 120, 10, 830, 540
svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%d %d %d %d" role="img" aria-label="전북대학교 캠퍼스 일러스트">' % (minx, miny, maxx - minx, maxy - miny)
       + poly([P(0, 0, -1.6), P(W, 0, -1.6), P(W, D, -1.6), P(0, D, -1.6)], '#0f241b', 'opacity=".08" transform="translate(0 18)"')
       + ''.join(body) + '</svg>')
open(sys.argv[1], 'w').write(svg)
