var canvasPreviewZoom = 1;
    var canvasPreviewFit = true;

    function getFitZoom() {
      var wrap = document.getElementById("canvasScrollWrap");
      var width = Number(canvas.dataset.baseWidth || canvas.width);
      var height = Number(canvas.dataset.baseHeight || canvas.height);
      if (!wrap || !wrap.clientWidth || !wrap.clientHeight) {
        return 1;
      }
      var style = getComputedStyle(wrap);
      var padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      var padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      return Math.max(0.02, Math.min(4, (wrap.clientWidth - padX) / width, (wrap.clientHeight - padY) / height));
    }

    function setCanvasStyleSize(width, height) {
      canvas.dataset.baseWidth = width;
      canvas.dataset.baseHeight = height;
      if (canvasPreviewFit) {
        canvasPreviewZoom = getFitZoom();
      }
      canvas.style.width = Math.max(1, Math.floor(width * canvasPreviewZoom)) + "px";
      canvas.style.height = Math.max(1, Math.floor(height * canvasPreviewZoom)) + "px";
      updateZoomControls();
    }

    function updateZoomControls() {
      var wrap = document.getElementById("canvasScrollWrap");
      document.getElementById("zoomValue").textContent = Math.round(canvasPreviewZoom * 100) + "%";
      document.getElementById("fitButton").setAttribute("aria-pressed", String(canvasPreviewFit));
      document.getElementById("panButtons").hidden = wrap.scrollWidth <= wrap.clientWidth + 1;
      wrap.classList.toggle("can-pan", wrap.scrollWidth > wrap.clientWidth + 1 || wrap.scrollHeight > wrap.clientHeight + 1);
    }

    function fitCanvasPreview() {
      canvasPreviewFit = true;
      setCanvasStyleSize(Number(canvas.dataset.baseWidth || canvas.width), Number(canvas.dataset.baseHeight || canvas.height));
    }

    function zoomCanvasPreview(factor) {
      var rect = document.getElementById("canvasScrollWrap").getBoundingClientRect();
      applyCanvasPreviewZoom(canvasPreviewZoom * factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    }

    function applyCanvasPreviewZoom(newZoom, focusX, focusY) {
      var wrap = document.getElementById("canvasScrollWrap");
      var before = canvas.getBoundingClientRect();
      canvasPreviewFit = false;
      canvasPreviewZoom = Math.min(4, Math.max(0.1, newZoom));
      setCanvasStyleSize(Number(canvas.dataset.baseWidth || canvas.width), Number(canvas.dataset.baseHeight || canvas.height));
      if (wrap && focusX !== undefined && focusY !== undefined) {
        // Keep the point under the pointer where it is.
        var after = canvas.getBoundingClientRect();
        wrap.scrollLeft += after.left + (focusX - before.left) / before.width * after.width - focusX;
        wrap.scrollTop += after.top + (focusY - before.top) / before.height * after.height - focusY;
      }
    }

    function setCanvasScale() {
      if (ctx) {
        ctx.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
      }
    }

    function resizeCanvasForMap(cols, rows, startX, startY, stepX, stepY, endX, endY) {
      var width = Math.ceil((Math.max(0, startX) + cols * stepX + (typeof endX === "number" ? endX : canvasPadding)) * canvasScale);
      var height = Math.ceil((Math.max(0, startY) + rows * stepY + (typeof endY === "number" ? endY : canvasPadding)) * canvasScale);
      width = Math.max(1, width);
      height = Math.max(1, height);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      setCanvasStyleSize(width, height);
      setCanvasScale();
    }

    function resetCanvasSize() {
      if (canvas.width !== canvasBaseWidth || canvas.height !== canvasBaseHeight) {
        canvas.width = canvasBaseWidth;
        canvas.height = canvasBaseHeight;
      }
      setCanvasStyleSize(canvasBaseWidth, canvasBaseHeight);
      setCanvasScale();
    }

    function scrollCanvasPreview(direction) {
      var wrap = document.getElementById("canvasScrollWrap");
      if (!wrap) {
        return;
      }
      wrap.scrollBy({ left: direction * Math.max(280, wrap.clientWidth * 0.8), behavior: "smooth" });
    }

    function centerCanvasPreview() {
      var wrap = document.getElementById("canvasScrollWrap");
      if (!wrap) {
        return;
      }
      wrap.scrollTo({ left: Math.max(0, (wrap.scrollWidth - wrap.clientWidth) / 2), top: Math.max(0, (wrap.scrollHeight - wrap.clientHeight) / 2), behavior: "smooth" });
    }

    function setupCanvasDragPan() {
      var wrap = document.getElementById("canvasScrollWrap");
      if (!wrap || wrap.dataset.dragPanReady === "true") {
        return;
      }

      wrap.dataset.dragPanReady = "true";
      var isDown = false;
      var startX = 0;
      var startY = 0;
      var startScrollLeft = 0;
      var startScrollTop = 0;
      var moved = false;

      wrap.addEventListener("pointerdown", function(e) {
        if (e.button !== undefined && e.button !== 0) {
          return;
        }

        isDown = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        startScrollLeft = wrap.scrollLeft;
        startScrollTop = wrap.scrollTop;
        wrap.classList.add("is-dragging");
        wrap.setPointerCapture(e.pointerId);
      });

      wrap.addEventListener("pointermove", function(e) {
        if (!isDown) {
          return;
        }

        var dx = e.clientX - startX;
        var dy = e.clientY - startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          moved = true;
        }

        wrap.scrollLeft = startScrollLeft - dx;
        wrap.scrollTop = startScrollTop - dy;
        e.preventDefault();
      });

      function stopDrag(e) {
        if (!isDown) {
          return;
        }

        isDown = false;
        wrap.classList.remove("is-dragging");
        if (e && e.pointerId !== undefined && wrap.hasPointerCapture(e.pointerId)) {
          wrap.releasePointerCapture(e.pointerId);
        }
      }

      wrap.addEventListener("pointerup", stopDrag);
      wrap.addEventListener("pointercancel", stopDrag);
      wrap.addEventListener("pointerleave", stopDrag);
      wrap.addEventListener("click", function(e) {
        if (moved) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);

      wrap.addEventListener("wheel", function(e) {
        if (e.ctrlKey || e.metaKey) {
          applyCanvasPreviewZoom(canvasPreviewZoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX, e.clientY);
          e.preventDefault();
          return;
        }

        // A wide map scrolls sideways with a normal wheel, unless it also scrolls up and down.
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && wrap.scrollHeight <= wrap.clientHeight + 1 && wrap.scrollWidth > wrap.clientWidth + 1) {
          wrap.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      }, { passive: false });

      new ResizeObserver(function() {
        if (canvasPreviewFit) {
          fitCanvasPreview();
        } else {
          updateZoomControls();
        }
      }).observe(wrap);
    }

    window.__urageMapGeneratorBecameVisible = fitCanvasIfNeeded;
    function fitCanvasIfNeeded() {
      if (canvasPreviewFit) {
        fitCanvasPreview();
      }
    }
