/* =========================================================
   do/ing architecture — Interactive Photo Cropper + Grid + Logo Watermark
   - Template rasio: Bebas, 16:9, 4:3, 3:2, 1:1, 4:5, 9:16
   - Grid overlay: Rule of Thirds (3x3), Golden Ratio (φ), Mati
   - Putar 90° & Balik Horizontal
   - Watermark logo "do/ing architecture" kecil di Tengah Bawah (Auto/Putih/Hitam)
   - Tanpa library eksternal, strict CSP, dukungan penuh mouse & sentuh HP.
   ========================================================= */
(function () {
  "use strict";

  var RATIOS = [
    { id: "free", label: "Bebas", ratio: null },
    { id: "16:9", label: "16:9", ratio: 16 / 9 },
    { id: "4:3", label: "4:3", ratio: 4 / 3 },
    { id: "3:2", label: "3:2", ratio: 3 / 2 },
    { id: "1:1", label: "1:1", ratio: 1 },
    { id: "4:5", label: "4:5", ratio: 4 / 5 },
    { id: "9:16", label: "9:16", ratio: 9 / 16 }
  ];

  var GRIDS = [
    { id: "thirds", label: "Grid 3×3" },
    { id: "golden", label: "Golden φ" },
    { id: "none", label: "Tanpa grid" }
  ];

  var WM_TONES = [
    { id: "auto", label: "Otomatis" },
    { id: "light", label: "Putih" },
    { id: "dark", label: "Hitam" }
  ];

  function ratioVal(id) {
    for (var i = 0; i < RATIOS.length; i++) {
      if (RATIOS[i].id === id) return RATIOS[i].ratio;
    }
    return null;
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Gambar tidak dapat dibaca oleh browser."));
      };
      img.src = url;
    });
  }

  function buildTransformedCanvas(img, rotDeg, flipH) {
    var rad = ((rotDeg % 360) + 360) % 360;
    var swap = rad === 90 || rad === 270;
    var w = swap ? img.naturalHeight : img.naturalWidth;
    var h = swap ? img.naturalWidth : img.naturalHeight;
    // Batasi sisi terpanjang ke 2600px agar ringan di HP
    var maxSide = 2600;
    var scale = Math.min(1, maxSide / Math.max(w, h, 1));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    var ctx = c.getContext("2d");
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rad * Math.PI) / 180);
    if (flipH) ctx.scale(-1, 1);
    var dw = swap ? ch : cw;
    var dh = swap ? cw : ch;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return c;
  }

  function detectBottomTone(ctx, x, y, w, h) {
    try {
      var sx = Math.max(0, Math.round(x + w * 0.34));
      var sy = Math.max(0, Math.round(y + h * 0.88));
      var sw = Math.max(4, Math.min(Math.round(w * 0.32), ctx.canvas.width - sx));
      var sh = Math.max(4, Math.min(Math.round(h * 0.1), ctx.canvas.height - sy));
      if (sw <= 0 || sh <= 0) return "light";
      var data = ctx.getImageData(sx, sy, sw, sh).data;
      var sum = 0, count = 0;
      for (var i = 0; i < data.length; i += 16) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        count++;
      }
      var avg = count ? sum / count : 80;
      return avg > 155 ? "dark" : "light";
    } catch (e) {
      return "light";
    }
  }

  /** Gambar watermark logo kecil "do/ing architecture" di Tengah Bawah (Center Bottom). */
  function drawLogoWatermark(ctx, boxX, boxY, boxW, boxH, toneOpt) {
    if (!ctx || boxW < 40 || boxH < 40) return;
    var tone = toneOpt === "light" || toneOpt === "dark" ? toneOpt : detectBottomTone(ctx, boxX, boxY, boxW, boxH);
    var fontSize = Math.max(10, Math.min(34, Math.round(boxW * 0.023)));
    var padBottom = Math.max(10, Math.round(boxH * 0.036));
    var cx = boxX + boxW / 2;
    var cy = boxY + boxH - padBottom;

    ctx.save();
    ctx.font = "700 " + fontSize + "px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    var text = "do/ing architecture";
    // Garis rambut halus kecil di atas teks untuk sentuhan arsitektural
    var ruleW = Math.max(16, Math.round(fontSize * 1.45));
    var ruleY = cy - fontSize - Math.max(4, Math.round(fontSize * 0.28));

    if (tone === "dark") {
      ctx.shadowColor = "rgba(255, 255, 255, 0.55)";
      ctx.shadowBlur = Math.max(3, Math.round(fontSize * 0.35));
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = "rgba(17, 17, 17, 0.78)";
      ctx.fillRect(cx - ruleW / 2, ruleY, ruleW, Math.max(1, Math.round(fontSize * 0.07)));
      ctx.fillText(text, cx, cy);
    } else {
      ctx.shadowColor = "rgba(0, 0, 0, 0.62)";
      ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.42));
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
      ctx.fillRect(cx - ruleW / 2, ruleY, ruleW, Math.max(1, Math.round(fontSize * 0.07)));
      ctx.fillText(text, cx, cy);
    }
    ctx.restore();
  }

  function makeCropRect(imgW, imgH, ratio) {
    if (!ratio) {
      return { x: 0, y: 0, w: imgW, h: imgH };
    }
    var imgRatio = imgW / imgH;
    var w, h;
    if (imgRatio > ratio) {
      h = imgH;
      w = Math.round(h * ratio);
    } else {
      w = imgW;
      h = Math.round(w / ratio);
    }
    return {
      x: Math.round((imgW - w) / 2),
      y: Math.round((imgH - h) / 2),
      w: Math.max(20, w),
      h: Math.max(20, h)
    };
  }

  function openCropper(file, opts) {
    opts = opts || {};
    if (!file || !/^image\//.test(file.type || "")) {
      return Promise.reject(new Error("Berkas bukan gambar yang valid."));
    }

    return loadImageFromFile(file).then(function (img) {
      return new Promise(function (resolve) {
        var state = {
          ratioId: opts.defaultRatio || "3:2",
          gridId: opts.defaultGrid || "thirds",
          rot: 0,
          flipH: false,
          watermark: opts.watermark !== false,
          wmTone: opts.wmTone || "auto",
          srcCanvas: null,
          crop: { x: 0, y: 0, w: 100, h: 100 },
          drag: null
        };

        var wrap = document.createElement("div");
        wrap.className = "da-crop";
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");
        wrap.setAttribute("aria-label", opts.title || "Potong & Watermark Foto");

        var back = document.createElement("div");
        back.className = "da-crop__back";
        wrap.appendChild(back);

        var dlg = document.createElement("div");
        dlg.className = "da-crop__dialog";

        // Header
        var head = document.createElement("div");
        head.className = "da-crop__head";
        var h2 = document.createElement("h2");
        h2.textContent = opts.title || "Potong foto sebelum terbit";
        var dimsEl = document.createElement("span");
        dimsEl.className = "da-crop__dims";
        var closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "da-crop__close";
        closeBtn.setAttribute("aria-label", "Tutup");
        closeBtn.textContent = "×";
        head.appendChild(h2);
        head.appendChild(dimsEl);
        head.appendChild(closeBtn);
        dlg.appendChild(head);

        // Body
        var body = document.createElement("div");
        body.className = "da-crop__body";

        var stageWrap = document.createElement("div");
        stageWrap.className = "da-crop__stage-wrap";
        var cWrap = document.createElement("div");
        cWrap.className = "da-crop__canvas-wrap";
        var canvas = document.createElement("canvas");
        canvas.className = "da-crop__canvas";
        cWrap.appendChild(canvas);
        stageWrap.appendChild(cWrap);
        body.appendChild(stageWrap);

        var sidebar = document.createElement("aside");
        sidebar.className = "da-crop__sidebar";

        // 1. Ratio templates
        var secRatio = document.createElement("div");
        var lblRatio = document.createElement("p");
        lblRatio.className = "da-crop__group-title";
        lblRatio.textContent = "Rasio Template";
        secRatio.appendChild(lblRatio);
        var ratioPills = document.createElement("div");
        ratioPills.className = "da-crop__pills";
        var ratioBtns = {};
        RATIOS.forEach(function (r) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "da-crop__pill" + (r.id === state.ratioId ? " is-active" : "");
          b.textContent = r.label;
          b.addEventListener("click", function () {
            state.ratioId = r.id;
            Object.keys(ratioBtns).forEach(function (k) { ratioBtns[k].classList.toggle("is-active", k === r.id); });
            state.crop = makeCropRect(state.srcCanvas.width, state.srcCanvas.height, r.ratio);
            draw();
          });
          ratioBtns[r.id] = b;
          ratioPills.appendChild(b);
        });
        secRatio.appendChild(ratioPills);
        sidebar.appendChild(secRatio);

        // 2. Grid overlay
        var secGrid = document.createElement("div");
        var lblGrid = document.createElement("p");
        lblGrid.className = "da-crop__group-title";
        lblGrid.textContent = "Garis Bantu (Grid)";
        secGrid.appendChild(lblGrid);
        var gridPills = document.createElement("div");
        gridPills.className = "da-crop__pills";
        var gridBtns = {};
        GRIDS.forEach(function (g) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "da-crop__pill" + (g.id === state.gridId ? " is-active" : "");
          b.textContent = g.label;
          b.addEventListener("click", function () {
            state.gridId = g.id;
            Object.keys(gridBtns).forEach(function (k) { gridBtns[k].classList.toggle("is-active", k === g.id); });
            draw();
          });
          gridBtns[g.id] = b;
          gridPills.appendChild(b);
        });
        secGrid.appendChild(gridPills);
        sidebar.appendChild(secGrid);

        // 3. Transform (Rotate & Flip)
        var secTr = document.createElement("div");
        var lblTr = document.createElement("p");
        lblTr.className = "da-crop__group-title";
        lblTr.textContent = "Orientasi";
        secTr.appendChild(lblTr);
        var trPills = document.createElement("div");
        trPills.className = "da-crop__pills";
        function makeTrBtn(lbl, fn) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "da-crop__pill";
          b.textContent = lbl;
          b.addEventListener("click", fn);
          return b;
        }
        trPills.appendChild(makeTrBtn("↺ 90°", function () { state.rot = (state.rot + 270) % 360; rebuildSource(); }));
        trPills.appendChild(makeTrBtn("↻ 90°", function () { state.rot = (state.rot + 90) % 360; rebuildSource(); }));
        trPills.appendChild(makeTrBtn("⇄ Balik", function () { state.flipH = !state.flipH; rebuildSource(); }));
        trPills.appendChild(makeTrBtn("Reset", function () {
          state.rot = 0; state.flipH = false;
          rebuildSource();
        }));
        secTr.appendChild(trPills);
        sidebar.appendChild(secTr);

        // 4. Watermark logo (Center Bottom)
        var secWm = document.createElement("div");
        var lblWm = document.createElement("p");
        lblWm.className = "da-crop__group-title";
        lblWm.textContent = "Watermark Logo";
        secWm.appendChild(lblWm);
        var chkWrap = document.createElement("label");
        chkWrap.className = "da-crop__check";
        var chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = state.watermark;
        var chkSpan = document.createElement("span");
        chkSpan.textContent = 'Logo kecil "do/ing architecture" (Tengah Bawah)';
        chkWrap.appendChild(chk);
        chkWrap.appendChild(chkSpan);
        secWm.appendChild(chkWrap);

        var wmOpts = document.createElement("div");
        wmOpts.className = "da-crop__wm-opts";
        wmOpts.hidden = !state.watermark;
        var wmToneRow = document.createElement("div");
        wmToneRow.className = "da-crop__pills";
        var wmBtns = {};
        WM_TONES.forEach(function (t) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "da-crop__pill" + (t.id === state.wmTone ? " is-active" : "");
          b.textContent = t.label;
          b.addEventListener("click", function () {
            state.wmTone = t.id;
            Object.keys(wmBtns).forEach(function (k) { wmBtns[k].classList.toggle("is-active", k === t.id); });
            draw();
          });
          wmBtns[t.id] = b;
          wmToneRow.appendChild(b);
        });
        wmOpts.appendChild(wmToneRow);
        var wmHint = document.createElement("p");
        wmHint.className = "da-crop__hint";
        wmHint.textContent = "Mode Otomatis menyesuaikan kontras logo dengan warna bawah foto.";
        wmOpts.appendChild(wmHint);
        secWm.appendChild(wmOpts);

        chk.addEventListener("change", function () {
          state.watermark = chk.checked;
          wmOpts.hidden = !state.watermark;
          draw();
        });
        sidebar.appendChild(secWm);

        var dragTip = document.createElement("p");
        dragTip.className = "da-crop__hint";
        dragTip.textContent = "Geser kotak untuk memindahkan bingkai, atau tarik sudut bingkai untuk mengubah ukuran.";
        sidebar.appendChild(dragTip);

        body.appendChild(sidebar);
        dlg.appendChild(body);

        // Footer
        var foot = document.createElement("div");
        foot.className = "da-crop__foot";
        var skipBtn = document.createElement("button");
        skipBtn.type = "button";
        skipBtn.className = "btn btn--sm";
        skipBtn.textContent = "Pakai tanpa potong";
        var footRight = document.createElement("div");
        footRight.className = "da-crop__foot-actions";
        var cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn--sm";
        cancelBtn.textContent = "Batal";
        var applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "btn btn--primary btn--sm";
        applyBtn.textContent = "Terapkan & Unggah";
        footRight.appendChild(cancelBtn);
        footRight.appendChild(applyBtn);
        foot.appendChild(skipBtn);
        foot.appendChild(footRight);
        dlg.appendChild(foot);

        wrap.appendChild(dlg);
        document.body.appendChild(wrap);
        document.body.classList.add("is-crop-open");

        var ctx = canvas.getContext("2d");

        function rebuildSource() {
          state.srcCanvas = buildTransformedCanvas(img, state.rot, state.flipH);
          canvas.width = state.srcCanvas.width;
          canvas.height = state.srcCanvas.height;
          state.crop = makeCropRect(state.srcCanvas.width, state.srcCanvas.height, ratioVal(state.ratioId));
          draw();
        }

        function draw() {
          var sw = state.srcCanvas.width;
          var sh = state.srcCanvas.height;
          var cr = state.crop;

          ctx.clearRect(0, 0, sw, sh);
          ctx.drawImage(state.srcCanvas, 0, 0);

          // Dim outside crop
          ctx.save();
          ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
          ctx.fillRect(0, 0, sw, cr.y);
          ctx.fillRect(0, cr.y + cr.h, sw, sh - (cr.y + cr.h));
          ctx.fillRect(0, cr.y, cr.x, cr.h);
          ctx.fillRect(cr.x + cr.w, cr.y, sw - (cr.x + cr.w), cr.h);
          ctx.restore();

          // Grid overlay inside crop
          if (state.gridId !== "none") {
            ctx.save();
            var lineW = Math.max(1, sw / 800);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
            ctx.lineWidth = lineW;
            var pts = state.gridId === "golden" ? [0.382, 0.618] : [1 / 3, 2 / 3];
            ctx.beginPath();
            pts.forEach(function (f) {
              var gx = cr.x + cr.w * f;
              var gy = cr.y + cr.h * f;
              ctx.moveTo(gx, cr.y); ctx.lineTo(gx, cr.y + cr.h);
              ctx.moveTo(cr.x, gy); ctx.lineTo(cr.x + cr.w, gy);
            });
            if (state.gridId === "golden") {
              // Architectural center crosshair
              var mx = cr.x + cr.w / 2, my = cr.y + cr.h / 2;
              var tick = Math.min(cr.w, cr.h) * 0.04;
              ctx.moveTo(mx - tick, my); ctx.lineTo(mx + tick, my);
              ctx.moveTo(mx, my - tick); ctx.lineTo(mx, my + tick);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Live watermark preview inside crop
          if (state.watermark) {
            drawLogoWatermark(ctx, cr.x, cr.y, cr.w, cr.h, state.wmTone);
          }

          // Crisp crop border & architectural corner brackets
          ctx.save();
          var bw = Math.max(1.5, sw / 520);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = bw;
          ctx.strokeRect(cr.x + bw / 2, cr.y + bw / 2, Math.max(1, cr.w - bw), Math.max(1, cr.h - bw));

          var arm = Math.max(14, Math.min(36, Math.min(cr.w, cr.h) * 0.16));
          ctx.lineWidth = Math.max(3, sw / 240);
          ctx.strokeStyle = "#ffffff";
          ctx.shadowColor = "rgba(0,0,0,0.45)";
          ctx.shadowBlur = 4;
          var corners = [
            [cr.x, cr.y, 1, 1],
            [cr.x + cr.w, cr.y, -1, 1],
            [cr.x, cr.y + cr.h, 1, -1],
            [cr.x + cr.w, cr.y + cr.h, -1, -1]
          ];
          ctx.beginPath();
          corners.forEach(function (c) {
            ctx.moveTo(c[0], c[1] + c[3] * arm);
            ctx.lineTo(c[0], c[1]);
            ctx.lineTo(c[0] + c[2] * arm, c[1]);
          });
          ctx.stroke();
          ctx.restore();

          dimsEl.textContent = Math.round(cr.w) + " × " + Math.round(cr.h) + " px" + (state.ratioId !== "free" ? " · " + state.ratioId : "");
        }

        function clientToCanvas(e) {
          var rect = canvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return { x: 0, y: 0 };
          return {
            x: ((e.clientX - rect.left) / rect.width) * canvas.width,
            y: ((e.clientY - rect.top) / rect.height) * canvas.height
          };
        }

        function hitTest(px, py) {
          var cr = state.crop;
          var rect = canvas.getBoundingClientRect();
          var tol = Math.max(24, (32 / Math.max(1, rect.width)) * canvas.width);
          var handles = [
            { mode: "nw", x: cr.x, y: cr.y },
            { mode: "ne", x: cr.x + cr.w, y: cr.y },
            { mode: "sw", x: cr.x, y: cr.y + cr.h },
            { mode: "se", x: cr.x + cr.w, y: cr.y + cr.h }
          ];
          for (var i = 0; i < handles.length; i++) {
            if (Math.hypot(px - handles[i].x, py - handles[i].y) <= tol) return handles[i].mode;
          }
          if (px >= cr.x && px <= cr.x + cr.w && py >= cr.y && py <= cr.y + cr.h) return "move";
          return null;
        }

        canvas.addEventListener("pointerdown", function (e) {
          var pt = clientToCanvas(e);
          var mode = hitTest(pt.x, pt.y);
          if (!mode) return;
          e.preventDefault();
          try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
          state.drag = {
            id: e.pointerId,
            mode: mode,
            sx: pt.x,
            sy: pt.y,
            orig: { x: state.crop.x, y: state.crop.y, w: state.crop.w, h: state.crop.h }
          };
        });

        canvas.addEventListener("pointermove", function (e) {
          var pt = clientToCanvas(e);
          if (!state.drag) {
            var hm = hitTest(pt.x, pt.y);
            canvas.style.cursor = hm === "move" ? "grab" : (hm === "nw" || hm === "se" ? "nwse-resize" : (hm === "ne" || hm === "sw" ? "nesw-resize" : "crosshair"));
            return;
          }
          if (e.pointerId !== state.drag.id) return;
          e.preventDefault();
          var d = state.drag;
          var sw = state.srcCanvas.width;
          var sh = state.srcCanvas.height;
          var dx = pt.x - d.sx;
          var dy = pt.y - d.sy;
          var minS = Math.max(48, Math.round(Math.min(sw, sh) * 0.1));
          var ratio = ratioVal(state.ratioId);

          if (d.mode === "move") {
            state.crop.x = Math.max(0, Math.min(sw - d.orig.w, d.orig.x + dx));
            state.crop.y = Math.max(0, Math.min(sh - d.orig.h, d.orig.y + dy));
            draw();
            return;
          }

          // Corner resize relative to opposite anchor
          var anchorX = (d.mode === "nw" || d.mode === "sw") ? (d.orig.x + d.orig.w) : d.orig.x;
          var anchorY = (d.mode === "nw" || d.mode === "ne") ? (d.orig.y + d.orig.h) : d.orig.y;
          var left = d.mode === "nw" || d.mode === "sw";
          var top = d.mode === "nw" || d.mode === "ne";

          var maxW = left ? anchorX : (sw - anchorX);
          var maxH = top ? anchorY : (sh - anchorY);
          var rawW = left ? (anchorX - pt.x) : (pt.x - anchorX);
          var rawH = top ? (anchorY - pt.y) : (pt.y - anchorY);

          var nw, nh;
          if (ratio) {
            // Fit inside [minS..maxW] x [minS..maxH] preserving ratio
            var maxFitW = Math.min(maxW, maxH * ratio);
            var wFromX = rawW;
            var wFromY = rawH * ratio;
            nw = Math.abs(dx) >= Math.abs(dy) ? wFromX : wFromY;
            nw = Math.max(minS, Math.min(maxFitW, nw));
            nh = nw / ratio;
            if (nh < minS) {
              nh = Math.min(maxH, minS);
              nw = nh * ratio;
            }
          } else {
            nw = Math.max(minS, Math.min(maxW, rawW));
            nh = Math.max(minS, Math.min(maxH, rawH));
          }

          state.crop = {
            x: left ? (anchorX - nw) : anchorX,
            y: top ? (anchorY - nh) : anchorY,
            w: nw,
            h: nh
          };
          draw();
        });

        function endDrag(e) {
          if (state.drag && e.pointerId === state.drag.id) {
            state.drag = null;
          }
        }
        canvas.addEventListener("pointerup", endDrag);
        canvas.addEventListener("pointercancel", endDrag);

        function exportResult(useFullImage) {
          applyBtn.disabled = true;
          skipBtn.disabled = true;
          var cr = useFullImage
            ? { x: 0, y: 0, w: state.srcCanvas.width, h: state.srcCanvas.height }
            : state.crop;
          var outW = Math.max(1, Math.round(cr.w));
          var outH = Math.max(1, Math.round(cr.h));
          var out = document.createElement("canvas");
          out.width = outW;
          out.height = outH;
          var octx = out.getContext("2d");
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = "high";
          octx.drawImage(state.srcCanvas, cr.x, cr.y, cr.w, cr.h, 0, 0, outW, outH);
          if (state.watermark) {
            drawLogoWatermark(octx, 0, 0, outW, outH, state.wmTone);
          }

          var mime = "image/jpeg";
          var ext = ".jpg";
          if (file.type === "image/png" && !state.watermark) {
            mime = "image/png";
            ext = ".png";
          }
          var baseName = String(file.name || "foto").replace(/\.[^.]+$/, "");
          var outName = baseName + ext;

          out.toBlob(function (blob) {
            cleanup();
            if (!blob) {
              resolve(null);
              return;
            }
            var outFile;
            try {
              outFile = new File([blob], outName, { type: blob.type || mime, lastModified: Date.now() });
            } catch (e) {
              outFile = blob;
              outFile.name = outName;
            }
            resolve({
              file: outFile,
              blob: blob,
              width: outW,
              height: outH,
              watermarked: !!state.watermark,
              ratio: useFullImage ? "original" : state.ratioId
            });
          }, mime, 0.92);
        }

        function onKey(e) {
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }

        function cleanup() {
          document.removeEventListener("keydown", onKey);
          document.body.classList.remove("is-crop-open");
          if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        }

        function cancel() {
          cleanup();
          resolve(null);
        }

        closeBtn.addEventListener("click", cancel);
        cancelBtn.addEventListener("click", cancel);
        back.addEventListener("click", cancel);
        skipBtn.addEventListener("click", function () { exportResult(true); });
        applyBtn.addEventListener("click", function () { exportResult(false); });
        document.addEventListener("keydown", onKey);

        rebuildSource();
        applyBtn.focus();
      });
    });
  }

  window.DACropper = {
    open: openCropper,
    drawLogoWatermark: drawLogoWatermark
  };
})();
