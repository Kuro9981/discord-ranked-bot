const { 
  Client, 
  GatewayIntentBits, 
  PermissionsBitField,
  SlashCommandBuilder,
  REST,
  Routes
} = require('discord.js');

const fs = require('fs');

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

const K = 32;

let queue = [];
let matches = {};
let players = loadPlayers();
let matchHistory = loadMatches();

// ---------------- FILE SYSTEM ----------------

function loadPlayers() {
  if (!fs.existsSync('players.json')) return {};
  return JSON.parse(fs.readFileSync('players.json'));
}

function savePlayers() {
  fs.writeFileSync('players.json', JSON.stringify(players, null, 2));
}

function loadMatches() {
  if (!fs.existsSync('matches.json')) return [];
  return JSON.parse(fs.readFileSync('matches.json'));
}

function saveMatches() {
  fs.writeFileSync('matches.json', JSON.stringify(matchHistory, null, 2));
}

// ---------------- PLAYER ----------------

function getPlayer(id) {
  if (!players[id]) {
    players[id] = { mmr: 1000, wins: 0, losses: 0, team: "SenzaNome" };
    savePlayers();
  }
  return players[id];
}

function calculateElo(winnerMMR, loserMMR) {
  const expectedWin = 1 / (1 + Math.pow(10, (loserMMR - winnerMMR) / 400));
  const expectedLose = 1 / (1 + Math.pow(10, (winnerMMR - loserMMR) / 400));

  const newWinner = Math.round(winnerMMR + K * (1 - expectedWin));
  const newLoser = Math.round(loserMMR + K * (0 - expectedLose));

  return [newWinner, newLoser];
}

function getRank(mmr) {
  if (mmr >= 1900) return "👑 Challenger";
  if (mmr >= 1700) return "🔥 Diamond";
  if (mmr >= 1500) return "💎 Platinum";
  if (mmr >= 1300) return "🥇 Gold";
  if (mmr >= 1100) return "🥈 Silver";
  return "🥉 Bronze";
}

// ---------------- SLASH COMMANDS ----------------

const commands = [
  new SlashCommandBuilder()
    .setName('setcaptain')
    .setDescription('Assegna ruolo Capitano')
    .addUserOption(option =>
      option.setName('user').setDescription('Utente').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('setmmr')
    .setDescription('Modifica MMR (admin)')
    .addUserOption(option =>
      option.setName('user').setDescription('Utente').setRequired(true)
    )
    .addIntegerOption(option =>
      option.setName('valore').setDescription('Nuovo MMR').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('newseason')
    .setDescription('Reset stagione'),

  new SlashCommandBuilder()
    .setName('setteam')
    .setDescription('Imposta nome team')
    .addStringOption(option =>
      option.setName('nome').setDescription('Nome team').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('mmr')
    .setDescription('Mostra il tuo MMR'),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Mostra classifica'),

  new SlashCommandBuilder()
    .setName('history')
    .setDescription('Storico partite')
    .addUserOption(option =>
      option.setName('user').setDescription('Utente')
    ),

  new SlashCommandBuilder()
    .setName('ranked')
    .setDescription('Entra in coda ranked'),

  new SlashCommandBuilder()
    .setName('win')
    .setDescription('Segnala vittoria'),

  new SlashCommandBuilder()
    .setName('confirmwin')
    .setDescription('Conferma vittoria')
].map(command => command.toJSON());

// ---------------- REGISTER COMMANDS ----------------

client.once('ready', async () => {
  console.log(`Bot online come ${client.user.tag}`);

  const rest = new REST({ version: '10' }).setToken(TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );

  console.log("Comandi registrati.");
});

// ---------------- INTERACTIONS ----------------

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const guild = interaction.guild;
  const userId = interaction.user.id;

  const captainRole = guild.roles.cache.find(r => r.name === "Capitano");

  // ADMIN CHECK
  const isAdmin = interaction.member.permissions.has(PermissionsBitField.Flags.Administrator);

  if (interaction.commandName === "setcaptain") {
    if (!isAdmin) return interaction.reply({ content: "Solo admin.", ephemeral: true });

    const user = interaction.options.getUser("user");
    const member = await guild.members.fetch(user.id);
    await member.roles.add(captainRole);
    return interaction.reply(`${user.username} ora è Capitano.`);
  }

  if (interaction.commandName === "setmmr") {
    if (!isAdmin) return interaction.reply({ content: "Solo admin.", ephemeral: true });

    const user = interaction.options.getUser("user");
    const valore = interaction.options.getInteger("valore");

    const player = getPlayer(user.id);
    player.mmr = valore;
    savePlayers();

    return interaction.reply("MMR aggiornato.");
  }

  if (interaction.commandName === "newseason") {
    if (!isAdmin) return interaction.reply({ content: "Solo admin.", ephemeral: true });

    for (let id in players) {
      players[id].mmr = 1000;
      players[id].wins = 0;
      players[id].losses = 0;
    }

    savePlayers();
    return interaction.reply("Nuova stagione iniziata.");
  }

  if (interaction.commandName === "setteam") {
    if (!interaction.member.roles.cache.has(captainRole.id))
      return interaction.reply({ content: "Solo Capitani.", ephemeral: true });

    const name = interaction.options.getString("nome");
    const player = getPlayer(userId);
    player.team = name;
    savePlayers();

    return interaction.reply(`Team impostato su ${name}`);
  }

  if (interaction.commandName === "mmr") {
    const player = getPlayer(userId);

    return interaction.reply(
`Team: ${player.team}
MMR: ${player.mmr}
Rank: ${getRank(player.mmr)}
W: ${player.wins} | L: ${player.losses}`
    );
  }

  if (interaction.commandName === "leaderboard") {
    const sorted = Object.entries(players)
      .sort((a, b) => b[1].mmr - a[1].mmr);

    let text = "CLASSIFICA\n\n";
    sorted.forEach((p, i) => {
      text += `${i + 1}. ${p[1].team} - ${p[1].mmr}\n`;
    });

    return interaction.reply(text);
  }

});

client.login(TOKEN);
