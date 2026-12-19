# MindCare AI

## Run the app

This project needs Node.js 20 or newer and Ollama. Ollama runs the chat model locally; no Gemini API key or npm packages are required.

1. Install Node.js 20 or newer and [Ollama for Windows](https://ollama.com/download/windows).
2. In VS Code, press **Ctrl+Shift+B** to start MindCare. The launcher downloads the `gemma3:1b` model the first time and warms it up before starting the local server; the first launch may take a few minutes. If no task picker appears, run `Start-MindCare.bat` in this folder.
3. Open http://127.0.0.1:3000 and sign in. Support Chat replies using the model running on this computer; no API key is needed.

To use VS Code Live Server instead, start MindCare first so the local API and Ollama are running, then select **Go Live** on `index.html`. The Live Server page connects to the API at `127.0.0.1:3000`; keep both local services running. Opening `index.html` directly as a file is not supported.

The default model is `gemma3:1b` (about 806 MB). The first response may take longer while the model loads. To use another local Ollama model, set `OLLAMA_MODEL` before starting the server.

## Temporary AWS Lightsail school demo

This is for a short demonstration, not production use. The current app authentication is a local demo, so use only test data.

1. Create an Ubuntu Lightsail VM with at least 8 GB RAM and enough disk for the model. Install Node.js 20 or newer, Ollama, and `cloudflared`.
2. Copy the project to the VM, then run `ollama pull gemma3:1b`.
3. Set a demo login in the terminal without adding it to the project:

   ```sh
   export DEMO_USER=professor
   export DEMO_PASSWORD='choose-a-long-random-password'
   node server.js
   ```

4. In a second terminal, run `cloudflared tunnel --url http://127.0.0.1:3000`. Share the generated HTTPS URL and demo login with your professor using separate messages.
5. Keep the VM, Ollama, Node server, and tunnel running during the demo. The Quick Tunnel URL is temporary and changes when the tunnel restarts. Do not open ports 3000 or 11434 to the public internet; only SSH is needed for tunnel-based access.

## Chat privacy

When run locally, chat messages go to Ollama on the same computer. In the Lightsail demo, they go to Ollama on the VM. Do not share names, contact details, or other identifying or highly sensitive information. MindCare is a wellness companion, not a therapist, doctor, or emergency service.
