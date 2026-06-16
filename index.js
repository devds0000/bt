import { Client } from "discord.js-selfbot-v13";
import { Streamer, prepareStream, playStream, Utils } from "@dank074/discord-video-stream";
import { readFileSync } from "fs";
import YTDlpWrapModule from "yt-dlp-wrap";
const YTDlpWrap = YTDlpWrapModule.default || YTDlpWrapModule;

// Carregar config
const config = JSON.parse(readFileSync("./config.json", "utf-8"));

// Baixar yt-dlp automaticamente
console.log("⬇️ Verificando yt-dlp...");
await YTDlpWrap.downloadFromGithub("./yt-dlp");
const ytDlp = new YTDlpWrap("./yt-dlp");
console.log("✅ yt-dlp pronto!");

// Criar cliente e streamer
const client = new Client();
const streamer = new Streamer(client);

// Estado do bot
let isPlaying = false;
let controller = null;

// Verificar se o usuário é admin
function isAdmin(userId) {
  return config.adminIds.includes(userId);
}

// Parar stream atual
function stopStream() {
  if (controller) {
    controller.abort();
    controller = null;
  }
  try { streamer.stopStream(); } catch {}
  isPlaying = false;
}

// Buscar URL real do YouTube via yt-dlp
async function getYtInfo(query) {
  const isUrl = query.startsWith("http");
  const target = isUrl ? query : `ytsearch1:${query}`;

  const info = await ytDlp.getVideoInfo([
    target,
    "-f", "bestvideo[ext=mp4]+bestaudio/best",
    "--no-playlist"
  ]);

  const title = info.title || query;
  const url = info.url || info.requested_formats?.[0]?.url;

  return { title, url };
}

// Tocar vídeo por URL
async function playVideo(message, url, title) {
  try {
    await streamer.joinVoice(config.guildId, config.videoChannel);
    await new Promise(r => setTimeout(r, 1500));

    isPlaying = true;
    controller = new AbortController();

    message.reply(`▶️ Tocando: **${title || url}**`);

    const streamOpts = {
      width: config.streamOpts.width,
      height: config.streamOpts.height,
      frameRate: config.streamOpts.fps,
      bitrateVideo: config.streamOpts.bitrateKbps,
      bitrateVideoMax: config.streamOpts.bitrateKbps * 1.5,
      videoCodec: Utils.normalizeVideoCodec(config.streamOpts.videoCodec),
      hardwareAcceleratedDecoding: false,
      minimizeLatency: false,
    };

    const { command, output } = prepareStream(url, streamOpts, controller.signal);

    command.on("error", (err) => {
      if (!controller?.signal.aborted) {
        console.error("Erro no ffmpeg:", err.message);
      }
    });

    await playStream(output, streamer, undefined, controller.signal);

    if (!controller?.signal.aborted) {
      message.reply("✅ Vídeo finalizado!");
    }

  } catch (err) {
    console.error("Erro ao tocar vídeo:", err);
    message.reply("❌ Erro ao tocar o vídeo: " + err.message);
  } finally {
    isPlaying = false;
    controller = null;
    try { streamer.leaveVoice(); } catch {}
  }
}

// Quando o bot estiver pronto
client.on("ready", () => {
  console.log(`✅ Bot online como ${client.user.tag}`);
});

// Quando receber mensagem
client.on("messageCreate", async (message) => {
  if (message.channelId !== config.commandChannel) return;
  if (!message.content.startsWith(config.prefix)) return;

  const args = message.content.slice(config.prefix.length).trim().split(/ +/);
  const command = args.shift().toLowerCase();

  // $ytplay <busca ou url>
  if (command === "ytplay") {
    if (!isAdmin(message.author.id)) return message.reply("❌ Sem permissão.");
    if (isPlaying) return message.reply("❌ Já está tocando algo. Use `$stop` primeiro.");

    const query = args.join(" ");
    if (!query) return message.reply("❌ Uso: `$ytplay <nome ou link do vídeo>`");

    message.reply(`🔍 Buscando: **${query}**...`);

    try {
      const { title, url } = await getYtInfo(query);
      await playVideo(message, url, title);
    } catch (err) {
      console.error(err);
      message.reply("❌ Erro ao buscar no YouTube.");
    }
  }

  // $playlink <url direta>
  else if (command === "playlink") {
    if (!isAdmin(message.author.id)) return message.reply("❌ Sem permissão.");
    if (isPlaying) return message.reply("❌ Já está tocando algo. Use `$stop` primeiro.");

    const url = args[0];
    if (!url) return message.reply("❌ Uso: `$playlink <url>`");

    await playVideo(message, url, url);
  }

  // $stop
  else if (command === "stop") {
    if (!isAdmin(message.author.id)) return message.reply("❌ Sem permissão.");
    if (!isPlaying) return message.reply("❌ Nada tocando no momento.");
    stopStream();
    message.reply("⏹️ Parado!");
  }

  // $status
  else if (command === "status") {
    message.reply(isPlaying ? "▶️ Tocando algo no momento." : "⏹️ Nada tocando no momento.");
  }

  // $ping
  else if (command === "ping") {
    message.reply(`🏓 Pong! Latência: ${client.ws.ping}ms`);
  }

  // $help
  else if (command === "help") {
    message.reply(
      `**📋 Comandos disponíveis:**\n` +
      `\`${config.prefix}ytplay <busca ou link>\` — Busca e toca vídeo do YouTube\n` +
      `\`${config.prefix}playlink <url>\` — Toca por link direto\n` +
      `\`${config.prefix}stop\` — Para a reprodução\n` +
      `\`${config.prefix}status\` — Mostra o status atual\n` +
      `\`${config.prefix}ping\` — Verifica se o bot está online\n` +
      `\`${config.prefix}help\` — Mostra esta mensagem`
    );
  }
});

// Login
client.login(config.token);
