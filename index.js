require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionsBitField,
  SlashCommandBuilder,
  REST,
  Routes
} = require("discord.js");

/* ===================== CONFIG ===================== */
const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = "1457445215928586293";
const PANEL_CHANNEL_ID = "1457445217715093677";
const TRANSCRIPT_CHANNEL_ID = "1459689407278878822";
const TEAM_SUBMITTED_ROLE_ID = "1459776088308711647";

const COLOR_MAP = {
  red: "#ff0000",
  blue: "#3498db",
  green: "#2ecc71",
  pink: "#ff69b4",
  purple: "#9b59b6",
  magenta: "#ff00ff",
  turquoise: "#1abc9c",
  cyan: "#00ffff",
  yellow: "#f1c40f",
  orange: "#e67e22"
};

/* ===================== CLIENT ===================== */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel]
});

/* ===================== MEMORY ===================== */
const activeForms = new Map(); // userId -> state
const teams = new Map(); // roleId -> data

/* ===================== UTIL ===================== */
function normalizeSkill(input) {
  input = input.toLowerCase().replace(" ", "-");
  if (input === "mid-high" || input === "midhigh") return "mid-high";
  if (input === "mid") return "mid";
  if (input === "high") return "high";
  return null;
}

function parseColor(input) {
  if (!input) return null;
  input = input.toLowerCase();
  if (COLOR_MAP[input]) return COLOR_MAP[input];
  if (/^#([0-9a-f]{6})$/i.test(input)) return input;
  return null;
}

/* ===================== READY ===================== */
client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName("panel")
      .setDescription("Send team creation panel"),

    new SlashCommandBuilder()
      .setName("teams")
      .setDescription("View all teams"),

    new SlashCommandBuilder()
      .setName("change-team-info")
      .setDescription("Edit your team")
      .addStringOption(o => o.setName("team_name").setDescription("New team name"))
      .addStringOption(o => o.setName("role_name").setDescription("New role name"))
      .addStringOption(o => o.setName("color").setDescription("New color"))
      .addStringOption(o => o.setName("skill").setDescription("New skill"))
      .addStringOption(o => o.setName("info").setDescription("Extra info"))
  ];

  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(client.user.id, GUILD_ID), {
    body: commands.map(c => c.toJSON())
  });
});

/* ===================== PANEL ===================== */
async function sendPanel(channel) {
  const embed = new EmbedBuilder()
    .setTitle("🏆 **LEAGUE TEAM CREATION**")
    .setDescription("**Click below to create your team**")
    .setColor("#7ec8ff");

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("open_form")
      .setLabel("Create Team")
      .setStyle(ButtonStyle.Primary)
  );

  await channel.send({ embeds: [embed], components: [row] });
}

