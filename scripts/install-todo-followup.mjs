import { pathToFileURL } from "node:url";

const alias = "demo.todo_followup";
const title = "待办跟进";
const menuId = "app.menu.todo.followup";
const managementFields = ["title", "todoId"];

export async function api(
  origin,
  path,
  { token, data, method, headers = {} } = {},
) {
  const response = await fetch(new URL("/api" + path, origin), {
    method: method ?? (data === undefined ? "GET" : "POST"),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: JSON.stringify(data),
  });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(
      `${response.status} ${path}: ${body?.message ?? response.statusText}`,
    );
  }
  return body?.data ?? body;
}

export async function installTodoFollowup(origin, token) {
  const request = (path, data, headers, method) =>
    api(origin, path, { token, data, headers, method });
  const module = "/platform.module/" + alias;
  await request(
    "/platform.module/insert",
    {
      alias,
      applicationAlias: "demo",
      moduleKind: "dynamic",
      title,
    },
    { "X-MuYun-Page-Context": JSON.stringify({ application: "demo" }) },
  );
  const { metadata, relation } = await request(
    module + "/metadata-relations/create-main-metadata",
    {
      alias: "todo_followup",
      tableName: "todo_followup",
      title,
    },
  );
  const proposal = {
    relationDrafts: [
      {
        relationId: relation.id,
        expectedMetadataVersion: metadata.version,
        capabilitySelections: { APPROVAL: true },
        fieldDrafts: [
          {
            operation: "ADD",
            field: {
              fieldName: "title",
              columnName: "title",
              fieldSpecAlias: "string",
              title: "跟进标题",
              required: true,
              titleField: true,
            },
          },
          {
            operation: "ADD",
            field: {
              fieldName: "todoId",
              columnName: "todo_id",
              fieldSpecAlias: "string",
              title: "关联待办",
              required: true,
            },
            property: {
              kind: "MODULE_REFERENCE",
              referenceConfig: {
                targetModuleAlias: "demo.todo_item",
                targetKeyField: "id",
                targetLabelField: "title",
                cardinality: "ONE",
              },
            },
          },
        ],
      },
    ],
  };
  const model = module + "/metadata-model";
  const preview = await request(model + "/change-set-preview", proposal);
  if (
    !preview.proposalFingerprint ||
    preview.errors?.length ||
    preview.relationPreviews?.some(({ errors }) => errors.length)
  ) {
    throw new Error(
      "待办跟进元数据预检未通过：" +
        JSON.stringify(preview.errors ?? preview.relationPreviews),
    );
  }
  await request(model + "/change-set-apply", {
    proposal,
    proposalFingerprint: preview.proposalFingerprint,
  });

  const pages = module + "/pages";
  const page = await request(pages + "/insert", {
    alias: "management",
    contractType: "management",
    mainRelationId: relation.id,
    title,
  });
  const variant = await request(
    `${pages}/${page.id}/presentation-variants/insert`,
    {
      clientType: "web",
      scopeType: "global",
      title: title + " Web",
    },
  );
  const revision = await request(
    `/platform.presentation-variant/${variant.id}/revisions/insert`,
    {
      revisionNo: 1,
      status: "draft",
      title,
      templateAlias: "management",
      templateVersion: 1,
      uiTreeJson: JSON.stringify({
        template: "management",
        templateVersion: 1,
        nodes: ["list", "form"].map((slot) => ({
          slot,
          title,
          fields: managementFields,
        })),
      }),
    },
  );
  await request(
    `/platform.presentation_publish/revisions/${revision.id}/publish`,
    undefined,
    undefined,
    "POST",
  );
  await request(
    "/platform.menu/insert",
    {
      id: menuId,
      parentId: "app.menu.todo.business",
      moduleAlias: alias,
      openMode: "tab",
      enabled: true,
      title,
    },
    {
      "X-MuYun-Page-Context": JSON.stringify({
        scheme: "platform.menu_scheme.admin",
      }),
    },
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const origin = process.env.MUYUN_APP_DEMO_ORIGIN ?? "http://127.0.0.1:5174";
    const password = process.env.MUYUN_APP_DEMO_ADMIN_PASSWORD;
    if (!password)
      throw new Error(
        "请设置 MUYUN_APP_DEMO_ADMIN_PASSWORD，使用已修改初始密码的平台管理员。",
      );
    const { token, currentUser, passwordChangeRequired } = await api(
      origin,
      "/iam.auth/login",
      {
        data: {
          username: process.env.MUYUN_APP_DEMO_ADMIN_USERNAME ?? "admin",
          password,
        },
      },
    );
    try {
      if (!currentUser?.system || passwordChangeRequired)
        throw new Error("需要已完成密码设置的平台管理员。");
      await installTodoFollowup(origin, token);
      console.log("已发布 Todo 示例 → 待办业务 → 待办跟进。");
    } finally {
      await api(origin, "/iam.auth/logout", { token, method: "POST" }).catch(
        () => undefined,
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
