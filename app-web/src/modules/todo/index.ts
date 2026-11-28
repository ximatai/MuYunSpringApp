import TodoBoard from './TodoBoard.vue';
import { todoModuleAlias } from './todoClient';
import type { BusinessModuleView } from '../types';

export const todoBusinessModule: BusinessModuleView = {
  moduleAlias: todoModuleAlias,
  route: '/app/todo',
  component: TodoBoard,
};
