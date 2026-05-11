const { Client } = require("discord.js-selfbot-v13");
const fs = require("fs-extra");
const chalk = require("chalk");
const { tokens } = require("./tokens.js");
const config = require("./config.json");

const version = "3.2.2-optimized";

// ===== FIXED DELAYS (OPTIMAL) =====
const RETRY_DELAY = 15000; // 15s for retries (fixed)
const ACCOUNT_START_DELAY = 3000; // 3s between accounts (fixed)
const COOLDOWN_PERIOD = 30 * 60 * 1000; // 30 minutes in milliseconds

// Global variables to control state
let isGlobalCooldown = false;
let activeClients = [];

// ===== RANDOM DELAY FUNCTION (from config.json) =====
function getRandomDelay() {
  const min = Number(config.Spamming?.MinDelay) || 1500; // Default: 1.5s
  const max = Number(config.Spamming?.MaxDelay) || 4000; // Default: 4s
  return Math.floor(Math.random() * (max - min)) + min;
}

// Function to disconnect all accounts
async function disconnectAllClients() {
  if (isGlobalCooldown) return;
  
  isGlobalCooldown = true;
  console.log(chalk.red.bold(`[‼] Activating cooldown protocol. Disconnecting all accounts for 30 minutes...`));
  
  for (const client of activeClients) {
    try {
      await client.destroy();
      console.log(chalk.yellow(`[↻] Account ${client.user?.tag || 'unknown'} disconnected`));
    } catch (err) {
      console.log(chalk.red(`[✗] Disconnect error: ${err.message}`));
    }
  }
  
  activeClients = [];
  
  // Schedule reconnection after 30 minutes
  setTimeout(() => {
    console.log(chalk.green.bold(`[↻] Cooldown period finished. Reconnecting accounts...`));
    isGlobalCooldown = false;
    startAllAccounts();
  }, COOLDOWN_PERIOD);
}

// Function to start all accounts
function startAllAccounts() {
  tokens.forEach((tokenData, index) => {
    setTimeout(() => {
      console.log(chalk.blue(`🚀 Starting account ${index + 1}/${tokens.length}...`));
      startSpammer(tokenData);
    }, index * ACCOUNT_START_DELAY);
  });
}

async function sendMessageSafe(channel, message) {
  try {
    await channel.send(message);
    return true;
  } catch (err) {
    // If rate limit (429), internal error (500) or Bad Gateway (502), trigger protocol
    if (err.code === 429 || err.code === 500 || err.code === 502) {
      if (!isGlobalCooldown) {
        disconnectAllClients();
      }
      return false;
    }
    console.log(chalk.red(`[✗] Error (${err.code}): ${err.message}`));
    return false;
  }
}

async function startSpammer(tokenData) {
  const client = new Client({ checkUpdate: false });

  client.on("ready", async () => {
    console.log(chalk.cyan(`✅ ${client.user.tag} connected`));
    client.user.setStatus("invisible");
    activeClients.push(client);

    const messages = fs.readFileSync("./data/messages.txt", "utf-8")
      .split("\n")
      .filter(m => m.trim().length > 0);

    let channelIndex = 0;
    const spamCycle = async () => {
      if (isGlobalCooldown) return; // Do nothing if in cooldown
      
      try {
        const channel = await client.channels.fetch(tokenData.channelIds[channelIndex]);
        const message = messages[Math.floor(Math.random() * messages.length)];
        
        if (await sendMessageSafe(channel, message)) {
          const delay = getRandomDelay();
          await new Promise(resolve => setTimeout(resolve, delay));
        }

        channelIndex = (channelIndex + 1) % tokenData.channelIds.length;
        spamCycle();
      } catch (err) {
        console.log(chalk.yellow(`[!] Error: ${err.message}. Retrying in ${RETRY_DELAY}ms...`));
        
        // If critical error (including 502), trigger protocol
        if (err.code === 500 || err.code === 502 || err.message.includes("ECONNRESET") || err.message.includes("ETIMEDOUT")) {
          if (!isGlobalCooldown) {
            disconnectAllClients();
          }
        } else {
          setTimeout(spamCycle, RETRY_DELAY);
        }
      }
    };

    if (!isGlobalCooldown) {
      spamCycle();
    }
  });

  client.login(tokenData.token).catch(err => {
    console.log(chalk.red(`❌ Login error: ${err.message}`));
    // If critical login error, trigger protocol
    if (!isGlobalCooldown && (err.code === 500 || err.code === 502 || err.message.includes("Too many requests"))) {
      disconnectAllClients();
    }
  });
}

// Initial start of all accounts
startAllAccounts();

// ===== ERROR HANDLING =====
process.on("unhandledRejection", (err) => {
  console.log(chalk.yellow("[⚠] Unhandled rejection:"), err.message);
  // Trigger protocol on critical error
  if (!isGlobalCooldown && (err.code === 500 || err.code === 502 || err.message.includes("Rate limited"))) {
    disconnectAllClients();
  }
});

process.on("uncaughtException", (err) => {
  console.log(chalk.red("[‼] Critical exception:"), err);
  // Trigger protocol on critical error
  if (!isGlobalCooldown) {
    disconnectAllClients();
  }
});
