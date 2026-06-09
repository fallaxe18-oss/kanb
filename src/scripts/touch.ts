/**
 * touch.ts — Touch-based drag-and-drop for mobile devices.
 *
 * Native HTML5 drag-and-drop doesn't work on touch devices.
 * This module implements touch-based drag with:
 * - Long press to start drag
 * - Visual feedback (ghost element)
 * - Drop detection via elementFromPoint
 * - Scroll support while dragging
 */

(function () {
  var dragState = null;
  var LONG_PRESS_MS = 400;
  var SCROLL_ZONE = 60;
  var SCROLL_SPEED = 8;

  function createGhost(card) {
    var ghost = card.cloneNode(true);
    ghost.classList.add('card--ghost');
    ghost.style.position = 'fixed';
    ghost.style.pointerEvents = 'none';
    ghost.style.zIndex = '1000';
    ghost.style.width = card.offsetWidth + 'px';
    ghost.style.opacity = '0.9';
    ghost.style.transform = 'rotate(3deg) scale(1.05)';
    ghost.style.boxShadow = '0 20px 40px rgba(0,0,0,0.2)';
    ghost.style.transition = 'none';
    document.body.append(ghost);
    return ghost;
  }

  function findDropTarget(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el) return null;
    var card = el.closest('.card');
    if (card) return card;
    var laneCards = el.closest('.lane__cards');
    if (laneCards) return laneCards;
    return null;
  }

  function scrollBoard(clientY) {
    var board = document.querySelector('.board');
    if (!board) return;
    var rect = board.getBoundingClientRect();
    var relativeY = clientY - rect.top;
    if (relativeY < SCROLL_ZONE) {
      board.scrollTop -= SCROLL_SPEED;
    } else if (relativeY > rect.height - SCROLL_ZONE) {
      board.scrollTop += SCROLL_SPEED;
    }
  }

  function handleTouchStart(e) {
    var card = e.target.closest('.card');
    if (!card) return;
    var touch = e.touches[0];
    var cardId = card.dataset.cardId;
    if (!cardId) return;
    var startX = touch.clientX;
    var startY = touch.clientY;
    var rect = card.getBoundingClientRect();
    var longPressTimer = null;

    function onMove(ev) {
      var dx = Math.abs(ev.touches[0].clientX - startX);
      var dy = Math.abs(ev.touches[0].clientY - startY);
      if (dx > 10 || dy > 10) {
        if (longPressTimer) clearTimeout(longPressTimer);
        card.removeEventListener('touchmove', onMove);
        card.removeEventListener('touchend', onEnd);
      }
    }

    function onEnd() {
      if (longPressTimer) clearTimeout(longPressTimer);
      card.removeEventListener('touchmove', onMove);
      card.removeEventListener('touchend', onEnd);
    }

    longPressTimer = setTimeout(function () {
      e.preventDefault();
      startDrag(card, cardId, startX, startY, rect);
    }, LONG_PRESS_MS);

    card.addEventListener('touchmove', onMove, { passive: true });
    card.addEventListener('touchend', onEnd, { once: true });
  }

  function startDrag(card, cardId, startX, startY, rect) {
    var ghost = createGhost(card);
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    card.classList.add('is-dragging');

    dragState = {
      cardId: cardId,
      ghost: ghost,
      startX: startX,
      startY: startY,
      offsetX: startX - rect.left,
      offsetY: startY - rect.top,
      scrollInterval: null,
    };

    dragState.scrollInterval = window.setInterval(function () {
      if (dragState) scrollBoard(dragState.ghost.getBoundingClientRect().top + dragState.offsetY);
    }, 16);

    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { once: true });
  }

  function onTouchMove(e) {
    if (!dragState) return;
    e.preventDefault();
    var touch = e.touches[0];
    dragState.ghost.style.left = (touch.clientX - dragState.offsetX) + 'px';
    dragState.ghost.style.top = (touch.clientY - dragState.offsetY) + 'px';

    document.querySelectorAll('.lane').forEach(function (l) { l.classList.remove('is-dragover'); });
    document.querySelectorAll('.card.is-ghost-target').forEach(function (c) { c.classList.remove('is-ghost-target'); });

    var target = findDropTarget(touch.clientX, touch.clientY);
    if (target) {
      if (target.classList.contains('card')) {
        target.classList.add('is-ghost-target');
      } else {
        var lane = target.closest('.lane');
        if (lane) lane.classList.add('is-dragover');
      }
    }
  }

  function onTouchEnd(e) {
    if (!dragState) return;
    var touch = e.changedTouches[0];
    var target = findDropTarget(touch.clientX, touch.clientY);

    if (target) {
      var state = window.STACK.state.get();
      var card = state.cards.find(function (c) { return c.id === dragState.cardId; });
      if (card) {
        var toListId = null;
        var idx = 0;

        if (target.classList.contains('lane__cards')) {
          toListId = target.dataset.listId;
          idx = target.querySelectorAll('.card:not(.is-dragging)').length;
        } else if (target.classList.contains('card')) {
          var targetCardId = target.dataset.cardId;
          var targetCard = state.cards.find(function (c) { return c.id === targetCardId; });
          if (targetCard) {
            toListId = targetCard.listId;
            var siblings = state.cards.filter(function (c) { return c.listId === toListId && c.id !== dragState.cardId; });
            idx = siblings.findIndex(function (c) { return c.id === targetCardId; });
            if (idx < 0) idx = siblings.length;
          }
        }

        if (toListId) {
          window.STACK.state.moveCard(dragState.cardId, toListId, idx);
        }
      }
    }

    cleanup();
  }

  function cleanup() {
    if (!dragState) return;
    if (dragState.scrollInterval) clearInterval(dragState.scrollInterval);
    dragState.ghost.remove();
    document.querySelectorAll('.card.is-dragging').forEach(function (c) { c.classList.remove('is-dragging'); });
    document.querySelectorAll('.lane.is-dragover').forEach(function (l) { l.classList.remove('is-dragover'); });
    document.querySelectorAll('.card.is-ghost-target').forEach(function (c) { c.classList.remove('is-ghost-target'); });
    document.removeEventListener('touchmove', onTouchMove);
    document.removeEventListener('touchend', onTouchEnd);
    dragState = null;
  }

  function init() {
    if (!('ontouchstart' in window)) return;
    document.addEventListener('touchstart', handleTouchStart, { passive: false });
  }

  window.STACK = window.STACK || {};
  window.STACK.touch = { init: init };
})();
