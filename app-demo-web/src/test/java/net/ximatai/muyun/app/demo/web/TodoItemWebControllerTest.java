package net.ximatai.muyun.app.demo.web;

import net.ximatai.muyun.app.demo.TodoItemService;
import net.ximatai.muyun.spring.platform.module.PlatformStaticModule;
import net.ximatai.muyun.spring.platform.web.ListDetailCardPageDefinition;
import net.ximatai.muyun.spring.platform.web.ModuleUiDefinition;
import net.ximatai.muyun.spring.platform.web.PlatformMenu;
import net.ximatai.muyun.spring.platform.web.StaticModuleOpenApi;
import net.ximatai.muyun.spring.platform.web.StaticModuleUiContributor;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.RequestMapping;

import static org.assertj.core.api.Assertions.assertThat;

class TodoItemWebControllerTest {
    @Test
    void projectsTheBusinessServiceAtItsStableModuleRoute() {
        PlatformStaticModule module = TodoItemWebController.class.getAnnotation(PlatformStaticModule.class);
        RequestMapping mapping = TodoItemWebController.class.getAnnotation(RequestMapping.class);

        assertThat(module.alias()).isEqualTo(TodoItemService.MODULE_ALIAS);
        assertThat(mapping.value()).containsExactly("/demo.todo_item");
        assertThat(TodoItemWebController.class).hasAnnotation(StaticModuleOpenApi.class);
        PlatformMenu[] menus = TodoItemWebController.class.getAnnotationsByType(PlatformMenu.class);
        assertThat(menus).hasSize(2).allSatisfy(menu -> assertThat(menu.parent()).isEqualTo("app.menu.todo.business"));
        assertThat(menus).filteredOn(menu -> menu.id().equals("app.menu.todo.board"))
                .singleElement().satisfies(menu -> assertThat(menu.route()).isEqualTo("/app/todo"));
        assertThat(menus).filteredOn(menu -> menu.id().equals("platform.menu.module.demo.todo_item"))
                .singleElement().satisfies(menu -> assertThat(menu.entryParamsJson()).isBlank());
        assertThat(TodoItemWebController.class).isAssignableTo(StaticModuleUiContributor.class);

        ModuleUiDefinition definition = new TodoItemWebController().moduleUiDefinition();
        assertThat(definition.moduleAlias()).isEqualTo(TodoItemService.MODULE_ALIAS);
        assertThat(definition.page()).isInstanceOfSatisfying(ListDetailCardPageDefinition.class, page -> {
            assertThat(page.list().list().fields()).extracting(field -> field.fieldRef().fieldName())
                    .containsExactly("title", "completed");
            assertThat(page.detail().editor().fields()).extracting(field -> field.fieldRef().fieldName())
                    .containsExactly("title", "completed");
        });
    }
}
