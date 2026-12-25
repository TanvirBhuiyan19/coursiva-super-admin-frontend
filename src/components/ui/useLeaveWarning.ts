import { useEffect } from 'react';

/**
 * While `when` holds, closing or reloading the tab (or typing another address) shows the browser's own
 * "Leave site?" prompt. Browsers no longer show custom text there, so this only arms it. Use it alone for work
 * that isn't a form (an upload in progress); forms use UnsavedChangesGuard, which also covers in-app links.
 */
export function useLeaveWarning(when: boolean) {
  useEffect(() => {
    if (!when) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);
}
