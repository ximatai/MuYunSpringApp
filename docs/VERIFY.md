# 验证

无需数据库的快速验证：

```bash
./gradlew test
npm ci --prefix app-web
npm run build --prefix app-web
```

Gradle 命令会验证 Demo 静态模型的表/字段契约、Service 能力组合和 Web 模块投影边界；前端命令会验证已发布 npm 包的类型与打包消费。它们都不需要启动 PostgreSQL，但前端要求 Node.js `>=22.23.0`。

运行态验证需要 PostgreSQL：

```bash
./scripts/dev-local.sh --web
```

验证未发布的前端平台包时，先建立 npm link，然后使用 `./scripts/dev-local.sh --web-linked`；它不会重装 `app-web` 依赖。

首次启动等待平台初始化完成并输出端点目录；后端 API 为 `http://127.0.0.1:8081/api`，Todo 前端为 `http://127.0.0.1:5174`。后端根路径返回 `404` 属于预期行为，因为样板未声明根路径业务接口。平台会按 development 模式初始化 schema。

首次启动会用 `muyun.initial-admin.initial-password` 创建用户名为 `admin` 的初始化管理员。示例中的 `admin123` 只用于本地验证；共享或生产环境应通过 `MUYUN_INITIAL_ADMIN_INITIAL_PASSWORD` 注入强密码。该配置不会重置已存在管理员的密码。

用平台管理员创建两个启用的租户。在「待办事项」中选择第一个租户，新增待办并切换完成状态，再在「待办管理」里选择同一租户查回。切换到第二个租户，确认看不到第一组数据。租户用户经应用开通和授权后，登录时填写租户别名。两个待办入口应直接使用该用户的租户。

验证完成后停止应用，数据库容器可按需要保留。仅在需要重置本地开发数据时执行 `docker compose down -v`：该命令会删除 PostgreSQL 数据卷，数据不可恢复。

## 可选演示「待办跟进」

在本地启动前后端并完成平台管理员的首次改密。在项目根目录运行安装脚本，从终端安全输入改后的密码。以下示例使用 Bash，脚本通过本地应用的公开 API 创建配置。

```bash
read -rsp "平台管理员密码 " MUYUN_APP_DEMO_ADMIN_PASSWORD
echo
MUYUN_APP_DEMO_ADMIN_PASSWORD="$MUYUN_APP_DEMO_ADMIN_PASSWORD" node scripts/install-todo-followup.mjs
unset MUYUN_APP_DEMO_ADMIN_PASSWORD
```

使用其他本地端口时，将 `MUYUN_APP_DEMO_ORIGIN` 指向前端地址。脚本发布动态模块元数据和标准管理页，启用审批能力，最后创建平台管理菜单。安装中断后可在同一环境重跑，脚本会核对并复用已完成的步骤。遇到同名自建模块、旧版脚本创建的模块或已调整的示例配置时，脚本会停止，请在管理台核对现有配置。配置落在当前数据库，初始安装不创建业务记录和流程定义。

刷新工作台，打开「Todo 示例 → 待办业务 → 待办跟进」。选择一个已启用的租户，新增跟进并引用该租户已有的待办，保存后确认回显待办标题。切换租户检查数据与引用候选。如需向租户用户交付这个可选菜单，在该租户的菜单方案中加入 `demo.todo_followup` 入口并授权对应的业务动作。

体验审批时，在「待办跟进」的工作流配置中发布一条审批定义，依次串接「开始 → 审批 → 审批完成里程碑 → 结束」。将审批节点指派给本租户账号，为提交人授权 `submitApproval`，为办理人授权 `view` 和 `approve`。提交一条跟进后，办理人可在「审批工作台」查到该事项并通过。冒烟脚本使用这条最小流程。

## 真实应用冒烟

用全新的**专用测试数据库**和默认本地管理员初始密码启动 App。测试会修改该数据库里的初始管理员密码，创建两个租户、普通审批账号、动态模块和工作流。服务启动后执行：

```bash
cd app-web
npm exec -- playwright install chromium
npm run smoke
```

可用 `MUYUN_APP_SMOKE_ORIGIN` 设置前端地址，或用 `MUYUN_APP_SMOKE_INITIAL_PASSWORD` 指定测试数据库的初始密码。测试覆盖两种身份的首次改密、待办双入口、直达和刷新、租户隔离、动态引用、按 OpenAPI 生成的地址调用静态和动态模块、真实审批、标准退出，以及旧标签页会话失效时保留另一标签页的新会话。
