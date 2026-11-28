import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  api,
  installTodoFollowup,
} from "../../scripts/install-todo-followup.mjs";

const origin = process.env.MUYUN_APP_SMOKE_ORIGIN ?? "http://127.0.0.1:5174";
const initialPassword =
  process.env.MUYUN_APP_SMOKE_INITIAL_PASSWORD ?? "admin123";
const adminPassword = "Smoke-Admin-6739!";
const member = {
  username: "todo-smoke-reviewer",
  tenantId: "todo_smoke",
  initialPassword: "Smoke-Initial-9603!",
  password: "Smoke-Reviewer-5318!",
};
const tenantNames = { todo_smoke: "Todo Smoke", other_smoke: "Other Smoke" };
const scope = (tenantId) => ({ "X-MuYun-Tenant-Id": tenantId });
const request = (path, options) => api(origin, path, options);
const tokenOf = (page) =>
  page.evaluate(() => localStorage.getItem("muyun.app.token"));

async function signIn(page, path, username, password, tenantId, oldPassword) {
  await page.goto(origin + path);
  if (tenantId)
    await page.getByPlaceholder("租户别名（平台账号留空）").fill(tenantId);
  await page.getByPlaceholder("用户名").fill(username);
  const submit = () => page.locator(".login-panel button[type=submit]").click();
  await page
    .getByPlaceholder("密码", { exact: true })
    .fill(oldPassword ?? password);
  await submit();
  if (oldPassword) {
    await page.getByRole("heading", { name: "设置新密码" }).waitFor();
    await page.getByPlaceholder("当前密码").fill(oldPassword);
    await page.getByPlaceholder("新密码").fill(password);
    await submit();
    await page.getByPlaceholder("密码", { exact: true }).fill(password);
    await submit();
  }
  await page.getByRole("button", { name: "系统菜单" }).waitFor();
}

async function openTodoMenu(page, name) {
  await page.getByRole("button", { name: "系统菜单" }).click();
  await page
    .locator("#workbench-compact-menu")
    .getByText("Todo 示例", { exact: true })
    .hover();
  await page
    .locator("#workbench-mega-panel")
    .getByRole("button", { name, exact: true })
    .click();
}

async function chooseTenant(page, title) {
  const option = page
    .locator(".tenant-scope-explorer .ui-record-explorer-item")
    .filter({
      has: page.getByText(title, { exact: true }),
    });
  await option.waitFor();
  const classes = (await option.getAttribute("class")).split(" ");
  if (!classes.includes("ui-record-explorer-item-selected"))
    await option.click();
}

async function setupTenantAccounts(adminToken) {
  const post = (path, data, headers) =>
    request(path, { token: adminToken, data, headers });
  for (const [id, title] of Object.entries(tenantNames)) {
    await post("/iam.tenant/insert", { id, title, enabled: true });
    await post(`/iam.tenant/${id}/applications/configure`, {
      applicationAliases: ["iam", "demo"],
    });
  }
  const user = await post(
    "/iam.user/insert",
    {
      id: member.username,
      username: member.username,
      password: member.initialPassword,
      enabled: true,
    },
    scope(member.tenantId),
  );
  const role = await post(
    "/iam.role/insert",
    { title: "Todo Smoke Role", assignmentType: "account", enabled: true },
    {
      "X-MuYun-Page-Selection": JSON.stringify({
        kind: "roleScope",
        key: "tenant:" + member.tenantId,
      }),
    },
  );
  await publishApproval(adminToken, user.id);
  await post(`/iam.role/grant/${role.id}/batch`, {
    actions: [
      ...["menu", "view", "query", "create", "update"].map((actionCode) => ({
        moduleAlias: "demo.todo_item",
        actionCode,
      })),
      ...["view", "approve"].map((actionCode) => ({
        moduleAlias: "demo.todo_followup",
        actionCode,
      })),
    ],
  });
  await post(`/iam.role/${role.id}/account-grants`, {
    userId: user.id,
    targetTenantId: member.tenantId,
  });
}

