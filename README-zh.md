# dsh-auth-url

> DeepSeek Harness 第三方社区插件 —— 非 DeepSeek 官方产品，MIT 许可。
> 中文名：**DSH 鉴权地址**；英文名：**DSH Auth URL**。

把当前运行中的 DeepSeek Harness Web GUI 的**合法带 token 地址**交给 agent 和
正在使用该 GUI 的人：

- **`gui_auth_url`**（agent 工具）：返回当前 Host 进程这一份真正的鉴权地址。
- **`/auth-url`**（人类斜杠命令）：在对话里返回同一个地址，不打开浏览器。

本仓库是原 `NingYuanLee/dsh-gui-auth-url` v0.8.3 的**精简衍生版**：只保留只读的
地址获取能力，原插件的「按会话隔离的临时实例」相关功能已移除。
原作者：**NingYuanLee**。

## 要解决的问题

`dsh --profile web` 每个进程随机生成一个启动令牌，只打印一次：

```text
dsh web: http://127.0.0.1:3080/?token=...
```

桌面版自己起 Host 进程，**从不打印这一行**，所以外部浏览器或自动化工具直接访问
`http://127.0.0.1:<port>/` 会得到：

```text
401 dsh web authentication required; reopen the URL printed by dsh web.
```

## 工作原理

插件运行在 Host 进程内，调用官方公开的 `connection.authenticatedUrl(baseUrl)`——
也就是 `dsh web` 打印那行 URL 时用的同一个方法。它不读取
`$DSH_HOME/.credentials.yaml` 里的签名密钥，也不伪造 Cookie，因此拿到的是真正的
第一方会话。

基础地址按 `webApp.getAdvertisedUrl()` → `webServer.getOrigin()` → 协议+回环端口
顺序解析。除配置恰好 `allowPublic: true` 外，主机必须是回环地址
（`127.0.0.0/8`、`localhost`、`::1`）；返回的 URL 必须与该源一致，且恰好带一个
`token`。

## 安装

```bash
# 直接从 GitHub 安装（推荐）
dsh plugin --profile web add github:Lazyb0x/dsh-auth-url
# 或在克隆下来的仓库目录里：
dsh plugin --profile web add .
# 或发布到 npm 后：
dsh plugin --profile web add dsh-auth-url
```

安装后重启 DeepSeek Harness。

### 更新

重新执行同一条 `dsh plugin --profile web add ...` 即可拿到更新的提交；需要固定版本时用 tag：

```bash
dsh plugin --profile web add github:Lazyb0x/dsh-auth-url#v0.1.0
```

仓库地址：<https://github.com/Lazyb0x/dsh-auth-url>

## 使用

`gui_auth_url` 无参数，返回：

```json
{
  "url": "http://127.0.0.1:3080/?token=...",
  "origin": "http://127.0.0.1:3080",
  "protocol": "http:",
  "host": "127.0.0.1",
  "port": "3080",
  "secure": false
}
```

模型看到的是 `url`，程序化调用可读取其余字段。`/auth-url` 命令返回同一段 `url`：
在对话里会渲染成带「复制链接 / 打开」的卡片；空白会话没有对话记录，则弹出可关闭的地址浮层。

## 配置

| 键 | 默认值 | 含义 |
|---|---|---|
| `allowPublic` | `false` | 允许把启动令牌贴到非回环的广告主机上。回环桌面 profile 不要打开。 |

```yaml
- id: auth-url
  config:
    allowPublic: false
```

## 安全

- URL 含本进程的临时启动令牌，等价于一次已登录会话，只在 Host 进程存活期间有效。
- 不要写入日志、提交仓库或发到聊天里；需要时重新调用工具，重启即失效。
- 插件不读取 `.credentials.yaml`，也不生成 Cookie。
- 非回环地址默认拒绝；打开 `allowPublic: true` 会把令牌的读者范围扩大到该主机，
  而 TLS 并不会缩小这个范围。

## 兼容性

| 项 | 值 |
|---|---|
| dsh | `>=0.2.1-rc.2 <0.3.0-0 \|\| >=0.2.2-0 <0.3.0-0` |
| Node | `>=22.19.0` |
| 所需 Host 服务 | `connection`；没有 Web GUI 的 profile 会给出明确错误 |

## 开发

```bash
npm run check       # 语法检查
npm test            # 单元测试（node:test，无外部依赖）
npm run check:pack  # 校验发布包内容
npm run release -- patch|minor|major   # 发版辅助
```

## 许可

MIT。原作者与版权持有人：**NingYuanLee**；本精简衍生版的修改部分版权：**Lazyb0x**
（Copyright © 2026）。详见 [LICENSE](LICENSE)。
