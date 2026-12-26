<template>
  <main class="info-page-content trust-page">
    <h1 class="title">隐私与数据处理</h1>
    <p>
      阿瓦隆在线游戏使用账号信息帮助玩家登录、加入房间和保存对局记录与个人资料。注册时需要登录名、电子邮箱和密码，服务器保存密码的哈希值。
      邮箱也用于找回账号。房间和对局记录可能包括玩家操作、聊天消息、评分和成就。其他玩家可以看到部分个人资料和对局信息。
    </p>
    <p>
      浏览器会保存界面和游戏会话所需的设置。网站还集成了 Google Analytics 和 Yandex Metrica，按类别发送有限的使用记录。
      开启语音聊天时，浏览器会请求麦克风权限，你可以在房间内静音或退出语音。赞助功能处理展示捐款和自愿公开的赞助者名称所需的信息。
      请勿在公开资料、房间或聊天中分享敏感个人信息。
    </p>
    <p>
      如需更正、删除个人数据或咨询其他数据问题，请前往<router-link to="/zh-cn/contact/">联系页面</router-link>。
      本站尚未公布经核实的运营者法定名称、邮寄地址和完整的数据保留期限。本页概述可观察到的网站行为，待运营者确认后将更新，目前尚不能作为完整的法律隐私声明。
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
