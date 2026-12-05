'use strict';

// Browser evidence capture for the built CUBE page. No runtime dependency is
// added to the game: install/use Playwright in the caller's environment.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');

function parseArgs(argv) {
  const args = { seed: '602', out: path.join(os.tmpdir(), 'cube-playtest'), url: '', help: false };
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i + 1];
    if (argv[i] === '--seed' && value) { args.seed = value; i++; }
    else if (argv[i] === '--out' && value) { args.out = value; i++; }
    else if (argv[i] === '--url' && value) { args.url = value; i++; }
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
  }
  return args;
}

function usage() {
  return [
    'Usage: node scripts/playtest-browser.cjs [options]',
    '',
    'Options:',
    '  --out <directory>  Evidence output directory (default: /tmp/cube-playtest)',
    '  --url <url>        Use an already-running local game instead of serving site/',
    '  --seed <seed>      Seed for the development run (default: 602)',
    '  --help             Show this help',
    '',
    'Requires Playwright and an installed Chromium browser. Without --url, the',
    'script serves the existing site/ build on an ephemeral localhost port.'
  ].join('\n');
}

function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core', '@playwright/test'].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const loaded = require(candidate);
      if (loaded.chromium) return loaded;
    } catch { /* Try the next supported package name. */ }
  }
  return null;
}

