import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFileSync } from "child_process";
import { readFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";

const server = new McpServer({
  name: "computer-use-full",
  version: "1.0.0",
});

// --- Helpers ---

function runJxa(script) {
  return execFileSync("osascript", ["-l", "JavaScript", "-e", script], {
    encoding: "utf-8",
    timeout: 10000,
  }).trim();
}

function runAppleScript(script) {
  return execFileSync("osascript", ["-e", script], {
    encoding: "utf-8",
    timeout: 10000,
  }).trim();
}

function screenshotToBase64(region) {
  const file = join(tmpdir(), `screenshot-${randomUUID()}.png`);
  try {
    const args = ["-x", "-t", "png"];
    if (region) {
      args.push("-R", `${region.x},${region.y},${region.w},${region.h}`);
    }
    args.push(file);
    execFileSync("screencapture", args, { timeout: 10000 });
    const buf = readFileSync(file);
    return buf.toString("base64");
  } finally {
    try { unlinkSync(file); } catch {}
  }
}

// --- JXA scripts for mouse/keyboard ---

function jxaClick(x, y, button = "left") {
  const downEvent = button === "right" ? "$.kCGEventRightMouseDown" : "$.kCGEventLeftMouseDown";
  const upEvent = button === "right" ? "$.kCGEventRightMouseUp" : "$.kCGEventLeftMouseUp";
  const btn = button === "right" ? "$.kCGMouseButtonRight" : "$.kCGMouseButtonLeft";
  return `
    ObjC.import("CoreGraphics");
    var p = $.CGPointMake(${x}, ${y});
    var d = $.CGEventCreateMouseEvent(null, ${downEvent}, p, ${btn});
    var u = $.CGEventCreateMouseEvent(null, ${upEvent}, p, ${btn});
    $.CGEventPost($.kCGHIDEventTap, d);
    $.CGEventPost($.kCGHIDEventTap, u);
    "clicked";
  `;
}

function jxaDoubleClick(x, y) {
  return `
    ObjC.import("CoreGraphics");
    var p = $.CGPointMake(${x}, ${y});
    var d1 = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDown, p, $.kCGMouseButtonLeft);
    var u1 = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseUp, p, $.kCGMouseButtonLeft);
    $.CGEventSetIntegerValueField(d1, $.kCGMouseEventClickState, 1);
    $.CGEventPost($.kCGHIDEventTap, d1);
    $.CGEventPost($.kCGHIDEventTap, u1);
    var d2 = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDown, p, $.kCGMouseButtonLeft);
    var u2 = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseUp, p, $.kCGMouseButtonLeft);
    $.CGEventSetIntegerValueField(d2, $.kCGMouseEventClickState, 2);
    $.CGEventPost($.kCGHIDEventTap, d2);
    $.CGEventPost($.kCGHIDEventTap, u2);
    "double_clicked";
  `;
}

function jxaMouseMove(x, y) {
  return `
    ObjC.import("CoreGraphics");
    var p = $.CGPointMake(${x}, ${y});
    var e = $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, p, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, e);
    "moved";
  `;
}

function jxaDrag(startX, startY, endX, endY) {
  return `
    ObjC.import("CoreGraphics");
    ObjC.import("Foundation");
    var start = $.CGPointMake(${startX}, ${startY});
    var end = $.CGPointMake(${endX}, ${endY});
    var down = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDown, start, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, down);
    $.NSThread.sleepForTimeInterval(0.05);
    var drag = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDragged, end, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, drag);
    $.NSThread.sleepForTimeInterval(0.05);
    var up = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseUp, end, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, up);
    "dragged";
  `;
}

function jxaScroll(x, y, deltaY, deltaX = 0) {
  return `
    ObjC.import("CoreGraphics");
    var p = $.CGPointMake(${x}, ${y});
    var move = $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, p, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, move);
    var scroll = $.CGEventCreateScrollWheelEvent2(null, $.kCGScrollEventUnitLine, 2, ${deltaY}, ${deltaX}, 0);
    $.CGEventPost($.kCGHIDEventTap, scroll);
    "scrolled";
  `;
}

const KEY_CODES = {
  return: 36, enter: 36, tab: 48, space: 49, delete: 51, backspace: 51,
  escape: 53, esc: 53, command: 55, shift: 56, capslock: 57, option: 58,
  alt: 58, control: 59, ctrl: 59, fn: 63,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100,
  f9: 101, f10: 109, f11: 103, f12: 111,
  home: 115, end: 119, pageup: 116, pagedown: 121,
  a: 0, b: 11, c: 8, d: 2, e: 14, f: 3, g: 5, h: 4, i: 34, j: 38,
  k: 40, l: 37, m: 46, n: 45, o: 31, p: 35, q: 12, r: 15, s: 1,
  t: 17, u: 32, v: 9, w: 13, x: 7, y: 16, z: 6,
  "0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22,
  "7": 26, "8": 28, "9": 25,
  "-": 27, "=": 24, "[": 33, "]": 30, "\\": 42, ";": 41, "'": 39,
  ",": 43, ".": 47, "/": 44, "`": 50,
};

const MODIFIER_FLAGS = {
  command: "$.kCGEventFlagMaskCommand",
  cmd: "$.kCGEventFlagMaskCommand",
  shift: "$.kCGEventFlagMaskShift",
  option: "$.kCGEventFlagMaskAlternate",
  alt: "$.kCGEventFlagMaskAlternate",
  control: "$.kCGEventFlagMaskControl",
  ctrl: "$.kCGEventFlagMaskControl",
};

function jxaKeyCombo(combo) {
  const parts = combo.toLowerCase().split("+").map((s) => s.trim());
  const modifiers = [];
  let key = null;

  for (const part of parts) {
    if (MODIFIER_FLAGS[part]) {
      modifiers.push(MODIFIER_FLAGS[part]);
    } else {
      key = part;
    }
  }

  const keyCode = key ? (KEY_CODES[key] ?? 0) : 0;
  const flagExpr = modifiers.length > 0 ? modifiers.join(" | ") : "0";

  return `
    ObjC.import("CoreGraphics");
    var flags = ${flagExpr};
    var down = $.CGEventCreateKeyboardEvent(null, ${keyCode}, true);
    var up = $.CGEventCreateKeyboardEvent(null, ${keyCode}, false);
    if (flags) {
      $.CGEventSetFlags(down, flags);
      $.CGEventSetFlags(up, flags);
    }
    $.CGEventPost($.kCGHIDEventTap, down);
    $.CGEventPost($.kCGHIDEventTap, up);
    "key_pressed";
  `;
}

// --- Tool definitions with Zod schemas ---

server.tool(
  "screenshot",
  "Take a screenshot of the screen. Returns a base64 PNG image.",
  {
    region: z.object({
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
    }).optional().describe("Optional region to capture. Omit for full screen."),
  },
  async ({ region }) => {
    const base64 = screenshotToBase64(region);
    return {
      content: [{ type: "image", data: base64, mimeType: "image/png" }],
    };
  }
);

server.tool(
  "left_click",
  "Click the left mouse button at the given coordinates.",
  { x: z.number().describe("X coordinate"), y: z.number().describe("Y coordinate") },
  async ({ x, y }) => {
    runJxa(jxaClick(x, y, "left"));
    return { content: [{ type: "text", text: `Left clicked at (${x}, ${y})` }] };
  }
);

server.tool(
  "right_click",
  "Click the right mouse button at the given coordinates.",
  { x: z.number().describe("X coordinate"), y: z.number().describe("Y coordinate") },
  async ({ x, y }) => {
    runJxa(jxaClick(x, y, "right"));
    return { content: [{ type: "text", text: `Right clicked at (${x}, ${y})` }] };
  }
);

server.tool(
  "double_click",
  "Double-click the left mouse button at the given coordinates.",
  { x: z.number().describe("X coordinate"), y: z.number().describe("Y coordinate") },
  async ({ x, y }) => {
    runJxa(jxaDoubleClick(x, y));
    return { content: [{ type: "text", text: `Double clicked at (${x}, ${y})` }] };
  }
);

server.tool(
  "mouse_move",
  "Move the mouse cursor to the given coordinates.",
  { x: z.number().describe("X coordinate"), y: z.number().describe("Y coordinate") },
  async ({ x, y }) => {
    runJxa(jxaMouseMove(x, y));
    return { content: [{ type: "text", text: `Mouse moved to (${x}, ${y})` }] };
  }
);

server.tool(
  "left_click_drag",
  "Click and drag from start to end coordinates.",
  {
    startX: z.number().describe("Start X"),
    startY: z.number().describe("Start Y"),
    endX: z.number().describe("End X"),
    endY: z.number().describe("End Y"),
  },
  async ({ startX, startY, endX, endY }) => {
    runJxa(jxaDrag(startX, startY, endX, endY));
    return { content: [{ type: "text", text: `Dragged from (${startX},${startY}) to (${endX},${endY})` }] };
  }
);

server.tool(
  "scroll",
  "Scroll at the given coordinates. Positive deltaY scrolls down, negative scrolls up.",
  {
    x: z.number().describe("X coordinate"),
    y: z.number().describe("Y coordinate"),
    deltaY: z.number().describe("Vertical scroll (positive=down, negative=up)"),
    deltaX: z.number().default(0).describe("Horizontal scroll (positive=right, negative=left)"),
  },
  async ({ x, y, deltaY, deltaX }) => {
    runJxa(jxaScroll(x, y, deltaY, deltaX || 0));
    return { content: [{ type: "text", text: `Scrolled at (${x},${y}) by (${deltaX || 0}, ${deltaY})` }] };
  }
);

server.tool(
  "key",
  "Press a key combination. Examples: 'return', 'command+a', 'command+shift+s', 'ctrl+c'.",
  { combo: z.string().describe("Key combo like 'return', 'command+a', 'ctrl+shift+t'") },
  async ({ combo }) => {
    runJxa(jxaKeyCombo(combo));
    return { content: [{ type: "text", text: `Pressed: ${combo}` }] };
  }
);

server.tool(
  "type",
  "Type text using keyboard events. For special keys or combos, use the 'key' tool instead.",
  { text: z.string().describe("Text to type") },
  async ({ text }) => {
    const escaped = text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    runAppleScript(`tell application "System Events" to keystroke "${escaped}"`);
    return { content: [{ type: "text", text: `Typed: ${text}` }] };
  }
);

server.tool(
  "open_application",
  "Open or bring an application to the front.",
  { app: z.string().describe("Application name (e.g. 'Google Chrome', 'Safari')") },
  async ({ app }) => {
    const escaped = app.replace(/"/g, '\\"');
    runAppleScript(`tell application "${escaped}" to activate`);
    return { content: [{ type: "text", text: `Opened: ${app}` }] };
  }
);

server.tool(
  "cursor_position",
  "Get the current mouse cursor position.",
  {},
  async () => {
    const result = runJxa(`
      ObjC.import("CoreGraphics");
      var e = $.CGEventCreate(null);
      var p = $.CGEventGetLocation(e);
      JSON.stringify({x: p.x, y: p.y});
    `);
    return { content: [{ type: "text", text: result }] };
  }
);

// --- Start server ---

const transport = new StdioServerTransport();
await server.connect(transport);
