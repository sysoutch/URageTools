document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("qr-input");
  const sizeSlider = document.getElementById("size-slider");
  const fgColor = document.getElementById("fg-color");
  const gradientToggle = document.getElementById("gradient-toggle");
  const gradientStartColor = document.getElementById("gradient-start-color");
  const gradientEndColor = document.getElementById("gradient-end-color");
  const eyeColor = document.getElementById("eye-color");
  const bgColor = document.getElementById("bg-color");
  const borderColor = document.getElementById("border-color");
  const borderSize = document.getElementById("border-size");
  const logoFile = document.getElementById("logo-file-input");
  const logoSize = document.getElementById("logo-size");
  const logoX = document.getElementById("logo-x");
  const logoY = document.getElementById("logo-y");
  const logoBorderColor = document.getElementById("logo-border-color");
  const logoBorderSize = document.getElementById("logo-border-size");
  const preview = document.getElementById("qr-preview");
  const downloadBtn = document.getElementById("download-btn");
  const message = document.getElementById("qr-message");
  const uploadZone = document.getElementById("upload-zone");
  const logoThumb = document.getElementById("logo-preview-thumb");
  const charCount = document.getElementById("char-count");
  const sliders = [
    [sizeSlider, "size-display", " px"],
    [borderSize, "border-display", " px"],
    [logoSize, "logo-size-display", "%"],
    [logoX, "logo-x-display", "%"],
    [logoY, "logo-y-display", "%"],
    [logoBorderSize, "logo-border-display", " px"]
  ];
  const quietModules = 4;
  const maxLogoBytes = 5 * 1024 * 1024;
  let currentQr = null;
  let uploadedImage = null;
  let uploadedImageName = "";
  let uploadRequest = 0;

  function getNumber(node) {
    return Number.parseInt(node.value, 10) || 0;
  }

  function hexToRgb(hex) {
    const value = String(hex || "").replace("#", "");
    return value.length === 6
      ? [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)]
      : [0, 0, 0];
  }

  function showMessage(text) {
    message.textContent = text;
    message.hidden = !text;
  }

  function showPlaceholder(text) {
    const placeholder = document.createElement("span");
    placeholder.className = "placeholder-text";
    placeholder.textContent = text;
    preview.replaceChildren(placeholder);
  }

  function drawUploadedImage(context, qrSize, border) {
    if (!uploadedImage) {
      return;
    }
    const frameSize = Math.round(qrSize * getNumber(logoSize) / 100);
    const frameBorder = getNumber(logoBorderSize);
    const maxImageSize = Math.max(1, frameSize - frameBorder * 2);
    const imageScale = Math.min(maxImageSize / uploadedImage.width, maxImageSize / uploadedImage.height);
    const imageWidth = Math.max(1, Math.round(uploadedImage.width * imageScale));
    const imageHeight = Math.max(1, Math.round(uploadedImage.height * imageScale));
    const frameX = border + Math.round((qrSize - frameSize) * getNumber(logoX) / 100);
    const frameY = border + Math.round((qrSize - frameSize) * getNumber(logoY) / 100);
    context.fillStyle = logoBorderColor.value;
    context.fillRect(frameX, frameY, frameSize, frameSize);
    context.drawImage(uploadedImage, frameX + Math.round((frameSize - imageWidth) / 2), frameY + Math.round((frameSize - imageHeight) / 2), imageWidth, imageHeight);
  }

  function composeQrCanvas(matrix, qrSize) {
    const border = getNumber(borderSize);
    const modules = matrix.getModuleCount();
    const moduleSize = Math.floor(qrSize / (modules + quietModules * 2));
    const gridSize = modules * moduleSize;
    const inset = border + Math.floor((qrSize - gridSize) / 2);
    const output = document.createElement("canvas");
    output.width = qrSize + border * 2;
    output.height = qrSize + border * 2;
    const outputContext = output.getContext("2d");
    outputContext.fillStyle = borderColor.value;
    outputContext.fillRect(0, 0, output.width, output.height);
    outputContext.fillStyle = bgColor.value;
    outputContext.fillRect(border, border, qrSize, qrSize);

    const finderSize = 7;
    const farFinder = modules - finderSize;
    const useEyeColor = eyeColor.value !== fgColor.value;
    const gradient = gradientToggle.checked;
    const start = hexToRgb(gradientStartColor.value);
    const end = hexToRgb(gradientEndColor.value);
    for (let row = 0; row < modules; row++) {
      for (let col = 0; col < modules; col++) {
        if (!matrix.isDark(row, col)) continue;
        const isFinder = (row < finderSize && (col < finderSize || col >= farFinder))
          || (row >= farFinder && col < finderSize);
        let color = fgColor.value;
        if (isFinder && useEyeColor) {
          color = eyeColor.value;
        } else if (gradient) {
          const ratio = (row + col) / (2 * (modules - 1));
          color = `rgb(${start.map((channel, index) => Math.round(channel + (end[index] - channel) * ratio)).join(",")})`;
        }
        outputContext.fillStyle = color;
        outputContext.fillRect(inset + col * moduleSize, inset + row * moduleSize, moduleSize, moduleSize);
      }
    }
    drawUploadedImage(outputContext, gridSize, inset);
    return output;
  }

  function buildCurrentQrDescriptor() {
    if (!currentQr) return null;
    const {canvas, text: encodedText} = currentQr;
    const dataUrl = canvas.toDataURL("image/png");
    return {
      kind: "image",
      title: "QR Code",
      fileName: "qr-code.png",
      mimeType: "image/png",
      dataUrl,
      width: canvas.width,
      height: canvas.height,
      previewKind: "image",
      previewUrl: dataUrl,
      metadata: {
        inferenceSource: "qr-code-creator",
        encodedText,
        size: getNumber(sizeSlider),
        foregroundColor: fgColor.value,
        eyeColor: eyeColor.value,
        borderColor: borderColor.value,
        borderSize: getNumber(borderSize),
        imageName: uploadedImageName || null,
        imagePosition: uploadedImage ? {x: getNumber(logoX), y: getNumber(logoY)} : null
      }
    };
  }

  function generateQR() {
    const text = input.value.trim();
    currentQr = null;
    downloadBtn.disabled = true;
    showMessage("");
    if (!text) {
      showPlaceholder("Enter text or a URL to preview the QR code.");
      return;
    }
    if (typeof QRCode !== "function") {
      showMessage("The QR library could not load. Reload the tool and try again.");
      showPlaceholder("Preview unavailable");
      return;
    }
    let code;
    try {
      code = new QRCode(document.createElement("div"), {
        text,
        width: 1,
        height: 1,
        correctLevel: QRCode.CorrectLevel.H
      });
    } catch {
      showMessage("This content does not fit in one QR code. Shorten the text and try again.");
      showPlaceholder("Preview unavailable");
      return;
    }
    const size = getNumber(sizeSlider);
    const matrix = code._oQRCode;
    if (size < matrix.getModuleCount() + quietModules * 2) {
      showMessage("Increase the image size to fit this QR code.");
      showPlaceholder("Preview unavailable");
      return;
    }
    const canvas = composeQrCanvas(matrix, size);
    preview.replaceChildren(canvas);
    currentQr = {canvas, text};
    downloadBtn.disabled = false;
  }

  function debounce(fn, delay) {
    let timer = 0;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), delay);
    };
  }

  async function loadImage(file) {
    if (!file) return;
    const request = ++uploadRequest;
    if (!file.type.startsWith("image/") || file.size > maxLogoBytes) {
      showMessage("Choose an image file up to 5 MB.");
      return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = dataUrl;
      await image.decode();
      if (request !== uploadRequest) return;
      uploadedImage = image;
      uploadedImageName = file.name;
      uploadZone.classList.add("has-file");
      document.getElementById("file-name").style.display = "flex";
      document.getElementById("file-name-text").textContent = file.name;
      logoThumb.src = dataUrl;
      logoThumb.style.display = "block";
      generateQR();
    } catch {
      if (request === uploadRequest) showMessage("This image could not be opened. Try a different file.");
    }
  }

  const generateAfterTyping = debounce(generateQR, 180);
  input.addEventListener("input", () => {
    const length = Array.from(input.value).length;
    charCount.textContent = `${length} ${length === 1 ? "character" : "characters"}`;
    currentQr = null;
    downloadBtn.disabled = true;
    generateAfterTyping();
  });
  sliders.forEach(([slider, displayId, suffix]) => {
    const display = document.getElementById(displayId);
    slider.addEventListener("input", () => {
      display.textContent = slider.value + suffix;
      generateQR();
    });
  });
  const colors = [
    [fgColor, "fg"], [eyeColor, "eye"], [bgColor, "bg"], [borderColor, "border"],
    [gradientStartColor, "grad-start"], [gradientEndColor, "grad-end"], [logoBorderColor, "logo-border"]
  ];
  colors.forEach(([color, name]) => {
    color.addEventListener("input", () => {
      document.getElementById(`${name}-preview`).style.background = color.value;
      document.getElementById(`${name}-hex`).textContent = color.value;
      generateQR();
    });
  });
  gradientToggle.addEventListener("change", () => {
    document.getElementById("gradient-card").classList.toggle("active", gradientToggle.checked);
    generateQR();
  });
  logoFile.addEventListener("change", () => {
    void loadImage(logoFile.files?.[0] || null);
  });
  uploadZone.addEventListener("dragover", event => {
    event.preventDefault();
    uploadZone.classList.add("drag-over");
  });
  uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("drag-over"));
  uploadZone.addEventListener("drop", event => {
    event.preventDefault();
    uploadZone.classList.remove("drag-over");
    void loadImage(event.dataTransfer.files[0]);
  });
  document.getElementById("generate-btn").addEventListener("click", () => {
    if (input.value.trim()) {
      generateQR();
      return;
    }
    input.focus();
    showMessage("Enter text or a URL first.");
  });
  downloadBtn.addEventListener("click", () => {
    if (!currentQr) return;
    const link = document.createElement("a");
    link.download = `qrcode_${Date.now()}.png`;
    link.href = currentQr.canvas.toDataURL("image/png");
    link.click();
  });

  if (typeof window.registerDashboardToolBridge === "function") {
    window.registerDashboardToolBridge({onDescribeCurrentAsset: buildCurrentQrDescriptor});
  } else {
    window.__urageToolDescribeCurrentAsset = buildCurrentQrDescriptor;
  }
  generateQR();
});
