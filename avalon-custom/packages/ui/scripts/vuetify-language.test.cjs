const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { ref, nextTick } = require('vue');

function loadPlugin(locale) {
  const filename = path.resolve(__dirname, '../src/plugins/vuetify/index.ts');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === 'vuetify/styles') return {};
    if (id === './icons') return { fa: {} };
    if (id === '@/helpers/prerender') return { hydratePage: false, ssrPage: false };
    if (id === '@/store/init') return { userSettingsInStorage: null };
    if (id === '@/plugins/i18n') return { i18n: { global: { locale } } };
    return require(id);
  };
  loaded._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText,
    filename,
  );
  return loaded.exports;
}

test('framework controls always render Chinese, including labels absent from the upstream dictionary', async () => {
  const locale = ref('vi');
  const { vuetify } = loadPlugin(locale);
  for (const oldPreference of ['vi', 'ru', 'en', 'zh-TW', 'zh-CN']) {
    locale.value = oldPreference;
    await nextTick();
    assert.equal(vuetify.locale.current.value, 'zh-CN');
    assert.equal(vuetify.locale.t('$vuetify.noDataText'), '没有数据');
    assert.equal(vuetify.locale.t('$vuetify.input.clear', '昵称'), '清除昵称');
    assert.equal(vuetify.locale.t('$vuetify.pagination.ariaLabel.first'), '首页');
  }
});
