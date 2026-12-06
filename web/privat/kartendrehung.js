/*
 * Kartendrehung der Polizei Lagekarte
 * © 2026 Bastian Bischofberger. Alle Rechte vorbehalten.
 *
 * Eigene Umsetzung für Leaflet 1.9 (Leaflet selbst: BSD-2-Clause, © Vladimir Agafonkin, © CloudMade).
 * Ersetzt in der Polizei Lagekarte die frühere Fremd-Erweiterung und bietet der App das Gleiche:
 *   map.setBearing(grad), map.getBearing()   Drehung in Grad (0 = Norden oben, 0 bis 360)
 *   Ereignis «rotate»                         nach jeder Änderung der Drehung
 *   map.touchRotate                           Drehen mit zwei Fingern ein/aus (Option touchRotate)
 *   map.shiftKeyRotate                        Drehen mit Umschalt + Mausrad (Option shiftKeyRotate)
 *   Marker-Option rotateWithView              Symbol dreht mit der Karte, sonst bleibt es aufrecht
 * Wirkt nur auf Karten mit der Option «rotate: true».
 *
 * Aufbau: Alle Ebenen der Karte liegen in einer zusätzlichen Ebene, die per CSS um die Kartenmitte gedreht wird.
 * Leaflet rechnet intern weiter ungedreht; nur die Umrechnung zwischen Bildschirm und Karte wird gedreht.
 */
