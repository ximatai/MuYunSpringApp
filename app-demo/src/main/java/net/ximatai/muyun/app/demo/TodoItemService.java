package net.ximatai.muyun.app.demo;

import net.ximatai.muyun.spring.ability.CacheAbility;
import net.ximatai.muyun.spring.ability.SoftDeleteAbility;
import net.ximatai.muyun.spring.ability.TenantActiveScopedService;
import net.ximatai.muyun.spring.ability.reference.ReferenceAbility;
import net.ximatai.muyun.spring.common.tenant.ActiveTenantVerifier;
import org.springframework.stereotype.Service;

/** Business services compose platform abilities instead of reimplementing standard flows. */
@Service
public class TodoItemService extends TenantActiveScopedService<TodoItem>
        implements SoftDeleteAbility<TodoItem>, CacheAbility<TodoItem>, ReferenceAbility<TodoItem> {
    public static final String MODULE_ALIAS = "demo.todo_item";

    public TodoItemService(TodoItemDao dao, ActiveTenantVerifier activeTenantVerifier) {
        super(MODULE_ALIAS, TodoItem.class, dao, activeTenantVerifier);
    }
}
