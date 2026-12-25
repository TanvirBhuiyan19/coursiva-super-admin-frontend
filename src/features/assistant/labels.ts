import { t } from './i18n';
import { DASHBOARD_EXTENSIONS, DASHBOARD_SCREENS, type DashboardExtension, type DashboardScreen } from './types';

/** A school-dashboard screen id as its title (unknown ids — a newer dashboard — show as-is). */
export const screenLabel = (screen: string) =>
  (DASHBOARD_SCREENS as readonly string[]).includes(screen) ? t(`screens.${screen as DashboardScreen}`) : screen;

export const extensionLabel = (key: string) =>
  (DASHBOARD_EXTENSIONS as readonly string[]).includes(key) ? t(`extensions.${key as DashboardExtension}`) : key;
