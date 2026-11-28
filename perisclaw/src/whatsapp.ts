import makeWASocket, {
  DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion, type WASocket,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";
import { saveMessage } from "./db.js";

export let sock: WASocket;

/** Links to WhatsApp as a *linked device* (QR scan: WhatsApp > Linked devices). */
export async function connect(onReady: () => void) {
  const { state, saveCreds } = await useMultiFileAuthState(process.env.AUTH_DIR ?? "auth");
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({ version, auth: state, logger: pino({ level: "silent" }), syncFullHistory: false });

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) { console.log("Scan this in WhatsApp > Linked devices > Link a device:"); qrcode.generate(qr, { small: true }); }
    if (connection === "open") { console.log("WhatsApp connected."); onReady(); }
    if (connection === "close") {
      const code = (lastDisconnect?.error as any)?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) { console.log("Logged out. Delete ./auth and relink."); process.exit(1); }
      setTimeout(() => connect(onReady), 3000);
    }
  });

  sock.ev.on("messages.upsert", ({ messages }) => {
    for (const m of messages) {
      const body = m.message?.conversation ?? m.message?.extendedTextMessage?.text;
      const chat = m.key.remoteJid;
      if (!body || !chat || chat === "status@broadcast" || chat.endsWith("@broadcast")) continue;
      saveMessage({
        id: m.key.id!, chat, chatName: m.pushName ?? undefined,
        fromMe: !!m.key.fromMe, sender: m.pushName ?? m.key.participant ?? chat,
        body, ts: Number(m.messageTimestamp ?? Date.now() / 1000),
      });
    }
  });
}

export const selfJid = () => sock.user!.id.replace(/:\d+@/, "@");
export const sendToSelf = (text: string) => sock.sendMessage(selfJid(), { text });
