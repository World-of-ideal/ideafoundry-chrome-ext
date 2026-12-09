// ChatGPT recycles whole rows and also replaces activity inside a row with a spacer.
export function retainChatGptTurns(doc) {
  const rowSelector = '[data-virtualized-turn]';
  const activitySelector = '[data-turn-activity-window]';
  const copies = new Map();
  let snapshots = new WeakMap();
  const positions = new WeakMap();
  let route = doc.URL;

  function clear() {
    for (const copy of copies.values()) copy.remove();
    copies.clear();
    snapshots = new WeakMap();
    route = doc.URL;
  }

  function show(key, parent, text) {
    if (!text || copies.has(key)) return;
    const copy = doc.createElement('div');
    copy.dataset.ideaCaptureOwned = 'retained-text';
    copy.style.whiteSpace = 'pre-wrap';
    copy.style.overflowWrap = 'anywhere';
    copy.attachShadow({ mode: 'open' }).textContent = text;
    parent.append(copy);
    copies.set(key, copy);
    return copy;
  }

  function activityText(node) {
    const saved = snapshots.get(node);
    return saved?.key === node.closest('[data-turn-key]')?.dataset.turnKey ? saved?.text : undefined;
  }

  function sync(records = []) {
    if (route !== doc.URL) { clear(); records = []; }
    const mounted = new Set();
    const occupied = new Map();
    for (const slot of doc.querySelectorAll(rowSelector)) {
      const turn = slot.querySelector('[data-turn-key]');
      // The row group has a moving margin inside the positioned, fixed-height list.
      const list = slot.parentElement?.parentElement;
      if (!turn || !list?.style.height || doc.defaultView.getComputedStyle(list).position !== 'relative') continue;
      const key = turn.dataset.turnKey;
      mounted.add(key);
      const rect = slot.getBoundingClientRect();
      const top = rect.top - list.getBoundingClientRect().top;
      if (!occupied.has(list)) occupied.set(list, []);
      occupied.get(list).push({ top, bottom: top + rect.height });
      if (!rect.height || turn.querySelector('.idea-capture-section-collapsed')) {
        snapshots.delete(slot);
        continue;
      }
      const previous = snapshots.get(slot);
      let text = previous?.text;
      if (previous?.key !== key || records.some(record => slot.contains(record.target))) {
        text = [...turn.querySelectorAll('[data-user-message-bubble],[data-markdown-text-style="assistant-message"],[data-turn-activity-spacer]')]
          .filter(node => node.getClientRects().length && !node.parentElement.closest('[data-markdown-text-style="assistant-message"]'))
          .map(node => node.hasAttribute('data-turn-activity-spacer') ? activityText(node) : node.innerText)
          .filter(Boolean).join('\n\n');
      }
      snapshots.set(slot, { list, key, top, height: rect.height, text });
    }
    function hasReservedSpace({ list, top, height }) {
      return top >= -1 && top + height <= list.clientHeight + 1
        && !occupied.get(list)?.some(live => live.bottom > top + 1 && live.top < top + height - 1);
    }
    for (const [key, copy] of copies) {
      const restored = typeof key === 'string' ? mounted.has(key) : !key.hasAttribute('data-turn-activity-spacer') || !activityText(key);
      if (restored || !copy.isConnected || (positions.has(copy) && !hasReservedSpace(positions.get(copy)))) {
        copy.remove();
        copies.delete(key);
      }
    }
    for (const record of records) {
      if (record.type !== 'childList') continue;
      for (const slot of record.removedNodes) {
        if (!slot.matches?.(rowSelector) || slot.isConnected || slot.querySelector('.idea-capture-section-collapsed')) continue;
        const saved = snapshots.get(slot);
        if (!saved || mounted.has(saved.key) || !saved.list.isConnected || !saved.list.contains(record.target) || !hasReservedSpace(saved)) continue;
        const copy = show(saved.key, saved.list, saved.text);
        if (copy) {
          positions.set(copy, saved);
          Object.assign(copy.style, { position: 'absolute', insetInline: '0', top: saved.top + 'px', maxHeight: saved.height + 'px', overflow: 'auto' });
        }
      }
    }
    for (const node of doc.querySelectorAll(activitySelector)) {
      if (node.hasAttribute('data-turn-activity-spacer')) show(node, node, activityText(node));
      else if ((activityText(node) === undefined || records.some(record => node.contains(record.target))) && node.getClientRects().length) {
        snapshots.set(node, { key: node.closest('[data-turn-key]')?.dataset.turnKey, text: node.innerText });
      }
    }
  }

  sync();
  return { sync, clear };
}
