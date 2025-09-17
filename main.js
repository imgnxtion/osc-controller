#!/usr/bin/env node

/**
 * Surge XT OSC helper
 *
 * Usage examples:
 *   surge-osc --in 9001 --out 9000 --load "/Library/Application Support/Surge XT/patches_factory/Plucks/Clean"
 *   surge-osc --in 9001 --out 9000 --set "/scene/A/osc1/shape" 0.75
 *
 * Notes:
 * - Set your ports to match Surge: Menu → OSC settings (OSC In/Out, Out IP).
 * - Full address list is in: Menu → OSC settings → Show OSC specification… (inside Surge).
 */

import pkg from "osc";
import { argv } from "node:process";
const { OSCUDPPort } = pkg;

// --- Helpers ---
function arg(name, fallback = undefined) {
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && i + 1 < argv.length) return argv[i + 1];
  return fallback;
}

function flag(name) {
  return argv.includes(`--${name}`);
}

function usage() {
  console.log(`Surge XT OSC CLI

Options:
  --host <ip>         Destination IP for Surge OSC IN (default 127.0.0.1)
  --out  <port>       Destination UDP port (Surge OSC IN) e.g. 9000
  --in   <port>       Local UDP port to receive OSC from Surge (Surge OSC OUT) e.g. 9001

Commands (choose one):
  --load <patchPath>  Load a patch by full filesystem path
  --set  <addr> <v>   Send float value to a parameter address (per Surge OSC spec)
  --raw  <addr> [...args]  Send raw OSC with args auto-typed (number→float, int→int, else string)

Examples:
  surge-osc --in 9001 --out 9000 --load "/Library/Application Support/Surge XT/patches_factory/Plucks/Clean"
  surge-osc --in 9001 --out 9000 --set "/scene/A/macro/1" 0.5
  surge-osc --in 9001 --out 9000 --raw "/patch/load" "/Users/you/Documents/Surge XT/patches/My Patch.surgexpreset"
`);
}

// --- Argument parsing ---
if (flag("help") || argv.length <= 2) {
  usage();
  process.exit(0);
}

const dstHost = arg("host", "127.0.0.1");
const dstPort = Number(arg("out", 9000)); // Surge OSC In
const localPort = Number(arg("in", 9001)); // Surge OSC Out

// --- Receiving from Surge ---
const recv = new OSCUDPPort({
  localAddress: "0.0.0.0",
  localPort,
  metadata: true,
});

recv.on("ready", () => {
  console.log(`[recv] Listening on 0.0.0.0:${localPort}`);
});

recv.on("message", (msg) => {
  const args = msg.args.map((a) => a.value);
  console.log(`[recv] ${msg.address} ${JSON.stringify(args)}`);
});

recv.on("error", (e) => console.error("[recv] error:", e.message));

await new Promise((resolve) => {
  recv.open();
  recv.on("ready", resolve);
});

// --- Sending to Surge ---
const send = new OSCUDPPort({
  localAddress: "0.0.0.0",
  localPort: 0, // ephemeral
  remoteAddress: dstHost,
  remotePort: dstPort,
  metadata: true,
});

await new Promise((resolve, reject) => {
  send.open();
  send.on("ready", resolve);
  send.on("error", reject);
});

console.log(`[send] Target ${dstHost}:${dstPort}`);

// --- Utilities ---
function toOSCArg(s) {
  if (/^-?\d+$/.test(s)) return { type: "i", value: parseInt(s, 10) };
  if (!Number.isNaN(Number(s))) return { type: "f", value: parseFloat(s) };
  return { type: "s", value: s };
}

async function sendMsg(address, args = []) {
  const msg = { address, args };
  try {
    send.send(msg);
    console.log(`[send] ${address} ${JSON.stringify(args.map((a) => a.value))}`);
  } catch (e) {
    console.error("[send] error:", e.message);
    process.exit(1);
  }
}

// --- Command handling ---
const iLoad = argv.indexOf("--load");
const iSet = argv.indexOf("--set");
const iRaw = argv.indexOf("--raw");

if (iLoad !== -1 && iLoad + 1 < argv.length) {
  const patchPath = argv[iLoad + 1];
  await sendMsg("/patch/load", [{ type: "s", value: patchPath }]);
} else if (iSet !== -1 && iSet + 2 < argv.length) {
  const addr = argv[iSet + 1];
  const val = toOSCArg(argv[iSet + 2]);
  await sendMsg(addr, [val]);
} else if (iRaw !== -1 && iRaw + 1 < argv.length) {
  const addr = argv[iRaw + 1];
  const raw = argv.slice(iRaw + 2).map(toOSCArg);
  await sendMsg(addr, raw);
} else {
  usage();
}

// --- Graceful exit ---
setTimeout(() => {
  setTimeout(() => process.exit(0), 250);
}, 100);
