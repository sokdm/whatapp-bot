const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  proto
} = require("@whiskeysockets/baileys")
const qrcode = require("qrcode-terminal")
const fs = require("fs")

// === BOT CONFIG ===
const PREFIX = "."
const AI_REPLIES = {
  "hello": "Hey! How are you?",
  "hi": "Hi there! 😄",
  "how are you": "I am a bot 🤖, but I'm doing great!"
}
const WELCOME_MESSAGE = "👋 Welcome to the group!"
const GOODBYE_MESSAGE = "👋 Goodbye!"

// === AUTO-RESTART FUNCTION ===
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth")

  const sock = makeWASocket({
    auth: state
  })

  sock.ev.on("creds.update", saveCreds)

  // === CONNECTION HANDLER ===
  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log("📲 Scan this QR code:")
      qrcode.generate(qr, { small: true })
    }

    if (connection === "open") {
      console.log("✅ Bot connected successfully")
    }

    if (connection === "close") {
      const reason = lastDisconnect?.error?.output?.statusCode
      console.log("❌ Connection closed. Reason:", reason)

      if (reason !== DisconnectReason.loggedOut) {
        console.log("🔄 Reconnecting...")
        startBot()
      } else {
        console.log("🚫 Logged out. Delete auth folder and rescan QR.")
      }
    }
  })

  // === GROUP WELCOME & GOODBYE ===
  sock.ev.on("group-participants.update", async (update) => {
    for (let participant of update.participants) {
      if (update.action === "add") {
        await sock.sendMessage(update.id, { text: `${WELCOME_MESSAGE}` })
      } else if (update.action === "remove") {
        await sock.sendMessage(update.id, { text: `${GOODBYE_MESSAGE}` })
      }
    }
  })

  // === MESSAGE HANDLER ===
  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0]
    if (!msg.message || msg.key.fromMe) return

    let text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      msg.message?.imageMessage?.caption ||
      ""

    const from = msg.key.remoteJid
    const isGroup = from.endsWith("@g.us")

    // --- COMMAND SYSTEM ---
    if (text.startsWith(PREFIX)) {
      const cmd = text.slice(PREFIX.length).toLowerCase()

      if (cmd === "ping") {
        await sock.sendMessage(from, { text: "🏓 Pong!" })
      } else if (cmd === "menu") {
        await sock.sendMessage(from, { text: "📜 Commands:\n.ping\n.menu\n.alive\n.tagall\n.kick @user" })
      } else if (cmd === "alive") {
        await sock.sendMessage(from, { text: "🤖 I am online and ready!" })
      }

      // --- TAG ALL ---
      else if (cmd === "tagall" && isGroup) {
        const group = await sock.groupMetadata(from)
        const mentions = group.participants.map(p => p.id)
        await sock.sendMessage(from, { text: "🔔 Attention everyone!", mentions })
      }

      // --- KICK USER (ADMIN ONLY) ---
      else if (cmd.startsWith("kick") && isGroup) {
        if (!msg.key.participant) return
        // Check if bot is admin
        const metadata = await sock.groupMetadata(from)
        const botId = sock.user.id
        const botAdminObj = metadata.participants.find(p => p.id === botId)
const botIsAdmin = botAdminObj && (botAdminObj.admin === "admin" || botAdminObj.admin === "superadmin")
        // Kick mentioned user
        const mentions = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || []
        if (mentions.length === 0) {
          await sock.sendMessage(from, { text: "⚠️ Mention a user to kick!" })
          return
        }

        await sock.groupParticipantsUpdate(from, mentions, "remove")
        await sock.sendMessage(from, { text: `✅ Kicked ${mentions.join(", ")}` })
      }

      return
    }

    // --- AI / KEYWORD AUTO-REPLY ---
    const lower = text.toLowerCase()
    if (AI_REPLIES[lower]) {
      await sock.sendMessage(from, { text: AI_REPLIES[lower] })
      return
    }

    // --- DEFAULT ECHO ---
    await sock.sendMessage(from, { text: `🤖 Bot Online\nYou said: ${text}` })
  })
}

startBot()
