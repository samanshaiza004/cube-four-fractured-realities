#!/bin/sh
# Assemble the game page from src/ into site/index.html (what Netlify serves).
set -e
cd "$(dirname "$0")"
python3 - <<'PY'
src = lambda f: open('src/' + f).read()
out = (src('head.html').replace('__COVER__', 'poster.jpg') + src('three.html') + src('models.html')
       + '<script>\n' + src('competition.js') + '\n' + src('competition-ai.js') + '\n' + src('game.js') + '\n</script></body></html>\n')
open('site/index.html', 'w').write(out)
print('site/index.html', len(out), 'bytes')
PY
