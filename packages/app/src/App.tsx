import { lazy, Suspense, useCallback, useEffect, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from './components/shell/ErrorBoundary';
import { Header } from './components/shell/Header';
import { UpdateToast } from './components/shell/UpdateToast';
import { TooltipLayer } from './components/ui/TooltipLayer';
import type { ToolId } from './types';
import { collectDroppedFiles, isSupportedImage } from './utils/fileUtils';
import { primaryTool, routeFiles, type RoutedFiles, type RoutedTool } from './utils/routeFiles';

function toolFromLocation(): ToolId {
  const value = new URLSearchParams(window.location.search).get('tool');
  return value === 'android' || value === 'ios' ? value : 'compression';
}

const MotionWorkspace = lazy(() => import('./workspaces/motion/MotionWorkspace'));
const CompressionWorkspace = lazy(() => import('./workspaces/compression/CompressionWorkspace'));

const NAVIGATION_KEYS = new Set([
  'Tab',
  'Enter',
  ' ',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

function ToolLoading() {
  const { t } = useTranslation();
  return (
    <div className="pf-tool-loading" role="status">
      <span className="pf-spinner" aria-hidden />
      {t('motion.loading')}
    </div>
  );
}

export default function App() {
  const { t } = useTranslation();
  // Focus frames follow the input method: keyboard navigation shows them, pointers do not.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.pfInput = 'pointer';
    const pointer = () => {
      root.dataset.pfInput = 'pointer';
    };
    const keyboard = (event: KeyboardEvent) => {
      if (NAVIGATION_KEYS.has(event.key)) root.dataset.pfInput = 'keyboard';
    };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', keyboard, true);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', keyboard, true);
    };
  }, []);

  const [tool, setTool] = useState<ToolId>(toolFromLocation);
  // Keep visited workspaces mounted so their queues survive tool/back navigation.
  const [visited, setVisited] = useState<RoutedTool[]>(() => [toolFromLocation()]);
  const [dragging, setDragging] = useState(false);
  const [dropMessage, setDropMessage] = useState('');
  // Routed files wait here until their tool takes them.
  const [inbox, setInbox] = useState<Partial<Record<RoutedTool, File[]>>>({});
  const takeInbox = useCallback(
    (value: RoutedTool) =>
      setInbox((previous) => {
        const { [value]: _taken, ...rest } = previous;
        return rest;
      }),
    [],
  );
  const selectTool = useCallback((value: ToolId) => {
    setTool(value);
    setVisited((previous) => (previous.includes(value) ? previous : [...previous, value]));
  }, []);
  useEffect(() => {
    const restore = () => selectTool(toolFromLocation());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [selectTool]);

  const openTool = useCallback(
    (value: ToolId) => {
      if (value === tool) return;
      const url = new URL(window.location.href);
      url.searchParams.set('tool', value);
      window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
      selectTool(value);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    [selectTool, tool],
  );

  /** Puts files in their tools' inboxes, mounts those tools and opens `target`. */
  const deliver = useCallback(
    (routed: RoutedFiles, target: RoutedTool) => {
      const tools = (['compression', 'android', 'ios'] as const).filter(
        (value) => routed[value].length > 0,
      );
      setInbox((previous) => {
        const next = { ...previous };
        for (const value of tools) next[value] = [...(previous[value] ?? []), ...routed[value]];
        return next;
      });
      setVisited((previous) => [
        ...previous,
        ...tools.filter((value) => !previous.includes(value)),
      ]);
      openTool(target);
    },
    [openTool],
  );
  /** Sends each dropped file to the tool that can use it and opens the busiest one. */
  const routeDrop = useCallback(
    async (files: File[]) => {
      const routed = await routeFiles(files, isSupportedImage);
      const target = primaryTool(routed);
      if (target) {
        deliver(routed, target);
        setDropMessage(
          t('workbench.filesRouted', {
            tools: (['compression', 'android', 'ios'] as const)
              .filter((value) => routed[value].length)
              .map((value) => t(`nav.${value}`))
              .join(' · '),
          }),
        );
      } else setDropMessage(t('toast.unsupported'));
      return target !== null;
    },
    [deliver, t],
  );

  const dragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    setDragging(true);
  };

  useEffect(() => {
    document.title = `${t(`motion.${tool}`)} · PicForge`;
  }, [tool, t]);
  useEffect(() => {
    if (!dropMessage) return;
    const timer = setTimeout(() => setDropMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [dropMessage]);

  return (
    <ErrorBoundary>
      <div
        className="pf-toolbox"
        data-active-tool={tool}
        onDragEnterCapture={dragOver}
        onDragOverCapture={dragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDropCapture={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.stopPropagation();
          setDragging(false);
          void collectDroppedFiles(event.dataTransfer)
            .then(routeDrop)
            .catch(() => setDropMessage(t('toast.unsupported')));
        }}
      >
        <a className="pf-skip-link" href="#pf-main">
          {t('workbench.skipToContent')}
        </a>
        <Header tool={tool} onSelect={openTool} />
        <h1 id="pf-main" className="pf-sr-only" tabIndex={-1}>
          {t(`motion.${tool}`)}
        </h1>

        {visited.map((value) => (
          <div className="pf-tool-panel" key={value} hidden={tool !== value}>
            <Suspense fallback={<ToolLoading />}>
              {value === 'compression' ? (
                <CompressionWorkspace
                  active={tool === value}
                  incoming={inbox.compression}
                  onIncomingTaken={() => takeInbox('compression')}
                />
              ) : (
                <MotionWorkspace
                  android={value === 'android'}
                  active={tool === value}
                  incoming={inbox[value]}
                  onIncomingTaken={() => takeInbox(value)}
                />
              )}
            </Suspense>
          </div>
        ))}

        {dragging && (
          <div className="pf-drop-veil" aria-hidden>
            <span>{t('dropzone.dragActive')}</span>
          </div>
        )}
        {dropMessage && (
          <p className="pf-route-notice" role="status">
            {dropMessage}
          </p>
        )}
        <TooltipLayer />
        <UpdateToast />
      </div>
    </ErrorBoundary>
  );
}