function contentType(file) {
  return ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' })[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

async function startStaticServer() {
  const server = http.createServer((request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
    catch { response.writeHead(400).end('Bad URL'); return; }
    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(SITE, '.' + pathname);
    if (!file.startsWith(SITE + path.sep) && file !== path.join(SITE, 'index.html')) {
      response.writeHead(403).end('Forbidden'); return;
    }
    fs.readFile(file, (error, data) => {
      if (error) { response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found'); return; }
      response.writeHead(200, { 'content-type': contentType(file), 'cache-control': 'no-store' });
      response.end(data);
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' };
}

async function snapshotState(page) {
  return page.evaluate(() => {
    const state = window.__CUBE_DEV__?.getState?.();
    if (!state) return null;
    return {
      seed: state.seed,
      phase: state.phase,
      tournament: state.tournament,
      tick: state.tick,
      preparationTicks: state.preparation?.ticksRemaining,
      player: state.contestants.find(contestant => contestant.isPlayer)?.id || null,
      contestants: state.contestants.map(contestant => ({
        id: contestant.id,
        status: contestant.status,
        hp: contestant.hp,
        lives: contestant.lives,
        companions: contestant.companions.length,
        equipment: Object.values(contestant.equipment).filter(Boolean).length
      })),
      round: state.tournamentState?.round || null,
      squads: state.tournamentState?.squads?.map(squad => ({
        contestantId: squad.contestantId,
        fighters: squad.fighters.length,
        status: squad.status,
        positionId: squad.positionId
      })) || []
    };
  });
}

function stateProgressKey(state) {
  return [state?.phase, state?.tournament, state?.tick, state?.preparation?.ticksRemaining,
    state?.tournamentState?.round, state?.championId].join(':');
}

async function completeCircuitInBrowser(page, trace) {
  let state = await snapshotState(page);
  const circuitTournaments = await page.evaluate(() => window.__CUBE_DEV__.getState().rules.circuitTournaments);
  const maxRounds = await page.evaluate(() => window.__CUBE_DEV__.getState().rules.roundsPerTournament);
  const maxSteps = circuitTournaments * (maxRounds + 2) + circuitTournaments + 5;
  const tournamentOutcomes = [];
  let steps = 0;

  while (state?.phase !== 'complete' && steps < maxSteps) {
    steps++;
    const beforeKey = stateProgressKey(state);
    const beforePhase = state.phase;
    const beforeTournament = state.tournament;
    if (state.phase === 'preparation') {
      const player = state.contestants.find(contestant => contestant.id === state.player);
      // The game automatically starts the next match after a brief spectator
      // handoff when the player is eliminated. Let that transition finish
      // before using the same deterministic dev clock.
      if (!player || player.status !== 'active' || player.lives <= 0) {
        await page.waitForTimeout(1050);
        state = await snapshotState(page);
        if (state.phase !== 'preparation') {
          trace.steps.push({ name: 'automatic-post-elimination-transition', state });
          continue;
        }
      }
      const ticks = await page.evaluate(() => window.__CUBE_DEV__.getState().preparation?.ticksRemaining || 60);
      trace.steps.push({ name: 'advance-preparation', tournament: state.tournament + 1, ticks });
      await page.evaluate(count => window.__CUBE_DEV__.advanceTime(count), ticks);
    } else if (state.phase === 'tournament') {
      const playerSquad = state.squads.find(squad => squad.contestantId === state.player);
      if (playerSquad?.status === 'eliminated') {
        // The actual game loop owns spectator pacing after a player knockout.
        // Let its bounded resolve timer advance the other three squads.
        trace.steps.push({ name: 'wait-for-spectator-ai-round', tournament: state.tournament, round: state.round });
      } else {
        trace.steps.push({ name: 'resolve-ai-squad-round', tournament: state.tournament, round: state.round });
        await page.evaluate(() => window.__CUBE_DEV__.resolveRound());
      }
    } else {
      throw new Error('Unexpected circuit phase ' + state.phase + ' at step ' + steps + '.');
    }

    await page.waitForFunction(previous => {
      const current = window.__CUBE_DEV__?.getState?.();
      if (!current) return false;
      return [current.phase, current.tournament, current.tick, current.preparation?.ticksRemaining,
        current.tournamentState?.round, current.championId].join(':') !== previous;
    }, beforeKey, { timeout: 8000 });
    state = await snapshotState(page);
    if (beforePhase === 'tournament' && state.phase !== 'tournament') {
      const outcome = await page.evaluate(() => {
        const current = window.__CUBE_DEV__.getState();
        const result = current.lastTournament;
        return result ? {
          number: result.number,
          winnerId: result.winnerId,
          reason: result.reason,
          placements: result.results.map(entry => ({ contestantId: entry.contestantId,
            remainingHp: entry.remainingHp, maxHp: entry.maxHp, ratio: entry.ratio, survived: entry.survived }))
        } : null;
      });
      if (outcome && outcome.number === beforeTournament) tournamentOutcomes.push(outcome);
      trace.steps.push({ name: 'tournament-transition', state, outcome });
    }
  }

  if (state?.phase !== 'complete') {
    throw new Error('Circuit did not complete within ' + maxSteps + ' bounded state transitions; last state: ' + JSON.stringify(state));
  }
  const final = await page.evaluate(() => {
    const current = window.__CUBE_DEV__.getState();
    return { phase: current.phase, tournament: current.tournament, championId: current.championId,
      playerId: current.contestants.find(contestant => contestant.isPlayer)?.id || null,
      standings: current.contestants.map(contestant => ({ id: contestant.id, status: contestant.status,
        lives: contestant.lives, tournamentWins: contestant.standings.tournamentWins,
        points: contestant.standings.points, placements: contestant.standings.placements })) };
  });
  trace.circuit = { steps, maxSteps, tournamentOutcomes, final };
  trace.steps.push({ name: 'circuit-completed', final });
  return final;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { process.stdout.write(usage() + '\n'); return; }

  const playwright = loadPlaywright();
  if (!playwright) {
    process.stderr.write('Playwright was not found. Install it in this environment or set PLAYWRIGHT_MODULE to its module path.\n');
    process.stderr.write('No dependency was added. Example: npm install --no-save playwright\n');
    process.exitCode = 2;
    return;
  }
  if (!fs.existsSync(path.join(SITE, 'index.html'))) {
    throw new Error('site/index.html is missing. Run ./build.sh first.');
  }

  const outDir = path.resolve(args.out);
  fs.mkdirSync(outDir, { recursive: true });
  let server = null;
  let baseUrl = args.url;
  if (!baseUrl) {
    const local = await startStaticServer();
    server = local.server;
    baseUrl = local.url;
  }

  const trace = {
    startedAt: new Date().toISOString(),
    url: baseUrl,
    seed: args.seed,
    outputDirectory: outDir,
    browser: null,
    steps: [],
    screenshots: [],
    layoutChecks: [],
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    status: 'running'
  };
  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true,
      args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
    trace.browser = await browser.version();
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    page.on('console', message => {
      if (message.type() === 'error') trace.consoleErrors.push(message.text());
      else if (message.type() === 'warning') trace.consoleWarnings.push(message.text());
    });
    page.on('pageerror', error => trace.pageErrors.push(error.stack || error.message));
    page.on('requestfailed', request => trace.failedRequests.push({ url: request.url(), error: request.failure()?.errorText || 'request failed' }));

    const gameUrl = new URL(baseUrl);
    gameUrl.searchParams.set('dev', '1');
    gameUrl.searchParams.set('seed', args.seed);
    await page.goto(gameUrl.toString(), { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__CUBE_DEV__?.getState?.()), null, { timeout: 30000 });
    await page.waitForTimeout(1800);
    const prepState = await snapshotState(page);
    trace.steps.push({ name: 'seeded-preparation-loaded', state: prepState });
    await page.locator('#devPanel').screenshot({ path: path.join(outDir, 'playtest-dev-state.png') }).catch(() => {});
    await page.locator('#devPanel').evaluate(panel => panel.classList.add('hidden'));
    await page.screenshot({ path: path.join(outDir, 'cube-preparation-1920x1080.png'), fullPage: false });
    trace.screenshots.push({ file: 'cube-preparation-1920x1080.png', width: 1920, height: 1080, phase: 'preparation' });

    await page.evaluate(() => window.__CUBE_DEV__.advanceTime(60));
    await page.waitForFunction(() => window.__CUBE_DEV__?.getState?.().phase === 'tournament', null, { timeout: 15000 });
    await page.waitForTimeout(500);
    const matchState = await snapshotState(page);
    trace.steps.push({ name: 'entered-first-tournament', state: matchState });

    // Use the rendered command button so this verifies a real UI-to-domain action.
    // Keep the developer panel hidden while the rendered command is clicked;
    // an overlay must not intercept the same control a player would use.
    const readCommand = page.locator('[data-battle-control="Read"]');
    const cubeCommand = page.locator('[data-battle-control="Cube power"]');
    let action = 'Read';
    if (!(await readCommand.count()) || !(await readCommand.isEnabled())) action = 'Cube power';
    const actionButton = action === 'Read' ? readCommand : cubeCommand;
    if (await actionButton.count() && await actionButton.isEnabled()) {
      await actionButton.click();
      await page.waitForTimeout(900);
      trace.steps.push({ name: 'used-rendered-command', command: action, state: await snapshotState(page) });
    } else {
      trace.steps.push({ name: 'command-unavailable', command: action, state: await snapshotState(page) });
    }
    await page.locator('#devPanel').evaluate(panel => panel.classList.add('hidden'));

    const sizes = [
      { width: 1920, height: 1080, name: '1920x1080' },
      { width: 1280, height: 720, name: '1280x720' },
      { width: 844, height: 390, name: '844x390-mobile-landscape' }
    ];
    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.waitForTimeout(250);
      const targetBounds = await page.locator('#targets button').evaluateAll(buttons => buttons.map(button => {
        const rect = button.getBoundingClientRect();
        return { name: button.querySelector('.enemy-name')?.textContent || '', left: rect.left, right: rect.right,
          top: rect.top, bottom: rect.bottom };
      }));
      const overflow = targetBounds.filter(rect => rect.left < -1 || rect.right > size.width + 1);
      const collisions = [];
      for (let first = 0; first < targetBounds.length; first++) {
        for (let second = first + 1; second < targetBounds.length; second++) {
          const a = targetBounds[first], b = targetBounds[second];
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 2 && overlapY > 2) collisions.push({ first: a.name, second: b.name, overlapX, overlapY });
        }
      }
      trace.layoutChecks.push({ viewport: size.name, targetBounds, horizontalOverflow: overflow, cardCollisions: collisions });
      if (overflow.length) throw new Error('Enemy target cards overflow the ' + size.name + ' viewport: ' + JSON.stringify(overflow));
      if (collisions.length) throw new Error('Enemy target cards collide at ' + size.name + ': ' + JSON.stringify(collisions));
      const file = 'cube-tournament-' + size.name + '.png';
      await page.screenshot({ path: path.join(outDir, file), fullPage: false });
      trace.screenshots.push({ file, width: size.width, height: size.height, phase: 'tournament', state: await snapshotState(page) });
    }

    await completeCircuitInBrowser(page, trace);

    trace.finishedAt = new Date().toISOString();
    trace.status = trace.pageErrors.length || trace.consoleErrors.length ? 'completed-with-errors' : 'completed';
  } catch (error) {
    trace.finishedAt = new Date().toISOString();
    trace.status = 'failed';
    trace.failure = error.stack || error.message;
    throw error;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(resolve => server.close(resolve));
    fs.writeFileSync(path.join(outDir, 'playtest-trace.json'), JSON.stringify(trace, null, 2) + '\n');
    process.stdout.write(JSON.stringify({ status: trace.status, outputDirectory: outDir,
      screenshots: trace.screenshots.map(entry => entry.file),
      finalPhase: trace.circuit?.final?.phase || null,
      championId: trace.circuit?.final?.championId || null,
      tournamentOutcomes: trace.circuit?.tournamentOutcomes?.length || 0,
      consoleErrors: trace.consoleErrors.length, pageErrors: trace.pageErrors.length }, null, 2) + '\n');
  }
}

main().catch(error => {
  process.stderr.write((error.stack || error.message) + '\n');
  process.exitCode = 1;
});