async function publishApproval(adminToken, assigneeId) {
  const path = "/platform.module/demo.todo_followup/workflow-definitions";
  const post = (suffix, data) =>
    request(path + suffix, { token: adminToken, data });
  const definition = await post("/insert", {
    alias: "followup_review",
    title: "跟进确认",
    approvalEnabled: true,
    defaultDefinition: true,
  });
  const version = await post(`/${definition.id}/versions/insert`, {
    versionNo: 1,
  });
  const draft = `/${definition.id}/versions/${version.id}`;
  const saved = await post(draft + "/design", {
    version: version.version,
    design: {
      nodes: [
        { nodeKey: "start", title: "开始", nodeType: "start" },
        {
          nodeKey: "review",
          title: "确认",
          nodeType: "approval",
          approvalMode: "any",
          participantPolicyText: "user:" + assigneeId,
        },
        {
          nodeKey: "approved",
          title: "审批完成",
          nodeType: "milestone",
          milestoneType: "approval_completed",
        },
        { nodeKey: "end", title: "结束", nodeType: "end" },
      ],
      links: [
        {
          routeKey: "begin",
          title: "提交",
          sourceNodeKey: "start",
          targetNodeKey: "review",
        },
        {
          routeKey: "finish",
          title: "通过",
          sourceNodeKey: "review",
          targetNodeKey: "approved",
        },
        {
          routeKey: "close",
          title: "完成",
          sourceNodeKey: "approved",
          targetNodeKey: "end",
        },
      ],
    },
  });
  await post(draft + "/publish", {
    definitionVersion: definition.version,
    version: saved.version,
  });
}