/* ===================== INTERACTIONS ===================== */
client.on("interactionCreate", async interaction => {
  /* PANEL */
  if (interaction.isChatInputCommand() && interaction.commandName === "panel") {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "Admin only.", ephemeral: true });
    }
    await sendPanel(interaction.channel);
    return interaction.reply({ content: "Panel sent.", ephemeral: true });
  }

  /* BUTTON */
  if (interaction.isButton() && interaction.customId === "open_form") {
    if (interaction.member.roles.cache.has(TEAM_SUBMITTED_ROLE_ID)) {
      return interaction.reply({ content: "❌ You already submitted a team.", ephemeral: true });
    }

    await interaction.reply({ content: "📩 Check your DMs!", ephemeral: true });

    const dm = await interaction.user.createDM();
    activeForms.set(interaction.user.id, { step: 0, data: {} });

    return dm.send({
      content: "**Hello! Answer these questions to create your team and join the league!**\n\n**Team Name**\n(Ex: TTT | The Tree Trotters)"
    });
  }

  /* CHANGE TEAM INFO */
  if (interaction.isChatInputCommand() && interaction.commandName === "change-team-info") {
    const member = interaction.member;
    const teamRole = member.roles.cache.find(r => teams.has(r.id));
    if (!teamRole) return interaction.reply({ content: "❌ No team found.", ephemeral: true });

    const team = teams.get(teamRole.id);
    const guild = interaction.guild;

    const newTeamName = interaction.options.getString("team_name");
    const newRoleName = interaction.options.getString("role_name");
    const newColorRaw = interaction.options.getString("color");
    const newSkillRaw = interaction.options.getString("skill");
    const newInfo = interaction.options.getString("info");

    if (newTeamName) team.teamName = newTeamName;
    if (newRoleName) {
      team.roleName = newRoleName;
      await teamRole.setName(newRoleName);
    }
    if (newColorRaw) {
      const parsed = parseColor(newColorRaw);
      if (!parsed) return interaction.reply({ content: "❌ Invalid color.", ephemeral: true });
      await teamRole.setColor(parsed);
      team.color = parsed;
    }
    if (newSkillRaw) {
      const skill = normalizeSkill(newSkillRaw);
      if (!skill) return interaction.reply({ content: "❌ Invalid skill.", ephemeral: true });
      team.skill = skill;
    }
    if (newInfo) team.info = newInfo;

    return interaction.reply({ content: "✅ Team updated.", ephemeral: true });
  }

  /* TEAMS */
  if (interaction.isChatInputCommand() && interaction.commandName === "teams") {
    let count = 0;
    let desc = "";

    for (const [roleId, data] of teams) {
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role || role.members.size === 0) {
        teams.delete(roleId);
        continue;
      }
      count++;
      desc += `• ${role} — <@${data.owner}>\n`;
    }

    const embed = new EmbedBuilder()
      .setTitle(`Teams (${count})`)
      .setDescription(desc || "No teams yet.")
      .setColor("#7ec8ff");

    return interaction.reply({ embeds: [embed] });
  }
});

/* ===================== DM FLOW ===================== */
client.on("messageCreate", async msg => {
  if (msg.guild || !activeForms.has(msg.author.id)) return;

  const state = activeForms.get(msg.author.id);
  const data = state.data;

  const questions = [
    "Team Role Name\n(Ex: TTT, SNR)",
    "Role Color\n(Blue, Green, or #362776)",
    "Skill Level\n(Mid, Mid-High, High)",
    "Optional – Team Icon\n(Image upload or 'skip')",
    "Optional – Info\n(Availability, notes, etc or 'skip')"
  ];

  if (state.step === 0) data.teamName = msg.content;
  if (state.step === 1) data.roleName = msg.content;
  if (state.step === 2) {
    const c = parseColor(msg.content);
    if (!c) return msg.reply("❌ Invalid color. Try again.");
    data.color = c;
  }
  if (state.step === 3) {
    const s = normalizeSkill(msg.content);
    if (!s) return msg.reply("❌ Invalid skill.");
    data.skill = s;
  }
  if (state.step === 4) {
    data.icon = msg.attachments.first()?.url || null;
  }
  if (state.step === 5) {
    data.info = msg.content.toLowerCase() === "skip" ? null : msg.content;
  }

  state.step++;

  if (state.step <= questions.length) {
    return msg.reply(`**${questions[state.step - 1]}**`);
  }

  /* SUBMIT */
  const guild = client.guilds.cache.get(GUILD_ID);
  const member = await guild.members.fetch(msg.author.id);

  const role = await guild.roles.create({
    name: data.roleName,
    color: data.color,
    reason: "League Team"
  });

  await member.roles.add(role);
  await member.roles.add(TEAM_SUBMITTED_ROLE_ID);
  await member.roles.add(SKILL_ROLES[data.skill]);

  teams.set(role.id, { ...data, owner: msg.author.id });

  const embed = new EmbedBuilder()
    .setTitle(data.teamName.toUpperCase())
    .setDescription(
      `**Owner:** <@${msg.author.id}>\n` +
      `**Role:** ${role}\n` +
      `**Skill:** ${data.skill}\n` +
      (data.info ? `**Info:** ${data.info}` : "")
    )
    .setColor("#7ec8ff");

  client.channels.cache
    .get(TRANSCRIPT_CHANNEL_ID)
    .send({ embeds: [embed] });

  activeForms.delete(msg.author.id);
  return msg.reply("✅ Team submitted! You have entered the league!");
});

/* ===================== LOGIN ===================== */
client.login(TOKEN);
 