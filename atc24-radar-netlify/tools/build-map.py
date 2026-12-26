"""Wandelt die Kartendaten (Text/JSON/SVG) von atc24radar in JSON in Stud-Koordinaten um.
Aufruf: python3 -I tools/build-map.py <pfad-zum-atc24radar-repo> src/web/public/data
Es wird nur gelesen; aus dem fremden Repo wird nichts ausgeführt."""
import json, math, re, sys, xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
ID = (1, 0, 0, 1, 0, 0)

def mul(m, n):
    a, b, c, d, e, f = m; A, B, C, D, E, F = n
    return (a*A + c*B, b*A + d*B, a*C + c*D, b*C + d*D, a*E + c*F + e, b*E + d*F + f)

def transform(s):
    m = ID
    for name, args in re.findall(r'(\w+)\s*\(([^)]*)\)', s or ''):
        v = [float(x) for x in re.split(r'[\s,]+', args.strip())]
        if name == 'matrix': t = tuple(v)
        elif name == 'translate': t = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif name == 'scale': t = (v[0], 0, 0, v[-1], 0, 0)
        elif name == 'rotate' and len(v) == 1:
            r = math.radians(v[0]); t = (math.cos(r), math.sin(r), -math.sin(r), math.cos(r), 0, 0)
        else: raise ValueError(name)
        m = mul(m, t)
    return m

def svg(path):
    paths, texts = [], []
    def walk(el, m):
        tag = el.tag.split('}')[-1]
        if tag in ('defs', 'marker', 'namedview'): return
        if 'display:none' in (el.get('style') or ''): return
        m = mul(m, transform(el.get('transform')))
        if tag == 'path' and el.get('d'):
            paths.append({'m': [round(x, 6) for x in m], 'd': el.get('d')})
        if tag == 'text':
            span = next((c for c in el if c.tag.endswith('tspan')), el)
            label = ''.join(el.itertext()).strip()
            x, y = float((span.get('x') or el.get('x') or '0').split()[0]), float((span.get('y') or el.get('y') or '0').split()[0])
            a, b, c, d, e, f = m
            if label: texts.append({'t': label, 'x': round((a*x + c*y + e)*100), 'y': round((b*x + d*y + f)*100), 'r': round(math.atan2(b, a), 4)})
            return
        for c in el: walk(c, m)
    walk(ET.parse(path).getroot(), ID)
    return paths, texts

coast, _ = svg(f'{src}/public/assets/coast.svg')
bounds, labels = svg(f'{src}/public/assets/boundaries.svg')
json.dump({'coast': coast, 'boundaries': bounds, 'labels': labels}, open(f'{out}/map.json', 'w'), separators=(',', ':'))

rows = re.findall(r"\['airport' => '(\w+)', 'runway' => '(\w+)', 'x' => ([-\d.]+), 'y' => ([-\d.]+), 'hdg' => ([\d.]+)",
                  open(f'{src}/inc/replay-runway-thresholds.php').read())
runways = [{'airport': a, 'id': r.zfill(2) if r.isdigit() else r.zfill(3), 'x': round(float(x)*100), 'y': round(float(y)*100), 'hdg': float(h)} for a, r, x, y, h in rows]
# Korrektur: die Quelle nennt ILAR "27", der Kurs (244°) und ptfs-navdata ergeben Bahn 24.
for r in runways:
    if r['airport'] == 'ILAR' and r['id'] == '27': r['id'] = '24'
json.dump(runways, open(f'{out}/runways.json', 'w'), separators=(',', ':'))

layouts = json.load(open(f'{src}/public/assets/maps/airport-layouts.json'))
ground = {}
for icao, ap in layouts['airports'].items():
    w = ap.get('chart', {}).get('world')
    if not w: continue
    pt = lambda x, y: [round((w['a']*x + w['c']*y + w['e'])*100), round((w['b']*x + w['d']*y + w['f'])*100)]
    el = ap['elements']
    shapes = lambda k: [{'p': [pt(*p) for p in s['points']], 'c': bool(s.get('closed'))} for s in el.get(k, []) if s.get('points')]
    ground[icao] = {'pavements': shapes('pavements'), 'aprons': shapes('aprons'), 'taxiways': shapes('taxiwayLines'),
                    'labels': [{'k': l['kind'], 't': l['text'], 'p': pt(l['x'], l['y'])} for l in el.get('labels', [])]}
json.dump(ground, open(f'{out}/ground.json', 'w'), separators=(',', ':'))
print('coast', len(coast), 'boundaries', len(bounds), 'labels', len(labels), 'runways', len(runways), 'ground', len(ground))
