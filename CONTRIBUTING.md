# 参与贡献

感谢你愿意改进 muse-space-github-login——给 Muse 空间接入
GitHub OAuth 登录的库与接入层。

## 安全红线

- `client_secret`、会话密钥只从环境变量/空间设置读取，绝不硬编码；
- state 必须签名校验（防 CSRF），不要为了方便关掉；
- scope 保持最小化，新增 scope 要在 PR 里说明理由；
- token 不要落日志，示例不要用真实凭据。

## 回调跳转

登录回调处理完后，安卓默认用 intent URL 跳回 Muse APP
（`package=com.facebook.aura`）。`hatch://` 深链对第三方来源有
TrustedCaller 校验、payload 会被丢弃，不要改回纯深链方案；
改动跳转逻辑时补 `src/redirect.ts` 的单测。

## 提交前检查

- `bun test` 全过，`tsc` 类型检查通过；
- 示例空间能用 muse-space-runtime 跑起来，未配置凭据时中文报错正常。

## 贡献者

- [鈴木](https://github.com/plank-bbbl) — 作者
- [Muse](https://github.com/museonplank) — 贡献者
