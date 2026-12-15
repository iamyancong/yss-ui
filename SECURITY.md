# 安全策略 (Security Policy)

> **English summary:** Do not report vulnerabilities via public issues, PRs or discussions. Use [GitHub private vulnerability reporting](https://github.com/iamyancong/yss-ui/security/advisories/new) and include the affected package/version, vulnerability type, minimal reproduction and known mitigations. Maintainers acknowledge reports within 3 working days, publish a fix with a changelog entry, and credit the reporter in a GitHub Security Advisory (with consent). Only the latest minor of each package is supported; dependency updates are tracked by Dependabot. The full policy in Chinese follows below.

## 支持的版本

安全修复只发布在各包的最新 minor 版本上，请先升级到最新版本再确认问题是否仍然存在。

| 包 | 受支持版本 |
| --- | --- |
| `@yss-ui/components` | 最新 minor（`npm view @yss-ui/components version`） |
| `@yss-ui/hooks` / `@yss-ui/utils` / `@yss-ui/theme` | 最新 minor |
| `@yss-ui/create` / `create-yss-app` | 最新 minor |
| `@yss-ui/skills` / `@yss-ui/skills-cli` / `@yss-ui/mcp` | 最新 minor |

## 报告漏洞

**请不要通过公开 Issue、PR 或讨论区报告安全漏洞。**

请通过 GitHub 私密漏洞报告提交：[Report a vulnerability](https://github.com/iamyancong/yss-ui/security/advisories/new)。

报告中请尽量包含：

- 受影响的包与版本；
- 漏洞类型与影响（例如 XSS、凭据泄露、原型污染、依赖投毒）；
- 最小复现步骤或 PoC；
- 已知的缓解方式（如有）。

请勿在报告中附带真实的内网地址、账号、令牌或业务数据，必要时使用脱敏后的示例。

## 处理流程

1. 维护者会在 **3 个工作日内** 确认收到报告；
2. 确认问题后评估影响范围并修复，修复版本发布到 npm 后同步更新对应包的更新日志；
3. 修复发布前请勿公开漏洞细节；发布后会在 GitHub Security Advisory 中致谢报告者（如你同意）。

## 依赖安全

仓库通过 Dependabot 跟踪依赖更新（见 `.github/dependabot.yml`）。第三方依赖自身的漏洞请优先报告给对应上游项目；如果该漏洞经由 YSS UI 的公开 API 可被利用，也欢迎按上述方式告知我们。
