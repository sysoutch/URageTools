import { createZipBlob } from '../../../../shared/libs/zip.js';

function getMode() {
  return window.generatorMode || 'topdown';
}

function safeFilePart(value) {
  return String(value).replace(/[^a-z0-9._-]/gi, '_');
}

function getDefaultImageRefs() {
  var base = "images/";
  return [
    { name: "ground.png", src: base + "ground.png", imageId: "ground-o" },
    { name: "hole.png", src: base + "hole.png", imageId: "hole-o" },
    { name: "brick.png", src: base + "brick.png", imageId: "brick-o" },
    { name: "vase.png", src: base + "vase.png", imageId: "vase-o" },
    { name: "chest.png", src: base + "chest.png", imageId: "chest-o" },
    { name: "char-red.png", src: base + "char-red.png", imageId: "player-marker-red" },
    { name: "char-blue.png", src: base + "char-blue.png", imageId: "player-marker-blue" },
    { name: "char-green.png", src: base + "char-green.png", imageId: "player-marker-green" },
    { name: "char-pink.png", src: base + "char-pink.png", imageId: "player-marker-pink" }
  ];
}

function readImage(image) {
  if (!image?.complete || !image.naturalWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function imageBlob(source) {
  const response = await fetch(source);
  if (!response.ok) throw new Error('Could not read image ' + source);
  return response.blob();
}

function addSpriteImages(images, sprites) {
  return sprites.map(sprite => {
    const source = readImage(document.getElementById(sprite.imageId));
    const imageFile = source ? 'images/' + safeFilePart(sprite.imageId) + '.png' : null;
    if (imageFile) images[imageFile] = source;
    return {
      id: sprite.id,
      name: sprite.name,
      imageId: sprite.imageId,
      role: sprite.role,
      assetSource: sprite.assetSource || '',
      imageFile
    };
  });
}

window.buildMapZipBlob = async function() {
  if (!window.currentMap?.length) window.generateMap?.();
  if (!window.currentMap?.length) throw new Error('Generate a map before exporting.');
  const seed = window.lastGenerationSeedLabel || 'random';
  const folderName = '2d-game-map-' + getMode() + '-' + safeFilePart(seed);
  const payload = buildMapJsonPayload();
  const settings = buildSettingsJson();
  const images = Object.create(null);
  const sprites = addSpriteImages(images, window.spriteTypes || []);
  const marker = window.playerMarkerConfig;
  const playerMarker = marker ? {
    id: marker.id,
    itemId: marker.itemId,
    name: marker.name,
    variantImageIds: marker.variantImageIds || [],
    variantSources: (marker.variantSources || []).map(src => src || ''),
    variantFiles: (marker.variantImageIds || []).map(id => {
      const source = readImage(document.getElementById(id));
      if (!source) return null;
      const file = 'images/' + safeFilePart(id) + '.png';
      images[file] = source;
      return file;
    })
  } : null;
  for (const { name, src, imageId } of getDefaultImageRefs()) {
    images['images/' + name] = readImage(document.getElementById(imageId)) || src;
  }
  const background = readImage(window.getActiveBackground?.());
  if (background) {
    settings.backgroundFile = 'images/background.png';
    images[settings.backgroundFile] = background;
  }
  const canvas = document.getElementById('canvas');
  images['preview.png'] = canvas.toDataURL('image/png');

  const entries = {
    'map.json': JSON.stringify(payload, null, 2),
    'settings.json': JSON.stringify(settings, null, 2),
    'sprite-catalog.json': JSON.stringify({ sprites, playerMarker }, null, 2)
  };
  await Promise.all(Object.entries(images).map(async ([file, source]) => {
    entries[file] = await imageBlob(source);
  }));
  const blob = await createZipBlob(Object.fromEntries(Object.entries(entries)
    .map(([file, content]) => [folderName + '/' + file, content])));
  return { blob, fileName: folderName + '.zip', folderName };
};

window.exportMapZip = async function() {
  const button = document.getElementById('saveMapZip');
  const status = document.getElementById('zipStatus');
  button.disabled = true;
  status.hidden = true;
  try {
    const { blob, fileName } = await window.buildMapZipBlob();
    const link = document.createElement('a');
    link.download = fileName;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    status.textContent = error.message;
    status.hidden = false;
  } finally {
    button.disabled = false;
  }
};

function buildMapJsonPayload() {
  if (window.MapGeneratorExport && window.MapGeneratorExport.buildPayload) {
    return window.MapGeneratorExport.buildPayload({
      currentMap: window.currentMap || [],
      currentItems: window.currentItems || [],
      currentPlayers: window.currentPlayers || [],
      generatorMode: getMode(),
      lastGenerationSeedLabel: window.lastGenerationSeedLabel || "random",
      spriteTypes: window.spriteTypes || [],
      setupPayload: typeof buildSetupPayload === "function" ? buildSetupPayload() : null
    });
  }
  return {
    tool: "map-generator",
    version: 1,
    mode: "2d",
    map: window.currentMap || [],
    items: window.currentItems || [],
    players: window.currentPlayers || [],
    seed: window.lastGenerationSeedLabel || "random"
  };
}

function buildSettingsJson() {
  var settings = {
    tool: "map-generator",
    version: 1,
    mode: getMode(),
    seed: window.lastGenerationSeedLabel || "random",
    spriteCount: (window.spriteTypes || []).length
  };
  if (typeof defaultSpriteWidth !== "undefined") settings.defaultSpriteWidth = defaultSpriteWidth;
  if (typeof defaultSpriteHeight !== "undefined") settings.defaultSpriteHeight = defaultSpriteHeight;
  if (typeof autoScaleSprites !== "undefined") settings.autoScaleSprites = autoScaleSprites;

  // Collect mode-specific options
  if (getMode() === "topdown") {
    settings.mapTilesX = document.getElementById("mapTilesX")?.value;
    settings.mapTilesY = document.getElementById("mapTilesY")?.value;
    settings.renderStyle = document.getElementById("topdownRenderStyle")?.value;
    settings.canvasScale = document.getElementById("canvasScale")?.value;
  } else if (getMode() === "isometric") {
    settings.tilesX = document.getElementById("isoTilesX")?.value;
    settings.tilesY = document.getElementById("isoTilesY")?.value;
    settings.tileWidth = document.getElementById("isoTileWidth")?.value;
    settings.tileHeight = document.getElementById("isoTileHeight")?.value;
  } else if (getMode() === "sidescroller") {
    settings.tilesX = document.getElementById("sideTilesX")?.value;
    settings.tilesY = document.getElementById("sideTilesY")?.value;
    settings.groundRow = document.getElementById("sideGroundRow")?.value;
  }

  return settings;
}
