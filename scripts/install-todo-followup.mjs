import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const alias = "demo.todo_followup";
const title = "待办跟进";
const menuId = "app.menu.todo.followup";
const ownershipMarker = "MuYunSpringApp demo installer: todo_followup/v1";
const modelName = "todo_followup";
const moduleProperties = {
  alias,
  applicationAlias: "demo",
  moduleKind: "dynamic",
  description: ownershipMarker,
  enabled: true,
  title,
};
const menuProperties = {
  id: menuId,
  parentId: "app.menu.todo.business",
  moduleAlias: alias,
  openMode: "tab",
  enabled: true,
  title,
};
const fields = [
  {
    fieldName: "title",
    columnName: "title",
    fieldSpecAlias: "string",
    title: "跟进标题",
    required: true,
    titleField: true,
  },
  {
    fieldName: "todoId",
    columnName: "todo_id",
    fieldSpecAlias: "string",
    title: "关联待办",
    required: true,
    titleField: false,
  },
];
const referenceConfig = {
  targetModuleAlias: "demo.todo_item",
  targetKeyField: "id",
  targetLabelField: "title",
  cardinality: "ONE",
};
const uiTree = {
  template: "management",
  templateVersion: 1,
  nodes: ["list", "form"].map((slot) => ({
    slot,
    title,
    fields: fields.map(({ fieldName }) => fieldName),
  })),
};
const revisionProperties = {
  revisionNo: 1,
  title,
  templateAlias: "management",
  templateVersion: 1,
};

function conflict(step) {
  throw new Error(
    `待办跟进安装停止：${step}与示例配置不一致。请核对现有配置，脚本不会覆盖。`,
  );
}

function checkProperties(record, expected, step) {
  if (
    !record ||
    Object.keys(expected).some(
      (key) => !isDeepStrictEqual(record[key], expected[key]),
    )
  ) {
    conflict(step);
  }
  return record;
}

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
    const error = new Error(
      `${response.status} ${path}: ${body?.message ?? response.statusText}`,
    );
    error.status = response.status;
    error.code = body?.code;
    throw error;
  }
  return body?.data ?? body;
}

