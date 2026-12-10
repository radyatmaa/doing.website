/* =========================================================
   do/ing architecture — Social Share Suite & Minimalist Instagram Story Generator
   - Mendukung: LinkedIn, Instagram (+ Instagram Stories 9:16 1080×1920), Facebook, Threads, X, Salin Tautan.
   - Kartu Instagram Story bergaya minimalis monokrom selaras desain web do/ing architecture (Mode Terang & Gelap).
   - Tanpa pustaka luar, strict CSP, bekerja untuk Portofolio, Jurnal, Tim Studio, dan Lightbox.
   ========================================================= */
(function () {
  "use strict";

  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
  var T = LANG === "en"
    ? {
        heading: "Share",
        storyTitle: "Instagram Story (9:16)",
        storySub: "Minimal architectural card · 1080 × 1920 px",
        themeLight: "Light sheet",
        themeDark: "Dark sheet",
        shareStory: "Share to IG Story",
        dlStory: "Download PNG",
        platforms: "Share via",
        copyLink: "Copy link",
        copied: "Link copied",
        igCopied: "Story PNG saved & caption copied — ready to post on Instagram.",
        storyShared: "Shared via device sheet.",
        storySaved: "Story PNG downloaded (1080 × 1920 px).",
        igFeed: "Instagram",
        close: "Close",
        kinds: { portfolio: "PORTFOLIO", journal: "JOURNAL", studio: "STUDIO TEAM", photo: "ARCHIVE" }
      }
    : {
        heading: "Bagikan",
        storyTitle: "Instagram Story (9:16)",
        storySub: "Kartu minimalis arsitektural · 1080 × 1920 px",
        themeLight: "Lembar Terang",
        themeDark: "Lembar Gelap",
        shareStory: "Bagikan ke IG Story",
        dlStory: "Unduh PNG",
        platforms: "Bagikan ke platform",
        copyLink: "Salin tautan",
        copied: "Tautan disalin",
        igCopied: "PNG Story diunduh & teks disalin — siap unggah ke Instagram.",
        storyShared: "Berhasil membuka menu berbagi perangkat.",
        storySaved: "Kartu Story diunduh (1080 × 1920 px).",
        igFeed: "Instagram",
        close: "Tutup",
        kinds: { portfolio: "PORTOFOLIO", journal: "JURNAL", studio: "TIM STUDIO", photo: "ARSIP FOTO" }
      };

  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svgIcon(paths, vb) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", vb || "0 0 24 24");
    s.setAttribute("width", "18");
    s.setAttribute("height", "18");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.75");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    paths.forEach(function (spec) {
      var el = document.createElementNS(ns, spec.t || "path");
      Object.keys(spec).forEach(function (k) {
        if (k !== "t") el.setAttribute(k, spec[k]);
      });
      s.appendChild(el);
    });
    return s;
  }

  var ICONS = {
    linkedin: function () {
      return svgIcon([
        { d: "M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" },
        { t: "rect", x: "2", y: "9", width: "4", height: "12" },
        { t: "circle", cx: "4", cy: "4", r: "2" }
      ]);
    },
    instagram: function () {
      return svgIcon([
        { t: "rect", x: "2", y: "2", width: "20", height: "20", rx: "5", ry: "5" },
        { d: "M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" },
        { t: "line", x1: "17.5", y1: "6.5", x2: "17.51", y2: "6.5" }
      ]);
    },
    facebook: function () {
      return svgIcon([
        { d: "M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" }
      ]);
    },
    threads: function () {
      return svgIcon([
        { d: "M19 12a7 7 0 1 0-2.5 5.36" },
        { d: "M15.5 11.5c0-2.2-1.5-3.5-3.6-3.5-2.2 0-3.7 1.4-3.7 3.7 0 2.3 1.5 3.8 3.8 3.8 2 0 3.3-1 3.5-2.6" },
        { d: "M15.5 11.5c0 2.5 1 3.8 2.5 3.8 1.4 0 2.5-1.2 2.5-3.3 0-4.7-3.4-8-8.5-8S3.5 7.5 3.5 12s3.4 8 8.5 8c2.2 0 4.2-.6 5.8-1.7" }
      ]);
    },
    x: function () {
      return svgIcon([
        { d: "M4 4l11.73 16h4.27L8.27 4H4z" },
        { d: "M20 4l-6.7 7.65" },
        { d: "M10.7 12.35L4 20" }
      ]);
    },
    copy: function () {
      return svgIcon([
        { t: "rect", x: "9", y: "9", width: "13", height: "13", rx: "2", ry: "2" },
        { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }
      ]);
    },
    story: function () {
      return svgIcon([
        { t: "rect", x: "6", y: "2", width: "12", height: "20", rx: "2" },
        { t: "line", x1: "10", y1: "18", x2: "14", y2: "18" }
      ]);
    },
    download: function () {
      return svgIcon([
        { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" },
        { t: "polyline", points: "7 10 12 15 17 10" },
        { t: "line", x1: "12", y1: "15", x2: "12", y2: "3" }
      ]);
    }
  };

  function absUrl(u) {
    if (!u) return location.href;
    try {
      return new URL(u, location.href).href;
    } catch (e) {
      return location.href;
    }
  }

  function slugName(s) {
    return String(s || "doing-architecture")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "story";
  }

  function loadImgForCanvas(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var im = new Image();
      if (/^https?:\/\//i.test(src)) {
        try {
          var u = new URL(src, location.href);
          if (u.origin !== location.origin) im.crossOrigin = "anonymous";
        } catch (e) {}
      }
      var done = false;
      var finish = function (val) {
        if (done) return;
        done = true;
        resolve(val);
      };
      im.onload = function () { finish(im); };
      im.onerror = function () { finish(null); };
      setTimeout(function () { finish(null); }, 4500);
      im.src = src;
    });
  }

  function wrapLines(ctx, text, maxW, maxLines) {
    var words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var lines = [], cur = "";
    for (var i = 0; i < words.length; i++) {
      var test = cur ? (cur + " " + words[i]) : words[i];
      if (ctx.measureText(test).width <= maxW || !cur) {
        cur = test;
      } else {
        lines.push(cur);
        cur = words[i];
        if (lines.length === maxLines - 1) {
          var rest = words.slice(i).join(" ");
          while (rest.length > 3 && ctx.measureText(rest + "…").width > maxW) {
            rest = rest.slice(0, -1).trim();
          }
          lines.push(rest + (ctx.measureText(words.slice(i).join(" ")).width > maxW ? "…" : ""));
          return lines;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  }

  function drawCoverImage(ctx, img, x, y, w, h) {
    var iw = img.naturalWidth || img.width || 1;
    var ih = img.naturalHeight || img.height || 1;
    var rImg = iw / ih;
    var rBox = w / h;
    var sx = 0, sy = 0, sw = iw, sh = ih;
    if (rImg > rBox) {
      sw = ih * rBox;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / rBox;
      sy = (ih - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  /** Render kartu Instagram Story 1080×1920 bergaya minimalis arsitektural selaras situs web. */
  function renderStoryCanvas(canvas, item, img, theme) {
    var W = 1080, H = 1920;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");

    var dark = theme === "dark";
    var bg = dark ? "#0f0f0f" : "#ffffff";
    var ink = dark ? "#ffffff" : "#111111";
    var muted = dark ? "#a3a3a3" : "#666666";
    var rule = dark ? "rgba(255,255,255,0.18)" : "rgba(17,17,17,0.16)";
    var frameBg = dark ? "#181818" : "#f4f4f4";
    var sans = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
    var mono = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

    // Canvas background
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Outer architectural sheet frame (minimalist hairline)
    var M = 56;
    ctx.strokeStyle = rule;
    ctx.lineWidth = 2;
    ctx.strokeRect(M, M, W - M * 2, H - M * 2);

    var pad = M + 44;
    var innerW = W - pad * 2;

    // Top sheet header bar (drafting titleblock)
    var topY = M + 58;
    ctx.fillStyle = ink;
    ctx.font = "700 22px " + mono;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("DO/ING ARCHITECTURE", pad, topY);

    var kindKey = item.kind || "portfolio";
    var kindLabel = (T.kinds && T.kinds[kindKey]) || "DO/ING";
    ctx.fillStyle = muted;
    ctx.font = "600 20px " + mono;
    ctx.textAlign = "right";
    ctx.fillText(kindLabel + " · JAKARTA", W - pad, topY);

    // Top hairline divider
    var topRuleY = topY + 38;
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(M, topRuleY);
    ctx.lineTo(W - M, topRuleY);
    ctx.stroke();

    // Photo frame
    var isStudio = kindKey === "studio";
    var imgY = topRuleY + 52;
    var imgW = innerW;
    var imgH = isStudio ? innerW : 940;

    ctx.fillStyle = frameBg;
    ctx.fillRect(pad, imgY, imgW, imgH);

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, imgY, imgW, imgH);
      ctx.clip();
      drawCoverImage(ctx, img, pad, imgY, imgW, imgH);
      ctx.restore();
    } else {
      // Minimal architectural placeholder crosshairs when no photo
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad, imgY); ctx.lineTo(pad + imgW, imgY + imgH);
      ctx.moveTo(pad + imgW, imgY); ctx.lineTo(pad, imgY + imgH);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.font = "600 24px " + mono;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("do/ing architecture", pad + imgW / 2, imgY + imgH / 2);
    }

    // Crisp hairline border around photo
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, imgY, imgW, imgH);

    // Editorial typography section
    var textY = imgY + imgH + 62;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // Eyebrow
    var eyebrow = (item.eyebrow || kindLabel).toUpperCase();
    ctx.fillStyle = muted;
    ctx.font = "600 22px " + mono;
    ctx.fillText(eyebrow.slice(0, 48), pad, textY);
    textY += 42;

    // Main title (bold Swiss display)
    ctx.fillStyle = ink;
    ctx.font = "700 62px " + sans;
    var titleLines = wrapLines(ctx, item.title || "do/ing architecture", innerW, 3);
    titleLines.forEach(function (line) {
      ctx.fillText(line, pad, textY);
      textY += 74;
    });

    // Optional subtitle / summary
    var sub = (item.subtitle || item.description || "").trim();
    if (sub && textY < H - 350) {
      textY += 14;
      ctx.fillStyle = muted;
      ctx.font = "400 29px " + sans;
      var subLines = wrapLines(ctx, sub, innerW, 2);
      subLines.forEach(function (line) {
        ctx.fillText(line, pad, textY);
        textY += 42;
      });
    }

    // Meta ledger strip right above bottom colophon
    var footerRuleY = H - M - 136;
    if (item.meta) {
      var metaY = footerRuleY - 62;
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad, metaY - 22);
      ctx.lineTo(W - pad, metaY - 22);
      ctx.stroke();

      ctx.fillStyle = ink;
      ctx.font = "500 24px " + mono;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      var metaStr = String(item.meta).trim();
      while (metaStr.length > 6 && ctx.measureText(metaStr).width > innerW) {
        metaStr = metaStr.slice(0, -2) + "…";
      }
      ctx.fillText(metaStr, pad, metaY + 12);
    }

    // Bottom colophon bar
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(M, footerRuleY);
    ctx.lineTo(W - M, footerRuleY);
    ctx.stroke();

    var footMidY = footerRuleY + 68;
    ctx.fillStyle = ink;
    ctx.font = "700 34px " + sans;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("do/ing architecture", pad, footMidY - 12);

    ctx.fillStyle = muted;
    ctx.font = "500 18px " + mono;
    ctx.fillText("6°14′S 106°48′E · DESIGN & BUILD", pad, footMidY + 24);

    ctx.fillStyle = ink;
    ctx.font = "600 22px " + mono;
    ctx.textAlign = "right";
    ctx.fillText("doing-architecture.com", W - pad, footMidY);
  }

  function copyText(str) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(str).catch(function () {});
    }
    return new Promise(function (res) {
      try {
        var ta = document.createElement("textarea");
        ta.value = str;
        ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      } catch (e) {}
      res();
    });
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      try {
        canvas.toBlob(function (b) { resolve(b || null); }, "image/png");
      } catch (e) {
        resolve(null);
      }
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 600);
  }

  var modalEl = null;
  var prevFocus = null;

  function closeModal() {
    if (!modalEl) return;
    modalEl.hidden = true;
    modalEl.style.display = "none";
    document.body.classList.remove("is-share-open");
    if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
    prevFocus = null;
  }

  function openShare(rawItem) {
    var item = Object.assign({
      kind: "portfolio",
      title: document.title.replace(/\s+[—–-]\s+do\/ing architecture.*$/i, "").trim() || "do/ing architecture",
      eyebrow: "",
      subtitle: "",
      meta: "",
      description: "",
      url: location.href,
      image: ""
    }, rawItem || {});
    item.url = absUrl(item.url);

    prevFocus = document.activeElement;
    if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);

    var theme = "light";
    var loadedImg = null;
    var storyCanvas = document.createElement("canvas");
    storyCanvas.className = "da-sh__canvas";
    storyCanvas.setAttribute("aria-label", T.storyTitle);

    var wrap = h("div", "da-sh");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", T.heading);

    var back = h("div", "da-sh__back");
    back.addEventListener("click", closeModal);
    wrap.appendChild(back);

    var dlg = h("div", "da-sh__box");

    // Header
    var head = h("div", "da-sh__head");
    var headText = h("div", "da-sh__head-text");
    headText.appendChild(h("p", "da-sh__eyebrow", (T.kinds[item.kind] || "DO/ING") + " · " + T.heading.toUpperCase()));
    headText.appendChild(h("h2", "da-sh__title", item.title));
    var closeBtn = h("button", "da-sh__close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", T.close);
    closeBtn.addEventListener("click", closeModal);
    head.appendChild(headText);
    head.appendChild(closeBtn);
    dlg.appendChild(head);

    var grid = h("div", "da-sh__grid");

    // Left: Minimalist Instagram Story Generator
    var storyCol = h("div", "da-sh__story");
    var storyTop = h("div", "da-sh__story-top");
    var stTitles = h("div");
    stTitles.appendChild(h("h3", "da-sh__subhead", T.storyTitle));
    stTitles.appendChild(h("p", "da-sh__hint", T.storySub));
    var themeRow = h("div", "da-sh__themes");
    var btnLight = h("button", "da-sh__theme is-active", T.themeLight);
    btnLight.type = "button";
    var btnDark = h("button", "da-sh__theme", T.themeDark);
    btnDark.type = "button";
    themeRow.appendChild(btnLight);
    themeRow.appendChild(btnDark);
    storyTop.appendChild(stTitles);
    storyTop.appendChild(themeRow);
    storyCol.appendChild(storyTop);

    var previewFrame = h("div", "da-sh__preview");
    previewFrame.appendChild(storyCanvas);
    storyCol.appendChild(previewFrame);

    var storyBtns = h("div", "da-sh__story-btns");
    var btnIgStory = h("button", "btn btn--primary btn--sm da-sh__btn-ico");
    btnIgStory.type = "button";
    btnIgStory.appendChild(ICONS.story());
    btnIgStory.appendChild(h("span", "", T.shareStory));

    var btnDl = h("button", "btn btn--secondary btn--sm da-sh__btn-ico");
    btnDl.type = "button";
    btnDl.appendChild(ICONS.download());
    btnDl.appendChild(h("span", "", T.dlStory));

    storyBtns.appendChild(btnIgStory);
    storyBtns.appendChild(btnDl);
    storyCol.appendChild(storyBtns);
    grid.appendChild(storyCol);

    // Right: Social platforms & copy link
    var platCol = h("div", "da-sh__plats");
    platCol.appendChild(h("h3", "da-sh__subhead", T.platforms));

    var shareText = item.title + (item.meta ? " — " + item.meta : "") + " | do/ing architecture";
    var statusEl = h("p", "da-sh__status");
    statusEl.setAttribute("role", "status");
    statusEl.hidden = true;
    function flash(txt) {
      statusEl.textContent = txt;
      statusEl.hidden = false;
    }

    var platGrid = h("div", "da-sh__plat-grid");

    function makePlatLink(key, label, href) {
      var a = h("a", "da-sh__plat");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.appendChild(ICONS[key]());
      a.appendChild(h("span", "", label));
      return a;
    }

    // 1. Instagram (Feed / Story action)
    var igBtn = h("button", "da-sh__plat");
    igBtn.type = "button";
    igBtn.appendChild(ICONS.instagram());
    igBtn.appendChild(h("span", "", T.igFeed));
    igBtn.addEventListener("click", function () { triggerStoryShare(true); });
    platGrid.appendChild(igBtn);

    // 2. LinkedIn
    platGrid.appendChild(makePlatLink("linkedin", "LinkedIn",
      "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(item.url)));

    // 3. Facebook
    platGrid.appendChild(makePlatLink("facebook", "Facebook",
      "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(item.url)));

    // 4. Threads
    platGrid.appendChild(makePlatLink("threads", "Threads",
      "https://www.threads.net/intent/post?text=" + encodeURIComponent(shareText + "\n" + item.url)));

    // 5. X (Twitter)
    platGrid.appendChild(makePlatLink("x", "X",
      "https://x.com/intent/tweet?text=" + encodeURIComponent(shareText) + "&url=" + encodeURIComponent(item.url)));

    // 6. Copy Link
    var copyBtn = h("button", "da-sh__plat");
    copyBtn.type = "button";
    copyBtn.appendChild(ICONS.copy());
    var copyLbl = h("span", "", T.copyLink);
    copyBtn.appendChild(copyLbl);
    copyBtn.addEventListener("click", function () {
      copyText(item.url).then(function () {
        copyLbl.textContent = T.copied;
        flash(T.copied + ": " + item.url);
        setTimeout(function () { copyLbl.textContent = T.copyLink; }, 2200);
      });
    });
    platGrid.appendChild(copyBtn);

    platCol.appendChild(platGrid);

    // URL display pill
    var urlBox = h("div", "da-sh__url-box");
    urlBox.textContent = item.url;
    platCol.appendChild(urlBox);
    platCol.appendChild(statusEl);
    grid.appendChild(platCol);

    dlg.appendChild(grid);
    wrap.appendChild(dlg);
    document.body.appendChild(wrap);
    document.body.classList.add("is-share-open");
    modalEl = wrap;

    function repaint() {
      renderStoryCanvas(storyCanvas, item, loadedImg, theme);
    }

    btnLight.addEventListener("click", function () {
      theme = "light";
      btnLight.classList.add("is-active");
      btnDark.classList.remove("is-active");
      repaint();
    });
    btnDark.addEventListener("click", function () {
      theme = "dark";
      btnDark.classList.add("is-active");
      btnLight.classList.remove("is-active");
      repaint();
    });

    function triggerStoryShare(preferNative) {
      var fname = "doing-story-" + slugName(item.title) + ".png";
      canvasToBlob(storyCanvas).then(function (blob) {
        if (!blob) {
          // Bila gambar lintas-origin menyebabkan canvas tainted, render ulang tanpa gambar eksternal
          loadedImg = null;
          repaint();
          return canvasToBlob(storyCanvas);
        }
        return blob;
      }).then(function (blob) {
        if (!blob) return;
        if (preferNative && navigator.share && window.File) {
          var file = new File([blob], fname, { type: "image/png" });
          var canFiles = !navigator.canShare || navigator.canShare({ files: [file] });
          if (canFiles) {
            return navigator.share({
              files: [file],
              title: item.title + " — do/ing architecture",
              text: shareText + "\n" + item.url
            }).then(function () {
              flash(T.storyShared);
            }).catch(function (err) {
              if (err && err.name === "AbortError") return;
              downloadBlob(blob, fname);
              copyText(shareText + "\n" + item.url);
              flash(T.igCopied);
            });
          }
        }
        downloadBlob(blob, fname);
        copyText(shareText + "\n" + item.url);
        flash(preferNative ? T.igCopied : T.storySaved);
      });
    }

    btnIgStory.addEventListener("click", function () { triggerStoryShare(true); });
    btnDl.addEventListener("click", function () { triggerStoryShare(false); });

    repaint();
    loadImgForCanvas(item.image).then(function (im) {
      loadedImg = im;
      repaint();
    });

    closeBtn.focus();
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modalEl && !modalEl.hidden && modalEl.style.display !== "none") {
      e.preventDefault();
      closeModal();
    }
  });

  // Delegasi klik untuk tombol [data-share-open] (termasuk halaman SSG statis)
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-share-open]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    openShare({
      kind: btn.getAttribute("data-share-kind") || "portfolio",
      title: btn.getAttribute("data-share-title") || "",
      eyebrow: btn.getAttribute("data-share-eyebrow") || "",
      subtitle: btn.getAttribute("data-share-sub") || "",
      meta: btn.getAttribute("data-share-meta") || "",
      url: btn.getAttribute("data-share-url") || location.href,
      image: btn.getAttribute("data-share-image") || ""
    });
  });

  window.DAShare = {
    open: openShare,
    close: closeModal
  };
})();
