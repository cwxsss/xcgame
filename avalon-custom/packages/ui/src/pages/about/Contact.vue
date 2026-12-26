<template>
  <main class="info-page-content trust-page">
    <h1 class="title">联系阿瓦隆在线游戏</h1>
    <p>
      这是由玩家制作的网页版阿瓦隆。如果你对网站、玩法或账号有疑问，或在使用时遇到问题，可以通过“关于”页面公布的
      <a href="https://discord.gg/DR9cEDDNdN" target="_blank" rel="noopener noreferrer">Discord 公开社区</a>联系项目组。
    </p>
    <p>
      反馈问题时，请注明页面地址、当时的操作和问题发生时间。请勿在公开频道发布密码、账号找回链接、进行中对局的身份信息或付款详情。
      如涉及敏感内容，请先向管理员询问私下联系的方式。
    </p>
    <p>
      玩法和身份说明见<router-link to="/zh-cn/wiki/rules/">游戏规则</router-link>和<router-link to="/zh-cn/wiki/roles/">角色介绍</router-link>。
      这是独立的玩家项目，与桌游发行商无关联。更多信息见<router-link to="/zh-cn/about/">关于项目</router-link>和<router-link to="/zh-cn/privacy/">隐私说明</router-link>。
    </p>
  </main>
</template>

<style scoped lang="scss">
@import '@/styles/info-page.scss';
.trust-page {
  max-width: 960px;
}
.trust-page p {
  margin: 0 0 16px;
  line-height: 1.7;
}
</style>
