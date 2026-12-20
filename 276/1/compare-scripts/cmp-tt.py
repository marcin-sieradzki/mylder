import json, re, sys, glob, os
# cmp.py <journey>: compares every panel-*.json of the branch against main's, countdowns masked.
j = sys.argv[1]
B = f'/home/user/mylder-verify/268-branch/.verify/branch-268-r1-timetable/{j}'
M = f'/home/user/mylder-verify/268-main/.verify/main-268-r1-timetable/{j}'
mask = lambda s: re.sub(r'~?\d+ min(?! (late|early|forsinket|før))', '<cd>', s)
for f in sorted(glob.glob(B + '/panel-*.json')):
    b = json.load(open(f)); m = json.load(open(M + '/' + os.path.basename(f)))
    print('==', os.path.basename(f))
    for name in sorted(set(b['lists']) | set(m['lists'])):
        bl, ml = b['lists'].get(name, []), m['lists'].get(name, [])
        print(f'  list {name}: branch {len(bl)} rows, main {len(ml)} rows')
        for i in range(max(len(bl), len(ml))):
            x = bl[i] if i < len(bl) else '<none>'; y = ml[i] if i < len(ml) else '<none>'
            if x != y:
                tag = 'countdown-only' if mask(x) == mask(y) else 'DIFF'
                print(f'    [{i}] {tag}\n      B: {x}\n      M: {y}')
    bt = [l for l in b['text'].split('\n') if l.strip()]; mt = [l for l in m['text'].split('\n') if l.strip()]
    import difflib
    d = [l for l in difflib.unified_diff(mt, bt, 'main', 'branch', n=0, lineterm='') if not l.startswith('@@')]
    print('  text diff lines:', len(d))
    for l in d[:40]: print('   ', l)
