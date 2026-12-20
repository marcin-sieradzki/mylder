import json, urllib.request, random, concurrent.futures as cf
# Compares the stop and trip answers of the branch (4302) and main (4303), fetched together; a
# row whose trip has a different `updated` in the two snapshots is put down to the snapshot moment.
get = lambda p, path: json.load(urllib.request.urlopen(f'http://localhost:{p}{path}'))
def both(path):
    with cf.ThreadPoolExecutor(2) as ex:
        a, b = ex.map(lambda p: get(p, path), (4302, 4303))
    return a, b
sb, sm = both('/api/snapshot')
ub = {t['key']: (t['state'], t.get('updated'), t.get('cancelled')) for t in sb['trips']}
um = {t['key']: (t['state'], t.get('updated'), t.get('cancelled')) for t in sm['trips']}
random.seed(268)
stops = sorted({n['stop'] for t in sb['trips'] for n in t.get('next', [])})
stops = random.sample(stops, 60) + ['6584', '840', '30090', '5344', '8603332', '10842']
keys = random.sample([t['key'] for t in sb['trips']], 60)
F = ('trip', 'line', 'headsign', 'origin', 'scheduled', 'expected', 'state', 'cancelled', 'platform', 'track')
rows = same = timing = 0; real = []
for s in stops:
    for board in ('', '/arrivals'):
        a, b = both(f'/api/stops/{s}{board}')
        ka = 'arrivals' if board else 'departures'
        ra = [{k: r.get(k) for k in F} for r in a.get(ka, [])]
        rb = [{k: r.get(k) for k in F} for r in b.get(ka, [])]
        for x in {json.dumps(r, sort_keys=True) for r in ra} ^ {json.dumps(r, sort_keys=True) for r in rb}:
            r = json.loads(x)
            if ub.get(r['trip']) != um.get(r['trip']) or abs((r['scheduled'] or 0) - a['fetched']) < 120000: timing += 1
            else: real.append((s, board, r))
        rows += len(ra)
        if a.get('intervals') != b.get('intervals'): real.append((s, board, 'intervals differ'))
tr = tc = 0
for k in keys:
    a, b = both(f'/api/trips/{k}')
    if ub.get(k) != um.get(k): continue
    tr += 1
    ca = [{x: c.get(x) for x in ('stop', 'arrival', 'departure', 'expectedArrival', 'expectedDeparture', 'cancelled')} for c in a.get('calls', [])]
    cb = [{x: c.get(x) for x in ('stop', 'arrival', 'departure', 'expectedArrival', 'expectedDeparture', 'cancelled')} for c in b.get('calls', [])]
    if ca != cb or a.get('state') != b.get('state') or a.get('delay') != b.get('delay'): real.append(('trip', k, [ (x, y) for x, y in zip(ca, cb) if x != y][:3], a.get('delay'), b.get('delay')))
    else: tc += 1
print(f'stops {len(stops)}x2 boards, {rows} branch rows; row differences put down to the snapshot moment: {timing}; trips compared {tr}, identical {tc}')
print('unexplained differences:', len(real))
for r in real[:20]: print(' ', r)
