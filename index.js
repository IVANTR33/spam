//=============( version = "5.0.0-dinamico" )=================

const { Client } = require("discord.js-selfbot-v13");
const fs = require("fs-extra");
const chalk = require("chalk");
const readline = require("readline"); // Para leer comandos desde la consola
const { tokens } = require("./tokens.js");

// ===== BANCO DE DISPOSITIVOS =====
const USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"
];

const RETRY_DELAY = 15000; 
const ACCOUNT_START_DELAY = 3000; 
const COOLDOWN_PERIOD = 30 * 60 * 1000; 

// ===== SEMÁFORO ANTI-SATURACIÓN =====
const REQUEST_GAP = 600; 
let lastRequestTime = 0;

async function acquireRateLimitSlot() {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  if (timeSinceLastRequest < REQUEST_GAP) {
    await new Promise(resolve => setTimeout(resolve, REQUEST_GAP - timeSinceLastRequest));
  }
  lastRequestTime = Date.now();
}

let isGlobalCooldown = false;
let activeClients = [];
let accountControllers = new Map(); // Guarda las funciones para controlar cuentas en vivo

// ===== LECTURA EN VIVO DE CONFIG.JSON =====
function getRandomSpamDelay() {
  try {
    // Borrar caché de node para leer el archivo fresco del disco duro
    delete require.cache[require.resolve("./config.json")];
    const dynamicConfig = require("./config.json");
    const min = Number(dynamicConfig.Spamming?.MinDelay) || 1846; 
    const max = Number(dynamicConfig.Spamming?.MaxDelay) || 2405; 
    return Math.floor(Math.random() * (max - min)) + min;
  } catch (e) {
    return Math.floor(Math.random() * (2405 - 1846)) + 1846; // Respaldo si config.json se está editando
  }
}

function getRandomRestDelay() {
  const minMinutos = 17;
  const maxMinutos = 48;
  return Math.floor(Math.random() * (maxMinutos - minMinutos + 1) + minMinutos) * 60 * 1000;
}

// ===== VALIDACIÓN EN VIVO DE MESSAGES.TXT =====
function getLiveMessages() {
  const filePath = "./data/messages.txt";
  if (!fs.existsSync(filePath)) return [];
  
  try {
    return fs.readFileSync(filePath, "utf-8")
      .split("\n")
      .filter(m => m.trim().length > 0);
  } catch (e) {
    return [];
  }
}

async function disconnectAllClients() {
  if (isGlobalCooldown) return;
  isGlobalCooldown = true;
  console.log(chalk.red.bold(`\n[‼] DETECTADO ALERTA GLOBAL. Desconectando red por 30 minutos...`));
  
  for (const client of activeClients) {
    try { if (client) await client.destroy(); } catch (err) {}
  }
  activeClients = [];
  accountControllers.clear();
  
  setTimeout(() => {
    console.log(chalk.green.bold(`\n[↻] Fin del enfriamiento global. Reiniciando...`));
    isGlobalCooldown = false;
    startAllAccounts();
  }, COOLDOWN_PERIOD);
}

function startAllAccounts() {
  console.log(chalk.magenta(`[⚙] Iniciando red con camuflaje de dispositivo individual...`));
  tokens.forEach((tokenData, index) => {
    setTimeout(() => {
      if (!isGlobalCooldown) startSpammer(tokenData, index + 1);
    }, index * ACCOUNT_START_DELAY);
  });
}

