const icon = name => "<i class='bi bi-" + name + "' aria-hidden='true'></i>";
const button = (act, name, label, disabled = false) => "<button class='icon small ghost' type='button' data-act='" + act + "' title='" + label + "' aria-label='" + label + "'" + (disabled ? " disabled" : "") + ">" + icon(name) + "</button>";

function createLayerRow(index, options) {
  const { layers, layerMeta, currentLayer } = options;
  const meta = layerMeta[index], active = index === currentLayer, name = "Layer " + (index + 1);
  const painted = layers[index].reduce((sum, row) => sum + row.filter(tile => tile >= 0).length, 0);
  const percent = value => Math.round(value * 100) + "%";
  const row = document.createElement("div");
  row.className = "layer-row" + (active ? " active" : "") + (meta.visible ? "" : " is-hidden");
  row.dataset.layerIndex = String(index);
  row.innerHTML = "<div class='layer-main'><button class='layer-drag-handle icon small ghost' type='button' data-act='grab' tabindex='-1' title='Drag to reorder' aria-label='Drag to reorder'>" + icon("grip-vertical") + "</button>"
    + "<button class='layer-name ghost' type='button' data-act='select' aria-pressed='" + active + "'><span>" + name + "</span><small>" + painted + (painted === 1 ? " tile" : " tiles") + "</small></button>"
    + button("visible", meta.visible ? "eye" : "eye-slash", meta.visible ? "Hide layer" : "Show layer") + "</div>"
    + (active ? "<div class='layer-tools'><label>Opacity<input data-act='opacity' type='range' min='0' max='1' step='0.05' value='" + meta.opacity + "'><output>" + percent(meta.opacity) + "</output></label>"
      + "<div>" + button("up", "arrow-up", "Move layer to the front", index === layers.length - 1) + button("down", "arrow-down", "Move layer to the back", index === 0) + button("clear", "eraser", "Erase layer", !painted) + button("delete", "trash3", "Delete layer", layers.length < 2) + "</div></div>" : "");

  Object.entries({ select: options.onSelect, visible: options.onToggleVisible, clear: options.onClear, up: options.onMoveUp, down: options.onMoveDown, delete: options.onDelete }).forEach(([act, run]) => {
    row.querySelector("[data-act='" + act + "']")?.addEventListener("click", () => run(index));
  });
  row.querySelector("[data-act='grab']").addEventListener("pointerdown", event => options.onStartReorder(event, index));
  const opacity = row.querySelector("[data-act='opacity']");
  if (opacity) {
    opacity.addEventListener("input", () => { opacity.nextElementSibling.textContent = percent(opacity.value); options.onOpacityInput(index, Number(opacity.value)); });
    opacity.addEventListener("change", () => options.onOpacityCommit(index, Number(opacity.value)));
  }
  return row;
}

// The front layer is listed first. Keyboard focus stays on the same action after a redraw.
export function renderLayerPanel(layerList, options) {
  const focused = layerList.contains(document.activeElement) ? document.activeElement.dataset.act : "";
  const focusedRow = focused === "visible" ? document.activeElement.closest(".layer-row").dataset.layerIndex : options.currentLayer;
  layerList.replaceChildren(...options.layers.map((_, index) => createLayerRow(index, options)).reverse());
  if (!focused) return;
  const row = layerList.querySelector("[data-layer-index='" + focusedRow + "']");
  (row?.querySelector("[data-act='" + focused + "']:not(:disabled)") || row?.querySelector("[data-act='select']"))?.focus();
}
