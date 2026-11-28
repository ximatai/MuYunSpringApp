import type { PageDescriptor } from '@ximatai/muyun-web-app';
import { todoBusinessModule } from './todo';
import type { BusinessModuleView } from './types';

const businessModules = [todoBusinessModule];

export const businessMenuRoutes = Object.fromEntries(
  businessModules.map(({ route, moduleAlias }) => [route, moduleAlias]),
);

export function resolveBusinessModuleView(descriptor: PageDescriptor | undefined): BusinessModuleView | undefined {
  if (descriptor?.pageType !== 'business-route') return undefined;
  return businessModules.find(({ route, moduleAlias }) =>
    route === descriptor.target.route && moduleAlias === descriptor.target.moduleAlias);
}
