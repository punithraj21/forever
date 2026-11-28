import makeWASocket, {
  DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion, type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import { saveMessage } from "./db.js";

export let sock: WASocket;

/** Links as a *linked device* with a pairing code (Linked devices > Link with phone number instead). */
export async function connect(onReady: () => void) {
  const { state, saveCreds } = await useMultiFileAuthState(process.env.AUTH_DIR ?? "auth");
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({ version, auth: state, logger: pino({ level: "silent" }), syncFullHistory: false });

  sock.ev.on("creds.update", saveCreds);

  if (!sock.authState.creds.registered) {
    const phone = (process.env.PHONE_NUMBER ?? "").replace(/\D/g, ""); // country code + number, e.g. 919620871353
    if (!phone) { console.error("Set PHONE_NUMBER (country code + number, digits only)."); process.exit(1); }
    setTimeout(async () => {
      const code = (await sock.requestPairingCode(phone, process.env.PAIRING_CODE)).replace(/(.{4})(.{4})/, "$1-$2");
      console.log(`\nPairing code: ${code}\nWhatsApp > Menu > Linked devices > Link a device > "Link with phone number instead", then enter the code.\n`);
    }, 3000);
  }
  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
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
