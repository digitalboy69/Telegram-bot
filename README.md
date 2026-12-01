# 🔥 FLAMES Telegram Bot

A Telegram bot that plays the classic **FLAMES** game (Friends, Love, Affection, Marriage, Enemies, Siblings) with typewriter-style animations: messages type themselves out, shared letters get struck through one by one, and the FLAMES letters burn away until one survives.

Zero dependencies, Node.js 18+.

## Run it on GitHub Codespaces

1. In GitHub, open **Settings > Secrets and variables > Codespaces** and create `TELEGRAM_BOT_TOKEN` using a fresh token from @BotFather. Optionally create `TELEGRAM_CHAT_ID` to receive startup messages.
2. Create or restart the Codespace. The `.devcontainer/start.sh` script checks Node.js, checks the token, avoids duplicate processes, and writes diagnostics to `bot.log`.
3. Open your bot in Telegram and send `/start`.

**Important:** never commit your bot token. The token previously pasted into chat should be revoked in @BotFather; use a newly generated token as the Codespaces secret.

Useful commands inside the Codespace:

```bash
tail -n 60 bot.log              # inspect startup and runtime logs
ps -p "$(cat .bot.pid)" -f     # check the recorded process
bash .devcontainer/start.sh    # safely start if not already running
```

**Note:** a Codespace stops after it has been idle for a while (default 30 minutes, adjustable up to 4 hours in your GitHub Codespaces settings). The bot goes offline with it and starts again automatically when the Codespace is resumed.

## Run locally

```bash
cp .env.example .env   # edit .env with your fresh token and chat ID
node bot.js
```

## Commands

| Command | What it does |
| --- | --- |
| `/start` | Welcome message with menu |
| `/flames` | Play (asks for two names) |
| `/flames Name & Name` | Play instantly |
| `/howto` | How the game works |
| `/about` | About |
| `/cancel` | Cancel the current game |

In a private chat you can also just send `Name & Name`.
