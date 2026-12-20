const $ = id => document.getElementById(id);
const img = $("screen");
const area = $("screenArea");
const ADDRESS = "ws://127.0.0.1:8765";
let ws = null;
let lastUrl = null;
let retry = 0;

/* ---------- Connection ---------- */

function connect() {
    clearTimeout(retry);
    ws?.close();
    const socket = ws = new WebSocket(ADDRESS);
    let opened = false;
    socket.binaryType = "arraybuffer";
    showConnecting(true);
    socket.onopen = () => {
        opened = true;
        showConnecting(false);
        showSession(true);
    };
    socket.onmessage = event => showFrame(event.data);
    socket.onclose = () => {
        if (socket !== ws) return;
        ws = null;
        showConnecting(false);
        showSession(false);
        if ($("keepTrying").checked) {
            say(opened ? "The stream ended. Trying again…" : `Nothing answers at ${ADDRESS} yet. Trying again…`);
            retry = setTimeout(connect, 3000);
        } else if (opened) say("The stream ended. Check that Blender and the service are still running, then connect again.", "error");
        else say(`Nothing answered at ${ADDRESS}. Start the stream service, then connect again.`, "error");
    };
}

function disconnect() {
    const socket = ws;
    ws = null;
    $("keepTrying").checked = false;
    socket?.close();
    showSession(false);
    say("Disconnected.");
    $("connect").focus();
}

function say(text, tone = "") {
    $("message").textContent = text;
    $("message").dataset.tone = tone;
}

function showConnecting(busy) {
    $("connect").disabled = busy;
    $("connect").lastElementChild.textContent = busy ? "Connecting…" : "Connect";
}

function showSession(on) {
    $("stream-status").hidden = on;
    $("session").hidden = !on;
    img.hidden = true;
    $("waiting").hidden = false;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = null;
    if (on) area.focus();
    else if (document.fullscreenElement) document.exitFullscreen();
}

function showFrame(data) {
    const url = URL.createObjectURL(new Blob([data], { type: "image/jpeg" }));
    img.src = url;
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = url;
}

img.onload = () => {
    if (img.hidden) {
        img.hidden = false;
        $("waiting").hidden = true;
    }
};

/* ---------- Mouse and keyboard ---------- */

function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

// Position in the streamed picture, without the empty bands around it.
function getScreenCoords(e) {
    const rect = area.getBoundingClientRect();
    const scale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const clamp = (value, max) => Math.round(Math.min(Math.max(value, 0), max - 1));
    return {
        x: clamp((e.clientX - rect.left - (rect.width - img.naturalWidth * scale) / 2) / scale, img.naturalWidth),
        y: clamp((e.clientY - rect.top - (rect.height - img.naturalHeight * scale) / 2) / scale, img.naturalHeight)
    };
}

const mapButton = button => ["left", "middle", "right"][button] || "left";
const pressed = new Set();
const keysDown = new Set();

function sendMove(e) {
    if (!img.hidden) send({ type: "mouse_move", ...getScreenCoords(e) });
}

area.addEventListener("pointermove", sendMove);
area.addEventListener("mousedown", e => e.preventDefault()); // No dragging or selecting; middle click must not scroll.
area.addEventListener("pointerdown", e => {
    area.focus();
    area.setPointerCapture(e.pointerId);
    sendMove(e);
    press(e.button);
});
// With one button held, further buttons only show up as a change of "buttons".
area.addEventListener("pointermove", e => {
    [1, 4, 2].forEach((bit, button) => {
        if (e.pointerType !== "mouse") return;
        if (e.buttons & bit) { if (pressed.size) press(button); }
        else release(button);
    });
});
function press(button) {
    if (pressed.has(button)) return;
    pressed.add(button);
    send({ type: "mouse_down", button: mapButton(button) });
}
function release(button) {
    if (pressed.delete(button)) send({ type: "mouse_up", button: mapButton(button) });
}
function releaseAll() {
    [...pressed].forEach(release);
    keysDown.forEach(key => send({ type: "key_up", key }));
    keysDown.clear();
}
for (const type of ["pointerup", "pointercancel"]) area.addEventListener(type, () => [...pressed].forEach(release));
area.addEventListener("wheel", e => {
    e.preventDefault();
    send({ type: "scroll", dy: e.deltaY < 0 ? 5 : -5 });
}, { passive: false });
area.addEventListener("contextmenu", e => e.preventDefault());

area.addEventListener("keydown", e => {
    e.preventDefault();
    if (e.key === "Escape" && e.shiftKey) {
        $("fullscreen").focus();
        return;
    }
    keysDown.add(e.key);
    send({ type: "key_down", key: e.key });
});
area.addEventListener("keyup", e => {
    e.preventDefault();
    keysDown.delete(e.key);
    send({ type: "key_up", key: e.key });
});

function showFocus(on) {
    area.classList.toggle("active", on);
    $("sessionInfo").textContent = on
        ? "Mouse and keys go to Blender. Shift + Esc gives the keyboard back."
        : "Click the picture to control Blender.";
}
area.addEventListener("focus", () => showFocus(true));
area.addEventListener("blur", () => {
    releaseAll(); // Otherwise Blender keeps a key held that was let go elsewhere.
    showFocus(false);
});
window.addEventListener("blur", releaseAll);
showFocus(false);

/* ---------- Buttons ---------- */

$("connect").onclick = connect;
$("disconnect").onclick = disconnect;
$("keepTrying").onchange = () => {
    if (!$("keepTrying").checked) {
        clearTimeout(retry);
        if (!ws) say("");
    } else if (!ws) connect();
};
$("fullscreen").hidden = !document.fullscreenEnabled;
$("fullscreen").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $("session").requestFullscreen();
    area.focus();
};

// The dashboard and the website only connect when asked to.
if (!location.pathname.startsWith("/tools/")) connect();
