"""Build the WeChat / Douyin mini-game versions of 蹦蹦快递 from index.html.

usage: python3 tools/build_mini.py [--name 中文名]
  --name  the game's Chinese name shown in game and in share titles (default 蹦蹦快递);
          the WeChat project in Yzhaoha/pogo-post-wechat is built with --name 蹦蹦小邮差
  dist/wechat/   game.js + game.json + project.config.json  (open this folder in 微信开发者工具)
  dist/douyin/   game.js + game.json + project.config.json  (open this folder in 抖音开发者工具)
  mini-preview/  index.html + game.js: the same game.js running in a browser on a fake wx,
                 to check the canvas UI without the IDEs

The game code is the web version's script. Four parts are swapped for mini/*.js:
  prelude.js  stand-ins for window / document / localStorage ... on top of wx / tt
  ui.js       replaces the "UI" section: every panel and button drawn on the canvas
  sdk.js      replaces "SDK / ads" + "input": rewarded video / interstitial ads, touch input
  boot.js     replaces "boot"
"""
import argparse, json, pathlib, re

ap = argparse.ArgumentParser()
ap.add_argument('--name', default='蹦蹦快递')
NAME = ap.parse_args().name

root = pathlib.Path(__file__).resolve().parent.parent
mini = root / 'mini'
html = (root / 'index.html').read_text(encoding='utf-8')

m = re.search(r'<script>\n(\(function\(\)\{.*\}\)\(\);)\n</script>', html, re.S)
assert m, 'main script not found'
js = re.sub(r'/\*TEST\*/.*?/\*ENDTEST\*/', '', m.group(1), flags=re.S)
assert "const BUILD='test';" in js
js = js.replace("const BUILD='test';", "const BUILD='mini';")

def mark(name):
    return '/* ================= %s ================= */' % name

def swap(src, start, end, new):
    a = src.index(mark(start))
    b = src.index(mark(end)) if end else src.rindex('})();')
    return src[:a] + new.rstrip() + '\n' + src[b:]

part = lambda n: (mini / n).read_text(encoding='utf-8')
js = swap(js, 'UI', 'SDK / ads', part('ui.js'))
js = swap(js, 'SDK / ads', 'update', part('sdk.js'))
js = swap(js, 'boot', None, part('boot.js'))
game = part('prelude.js').rstrip() + '\n' + js + '\n})();\n})();\n'
# mini/*.js say 蹦蹦快递; the web text table says 弹簧快递 (only zh is used in the mini build)
game = game.replace('蹦蹦快递', NAME).replace("name:'弹簧快递'", "name:'%s'" % NAME, 1)
# older phone JS engines (and the Douyin IDE's ES5 compile) choke on ?? and ?.
game = game.replace('(GS.cfT??now)', '(GS.cfT!=null?GS.cfT:now)')
for a, b in [
        ('(GS.backdropOrigin??GS.cam.x)', '(GS.backdropOrigin!=null?GS.backdropOrigin:GS.cam.x)'),
        ('!image?.naturalWidth', '!(image&&image.naturalWidth)'),
        ("theme?.[1]||", "(theme&&theme[1])||"),
        ("theme?.[2]||", "(theme&&theme[2])||"),
        ('harborThemes[chapter]?.[3]||', '(harborThemes[chapter]&&harborThemes[chapter][3])||'),
        ('if(art?.naturalWidth)', 'if(art&&art.naturalWidth)'),
        ('GS.finale?.time>=', '(GS.finale&&GS.finale.time)>=')]:
    game = game.replace(a, b)
# wx / tt WebAudio nodes return undefined from connect() (browsers return the target), and the nodes can't be
# patched at runtime, so split every a.connect(b).connect(c) into a.connect(b);b.connect(c)
while True:
    g2 = re.sub(r'([\w$.]+)\.connect\(([\w$.]+)\)\.connect\(', r'\1.connect(\2);\2.connect(', game)
    if g2 == game: break
    game = g2
assert not re.search(r'\.connect\([^()]*\)\.connect', game), 'chained connect() left in game.js'
# wx / tt images only promise width / height (no naturalWidth); for a plain loaded image both are the
# intrinsic size, and every naturalWidth / naturalHeight in the game is read off an image
game = game.replace('.naturalWidth', '.width').replace('.naturalHeight', '.height')
bad = re.findall(r'.{0,30}(?:\?\?|\?\.(?=[A-Za-z_$\[(])).{0,10}', game)
assert not bad, 'newer syntax left in game.js, rewrite it: %r' % bad
# WeChat friend board: the open data context (its own small script; Douyin has no such thing)
opendc = part('open.js')
assert not re.findall(r'\?\?|\?\.(?=[A-Za-z_$\[(])', opendc), 'newer syntax in mini/open.js'

game_json = {'deviceOrientation': 'portrait', 'showStatusBar': False, 'networkTimeout': {'request': 5000}}
projects = {
    'wechat': {'description': NAME, 'projectname': 'bengbeng-kuaidi', 'compileType': 'game', 'appid': 'touristappid',
               'setting': {'urlCheck': False, 'es6': True, 'enhance': True, 'minified': True, 'postcss': False}},
    'douyin': {'description': NAME, 'projectname': 'bengbeng-kuaidi', 'appid': '',
               'setting': {'urlCheck': False, 'es6': True, 'minified': True}},
}
for name, proj in projects.items():
    d = root / 'dist' / name
    d.mkdir(parents=True, exist_ok=True)
    (d / 'game.js').write_text(game, encoding='utf-8')
    gj = dict(game_json)
    if name == 'wechat':
        gj['openDataContext'] = 'openDataContext'
        (d / 'openDataContext').mkdir(exist_ok=True)
        (d / 'openDataContext' / 'index.js').write_text(opendc, encoding='utf-8')
    (d / 'game.json').write_text(json.dumps(gj, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (d / 'project.config.json').write_text(json.dumps(proj, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(name, len(game.encode()), 'bytes ->', d.relative_to(root))

pv = root / 'mini-preview'
pv.mkdir(exist_ok=True)
(pv / 'game.js').write_text(game, encoding='utf-8')
(pv / 'index.html').write_text(part('preview.html'), encoding='utf-8')
(pv / 'open.js').write_text('window.__openDC=function(wx){\n' + opendc + '\n};\n', encoding='utf-8')
print('preview ->', pv.relative_to(root))
