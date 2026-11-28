import type { Component } from 'vue';

export interface BusinessModuleView {
  moduleAlias: string;
  route: string;
  component: Component;
}
