# 阿瓦隆简体中文词库

界面、百科、指南、语音提示和 AI 新对局使用简体中文。界面代码使用 zh-CN，AI 接口沿用 zh-cn。旧语言前缀只用于兼容外部链接，分享房间时保留原房间 ID、查询参数与锚点。

在 UI 根目录运行 `node scripts/generate-locales.cjs`，分别生成通用、百科、捕手指南三个词典。通用词条位于 `langs/zh_CN`，页面与搜索摘要位于 `langs/pages`。不要在组件中直接导入生成的词典。

新增消息时检查占位符、链接和无障碍标签。运行 `node --test scripts/chinese-locale.test.cjs scripts/language-policy.test.cjs scripts/locale-generation.test.cjs` 验证。
