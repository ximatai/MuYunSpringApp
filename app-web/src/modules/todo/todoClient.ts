import { createModuleContext, type HttpClient } from '@ximatai/muyun-web-app';

export interface TodoItem { id?: string; title: string; completed: boolean; version?: number }

export const todoModuleAlias = 'demo.todo_item';

export function createTodoClient(http: HttpClient) {
  return createModuleContext<TodoItem>({
    moduleAlias: todoModuleAlias,
    http,
  }).crud;
}
