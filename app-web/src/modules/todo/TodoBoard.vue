<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  normalizeError,
  TenantScopeExplorer,
  UiButton,
  UiInput,
  UiSwitch,
  useCurrentUserContext,
  useModuleHttpClient,
  useTenantScope,
  userFacingErrorMessage,
} from "@ximatai/muyun-web-app";
import { createTodoClient, todoModuleAlias, type TodoItem } from "./todoClient";

const currentUser = useCurrentUserContext();
const http = useModuleHttpClient();
const busy = ref(false);
const { session, explorer } = useTenantScope({
  currentUser: () => currentUser?.value,
  http,
  blocked: busy,
  preferenceKey: todoModuleAlias,
});
const client = computed(() =>
  session.value ? createTodoClient(session.value.http) : undefined,
);

const title = ref("");
const todos = ref<TodoItem[]>([]);
const error = ref("");
const completedCount = computed(
  () => todos.value.filter((todo) => todo.completed).length,
);

async function loadTodos(scoped: NonNullable<typeof client.value>) {
  const result = await scoped.query({ page: { pageNum: 1, pageSize: 100 } });
  if (client.value === scoped) todos.value = result.records;
}

async function run(
  action: (scoped: NonNullable<typeof client.value>) => Promise<void>,
) {
  const scoped = client.value;
  if (!scoped || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action(scoped);
  } catch (cause) {
    if (client.value === scoped)
      error.value = userFacingErrorMessage(normalizeError(cause));
  } finally {
    if (client.value === scoped) busy.value = false;
  }
}

watch(
  client,
  () => {
    busy.value = false;
    todos.value = [];
    title.value = "";
    error.value = "";
    void run(loadTodos);
  },
  { immediate: true },
);

async function createTodo() {
  const normalizedTitle = title.value.trim();
  if (!normalizedTitle) return;
  await run(async (scoped) => {
    await scoped.insert({ title: normalizedTitle, completed: false });
    if (client.value === scoped) title.value = "";
    await loadTodos(scoped);
  });
}

async function toggle(todo: TodoItem) {
  const id = todo.id;
  if (!id) return;
  await run(async (scoped) => {
    await scoped.update(id, { ...todo, completed: !todo.completed });
    await loadTodos(scoped);
  });
}
</script>

<template>
  <section class="todo-board">
    <header>
      <p>App 自定义业务入口</p>
      <h2>待办事项</h2>
    </header>
    <TenantScopeExplorer
      v-if="explorer"
      :key="explorer.key"
      v-bind="explorer.props"
      v-on="explorer.on"
    />
    <p v-if="!client">请选择租户后查看待办。</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="client">
      <form class="create" @submit.prevent="createTodo">
        <UiInput v-model:value="title" placeholder="添加一项待办" />
        <UiButton html-type="submit" type="primary" :loading="busy"
          >新增</UiButton
        >
      </form>
      <p class="summary">已完成 {{ completedCount }} / {{ todos.length }}</p>
      <ul>
        <li v-for="todo in todos" :key="todo.id">
          <label>
            <UiSwitch
              :checked="todo.completed"
              :disabled="busy"
              @change="toggle(todo)"
            />
            <span :class="{ done: todo.completed }">{{ todo.title }}</span>
          </label>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.todo-board {
  width: min(760px, 100%);
  padding: 24px;
  border: 1px solid #dbe4f0;
  border-radius: 10px;
  background: #fff;
}
.todo-board header p {
  margin: 0;
  color: #1677ff;
  font-size: 12px;
  font-weight: 700;
}
.todo-board h2 {
  margin: 8px 0 20px;
}
.todo-board .create {
  display: flex;
  gap: 10px;
}
.todo-board .create :deep(.ant-input) {
  flex: 1;
}
.todo-board .summary {
  color: #64748b;
}
.todo-board ul {
  padding: 0;
  list-style: none;
}
.todo-board li {
  padding: 12px 0;
  border-bottom: 1px solid #edf1f7;
}
.todo-board label {
  display: flex;
  gap: 10px;
  align-items: center;
}
.todo-board .done {
  color: #94a3b8;
  text-decoration: line-through;
}
</style>
