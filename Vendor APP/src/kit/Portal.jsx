import {
  createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useSyncExternalStore,
} from 'react';

/**
 * `createPortal` for React Native.
 *
 * The web kit portals sheets to an overlay root above everything and sticky
 * action bars into the shell's bottom slot, outside the scrolling content.
 * Here a `<PortalHost name>` marks each of those places and `<Portal host>`
 * renders its children there. The store is external so a portal updating its
 * content re-renders only the host, not the tree around it.
 */

function createStore() {
  const hosts = new Map(); // name -> Map(key -> { element, order })
  const listeners = new Set();
  let order = 0;
  const emit = () => listeners.forEach((l) => l());
  return {
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    get(name) { return hosts.get(name); },
    mount(name, key, element) {
      if (!hosts.has(name)) hosts.set(name, new Map());
      const h = hosts.get(name);
      const prev = h.get(key);
      order += 1;
      h.set(key, { element, order: prev ? prev.order : order });
      hosts.set(name, new Map(h)); // new identity so hosts see the change
      emit();
    },
    unmount(name, key) {
      const h = hosts.get(name);
      if (!h || !h.has(key)) return;
      h.delete(key);
      hosts.set(name, new Map(h));
      emit();
    },
  };
}

const PortalContext = createContext(null);

export function PortalProvider({ children }) {
  const store = useMemo(createStore, []);
  return <PortalContext.Provider value={store}>{children}</PortalContext.Provider>;
}

export function PortalHost({ name }) {
  const store = useContext(PortalContext);
  const entries = useSyncExternalStore(store.subscribe, () => store.get(name));
  if (!entries || entries.size === 0) return null;
  return [...entries.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([key, { element }]) => <PortalSlot key={key}>{element}</PortalSlot>);
}

const PortalSlot = ({ children }) => children;

export function Portal({ host = 'root', children }) {
  const store = useContext(PortalContext);
  const key = useId();

  // Every render pushes the latest children to the host.
  useLayoutEffect(() => {
    store?.mount(host, key, children);
  });

  useEffect(() => () => store?.unmount(host, key), [store, host, key]);

  return store ? null : children;
}