export async function installTodoFollowup(origin, token) {
  const request = (path, data, headers) =>
    api(origin, path, { token, data, headers });
  const readIfPresent = async (path, headers) => {
    try {
      return await request(path, undefined, headers);
    } catch (error) {
      if (error.status !== 404 || error.code !== "RESOURCE_NOT_FOUND")
        throw error;
    }
  };
  const list = async (path) => {
    const page = await request(path + "/query", {
      page: { pageNum: 1, pageSize: 100 },
    });
    if (
      !Array.isArray(page?.records) ||
      !page.totalKnown ||
      page.records.length !== page.total
    ) {
      conflict(path);
    }
    return page.records;
  };
  const one = async (path) => {
    const records = await list(path);
    if (records.length > 1) conflict(path);
    return records[0];
  };

  const module = "/platform.module/" + alias;
  const applicationContext = {
    "X-MuYun-Page-Context": JSON.stringify({ application: "demo" }),
  };
  const scheme = "platform.menu_scheme.admin";
  const menuContext = { "X-MuYun-Page-Context": JSON.stringify({ scheme }) };
  const menu = await readIfPresent(
    "/platform.menu/view/" + menuId,
    menuContext,
  );
  if (menu) {
    checkProperties(
      menu,
      { ...menuProperties, schemeId: scheme, route: null, externalUrl: null },
      "已发布菜单",
    );
  }

  // The final menu is the completion checkpoint. Missing earlier records after
  // publication may reflect an administrative change and must stay untouched.
  const write = (path, data, headers) => {
    if (menu) conflict(path);
    return request(path, data, headers);
  };
  const existingModule = await readIfPresent(
    "/platform.module/view/" + alias,
    applicationContext,
  );
  if (existingModule) {
    checkProperties(
      existingModule,
      {
        ...moduleProperties,
        entryType: "module",
        entryRoute: null,
        entryExternalUrl: null,
      },
      "同名模块",
    );
  } else {
    await write(
      "/platform.module/insert",
      moduleProperties,
      applicationContext,
    );
  }

  const relations = module + "/metadata-relations";
  const existingRelation = await one(relations);
  const { relation, metadata } = existingRelation
    ? {
        relation: checkProperties(
          existingRelation,
          {
            moduleAlias: alias,
            relationAlias: modelName,
            relationRole: "main",
            title,
          },
          "主实体关系",
        ),
        metadata: checkProperties(
          await request(
            "/platform.metadata/view/" + existingRelation.metadataId,
          ),
          {
            applicationAlias: "demo",
            alias: modelName,
            tableName: modelName,
            schemaName: "public",
            dataScopeEnabled: false,
            enabled: true,
            title,
          },
          "主实体",
        ),
      }
    : await write(relations + "/create-main-metadata", {
        alias: modelName,
        tableName: modelName,
        title,
      });

  const businessFields = (
    await list(`/platform.metadata/${metadata.id}/fields`)
  ).filter((field) => field.fieldOwnership === "BUSINESS");
  if (
    !businessFields.length &&
    metadata.capabilityDeclarations?.length === 0 &&
    metadata.version === 0
  ) {
    const proposal = {
      relationDrafts: [
        {
          relationId: relation.id,
          expectedMetadataVersion: metadata.version,
          capabilitySelections: { APPROVAL: true },
          fieldDrafts: fields.map((field) => ({
            operation: "ADD",
            field,
            ...(field.fieldName === "todoId"
              ? { property: { kind: "MODULE_REFERENCE", referenceConfig } }
              : {}),
          })),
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
    await write(model + "/change-set-apply", {
      proposal,
      proposalFingerprint: preview.proposalFingerprint,
    });
  } else {
    checkProperties(
      metadata,
      { capabilityDeclarations: ["APPROVAL"] },
      "元数据能力",
    );
    if (businessFields.length !== fields.length) conflict("业务字段");
    const properties = await request(
      `${relations}/${relation.id}/field-properties`,
    );
    for (const field of fields) {
      const existing = checkProperties(
        businessFields.find(({ fieldName }) => fieldName === field.fieldName),
        { ...field, enabled: true },
        field.fieldName,
      );
      const property = properties.find(
        ({ fieldId }) => fieldId === existing.id,
      );
      if (field.fieldName === "todoId") {
        checkProperties(
          property,
          { kind: "MODULE_REFERENCE" },
          "关联待办字段属性",
        );
        checkProperties(
          property.reference,
          {
            ...referenceConfig,
            targetMetadataId: null,
            targetUnavailablePolicy: "PRESERVE_HISTORY",
            projectionMappings: ["title:todoIdTitle"],
            requireEnabled: false,
            affectMappings: [],
            candidateSubtitleProjection: null,
          },
          "关联待办引用规则",
        );
      } else {
        checkProperties(property, { kind: "BASIC" }, "跟进标题字段属性");
        if (property.fixedDefault?.value != null) conflict("跟进标题默认值");
      }
    }
  }

  const pages = module + "/pages";
  const pageProperties = {
    alias: "management",
    contractType: "management",
    mainRelationId: relation.id,
    title,
  };
  const existingPage = await one(pages);
  const page = existingPage
    ? checkProperties(
        existingPage,
        { ...pageProperties, enabled: true },
        "标准管理页",
      )
    : await write(pages + "/insert", pageProperties);
  const variants = `${pages}/${page.id}/presentation-variants`;
  const variantProperties = {
    clientType: "web",
    scopeType: "global",
    title: title + " Web",
  };
  const existingVariant = await one(variants);
  const variant = existingVariant
    ? checkProperties(
        existingVariant,
        { ...variantProperties, enabled: true, organizationId: null },
        "Web 呈现",
      )
    : await write(variants + "/insert", variantProperties);
  const revisions = `/platform.presentation-variant/${variant.id}/revisions`;
  const existingRevision = await one(revisions);
  const revision = existingRevision
    ? checkProperties(
        existingRevision,
        { ...revisionProperties, enabled: true },
        "页面修订",
      )
    : await write(revisions + "/insert", {
        ...revisionProperties,
        status: "draft",
        uiTreeJson: JSON.stringify(uiTree),
      });
  let tree;
  try {
    tree = JSON.parse(revision.uiTreeJson);
  } catch {
    conflict("页面修订内容");
  }
  if (!isDeepStrictEqual(tree, uiTree)) conflict("页面修订内容");
  if (revision.status === "draft") {
    // The platform uses this version to reject a concurrent edit to the draft.
    await write(
      `/platform.presentation_publish/revisions/${revision.id}/publish`,
      {
        ...revisionProperties,
        uiTreeJson: revision.uiTreeJson,
        version: revision.version,
      },
    );
  } else if (revision.status !== "published") {
    conflict("页面修订状态");
  }
  if (!menu) await write("/platform.menu/insert", menuProperties, menuContext);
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
