import { GitHubLoginButton } from "muse-space-github-login/client";
import { api } from "./api";

export function App() {
  return (
    <main style={{ padding: 24, maxWidth: 480, margin: "0 auto" }}>
      <h1>GitHub 登录示例</h1>
      <p>最小示例空间：用 GitHub 账号登录后显示头像和昵称，可退出。</p>
      <p>
        登录回调处理完（成功或失败）会自动跳回 Muse 安卓 APP
        （com.facebook.aura）；桌面/iOS 不跳转，留在页面看结果。
        自动跳转被浏览器拦下时，点「返回 Muse」按钮手动跳。
      </p>
      <GitHubLoginButton
        api={api}
        // 以下都是默认值，写出来方便改：关自动跳转传 autoRedirect={false}
        appPackage="com.facebook.aura"
        appScheme="hatch"
        autoRedirect
        redirectDelayMs={800}
      />
    </main>
  );
}