(function () {
  'use strict';
  if (!window.L || L.Map.prototype.setBearing) return;

  var RAD = Math.PI / 180;
  var NULL = L.point(0, 0);

  // Punkt p um den Punkt c drehen (Grad, im Uhrzeigersinn auf dem Bildschirm)
  function turn(p, deg, c) {
    if (!deg) return p;
    var a = deg * RAD, cos = Math.cos(a), sin = Math.sin(a), x = p.x - c.x, y = p.y - c.y;
    return L.point(c.x + x * cos - y * sin, c.y + x * sin + y * cos);
  }
  function norm(deg) { deg = (+deg || 0) % 360; return deg < 0 ? deg + 360 : deg; }
  // halbe Breite/Höhe des Rechtecks, das den gedrehten Bildschirm in der ungedrehten Karte umschliesst
  function coverHalf(map, pad) {
    var s = map.getSize(), a = (map._lrDeg || 0) * RAD, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
    return L.point(s.x * c + s.y * n, s.x * n + s.y * c).multiplyBy(0.5 + pad);
  }

  // ---------- Karte ----------
  var MP = L.Map.prototype;
  var mapOrig = {
    c2l: MP.containerPointToLayerPoint,
    l2c: MP.layerPointToContainerPoint,
    getBounds: MP.getBounds,
    createPane: MP.createPane
  };
  L.Map.mergeOptions({ rotate: false, bearing: 0, touchRotate: false, shiftKeyRotate: true, bounceAtZoomLimits: false });

  L.Map.include({
    getBearing: function () { return this._lrDeg || 0; },

    setBearing: function (deg) {
      if (!this.options.rotate) return this;
      deg = norm(deg);
      if (deg === (this._lrDeg || 0)) return this;
      this._lrDeg = deg;
      this._lrApply();
      this.fire('rotate');
      this._lrRefresh();
      return this;
    },

    // Bildschirmpunkt → Kartenebene: zuerst um die Mitte zurückdrehen
    containerPointToLayerPoint: function (p) {
      if (!this._lrDeg) return mapOrig.c2l.call(this, p);
      return mapOrig.c2l.call(this, turn(L.point(p), -this._lrDeg, this.getSize().divideBy(2)));
    },
    layerPointToContainerPoint: function (p) {
      var q = mapOrig.l2c.call(this, p);
      return this._lrDeg ? turn(q, this._lrDeg, this.getSize().divideBy(2)) : q;
    },

    // Bei gedrehter Karte: Rechteck um alle vier Bildschirmecken
    getBounds: function () {
      if (!this._lrDeg) return mapOrig.getBounds.call(this);
      var s = this.getSize();
      return L.latLngBounds([
        this.containerPointToLatLng([0, 0]), this.containerPointToLatLng([s.x, 0]),
        this.containerPointToLatLng([s.x, s.y]), this.containerPointToLatLng([0, s.y])
      ]);
    },

    // neue Ebenen ohne Angabe kommen ebenfalls in die drehende Ebene
    createPane: function (name, container) {
      return mapOrig.createPane.call(this, name, container || this._lrPane || this._mapPane);
    },

    // Drehung auf die Ebene übertragen (Drehpunkt = Bildschirmmitte)
    _lrApply: function () {
      var pane = this._lrPane;
      if (!pane) return;
      var d = this._lrDeg || 0;
      if (!d) { pane.style.transform = ''; return; }
      var c = this.getSize().divideBy(2).subtract(this._getMapPanePos());
      pane.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px) rotate(' + d + 'deg) translate(' + (-c.x) + 'px,' + (-c.y) + 'px)';
    },

    // Kacheln und Linien für den neuen (gedrehten) Ausschnitt nachladen, höchstens alle 120 ms
    _lrRefresh: function () {
      var map = this;
      if (!this._lrThrottled) {
        this._lrThrottled = L.Util.throttle(function () {
          if (!map._loaded || map._animatingZoom) return;
          map.eachLayer(function (l) {
            if (l instanceof L.GridLayer || l instanceof L.Renderer) l._update();
          });
        }, 120);
      }
      this._lrThrottled();
    }
  });

  L.Map.addInitHook(function () {
    if (!this.options.rotate) return;
    var mapPane = this._mapPane;
    var pane = this._lrPane = L.DomUtil.create('div', 'leaflet-pane leaflet-lr-pane');
    pane.style.transformOrigin = '0 0';
    Array.prototype.slice.call(mapPane.children).forEach(function (el) {
      if (L.DomUtil.hasClass(el, 'leaflet-pane')) pane.appendChild(el);
    });
    mapPane.insertBefore(pane, mapPane.firstChild);
    this.on('move zoom viewreset resize zoomend load', this._lrApply, this);
    if (this.options.bearing) this.setBearing(this.options.bearing);
  });

  // ---------- Verschieben mit Maus/Finger ----------
  // Die Bewegung auf dem Bildschirm in die ungedrehte Kartenebene zurückdrehen
  function fixDrag(draggable, deg) {
    if (!deg || !draggable._newPos) return;
    draggable._newPos = draggable._startPos.add(turn(draggable._newPos.subtract(draggable._startPos), -deg, NULL));
  }
  var dragLimit = L.Map.Drag.prototype._onPreDragLimit;
  L.Map.Drag.prototype._onPreDragLimit = function (e) {
    fixDrag(this._draggable, this._map._lrDeg);
    return dragLimit.call(this, e);
  };

  // Pfeiltasten verschieben in Bildschirmrichtung
  var keyDown = L.Map.Keyboard.prototype._onKeyDown;
  L.Map.Keyboard.prototype._onKeyDown = function (e) {
    var map = this._map, d = map._lrDeg;
    if (!d) return keyDown.call(this, e);
    var panBy = map.panBy;
    map.panBy = function (o, opt) { return panBy.call(map, turn(L.point(o), -d, NULL), opt); };
    try { return keyDown.call(this, e); } finally { delete map.panBy; }
  };

  // ---------- Kacheln und Linien ----------
  var tiledBounds = L.GridLayer.prototype._getTiledPixelBounds;
  L.GridLayer.prototype._getTiledPixelBounds = function (center) {
    var map = this._map;
    if (!map._lrDeg) return tiledBounds.call(this, center);
    var mapZoom = map._animatingZoom ? Math.max(map._animateToZoom, map.getZoom()) : map.getZoom(),
        scale = map.getZoomScale(mapZoom, this._tileZoom),
        mid = map.project(center, this._tileZoom).floor(),
        half = coverHalf(map, 0).divideBy(scale);
    return new L.Bounds(mid.subtract(half), mid.add(half));
  };

  var rUpdate = L.Renderer.prototype._update, rTransform = L.Renderer.prototype._updateTransform;
  L.Renderer.prototype._update = function () {
    var map = this._map;
    if (!map._lrDeg) { this._lrHalf = null; return rUpdate.call(this); }
    var half = this._lrHalf = coverHalf(map, this.options.padding),
        mid = map.getSize().divideBy(2).subtract(map._getMapPanePos());
    this._bounds = new L.Bounds(mid.subtract(half).round(), mid.add(half).round());
    this._center = map.getCenter();
    this._zoom = map.getZoom();
  };
  L.Renderer.prototype._updateTransform = function (center, zoom) {
    if (!this._lrHalf) return rTransform.call(this, center, zoom);
    var map = this._map,
        scale = map.getZoomScale(zoom, this._zoom),
        topLeft = this._lrHalf.multiplyBy(-scale).add(map.project(this._center, zoom)).subtract(map._getNewPixelOrigin(center, zoom));
    if (L.Browser.any3d) L.DomUtil.setTransform(this._container, topLeft, scale);
    else L.DomUtil.setPosition(this._container, topLeft);
  };

  // ---------- Symbole (Marker) ----------
  // Die Ebene dreht mit; Symbole ohne rotateWithView werden darum zurückgedreht und bleiben aufrecht.
  L.Marker.mergeOptions({ rotateWithView: false });
  var MK = L.Marker.prototype, mkSetPos = MK._setPos, mkEvents = MK.getEvents, mkInit = MK._initInteraction;
  var dragPatched = false;

  L.Marker.include({
    getEvents: function () {
      var ev = mkEvents.call(this);
      if (this._map && this._map.options.rotate) ev.rotate = this.update;
      return ev;
    },
    _setPos: function (pos) {
      mkSetPos.call(this, pos);
      var map = this._map;
      if (!map || !map.options.rotate) return;
      this._lrTurnIcon();
      if (map._lrDeg) { // Stapelreihenfolge nach der Höhe auf dem Bildschirm
        this._zIndex = Math.round(map.layerPointToContainerPoint(pos).y) + this.options.zIndexOffset;
        this._resetZIndex();
      }
    },
    _lrTurnIcon: function () {
      var map = this._map, d = map && !this.options.rotateWithView ? -(map._lrDeg || 0) : 0;
      [this._icon, this._shadow].forEach(function (el) {
        if (!el) return;
        var t = el.style.transform || '', had = t.indexOf('rotate(') >= 0;
        if (!d && !had) return;
        t = t.replace(/\s*rotate\([^)]*\)/g, '');
        if (d) {
          // um den Ankerpunkt drehen (Leaflet verschiebt das Symbol per Rand um den Anker)
          el.style.transformOrigin = (-parseFloat(el.style.marginLeft) || 0) + 'px ' + (-parseFloat(el.style.marginTop) || 0) + 'px';
          t += ' rotate(' + d + 'deg)';
        }
        el.style.transform = t;
      });
    },
    _initInteraction: function () {
      var res = mkInit.apply(this, arguments);
      var dr = this.dragging;
      if (dr && !dragPatched) {
        var on = dr.enabled();
        if (on) dr.disable();
        patchMarkerDrag(Object.getPrototypeOf(dr));
        dragPatched = true;
        if (on) dr.enable();
      }
      return res;
    }
  });

  // Ziehen von Symbolen bei gedrehter Karte (Leaflets Ziehen-Handler ist nicht öffentlich, darum über den Prototyp)
  function patchMarkerDrag(proto) {
    var preDrag = proto._onPreDrag, onDrag = proto._onDrag, dragEnd = proto._onDragEnd, adjustPan = proto._adjustPan;
    proto._onPreDrag = function (e) {
      var map = this._marker._map;
      if (map) fixDrag(this._draggable, map._lrDeg);
      return preDrag.call(this, e);
    };
    proto._onDrag = function (e) {
      onDrag.call(this, e);
      var m = this._marker;
      if (m._map && m._map.options.rotate) m._lrTurnIcon();
    };
    proto._onDragEnd = function (e) {
      var m = this._marker;
      if (m._map && m._map._lrDeg) m.update();
      return dragEnd.call(this, e);
    };
    // Karte mitschieben, wenn das Symbol an den Bildschirmrand gezogen wird (in Bildschirmrichtung)
    proto._adjustPan = function (e) {
      var m = this._marker, map = m._map;
      if (!map || !map._lrDeg) return adjustPan.call(this, e);
      var speed = m.options.autoPanSpeed, pad = L.point(m.options.autoPanPadding), size = map.getSize(),
          sp = map.layerPointToContainerPoint(L.DomUtil.getPosition(m._icon));
      var part = function (v, max, p) { return v < p ? (v - p) / p : (v > max - p ? (v - (max - p)) / p : 0); };
      var move = L.point(part(sp.x, size.x, pad.x), part(sp.y, size.y, pad.y)).multiplyBy(speed);
      if (!move.x && !move.y) return;
      move = turn(move, -map._lrDeg, NULL);
      map.panBy(move, { animate: false });
      this._draggable._newPos._add(move);
      this._draggable._startPos._add(move);
      L.DomUtil.setPosition(m._icon, this._draggable._newPos);
      this._onDrag(e);
      this._panRequest = L.Util.requestAnimFrame(this._adjustPan.bind(this, e));
    };
  }

  // ---------- Zwei Finger: zoomen, verschieben und (wenn freigegeben) drehen ----------
  var TZ = L.Map.TouchZoom.prototype, tzStart = TZ._onTouchStart, tzMove = TZ._onTouchMove, tzEnd = TZ._onTouchEnd;
  function touchPoints(map, e) {
    return [map.mouseEventToContainerPoint(e.touches[0]), map.mouseEventToContainerPoint(e.touches[1])];
  }
  TZ._onTouchStart = function (e) {
    var map = this._map;
    if (!map.options.rotate || map.options.touchZoom === 'center') return tzStart.call(this, e);
    if (!e.touches || e.touches.length !== 2 || map._animatingZoom || this._zooming) return;
    var p = touchPoints(map, e);
    this._centerPoint = map.getSize()._divideBy(2);
    this._startLatLng = map.containerPointToLatLng(this._centerPoint);
    this._pinchStartLatLng = map.containerPointToLatLng(p[0].add(p[1])._divideBy(2));
    this._startDist = p[0].distanceTo(p[1]);
    this._startZoom = map.getZoom();
    this._startAngle = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    this._startBearing = map.getBearing();
    this._lrTurning = !!(map.touchRotate && map.touchRotate.enabled());
    this._moved = false;
    this._zooming = true;
    map._stop();
    L.DomEvent.on(document, 'touchmove', this._onTouchMove, this);
    L.DomEvent.on(document, 'touchend touchcancel', this._onTouchEnd, this);
    L.DomEvent.preventDefault(e);
  };
  TZ._onTouchMove = function (e) {
    var map = this._map;
    if (!map.options.rotate || map.options.touchZoom === 'center') return tzMove.call(this, e);
    if (!e.touches || e.touches.length !== 2 || !this._zooming) return;
    var p = touchPoints(map, e),
        scale = p[0].distanceTo(p[1]) / this._startDist,
        zoom = map.getScaleZoom(scale, this._startZoom);
    if (!map.options.bounceAtZoomLimits &&
        ((zoom < map.getMinZoom() && scale < 1) || (zoom > map.getMaxZoom() && scale > 1))) {
      zoom = map._limitZoom(zoom);
    }
    var bearing = map.getBearing();
    if (this._lrTurning) {
      bearing = norm(this._startBearing + (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) - this._startAngle) / RAD);
    }
    var delta = p[0].add(p[1])._divideBy(2)._subtract(this._centerPoint);
    if (scale === 1 && !delta.x && !delta.y && bearing === map.getBearing()) return;
    // Der Punkt zwischen den Fingern bleibt unter den Fingern
    this._zoom = zoom;
    this._center = map.unproject(map.project(this._pinchStartLatLng, zoom).subtract(turn(delta, -bearing, NULL)), zoom);
    if (bearing !== map.getBearing()) map.setBearing(bearing);
    if (!this._moved) { map._moveStart(true, false); this._moved = true; }
    L.Util.cancelAnimFrame(this._animRequest);
    this._animRequest = L.Util.requestAnimFrame(L.Util.bind(map._move, map, this._center, this._zoom, { pinch: true, round: false }, undefined), this, true);
    L.DomEvent.preventDefault(e);
  };
  TZ._onTouchEnd = function () {
    var map = this._map;
    if (!map.options.rotate || map.options.touchZoom === 'center') return tzEnd.call(this);
    L.DomEvent.off(document, 'touchmove', this._onTouchMove, this);
    L.DomEvent.off(document, 'touchend touchcancel', this._onTouchEnd, this);
    var moved = this._moved && this._zooming;
    this._zooming = false;
    if (!moved) return;
    L.Util.cancelAnimFrame(this._animRequest);
    if (map.options.zoomAnimation) map._animateZoom(this._center, map._limitZoom(this._zoom), true, map.options.zoomSnap);
    else map._resetView(this._center, map._limitZoom(this._zoom));
  };

  // Schalter für das Drehen mit zwei Fingern (die Geste selbst steckt oben im Zwei-Finger-Zoom)
  L.Map.TouchRotate = L.Handler.extend({ addHooks: function () {}, removeHooks: function () {} });
  L.Map.addInitHook('addHandler', 'touchRotate', L.Map.TouchRotate);

  // ---------- Umschalt + Mausrad: in 5°-Schritten drehen ----------
  L.Map.ShiftKeyRotate = L.Handler.extend({
    addHooks: function () {
      this._fn = this._fn || L.Util.bind(this._onWheel, this);
      // in der Einfangphase, damit das Mausrad-Zoomen von Leaflet das Ereignis nicht mehr bekommt
      this._map._container.addEventListener('wheel', this._fn, { capture: true, passive: false });
    },
    removeHooks: function () {
      this._map._container.removeEventListener('wheel', this._fn, { capture: true });
    },
    _onWheel: function (e) {
      var map = this._map;
      if (!e.shiftKey || !map.options.rotate) return;
      e.preventDefault();
      e.stopPropagation();
      var d = e.deltaY || e.deltaX; // mit Umschalt melden manche Browser die Bewegung waagrecht
      if (d) map.setBearing(map.getBearing() + 5 * (d > 0 ? 1 : -1));
    }
  });
  L.Map.addInitHook('addHandler', 'shiftKeyRotate', L.Map.ShiftKeyRotate);
})();
