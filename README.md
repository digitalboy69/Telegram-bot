# 🔥 FLAMES Telegram Bot

A Telegram bot that plays the classic **FLAMES** game (Friends, Love, Affection, Marriage, Enemies, Siblings) with typewriter-style animations: messages type themselves out, shared letters get struck through one by one, and the FLAMES letters burn away until one survives.

Zero dependencies, Node.js 18+.

## Run it on GitHub Codespaces

1. The Telegram bot token and chat ID are embedded in `bot.js` by this installer.
2. Click **Code > Codespaces > Create codespace on main**. The bot starts automatically (`.devcontainer/start.sh`) and messages your chat when it is online.
3. Open your bot in Telegram and send `/start`.

**Security:** credentials embedded in source code are visible to anyone with repository access. Prefer environment secrets for private or shared repositories.

Useful commands inside the Codespace:

```bash
tail -f bot.log                  # watch logs
bash .devcontainer/start.sh      # restart the bot
```

**Note:** a Codespace stops after it has been idle for a while (default 30 minutes, adjustable up to 4 hours in your GitHub Codespaces settings). The bot goes offline with it and starts again automatically when the Codespace is resumed.

## Run locally

```bash
cp .env.example .env   # fill in your values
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
