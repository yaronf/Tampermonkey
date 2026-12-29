// ==UserScript==
// @name         Google Photos Enhancements
// @namespace    https://github.com/yaronf/Tampermonkey
// @version      2.0.5
// @description  Alt+Shift+P settings, Delete to trash, V or Ctrl+Alt preview, S or * toggle favorites in single-photo view.
// @license      MIT
// @match        https://photos.google.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/yaronf/Tampermonkey/main/photos-enhancements.user.js
// @downloadURL  https://raw.githubusercontent.com/yaronf/Tampermonkey/main/photos-enhancements.user.js
// ==/UserScript==

(() => {
  'use strict';
  const needsConfirmation = () => GM_getValue('confirmTrash', true) !== false;
  if (GM_getValue('confirmTrash') === undefined) GM_setValue('confirmTrash', true);
  const enabledFeature = key => GM_getValue(key, true) !== false;

  // A single static command avoids rebuilding Chrome context menus on focus.
  let settingsOpen = false;
  function openSettings() {
    if (settingsOpen || !document.body || pending) return;
    preview.close();
    preview.cancelHover();
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'background:#fff;color:#202124;border:none;border-radius:16px;padding:24px;box-shadow:0 8px 48px #0005;font:16px system-ui;max-width:85vw;margin:auto';
    const title = document.createElement('h2');
    title.textContent = 'Google Photos Enhancements';
    title.style.cssText = 'font:600 19px system-ui;margin:0 0 18px';
    dialog.setAttribute('aria-label', title.textContent);
    dialog.append(title);
    const fields = new Map();
    for (const [key,label] of [
      ['confirmTrash','Ask for confirmation before moving to Trash'],
      ['trashKey','Delete key moves photos to Trash'],
      ['preview','Preview with V or Ctrl+Alt'],
      ['star','Toggle favorites with S or *']
    ]) {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex;gap:10px;align-items:center;margin:14px 0;cursor:pointer';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = key === 'confirmTrash' ? needsConfirmation() : enabledFeature(key);
      fields.set(key, input);
      row.append(input, label);
      dialog.append(row);
    }
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:12px;justify-content:flex-end;margin-top:24px';
    for (const name of ['Cancel','Save']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.style.cssText = 'font:500 15px system-ui;cursor:pointer;padding:8px 16px;border-radius:20px;border:none;' +
        (name === 'Save' ? 'background:#185abc;color:white' : 'background:#eee;color:#202124');
      button.onclick = () => {
        if (name === 'Save') {
          if (needsConfirmation() && !fields.get('confirmTrash').checked &&
              !confirm('Skip confirmation for Delete? This affects all selected photos across all Google Photos accounts in this browser profile.')) return;
          for (const [key,input] of fields) GM_setValue(key, input.checked);
        }
        dialog.close();
      };
      actions.append(button);
    }
    dialog.append(actions);
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('close', () => { settingsOpen = false; dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
    settingsOpen = true;
  }
  const editors = 'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]';
  const overlays = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"]';
  const trash = /^(?:move to (?:the )?(?:trash|bin)|העברה לאשפה|העברה לפח)(?:\s*\(#\))?$/i;

  function visible(el) {
    if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
      r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility === 'visible';
  }

  function isTrashButton(button) {
    const label = button.getAttribute('aria-label') || button.getAttribute('data-tooltip') ||
      button.title || '';
    return trash.test(label.trim()) && !button.closest(':disabled, [aria-disabled="true"], nav, [role="navigation"]') &&
      visible(button);
  }

  let pending = false;
  function invokeTrash(button, viaMenu = false) {
    const ask = needsConfirmation();
    if (ask && !viaMenu) return button.click();
    // Only follow the dialog opened by this shortcut. Cancel on intervening input.
    const url = location.href;
    const controller = new AbortController();
    const observer = new MutationObserver(inspect);
    const timer = setTimeout(stop, 1800);
    const deadline = performance.now() + 1800;
    function stop() {
      controller.abort();
      observer.disconnect();
      clearTimeout(timer);
      pending = false;
    }
    function inspect() {
      if (controller.signal.aborted || performance.now() >= deadline || location.href !== url ||
          document.hidden || (!ask && needsConfirmation())) return stop();
      const active = [...document.querySelectorAll(overlays)].filter(visible);
      if (viaMenu) {
        if (active.some(el => !el.matches('[role="menu"]'))) return stop();
        const items = [...document.querySelectorAll('[role="menuitem"]')].filter(visible);
        const matches = items.filter(item => !item.closest('[aria-disabled="true"], :disabled') &&
          trash.test((item.getAttribute('aria-label') || item.innerText || item.textContent || '').trim()));
        if (!matches.length) return;
        if (matches.length !== 1 || active.length > 1) return stop();
        viaMenu = false;
        if (ask) stop();
        matches[0].click();
        return;
      }
      if (!active.length) return;
      const dialog = active[0];
      if (active.some(el => el.matches('[role="menu"]'))) return;
      if (active.length !== 1) return stop();
      const actions = [...dialog.querySelectorAll('button, [role="button"]')].filter(visible);
      if (!actions.length) return;
      const targets = actions.filter(el => {
        const name = el.getAttribute('aria-label') || el.textContent || '';
        return trash.test(name.trim()) && !el.closest(':disabled, [aria-disabled="true"]');
      });
      stop();
      if (targets.length === 1) targets[0].click();
    }
    pending = true;
    for (const type of ['pointerdown', 'keydown', 'blur', 'pagehide']) {
      window.addEventListener(type, stop, {capture: type !== 'blur', signal: controller.signal});
    }
    observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true});
    try {
      button.click();
      inspect();
    } catch (error) {
      stop();
      throw error;
    }
  }

  function handleDelete(event) {
    if (event.shiftKey || event.altKey || event.ctrlKey) return;
    // Only act when Photos exposes one unambiguous toolbar action.
    const all = [...document.querySelectorAll('button, [role="button"]')];
    const buttons = all.filter(isTrashButton);
    if (buttons.length > 1) return;
    let target = buttons[0];
    if (!target) {
      const named = pattern => all.filter(el =>
        pattern.test((el.getAttribute('aria-label') || el.getAttribute('data-tooltip') || el.title || '').trim()) &&
        visible(el) && !el.closest('[aria-disabled="true"], :disabled'));
      const clear = named(/^(Clear selection|ניקוי הבחירה)$/i);
      let options = named(/^(More options|אפשרויות נוספות)$/i);
      if (clear.length === 1) {
        // The underlying album toolbar can remain mounted during selection.
        let parent = clear[0].parentElement;
        while (parent) {
          const container = parent;
          if (options.some(el => container.contains(el))) break;
          parent = container.parentElement;
        }
        options = options.filter(el => parent?.contains(el));
      } else if (!/\/photo\/[^/]+/.test(location.pathname)) return;
      if (options.length !== 1) return;
      target = options[0];
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && !pending) invokeTrash(target, !buttons.length);
  }

  const preview = (() => {
    let active, pointer;
    window.addEventListener('pointermove', e => {
      if (!active && e.pointerType === 'mouse') pointer = [e.clientX, e.clientY];
    }, true);
    let toast;
    function note(message) {
      toast?.remove();
      const t = toast = document.createElement('div');
      t.style.cssText = 'position:fixed;bottom:32px;left:50%;transform:translateX(-50%);background:#202124;color:white;font:15px system-ui;padding:12px 18px;border-radius:10px;pointer-events:none;z-index:2147483647';
      t.textContent = 'Photos - ' + message;
      (document.fullscreenElement || document.body).append(t);
      setTimeout(() => t.remove(), 3500);
    }
    window.addEventListener('mousemove', e => {
      if (!active) pointer = [e.clientX, e.clientY];
    }, true);

    function thumbnail() {
      const viewer = /\/photo\//.test(location.pathname);
      if (!viewer && !pointer) return;
      const [x,y] = viewer ? [innerWidth/2,innerHeight/2] : pointer;
      const layers = document.elementsFromPoint(x,y);
      const candidates = new Set(layers);
      // The interactive link can be a sibling of an image with pointer-events:none.
      for (const el of document.querySelectorAll('img,video,[style*="background"],[role="img"],canvas')) {
        candidates.add(el);
      }
      let best, score = 0;
      for (const el of candidates) {
        const r = el.getBoundingClientRect();
        if (r.width < 48 || r.height < 48 || x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
        const css = getComputedStyle(el);
        if (css.visibility === 'hidden' || css.opacity === '0') continue;
        let src = el.currentSrc || el.src;
        if (el.tagName === 'VIDEO') src = el.poster;
        if (!src || !/^(https:|blob:|data:image\/)/.test(src))
          src = css.backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
        if (!src && el.tagName === 'CANVAS') {
          try { src = el.toDataURL(); } catch { continue; }
        }
        if (!src || !/^(https:|blob:|data:image\/)/.test(src)) continue;
        const value = Math.min(r.width,r.height) * (layers.includes(el) ? 2 : 1);
        if (value > score) { score = value; best = src; }
      }
      return best;
    }
    const cache = new Map();
    let hoverTimer, pending;
    function variant(src, size) {
      if (!src?.startsWith('https:')) return;
      const u = new URL(src);
      if (!/(^|\.)(googleusercontent\.com|usercontent\.google\.com)$/.test(u.hostname)) return;
      const path = u.pathname.replace(/=[whs]\d+(?:-[\w]+)*$/, '=s' + size);
      if (path === u.pathname) return;
      u.pathname = path;
      return u.href;
    }
    function load(url, priority, ready) {
      if (!url) return;
      let entry = cache.get(url);
      if (entry) {
        cache.delete(url);
        cache.set(url, entry);
        if (priority === 'high') entry.img.fetchPriority = priority;
        if (entry.done) ready?.(entry.img);
        else if (ready) entry.ready = ready;
        return;
      }
      const img = new Image();
      entry = {img, ready};
      cache.set(url, entry);
      while (cache.size > 5) cache.delete(cache.keys().next().value);
      img.fetchPriority = priority;
      img.onload = () => {
        entry.done = true;
        if (pending === entry) pending = null;
        entry.ready?.(img);
        entry.ready = null;
      };
      img.onerror = () => {
        if (pending === entry) pending = null;
        if (cache.get(url) === entry) cache.delete(url);
        entry.ready?.(null);
        entry.ready = null;
      };
      if (priority === 'low') pending = entry;
      img.src = url;
    }
    function cancelHover() { clearTimeout(hoverTimer); }
    window.addEventListener('mousemove', () => {
      cancelHover();
      if (settingsOpen || !enabledFeature('preview') || active || navigator.connection?.saveData) return;
      hoverTimer = setTimeout(() => {
        if (active || document.hidden || pending) return;
        try { load(variant(thumbnail(), 1024), 'low'); } catch {}
      }, 180);
    }, true);
    window.addEventListener('scroll', cancelHover, true);
    document.addEventListener('mouseleave', cancelHover);
    window.addEventListener('blur', cancelHover);
    function upgrade(src, box, image) {
      const size = Math.ceil(Math.max(screen.width, screen.height) * devicePixelRatio);
      const fast = variant(src, Math.min(1024, size));
      const full = variant(src, size);
      if (!fast) return;
      let current = image;
      function display(img) {
        if (!img || active?.box !== box || img.naturalWidth < current.naturalWidth) return;
        current.onerror = null;
        img.style.cssText = current.style.cssText;
        current.replaceWith(img);
        current = img;
      }
      if (cache.get(full)?.done) return display(cache.get(full).img);
      load(fast, 'high', img => {
        if (active?.box !== box) return;
        display(img);
        if (full !== fast) active.timer = setTimeout(() => {
          if (active?.box === box) load(full, 'high', display);
        }, img ? 350 : 0);
      });
    }
    function close() {
      if (!active) return;
      clearTimeout(active.timer);
      const {box} = active;
      active = null;
      if (document.fullscreenElement === box) document.exitFullscreen().catch(() => {});
      box.remove();
    }
    function show(src, key) {
      cancelHover();
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:black;cursor:none;display:grid;place-items:center';
      const image = new Image();
      image.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
      image.onerror = () => { if (active?.box === box) {close(); note('Image could not load');} };
      image.src = src;
      box.append(image);
      (document.fullscreenElement || document.body).append(box);
      active = {box,key};
      // A denied fullscreen request leaves the viewport overlay in place.
      try { if (!document.fullscreenElement) box.requestFullscreen?.().catch(() => {}); } catch {}
      upgrade(src, box, image);

    }
    function handlePreview(e) {
      if (e.repeat || e.shiftKey) return;
      const v = e.code === 'KeyV' && !e.ctrlKey && !e.altKey;
      const chord = e.ctrlKey && e.altKey && ['Control','Alt'].includes(e.key) && !e.getModifierState('AltGraph');
      if (!v && !chord) return;
      let src;
      try { src = thumbnail(); } catch (err) { note('Image lookup failed: ' + err.name); return; }
      if (!src) { if (v) note(pointer ? 'No image detected here' : 'Move the mouse over a photo first'); return; }
      e.preventDefault();
      e.stopImmediatePropagation();
      show(src, v ? 'V' : 'modifiers');
    }
    window.addEventListener('keyup', e => {
      if (!active) return;
      if (active.key === 'V' ? e.code === 'KeyV' : ['Control','Alt'].includes(e.key)) close();
    }, true);
    window.addEventListener('blur', close);
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', close);
    document.addEventListener('fullscreenchange', () => {
      if (active && !document.fullscreenElement) close();
    });
    return {close, cancelHover, handlePreview, note, isOpen: () => !!active};
  })();

  // Use Photos' own toggle, even when the Info pane is open.
  const favoriteLabel = /^(?:(?:add to|remove from) (?:your )?favou?rites|unfavou?rite|favou?rite|הוספה למועדפים|הסרה מהמועדפים|הסרה ממועדפים)(?:\s*\(f\))?$/i;
  function handleFavorite(e) {
    if (!/\/photo\/[^/]+/.test(location.pathname)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || pending) return;
    const buttons = [...document.querySelectorAll('button, [role="button"]')];
    const matches = buttons.filter(el => {
      const names = [el.getAttribute('aria-label'), el.getAttribute('data-tooltip'), el.title];
      return names.some(name => name && favoriteLabel.test(name.trim())) &&
        !el.closest(':disabled, [aria-disabled="true"], nav, [role="navigation"], aside, [role="complementary"]') &&
        visible(el);
    });
    if (matches.length === 1) matches[0].click();
    else preview.note(matches.length ? 'Multiple favorite buttons found' : 'Favorite button not found');
  }

  function onKey(e) {
    if (!e.isTrusted || e.defaultPrevented || e.isComposing || e.metaKey || settingsOpen) return;
    if (e.altKey && e.shiftKey && !e.ctrlKey && e.code === 'KeyP') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) openSettings();
      return;
    }
    const star = !e.altKey && !e.ctrlKey && (e.key === '*' || e.code === 'NumpadMultiply' ||
      (!e.shiftKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')));
    if (preview.isOpen()) {
      if (e.key === 'Escape') preview.close();
      if (star || e.key === 'Delete' || ['Escape','KeyV','Space'].includes(e.code)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    if (e.key !== 'Delete' && !star && !['KeyV','AltLeft','AltRight','ControlLeft','ControlRight'].includes(e.code)) return;
    if (e.composedPath().some(el => el.isContentEditable || el.matches?.(editors))) return;
    if (!star && e.key !== 'Delete') {
      if (enabledFeature('preview')) preview.handlePreview(e);
      return;
    }
    if (/^\/(?:u\/\d+\/)?(?:trash|bin|lockedfolder)(?:\/|$)/.test(location.pathname)) return;
    if ([...document.querySelectorAll(overlays)].some(visible)) return;
    if (star && enabledFeature('star')) handleFavorite(e);
    if (e.key === 'Delete' && enabledFeature('trashKey')) handleDelete(e);
  }
  window.addEventListener('keydown', onKey, true);
  if (typeof GM_registerMenuCommand === 'function')
    GM_registerMenuCommand('Settings (Alt+Shift+P)', openSettings);
})();
