import { useBlocker } from 'react-router-dom';
import { useT as useCommonT } from '@/lib/i18n/common';
import { Modal } from './Overlay';
import { useLeaveWarning } from './useLeaveWarning';

/**
 * Guards a form with unsaved edits: asks before in-app navigation (React Router blocker)
 * and before closing or reloading the tab (beforeunload).
 */
export function UnsavedChangesGuard({ when, allow }: { when: boolean; allow?: (pathname: string) => boolean }) {
  useLeaveWarning(when);
  // React Router consults only the newest blocker, so a clean guard must not hold one: otherwise a later-mounted
  // clean guard (another card, a dialog) would shadow this one and its changes could be lost without asking.
  return when ? <RouteBlock allow={allow} /> : null;
}

function RouteBlock({ allow }: { allow?: (pathname: string) => boolean }) {
  const tc = useCommonT();
  // `allow`: moves the page makes itself (a new record getting its address, a deleted one going back to its list).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !(allow?.(nextLocation.pathname) ?? false),
  );

  if (blocker.state !== 'blocked') return null;
  return (
    <Modal onClose={() => blocker.reset()} label={tc('unsaved.label')} width={420}>
      <h2 className="modal-title">{tc('unsaved.title')}</h2>
      <p className="t-sm muted" style={{ margin: '6px 0 18px' }}>
        {tc('unsaved.body')}
      </p>
      <div className="hstack" style={{ justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className="btn btn--lg" data-autofocus onClick={() => blocker.reset()}>
          {tc('unsaved.keepEditing')}
        </button>
        <button type="button" className="btn btn--danger btn--lg" onClick={() => blocker.proceed()}>
          {tc('unsaved.discard')}
        </button>
      </div>
    </Modal>
  );
}
