const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS' } });
const { gameStageLabel } = require('../src/helpers/game-stage-label.ts');
test('decision and board stages share translated game labels', () => {
  assert.equal(gameStageLabel('selectTeam'), 'team building');
  assert.equal(gameStageLabel('votingForTeam'), 'voting');
  assert.equal(gameStageLabel('onMission'), 'mission');
  assert.equal(gameStageLabel('checkLoyalty'), 'check loyalty');
  assert.equal(gameStageLabel('unrecognized'), 'stage');
});

function compileTemplateForTest(filename) {
  const fs = require('node:fs');
  const ts = require('typescript');
  const { parse, compileTemplate } = require('@vue/compiler-sfc');
  const { descriptor } = parse(fs.readFileSync(filename, 'utf8'));
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename,
    id: 'stage-test',
    ssr: true,
    ssrCssVars: [],
    compilerOptions: { isCustomElement: () => true },
  });
  assert.deepEqual(compiled.errors, []);
  const exports = {};
  new Function(
    'require',
    'exports',
    ts.transpileModule(compiled.code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  )(require, exports);
  return exports.ssrRender;
}

test('team voting renders the waiting count through the global translation helper', async () => {
  const vue = require('vue');
  const { renderToString } = require('@vue/server-renderer');
  const ssrRender = compileTemplateForTest(require.resolve('../src/components/view/board/game/Game.vue'));
  for (const waiting of [5, 1, 2]) {
    const progress = waiting === 2 ? 'Voted 3/5 · AI 1/1' : '';
    const app = vue.createSSRApp({
      ssrRender,
      setup: () => ({
        gameState: {
          stage: 'votingForTeam',
          features: {},
          history: [],
          settings: { players: { good: 3, evil: 2 } },
          addonsData: {},
          vote: 0,
        },
        stateManager: { viewMode: vue.ref('live') },
        displayMissions: [],
        actionStatus: { text: 'Vote now', isMine: true, waiting, progress },
        stageText: 'voting',
        inGamePanel: true,
        visibleHistory: undefined,
        roomState: {},
      }),
    });
    app.config.globalProperties.$t = (key, args) =>
      key === 'game.actionWaitingCount' ? `Waiting for ${args.count}` : key;
    const html = await renderToString(app);
    assert.match(html, /Vote now/);
    assert.equal(html.includes('Waiting for 5'), waiting === 5);
    if (progress) {
      assert.ok(html.includes(progress));
      assert.ok(!html.includes('Waiting for 2'));
    }
    assert.match(html, /InGamePanel/);
  }
});

test('private-decision cards distinguish discussion preferences from chosen actions in every locale', async () => {
  const vue = require('vue');
  const { renderToString } = require('@vue/server-renderer');
  const ssrRender = compileTemplateForTest(require.resolve('../src/components/view/board/modules/AiPrivateDecision.vue'));
  for (const locale of ['en', 'ru', 'zh_TW', 'zh_CN', 'es', 'pt', 'vi']) {
    const messages = require(`../src/i18n/langs/${locale}/aiArena.ts`).default;
    assert.ok(messages.teamDiscussion && messages.preferredTeam, `missing discussion labels in ${locale}`);
    for (const stage of ['discussion', 'selectTeam']) {
      const app = vue.createSSRApp({
        ssrRender,
        setup: () => ({
          name: 'Bot',
          preview: true,
          avatar: undefined,
          decision: { seat: 1, mission: 1, stage, choice: '1, 2' },
          gameStageLabel,
        }),
      });
      app.config.globalProperties.$t = (key) => messages[key.replace('aiArena.', '')] || key;
      const html = await renderToString(app);
      assert.ok(html.includes(stage === 'discussion' ? messages.preferredTeam : messages.chosenAction));
      assert.ok(html.includes(stage === 'discussion' ? messages.teamDiscussion : 'game.team building'));
    }
  }
});