async function queryFromOpenApi(moduleAlias, token) {
  const headers = scope(member.tenantId);
  const document = await request(`/${moduleAlias}/openapi`, { token, headers });
  assert.equal(document.openapi, "3.1.1");
  assert.equal(document.servers[0].url, "/api");
  const operationPath = `/${moduleAlias}/query`;
  assert.ok(document.paths[operationPath]?.post);
  const server = new URL(document.servers[0].url, origin);
  const response = await fetch(server.href.replace(/\/$/, "") + operationPath, {
    method: "POST",
    headers: {
      ...headers,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(response.status, 200, `OpenAPI query for ${moduleAlias}`);
  return response.json();
}

async function installWithInterruptedResponse(token) {
  const fetchResponse = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const response = await fetchResponse(url, options);
    if (
      response.ok &&
      new URL(url).pathname.endsWith("/metadata-model/change-set-apply")
    ) {
      throw new Error("Installed metadata response was lost");
    }
    return response;
  };
  try {
    await assert.rejects(installTodoFollowup(origin, token), {
      message: "Installed metadata response was lost",
    });
  } finally {
    globalThis.fetch = fetchResponse;
  }
  await installTodoFollowup(origin, token);
}

const browser = await chromium.launch();
const admin = await browser.newPage();
const reviewerContext = await browser.newContext();
const reviewer = await reviewerContext.newPage();
const pageErrors = [];
for (const page of [admin, reviewer])
  page.on("pageerror", (error) => pageErrors.push(error.message));

try {
  await signIn(admin, "/", "admin", adminPassword, undefined, initialPassword);
  const adminToken = await tokenOf(admin);
  await installWithInterruptedResponse(adminToken);
  await setupTenantAccounts(adminToken);

  await openTodoMenu(admin, "待办事项");
  const board = admin.locator(".todo-board");
  await chooseTenant(admin, "Todo Smoke");
  assert.equal(new URL(admin.url()).pathname, "/app/todo");
  const title = "Todo from the custom entry";
  await board.getByPlaceholder("添加一项待办").fill(title);
  await board.locator("button[type=submit]").click();
  const row = board.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("switch").click();
  await row.locator("[role=switch][aria-checked=true]").waitFor();
  await openTodoMenu(admin, "待办管理");
  assert.equal(new URL(admin.url()).pathname, "/demo/todo-item");
  await chooseTenant(admin, "Todo Smoke");
  await admin.getByText(title, { exact: true }).waitFor();
  await chooseTenant(admin, "Other Smoke");
  await admin.getByText(title, { exact: true }).waitFor({ state: "hidden" });
  await admin.goBack();
  await chooseTenant(admin, "Todo Smoke");
  await board.getByText(title, { exact: true }).waitFor();
  await admin.reload();
  await board.getByText(title, { exact: true }).waitFor();

  const postAsAdmin = (path, data, tenantId = member.tenantId) =>
    request(path, { token: adminToken, data, headers: scope(tenantId) });
  const todos = await queryFromOpenApi("demo.todo_item", adminToken);
  const todo = todos.records.find((item) => item.title === title);
  assert.equal(todo.completed, true);

  const followupTitle = "Follow-up for real approval";
  const followup = await postAsAdmin("/demo.todo_followup/insert", {
    title: followupTitle,
    todoId: todo.id,
  });
  assert.equal(followup.values.todoIdTitle, title);
  assert.equal(
    (await queryFromOpenApi("demo.todo_followup", adminToken)).records[0].id,
    followup.id,
  );
  assert.equal(
    (await postAsAdmin("/demo.todo_followup/query", {}, "other_smoke")).total,
    0,
  );
  await assert.rejects(
    postAsAdmin(
      "/demo.todo_followup/insert",
      { title: followupTitle, todoId: todo.id },
      "other_smoke",
    ),
    /400 .*todo_followup/,
  );

  await openTodoMenu(admin, "待办跟进");
  await chooseTenant(admin, "Todo Smoke");
  await admin.getByText(followupTitle, { exact: true }).first().waitFor();

  await admin.goto(origin + "/workflow/workbench?tenantId=todo_smoke");
  await admin.getByRole("button", { name: "刷新任务" }).waitFor();
  const workflow = `/workflow/runtime/record/demo.todo_followup/${followup.id}`;
  await postAsAdmin(workflow + "/actions/submitApproval", {});

  await signIn(
    reviewer,
    "/workflow/workbench",
    member.username,
    member.password,
    member.tenantId,
    member.initialPassword,
  );
  const reviewerToken = await tokenOf(reviewer);
  await reviewer.getByText(followupTitle, { exact: true }).first().click();
  const taskPage = await request("/iam.workflow_workbench/todo/page", {
    token: reviewerToken,
    data: {},
  });
  const task = taskPage.records.find(
    ({ recordId }) => recordId === followup.id,
  );
  assert.ok(task?.taskId);
  await reviewer
    .getByRole("button", { name: "确认 · 通过", exact: true })
    .click();
  const approvalResponse = reviewer.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
      `/api/workflow/runtime/task/${task.taskId}/actions/approve`,
  );
  await reviewer.getByRole("button", { name: "确认通过", exact: true }).click();
  assert.equal((await approvalResponse).status(), 200);
  assert.equal(
    (await postAsAdmin(workflow + "/submit/status", {})).displayStatus,
    "APPROVED",
  );

  await reviewer.goto(origin + "/app/todo");
  await reviewer
    .locator(".todo-board")
    .getByText(title, { exact: true })
    .waitFor();
  assert.equal(
    await reviewer
      .locator(".todo-board")
      .getByText("管理范围", { exact: true })
      .count(),
    0,
  );
  await openTodoMenu(reviewer, "待办管理");
  await reviewer.getByText(title, { exact: true }).waitFor();
  assert.equal(await reviewer.locator(".tenant-scope-explorer").count(), 0);
  await assert.rejects(
    request("/demo.todo_item/query", {
      token: reviewerToken,
      data: {},
      headers: scope("other_smoke"),
    }),
    /403 .*demo\.todo_item/,
  );

  await reviewer.goto(origin + "/app/todo");
  const staleBoard = reviewer.locator(".todo-board");
  await staleBoard.getByText(title, { exact: true }).waitFor();
  await request("/iam.auth/logout", { token: reviewerToken, method: "POST" });

  const replacement = await reviewerContext.newPage();
  replacement.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(
    replacement,
    "/app/todo",
    member.username,
    member.password,
    member.tenantId,
  );
  const replacementToken = await tokenOf(replacement);
  assert.ok(replacementToken && replacementToken !== reviewerToken);
  await staleBoard.getByPlaceholder("添加一项待办").fill("Expired session");
  await staleBoard.locator("button[type=submit]").click();
  await reviewer.getByPlaceholder("密码", { exact: true }).waitFor();
  assert.equal(await tokenOf(replacement), replacementToken);

  await request("/iam.auth/logout", {
    token: replacementToken,
    method: "POST",
  });
  await replacement.reload();
  await replacement.getByPlaceholder("密码", { exact: true }).waitFor();
  assert.equal(await tokenOf(replacement), null);
  await admin.getByRole("button", { name: "账号菜单：admin" }).click();
  const logoutResponse = admin.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/iam.auth/logout",
  );
  await admin.getByText("退出登录", { exact: true }).click();
  assert.equal((await logoutResponse).status(), 200);
  await admin.getByPlaceholder("密码", { exact: true }).waitFor();
  assert.equal(await tokenOf(admin), null);
  await assert.rejects(
    request("/iam.auth/context", { token: adminToken }),
    /401 .*iam\.auth/,
  );

  assert.deepEqual(pageErrors, []);
  console.log(
    "通过：首次改密、待办双入口、刷新、租户隔离、动态引用、OpenAPI 实际地址、审批详情与办理、跨标签页会话失效。",
  );
} catch (error) {
  for (const page of [admin, reviewer]) {
    console.error(
      new URL(page.url()).pathname,
      (await page.locator("body").innerText()).slice(0, 1100),
    );
  }
  throw error;
} finally {
  await browser.close();
}
