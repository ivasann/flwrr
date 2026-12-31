import fs from "node:fs";
import path from "node:path";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const endpoint = "http://127.0.0.1:9236";
const screenshotPath = path.resolve("desktop-layout-compact.png");

for (let attempt = 0; attempt < 40; attempt += 1) {
  try {
    await fetch(`${endpoint}/json/version`);
    break;
  } catch {
    if (attempt === 39) throw new Error("Edge DevTools endpoint did not start");
    await delay(250);
  }
}

const target = await fetch(`${endpoint}/json/new?${encodeURIComponent("https://flwr.space/")}`, { method: "PUT" }).then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});

let nextId = 0;
const pending = new Map();
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out on ${method}`));
    }, 15000);
    pending.set(id, (message) => {
      clearTimeout(timeout);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Evaluation failed");
  return result.result.value;
}

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 920, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "https://flwr.space/" });
await delay(6000);
await evaluate(`document.querySelector("#fx-enter")?.click()`);
await delay(2500);
const layout = await evaluate(`(() => {
  document.documentElement.classList.add("fm-night");
  const box = (selector) => document.querySelector(selector)?.getBoundingClientRect().width ?? null;
  const size = (selector) => {
    const node = document.querySelector(selector);
    return node ? getComputedStyle(node).fontSize : null;
  };
  return {
    sidebarWidth: box("#left-sidebar"),
    entriesWidth: box("#entries-pane"),
    editorWidth: box("#editor-pane"),
    editorContentWidth: box("#editor-pane > .gi-writing-canvas > div"),
    titleFont: size("#editor-pane #editor-title"),
    bodyFont: size("#editor-pane #editor-body"),
    quote: document.querySelector("#meadow-slot > p")?.textContent.trim() || null,
    filmStripPresent: !!document.querySelector("#flwr-film-strip")
  };
})()`);
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
fs.writeFileSync(screenshotPath, Buffer.from(shot.data, "base64"));
console.log(JSON.stringify({ url: target.url, layout, screenshotPath }, null, 2));
socket.send(JSON.stringify({ id: ++nextId, method: "Browser.close" }));
