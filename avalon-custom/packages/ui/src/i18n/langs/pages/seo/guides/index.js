const pages = require('./zh-CN');
module.exports = Object.fromEntries(Object.entries(pages).map(([id, page]) => [id, { 'zh-CN': page }]));
