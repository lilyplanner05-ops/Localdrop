# LocalDrop

Send files and text between devices on the same Wi-Fi, in the browser. No installs, no accounts.

Files go straight from device to device (WebRTC). The Worker only introduces devices to each other and never sees your files.

## Deploy (free Cloudflare account)

1. Install Node.js, then in this folder run: `npx wrangler login`
2. Run: `npx wrangler deploy`
3. Open the `*.workers.dev` address it prints on two devices.

Note: this deploys as a Cloudflare Worker (not Pages), because it needs a Durable Object to match devices.

## Try it locally

`npx wrangler dev` then open http://localhost:8787 in two browser tabs.

## How it works

- Devices sharing the same public IP (same Wi-Fi) are put in one room automatically.
- A room code lets devices on different networks pair up.
- Sending asks the other device to accept first.

## Limits

- Received files are held in memory until you tap Save, so very large files (multiple GB) may fail on phones.
- On very strict networks a direct connection can fail (it would need a TURN relay).
