<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  AppWorkbenchShell,
  PlatformAdminOutlet,
  UiButton,
  UiInput,
  createMenuClient,
  createMenuTab,
  createSessionClient,
  findFirstNavigationMenu,
  getMenuNavigationTarget,
  platformAdminRouteLayouts,
  platformAdminRoutePrefixes,
  provideCurrentUserContext,
  provideModuleContextConfig,
} from "@ximatai/muyun-web-app";
import type {
  AppWorkbenchNavigation,
  WorkbenchStartupState,
} from "@ximatai/muyun-web-app";
import { businessMenuRoutes, resolveBusinessModuleView } from "./modules";
import { createAppHttpClient } from "./app/http";
import {
  authErrorMessage,
  changeOwnPassword,
  clearAuthSession,
  isAuthenticationFailure,
  isPasswordChangeRequired,
  restoreAuthSession,
  signIn as createAuthSession,
  signOut,
  type AuthSession,
} from "./app/auth/authSession";

const tenantAlias = ref("");
const username = ref("admin");
const password = ref("");
const session = ref<AuthSession>();
const startup = ref<WorkbenchStartupState>();
const location = ref(currentLocation());
const busy = ref(false);
const error = ref("");
const passwordChangeRequired = ref(false);
const currentPassword = ref("");
const newPassword = ref("");

const http = computed(() =>
  createAppHttpClient({
    token: session.value?.token,
    onAuthenticationRequired: (cause, token) => {
      if (!token || token !== session.value?.token) return false;
      clearLocalSession(token);
      error.value = authErrorMessage(cause);
      return true;
    },
  }),
);
const accountContext = computed(() => ({
  http: http.value,
  token: session.value?.token,
}));
provideModuleContextConfig({ httpFactory: () => http.value });
provideCurrentUserContext(computed(() => startup.value?.session.currentUser));

onMounted(() => {
  window.addEventListener("popstate", syncLocation);
  session.value = restoreAuthSession();
  if (session.value) void run(loadWorkbench);
});

onBeforeUnmount(() => window.removeEventListener("popstate", syncLocation));

function currentLocation() {
  const { pathname, search, hash } = window.location;
  return pathname + search + hash;
}

function syncLocation() {
  location.value = currentLocation();
}

function navigate({ url, mode }: AppWorkbenchNavigation) {
  if (mode === "push") {
    window.history.pushState(null, "", url);
  } else {
    window.history.replaceState(null, "", url);
  }
  syncLocation();
}

async function loadMenus() {
  return (await createMenuClient(http.value).mine()).records;
}

async function signIn() {
  await run(async () => {
    session.value = await createAuthSession(
      username.value,
      password.value,
      tenantAlias.value.trim() || undefined,
    );
    passwordChangeRequired.value = session.value.passwordChangeRequired;
    if (passwordChangeRequired.value) return;
    await loadWorkbench();
  });
}

async function loadWorkbench() {
  const token = session.value?.token;
  if (!token) return;
  try {
    const [currentUser, menus] = await Promise.all([
      createSessionClient(http.value).current(),
      loadMenus(),
    ]);
    if (session.value?.token !== token) return;
    const firstMenu = findFirstNavigationMenu(menus, resolveOptions);
    const firstTarget = firstMenu
      ? getMenuNavigationTarget(firstMenu)
      : undefined;
    const firstTab =
      firstMenu && firstTarget
        ? createMenuTab(firstMenu, firstTarget, resolveOptions)
        : undefined;
    startup.value = {
      session: { currentUser },
      menus,
      tabs: firstTab ? [firstTab] : [],
      activeTabKey: firstTab?.key,
    };
  } catch (cause) {
    if (session.value?.token !== token) return;
    if (isPasswordChangeRequired(cause)) {
      passwordChangeRequired.value = true;
      return;
    }
    if (isAuthenticationFailure(cause)) clearLocalSession(token);
    throw cause;
  }
}

function clearLocalSession(token: string) {
  clearAuthSession(token);
  if (session.value?.token !== token) return;
  session.value = undefined;
  startup.value = undefined;
  passwordChangeRequired.value = false;
  password.value = "";
  currentPassword.value = "";
  newPassword.value = "";
}

async function logout() {
  const current = session.value;
  if (!current) return;
  clearLocalSession(current.token);
  try {
    await signOut(current);
  } catch {
    // Local session has already been cleared; the next request cannot reuse it.
  }
}

async function completePasswordChange() {
  const current = session.value;
  if (!current) return;
  await run(async () => {
    await changeOwnPassword(current, currentPassword.value, newPassword.value);
    clearLocalSession(current.token);
  });
}

async function run(action: () => Promise<void>) {
  busy.value = true;
  error.value = "";
  try {
    await action();
  } catch (cause) {
    error.value = authErrorMessage(cause);
  } finally {
    busy.value = false;
  }
}

const resolveOptions = {
  businessMenuRoutes,
  businessRoutePrefixes: platformAdminRoutePrefixes,
  businessRouteLayouts: platformAdminRouteLayouts,
};
</script>

<template>
  <main v-if="!session || passwordChangeRequired" class="login-page">
    <form
      v-if="passwordChangeRequired"
      class="login-panel"
      @submit.prevent="completePasswordChange"
    >
      <p>MuYunSpringApp</p>
      <h1>设置新密码</h1>
      <UiInput
        v-model:value="currentPassword"
        type="password"
        autocomplete="current-password"
        placeholder="当前密码"
      />
      <UiInput
        v-model:value="newPassword"
        type="password"
        autocomplete="new-password"
        placeholder="新密码"
      />
      <UiButton html-type="submit" type="primary" :loading="busy"
        >确认修改</UiButton
      >
      <span v-if="error" class="error">{{ error }}</span>
    </form>
    <form v-else class="login-panel" @submit.prevent="signIn">
      <p>MuYunSpringApp</p>
      <h1>应用工作台</h1>
      <UiInput
        v-model:value="tenantAlias"
        placeholder="租户别名（平台账号留空）"
      />
      <UiInput
        v-model:value="username"
        autocomplete="username"
        placeholder="用户名"
      />
      <UiInput
        v-model:value="password"
        type="password"
        autocomplete="current-password"
        placeholder="密码"
      />
      <UiButton html-type="submit" type="primary" :loading="busy"
        >登录</UiButton
      >
      <small>首次登录请先按平台要求修改初始密码。</small>
      <span v-if="error" class="error">{{ error }}</span>
    </form>
  </main>
  <AppWorkbenchShell
    v-else-if="startup"
    v-model:startup="startup"
    :location="location"
    :resolve-options="resolveOptions"
    :load-menus="loadMenus"
    :loading="busy"
    :error="error || undefined"
    @navigate="navigate"
    @retry-load="run(loadWorkbench)"
    :account-context="accountContext"
    :account-menu="{ hiddenCommands: ['themeSkin'] }"
    @logout="logout"
  >
    <template #default="{ pageDescriptor }">
      <component
        v-if="resolveBusinessModuleView(pageDescriptor)"
        :is="resolveBusinessModuleView(pageDescriptor)?.component"
      />
      <PlatformAdminOutlet v-else :descriptor="pageDescriptor" />
    </template>
  </AppWorkbenchShell>
  <main v-else class="login-page">
    <div class="login-panel">
      <span v-if="error" class="error">{{ error }}</span>
      <UiButton v-if="error" :loading="busy" @click="run(loadWorkbench)"
        >重试</UiButton
      >
      <span v-else>正在加载工作台…</span>
    </div>
  </main>
</template>
