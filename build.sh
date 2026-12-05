#!/bin/sh
# Assemble the game page from src/ into site/index.html (what Netlify serves).
set -e
cd "$(dirname "$0")"
python3 - <<'PY'
src = lambda f: open('src/' + f).read()
modules = ('competition.js', 'competition-ai.js', 'room-session.js', 'local-transport.js', 'peerjs-transport.js', 'game.js')
game_scripts = ''.join(
    '<script>\n' + (('(function () {\n' + src(module) + '\n})();')
                    if module in ('local-transport.js', 'peerjs-transport.js') else src(module))
    + '\n</script>\n'
    for module in modules
)
out = (src('head.html').replace('__COVER__', 'poster.jpg') + src('three.html') + src('models.html')
       + game_scripts + '</body></html>\n')
open('site/index.html', 'w').write(out)
print('site/index.html', len(out), 'bytes')
PY
