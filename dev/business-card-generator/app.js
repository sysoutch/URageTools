(function startBusinessCardDesigner() {
  "use strict";

  const WIDTH = 1000;
  const HEIGHT = 647; // 85 × 55 mm
  const $ = id => document.getElementById(id);
  const canvas = new fabric.Canvas("card", {
    preserveObjectStacking: true,
    selection: true
  });
  const cardSides = {front: null, back: null};
  let currentSide = "front";

  function setSize(width) {
    canvas.setDimensions({width, height: Math.round(width * HEIGHT / WIDTH)});
    canvas.setZoom(width / WIDTH);
  }

  function fitCard() {
    const area = $("cardArea");
    const style = getComputedStyle(area);
    const width = area.clientWidth - parseFloat(style.paddingLeft) * 2;
    const height = area.clientHeight - parseFloat(style.paddingTop) * 2;
    setSize(Math.max(160, Math.floor(Math.min(width, height * WIDTH / HEIGHT, 2400))));
  }

  // The card is drawn at screen size; pictures are always made at full size.
  function cardPicture() {
    const width = canvas.width;
    canvas.discardActiveObject();
    setSize(WIDTH);
    canvas.renderAll();
    const url = canvas.toDataURL({format: "png", multiplier: 2});
    setSize(width);
    canvas.renderAll();
    return url;
  }

  function setStatus(message, tone = "") {
    $("status").textContent = message;
    $("status").dataset.tone = tone;
  }

  function saveCurrentSide() {
    cardSides[currentSide] = JSON.stringify(canvas.toJSON(["qrText", "bgChoice"]));
  }

  function finishSideLoad() {
    canvas.renderAll();
    saveCurrentSide();
    showBackground();
    updateSelection();
  }

  function loadSide(side) {
    if (side === currentSide) return;
    saveCurrentSide();
    currentSide = side;
    $("sideTitle").textContent = side === "front" ? "Front side" : "Back side";
    $("show-front-button").setAttribute("aria-pressed", side === "front");
    $("show-back-button").setAttribute("aria-pressed", side === "back");
    canvas.clear();
    canvas.bgChoice = null;
    if (!cardSides[side]) {
      canvas.backgroundColor = "#ffffff";
      finishSideLoad();
      return;
    }
    canvas.loadFromJSON(cardSides[side], finishSideLoad);
  }

  function place(object) {
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.renderAll();
    setStatus("Drag to move it, pull a corner to resize it.");
  }

  function addText() {
    const count = canvas.getObjects("textbox").length;
    place(new fabric.Textbox(count ? "More text" : "Your name", {
      left: 80,
      top: 80 + count % 7 * 75,
      width: 620,
      fontSize: count ? 36 : 60,
      fill: $("textColor").value,
      fontFamily: "Arial"
    }));
  }

  function addUploadedImage(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.onload = () => {
      const copy = document.createElement("canvas"); // Keeps the picture inside the saved card.
      const scale = Math.min(1, 1600 / Math.max(picture.naturalWidth, picture.naturalHeight));
      copy.width = Math.max(1, Math.round((picture.naturalWidth || 300) * scale));
      copy.height = Math.max(1, Math.round((picture.naturalHeight || 300) * scale));
      copy.getContext("2d").drawImage(picture, 0, 0, copy.width, copy.height);
      URL.revokeObjectURL(url);
      fabric.Image.fromURL(copy.toDataURL("image/png"), image => {
        const size = Math.min(250 / image.width, 250 / image.height);
        image.set({left: 80, top: 340, scaleX: size, scaleY: size});
        place(image);
      });
    };
    picture.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus(`${file.name} is not a picture this browser can open.`, "error");
    };
    picture.src = url;
  }

  // With a QR code selected this replaces its content, otherwise it adds a new one.
  function addQrCode() {
    const text = $("qrText").value.trim();
    if (!text) {
      setStatus("Type the link or text for the QR code first.", "error");
      $("qrText").focus();
      return;
    }
    const holder = document.createElement("div");
    try {
      new QRCode(holder, {text, width: 800, height: 800});
    } catch {
      setStatus("This text is too long for a QR code. Use a shorter link.", "error");
      return;
    }
    const picture = document.createElement("canvas"); // White edge, so scanners find it on any background.
    picture.width = picture.height = 900;
    const context = picture.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 900, 900);
    context.drawImage(holder.querySelector("canvas"), 50, 50);
    const source = picture.toDataURL("image/png");
    const selected = canvas.getActiveObject();
    if (selected?.qrText) {
      selected.setSrc(source, () => {
        selected.qrText = text;
        canvas.renderAll();
        setStatus("QR code changed.", "success");
      });
      return;
    }
    fabric.Image.fromURL(source, qr => {
      qr.set({left: 720, top: 367, scaleX: 200 / 900, scaleY: 200 / 900, qrText: text});
      place(qr);
    });
  }

  function deleteSelectedObject() {
    const activeObjects = canvas.getActiveObjects();
    activeObjects.forEach(object => canvas.remove(object));
    canvas.discardActiveObject();
    canvas.renderAll();
  }

  function clearCard() {
    canvas.clear();
    canvas.backgroundColor = "#ffffff";
    canvas.bgChoice = null;
    finishSideLoad();
  }

  /* Selected item */

  function updateSelection() {
    const object = canvas.getActiveObject();
    const isText = object?.type === "textbox";
    $("delete-object-button").disabled = !object;
    $("selectHint").hidden = !!object;
    $("textControls").hidden = !isText;
    $("orderControls").hidden = !object;
    $("cardEmpty").hidden = canvas.getObjects().length > 0;
    $("add-qr-button").lastElementChild.textContent = object?.qrText ? "Change QR" : "Add QR";
    if (object?.qrText) $("qrText").value = object.qrText;
    if (!isText) return;
    $("fontFamily").value = object.fontFamily;
    $("fontSize").value = Math.round(object.fontSize * object.scaleX);
    $("textColor").value = object.fill;
    document.querySelectorAll("[data-style]").forEach(button => button.setAttribute("aria-pressed", button.dataset.style === "bold" ? object.fontWeight === "bold" : object.fontStyle === "italic"));
    document.querySelectorAll("[data-align]").forEach(button => button.setAttribute("aria-pressed", object.textAlign === button.dataset.align));
  }

  function styleText(values) {
    const object = canvas.getActiveObject();
    if (object?.type !== "textbox") return;
    object.set(values);
    object.setCoords();
    canvas.renderAll();
    saveCurrentSide();
    updateSelection();
  }

  async function setFont(family) {
    try { await document.fonts.load(`40px "${family}"`); } catch { /* A system font needs no loading. */ }
    fabric.util.clearFabricFontCache(family);
    styleText({fontFamily: family});
  }

  /* Background */

  function createBackground(type, color1, color2) {
    if (type === "solid") return color1;
    const isRadial = type === "radial";
    return new fabric.Gradient({
      type: isRadial ? "radial" : "linear",
      coords: isRadial
        ? {x1: WIDTH / 2, y1: HEIGHT / 2, r1: 0, x2: WIDTH / 2, y2: HEIGHT / 2, r2: WIDTH * .6}
        : {x1: 0, y1: 0, x2: WIDTH, y2: HEIGHT},
      colorStops: [
        {offset: 0, color: color1},
        {offset: 1, color: color2}
      ]
    });
  }

  function applyBackground() {
    const choice = [$("bgType").value, $("bgColor1").value, $("bgColor2").value];
    canvas.backgroundColor = createBackground(...choice);
    canvas.bgChoice = choice;
    canvas.renderAll();
    saveCurrentSide();
    showBackground();
  }

  function showBackground() {
    const [type, color1, color2] = canvas.bgChoice || ["solid", "#ffffff", "#0066ff"];
    $("bgType").value = type;
    $("bgColor1").value = color1;
    $("bgColor2").value = color2;
    $("bgColor2Field").hidden = type === "solid";
    const [red, green, blue] = [1, 3, 5].map(index => parseInt(color1.slice(index, index + 2), 16));
    $("cardEmpty").classList.toggle("on-dark", red * .3 + green * .59 + blue * .11 < 130);
  }

  function useBackgroundOnBothSides() {
    applyBackground();
    const other = currentSide === "front" ? "back" : "front";
    const here = JSON.parse(cardSides[currentSide]);
    const there = JSON.parse(cardSides[other] || '{"objects":[]}');
    cardSides[other] = JSON.stringify({...there, version: here.version, background: here.background, bgChoice: here.bgChoice});
    setStatus("Both sides have this background now.", "success");
  }

  /* Download */

  function download(side, url) {
    const link = document.createElement("a");
    link.download = `business-card-${side}.png`;
    link.href = url;
    link.click();
  }

  function exportPng() {
    saveCurrentSide();
    download(currentSide, cardPicture());
    setStatus(`business-card-${currentSide}.png saved.`, "success");
  }

  function exportBoth() {
    saveCurrentSide();
    for (const side of ["front", "back"]) {
      const card = new fabric.StaticCanvas(null, {width: WIDTH, height: HEIGHT, backgroundColor: "#ffffff"});
      const save = () => {
        card.renderAll();
        download(side, card.toDataURL({format: "png", multiplier: 2}));
        card.dispose();
      };
      if (cardSides[side]) card.loadFromJSON(cardSides[side], save);
      else save();
    }
    setStatus("Front and back saved as two pictures.", "success");
  }

  canvas.on({
    "selection:created": updateSelection,
    "selection:updated": updateSelection,
    "selection:cleared": updateSelection,
    "object:added": updateSelection,
    "object:removed": updateSelection,
    "object:modified": updateSelection
  });

  $("show-front-button").addEventListener("click", () => loadSide("front"));
  $("show-back-button").addEventListener("click", () => loadSide("back"));
  $("add-text-button").addEventListener("click", addText);
  $("add-logo-button").addEventListener("click", () => $("upload").click());
  $("upload").addEventListener("change", event => {
    addUploadedImage(event.target.files?.[0]);
    event.target.value = "";
  });
  $("add-qr-button").addEventListener("click", addQrCode);
  $("qrText").addEventListener("keydown", event => { if (event.key === "Enter") addQrCode(); });
  $("delete-object-button").addEventListener("click", deleteSelectedObject);
  $("clear-card-button").addEventListener("click", () => canvas.getObjects().length ? $("clearDialog").showModal() : clearCard());
  $("clearDialog").addEventListener("close", event => {
    if (event.target.returnValue === "clear") clearCard();
    event.target.returnValue = "";
  });
  for (const id of ["bgType", "bgColor1", "bgColor2"]) $(id).addEventListener("input", applyBackground);
  $("apply-background-button").addEventListener("click", useBackgroundOnBothSides);
  $("export-png-button").addEventListener("click", exportPng);
  $("export-both-button").addEventListener("click", exportBoth);

  $("fontFamily").addEventListener("change", event => setFont(event.target.value));
  $("fontSize").addEventListener("input", event => {
    const size = Number(event.target.value);
    if (size >= 8 && size <= 300) {
      canvas.getActiveObject()?.set({scaleX: 1, scaleY: 1});
      styleText({fontSize: size});
    }
  });
  $("fontSize").addEventListener("change", updateSelection);
  $("textColor").addEventListener("input", event => styleText({fill: event.target.value}));
  document.querySelectorAll("[data-style]").forEach(button => button.addEventListener("click", () => {
    const on = button.getAttribute("aria-pressed") !== "true";
    styleText(button.dataset.style === "bold" ? {fontWeight: on ? "bold" : "normal"} : {fontStyle: on ? "italic" : "normal"});
  }));
  document.querySelectorAll("[data-align]").forEach(button => button.addEventListener("click", () => styleText({textAlign: button.dataset.align})));
  $("centerObject").addEventListener("click", () => {
    const object = canvas.getActiveObject();
    object.setPositionByOrigin(new fabric.Point(WIDTH / 2, HEIGHT / 2), "center", "center");
    object.setCoords();
    canvas.renderAll();
  });
  for (const [id, method] of [["frontObject", "bringToFront"], ["backObject", "sendToBack"]]) {
    $(id).addEventListener("click", () => canvas[method](canvas.getActiveObject()));
  }

  document.addEventListener("keydown", event => {
    const object = canvas.getActiveObject();
    if (!object || object.isEditing || event.target.closest("input, select, textarea, button, dialog")) return;
    const step = event.shiftKey ? 20 : 4;
    const move = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[event.key];
    if (event.key === "Delete" || event.key === "Backspace") deleteSelectedObject();
    else if (move) {
      object.set({left: object.left + move[0], top: object.top + move[1]});
      object.setCoords();
      canvas.renderAll();
    } else return;
    event.preventDefault();
  });

  const area = $("cardArea");
  for (const type of ["dragover", "drop"]) {
    area.addEventListener(type, event => {
      event.preventDefault();
      if (type === "drop") addUploadedImage(event.dataTransfer.files[0]);
    });
  }

  window.__urageToolDescribeCurrentAssets = () => {
    const url = cardPicture();
    return [{kind: "image", title: `Business card ${currentSide}`, fileName: `business-card-${currentSide}.png`, mimeType: "image/png", dataUrl: url, width: WIDTH * 2, height: HEIGHT * 2, previewKind: "image", previewUrl: url, metadata: {sourceTool: "business-card-generator"}}];
  };
  window.__urageToolDescribeCurrentAsset = () => window.__urageToolDescribeCurrentAssets()[0];

  canvas.backgroundColor = "#ffffff";
  fitCard();
  new ResizeObserver(fitCard).observe(area);
  finishSideLoad();
}());