async function startSpammer(tokenData, accountId) {
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  const randomOS = Math.random() > 0.5 ? "Windows" : "Mac OS X";

  const client = new Client({
    checkUpdate: false,
    properties: {
        os: randomOS,
        browser: "Chrome",
        browser_user_agent: randomUA,
        browser_version: "121.0.0.0",
        release_channel: "stable"
    }
  });

  client.on("ready", async () => {
    console.log(chalk.cyan(`✅ [Acc ${accountId}] ${client.user.tag} activa en (${randomOS})`));
    client.user.setStatus("invisible");
    activeClients.push(client);

    let channelIndex = 0;
    let startTimeWorking = Date.now();
    const WORK_DURATION = 60 * 60 * 1000; 
    let manualSleepTrigger = false; // Bandera para comando manual

    // Registrar controlador dinámico para esta cuenta
    accountControllers.set(accountId, {
      tag: client.user.tag,
      forceSleep: () => { manualSleepTrigger = true; }
    });

    const spamCycle = async () => {
      if (isGlobalCooldown) return;

      // COMPROBACIÓN: ¿Mensajes borrados o vacíos? El script espera seguro sin crashear
      let messages = getLiveMessages();
      if (messages.length === 0) {
        console.log(chalk.red(`[⚠] [Acc ${accountId}] El archivo messages.txt no existe o está vacío. Esperando 10 segundos...`));
        await new Promise(resolve => setTimeout(resolve, 10000));
        return spamCycle(); // Reintenta el ciclo
      }

      // VERIFICACIÓN: ¿Pasó 1 hora de trabajo o se activó el comando manual?
      if ((Date.now() - startTimeWorking >= WORK_DURATION) || manualSleepTrigger) {
        manualSleepTrigger = false; // Resetear bandera
        const restTime = getRandomRestDelay();
        const minutes = Math.floor(restTime / 60000);
        
        console.log(chalk.yellow(`\n[💤] [Acc ${accountId}] En silencio por ${minutes} min (Sigue conectado)...`));
        await new Promise(resolve => setTimeout(resolve, restTime));
        
        console.log(chalk.green(`\n[🚀] [Acc ${accountId}] Descanso terminado. Reiniciando ciclo de trabajo...`));
        startTimeWorking = Date.now(); 
      }
      
      try {
        await acquireRateLimitSlot();
        const channel = await client.channels.fetch(tokenData.channelIds[channelIndex]);
        const message = messages[Math.floor(Math.random() * messages.length)];
        
        await acquireRateLimitSlot();
        await channel.send(message);

        const delay = getRandomSpamDelay(); // Lee config.json fresco en cada mensaje
        await new Promise(resolve => setTimeout(resolve, delay));

        channelIndex = (channelIndex + 1) % tokenData.channelIds.length;
        spamCycle();
      } catch (err) {
        if (err.code === 429 || err.code === 500 || err.code === 502) {
          if (!isGlobalCooldown) disconnectAllClients();
        } else {
          console.log(chalk.yellow(`[!] [Acc ${accountId}] Error menor: ${err.message}. Reintentando...`));
          setTimeout(spamCycle, RETRY_DELAY);
        }
      }
    };

    if (!isGlobalCooldown) spamCycle();
  });

  client.login(tokenData.token).catch(err => {
    if (!isGlobalCooldown && (err.code === 500 || err.code === 502 || err.message.includes("Too many requests"))) {
      disconnectAllClients();
    }
  });
}

startAllAccounts();

// ===== INTERFAZ DE COMANDOS EN LA CONSOLA (READLINE) =====
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

rl.on("line", (line) => {
  const args = line.trim().split(" ");
  const command = args[0].toLowerCase();

  if (command === "sleep") {
    const targetId = parseInt(args[1]);
    if (!targetId || !accountControllers.has(targetId)) {
      console.log(chalk.red(`[✗] Usa: sleep [Numero de Cuenta del 1 al ${tokens.length}]`));
      return;
    }
    const target = accountControllers.get(targetId);
    console.log(chalk.yellow(`[⚙] Ordenando descanso manual para la cuenta ${targetId} (${target.tag})...`));
    target.forceSleep();
  } 
  
  else if (command === "status") {
    console.log(chalk.blue(`\n=== ESTADO DE LAS CUENTAS CONECTADAS ===`));
    accountControllers.forEach((control, id) => {
      console.log(chalk.white(` ID: ${id} | Cuenta: ${control.tag}`));
    });
    console.log(chalk.blue(`========================================`));
  }
});

// Cierre seguro con Ctrl + C
process.on('SIGINT', async () => {
  console.log(chalk.red.bold("\n[!] Ctrl+C detectado. Limpiando tokens..."));
  for (const client of activeClients) { try { if(client) client.destroy(); } catch(e){} }
  process.exit(0);
});
