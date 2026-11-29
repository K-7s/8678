import { Client, GatewayIntentBits, Partials } from "discord.js";
import dotenv from "dotenv";
dotenv.config();

const { DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, BOT_API_TOKEN, DASHBOARD_URL } = process.env;

if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
  console.error("❌ تأكد من ملء DISCORD_BOT_TOKEN و DISCORD_GUILD_ID في ملف .env");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
});

let botConfig = {
  settings: null,
  lockdown: false,
  whitelist: [],
};

// 1. مزامنة الإعدادات مع الداشبورد
async function syncConfig() {
  if (!DASHBOARD_URL || !BOT_API_TOKEN) return;
  try {
    const res = await fetch(`${DASHBOARD_URL}/api/public/bot/config`, {
      headers: { Authorization: `Bearer ${BOT_API_TOKEN}` },
    });
    if (res.ok) {
      botConfig = await res.json();
    }
  } catch (err) {
    console.error("خطأ في مزامنة الداشبورد:", err.message);
  }
}

// 2. إرسال الأحداث الأمنية إلى الداشبورد
async function reportEvent(event) {
  if (!DASHBOARD_URL || !BOT_API_TOKEN) return;
  try {
    await fetch(`${DASHBOARD_URL}/api/public/bot/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${BOT_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ events: [event] }),
    });
  } catch (err) {
    console.error("خطأ في إرسال السجل للداشبورد:", err.message);
  }
}

client.once("ready", () => {
  console.log(`🛡️ بوت حماية s7le جاهز ويعمل الآن بنجاح باسم: ${client.user.tag}`);
  syncConfig();
  setInterval(syncConfig, 10000); // مزامنة الإعدادات كل 10 ثوانٍ
});

// 3. حماية الشات ومراقبة الرسائل والروابط
client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guild) return;
  if (message.guild.id !== DISCORD_GUILD_ID) return;

  const isWhitelisted = botConfig.whitelist?.some((w) => w.id === message.author.id);
  if (isWhitelisted) return;

  const content = message.content;

  // فحص روابط الدعوة (Anti-Invite)
  const inviteRegex = /(discord\.(gg|io|me|li)|discordapp\.com\/invite)\/[a-zA-Z0-9]+/i;
  if (inviteRegex.test(content)) {
    try {
      await message.delete();
      const warning = await message.channel.send(`⚠️ <@${message.author.id}> يمنع نشر روابط الديسكورد هنا.`);
      setTimeout(() => warning.delete().catch(() => {}), 4000);

      reportEvent({
        module: "chat",
        severity: "warning",
        action: "حذف رابط دعوة",
        actor_id: message.author.id,
        actor_name: message.author.tag,
        target: message.channel.name,
        details: "تم نشر رابط دعوة محظور في الشات وحذفه تلقائياً",
        punishment: "حذف الرسالة",
      });
    } catch (e) {
      console.error("فشل حذف الرسالة:", e.message);
    }
  }
});

// 4. مراقبة الانضمام السريع (Anti-Raid)
client.on("guildMemberAdd", (member) => {
  if (member.guild.id !== DISCORD_GUILD_ID) return;
  reportEvent({
    module: "raid",
    severity: "info",
    action: "انضمام عضو جديد",
    actor_id: member.id,
    actor_name: member.user.tag,
    target: member.guild.name,
    details: `انضم العضو ${member.user.tag} إلى السيرفر`,
    punishment: "لا يوجد",
  });
});

client.login(DISCORD_BOT_TOKEN);
