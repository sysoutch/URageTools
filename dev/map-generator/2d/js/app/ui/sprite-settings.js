function setupSpriteUploads() {
      var list = document.getElementById("spriteUploadList");
      if (!list) {
        return;
      }
      list.innerHTML = "";

      spriteTypes.forEach(function(type) {
        var row = document.createElement("div");
        row.className = "sprite-upload-row";

        var label = document.createElement("label");
        label.innerText = type.name;

        var input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp,image/gif";
        input.onchange = function() {
          replaceSpriteFromDisk(type.id, input.files[0]);
        };

        row.appendChild(label);
        row.appendChild(input);
        list.appendChild(row);
      });
    }

    function replaceSpriteFromDisk(typeId, file) {
      if (!file) {
        return;
      }

      var type = getSpriteType(typeId);
      if (!type) {
        return;
      }

      var reader = new FileReader();
      reader.onload = function(e) {
        var img = getSpriteImage(type);
        type.assetSource = e.target.result;
        if (img && img.dataset) delete img.dataset.isoAverageColor;
        img.src = e.target.result;
        renderSpriteSettings();
        setTimeout(generateMapIfReady, 100);
      };
      reader.readAsDataURL(file);
    }
    window.replaceSpriteFromDisk = replaceSpriteFromDisk;

    function replaceSpriteFromUrl(typeId, url) {
      if (!url) {
        return;
      }
      var type = getSpriteType(typeId);
      if (!type) {
        return;
      }
      var img = getSpriteImage(type);
      type.assetSource = url;
      if (img && img.dataset) delete img.dataset.isoAverageColor;
      img.src = url;
      setTimeout(generateMapIfReady, 50);
    }
    window.replaceSpriteFromUrl = replaceSpriteFromUrl;

    function addSpriteTypeFromDisk() {
      var nameInput = document.getElementById("newSpriteName");
      var fileInput = document.getElementById("newSpriteFile");
      var name = nameInput.value.trim();
      var file = fileInput.files[0];

      if (!name || !file) {
        setStatus("spriteStatus", "Give the sprite a name and choose an image first.", "error");
        return;
      }

      var id = slugify(name);
      if (!id) {
        setStatus("spriteStatus", "Use at least one letter or number in the name.", "error");
        return;
      }

      if (getSpriteType(id)) {
        setStatus("spriteStatus", "There is already a sprite called " + name + ".", "error");
        return;
      }

      var imageId = "sprite-" + id;
      if (window.MapGeneratorCatalog) {
        window.MapGeneratorCatalog.ensureImageAsset(imageId, "", name);
      }

      spriteTypes.push({
        id: id,
        name: name,
        imageId: imageId,
        assetSource: "",
        role: "item",
        isoBehavior: "billboard",
        isoSurfaceScale: 0.72,
        isoWidthScale: 1,
        isoHeightScale: 1,
        isoCreateBlock: false,
        isoSolidSurface: false,
        isoColor: "",
        isoUseCustomColor: false,
        isoBlockHeightScale: 1,
        minPercent: 0,
        maxPercent: 5,
        confidence: 0.7,
        removable: true,
        placement: "surface",
        placeAboveSupport: true
      });

      replaceSpriteFromDisk(id, file);
      setupSpriteUploads();
      renderSpriteSettings();

      nameInput.value = "";
      fileInput.value = "";
      showFileName(fileInput, "");
      setStatus("spriteStatus", name + " was added to the list above.", "success");
    }

    function removeSpriteType(typeId) {
      var type = getSpriteType(typeId);
      if (!type || !type.removable) {
        return;
      }

      var img = getSpriteImage(type);
      if (img && img.parentNode) {
        img.parentNode.removeChild(img);
      }

      spriteTypes = spriteTypes.filter(function(item) {
        return item.id !== typeId;
      });

      setupSpriteUploads();
      renderSpriteSettings();
      generateMapIfReady();
    }

    function renderSpriteSettings() {
      var list = document.getElementById("spriteSettingsList");
      list.innerHTML = "";

      spriteTypes.forEach(function(type) {
        window.MapSpritePlacement.normalizeType(type);
        var esc = window.MapSpritePlacement.escapeHtml;
        var id = esc(type.id);
        var src = getSpriteImage(type).src;
        var card = document.createElement("details");
        card.className = "sprite-card";
        card.dataset.spriteTypeId = type.id;
        card.innerHTML =
          '<summary>' +
            (getSpriteImage(type).getAttribute("src") ? '<img src="' + esc(src) + '" alt="">' : '<i class="bi bi-dash-square-dotted" aria-hidden="true"></i>') +
            '<strong>' + esc(type.name) + '</strong>' +
            '<small>up to <span id="' + id + '-summary-label">' + type.maxPercent + '</span>%</small>' +
          '</summary>' +
          '<div class="tool-fields">' +
            '<div class="tool-grid">' +
              '<label class="tool-field" for="' + id + '-min"><span>At least <output id="' + id + '-min-label">' + type.minPercent + '%</output></span><input id="' + id + '-min" type="range" min="0" max="100" step="1" value="' + type.minPercent + '" oninput="setSpriteMin(\'' + id + '\', this.value)"></label>' +
              '<label class="tool-field" for="' + id + '-max"><span>At most <output id="' + id + '-max-label">' + type.maxPercent + '%</output></span><input id="' + id + '-max" type="range" min="0" max="100" step="1" value="' + type.maxPercent + '" oninput="setSpriteMax(\'' + id + '\', this.value)"></label>' +
            '</div>' +
            '<label class="tool-field" for="' + id + '-confidence"><span>Rarity <output id="' + id + '-confidence-label">' + Math.round(type.confidence * 100) + '%</output></span><input id="' + id + '-confidence" type="range" min="0" max="100" step="5" value="' + Math.round(type.confidence * 100) + '" oninput="setSpriteConfidence(\'' + id + '\', this.value)"><small class="tool-hint">Higher means it is placed less often.</small></label>' +
            window.MapSpritePlacement.buildPlacementControlsHtml(type) +
            window.MapSpritePlacement.buildIsoBehaviorControlsHtml(type) +
            '<div class="file-row">' +
              '<label class="tool-drop compact" for="' + id + '-file"><input id="' + id + '-file" class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange="replaceSpriteFromDisk(\'' + id + '\', this.files[0])"><i class="bi bi-image" aria-hidden="true"></i><strong>Replace the image</strong></label>' +
              (type.removable ? '<button class="icon danger" type="button" onclick="removeSpriteType(\'' + id + '\')" aria-label="Remove ' + esc(type.name) + '" title="Remove this sprite"><i class="bi bi-trash" aria-hidden="true"></i></button>' : '') +
            '</div>' +
          '</div>';

        list.appendChild(card);
      });

      initSpriteToolCards();
    }

    function setSpriteMin(typeId, value) {
      var type = getSpriteType(typeId);
      type.minPercent = Math.min(parseInt(value, 10), type.maxPercent);
      document.getElementById(type.id + "-min-label").innerText = type.minPercent + "%";
      document.getElementById(type.id + "-min").value = type.minPercent;
      generateMapIfReady();
    }

    function setSpriteMax(typeId, value) {
      var type = getSpriteType(typeId);
      type.maxPercent = Math.max(parseInt(value, 10), type.minPercent);
      document.getElementById(type.id + "-max-label").innerText = type.maxPercent + "%";
      document.getElementById(type.id + "-summary-label").innerText = type.maxPercent;
      document.getElementById(type.id + "-max").value = type.maxPercent;
      generateMapIfReady();
    }

    function setSpriteConfidence(typeId, value) {
      var type = getSpriteType(typeId);
      type.confidence = parseInt(value, 10) / 100;
      document.getElementById(type.id + "-confidence-label").innerText = value + "%";
      generateMapIfReady();
    }
window.renderSpriteSettings = renderSpriteSettings;
