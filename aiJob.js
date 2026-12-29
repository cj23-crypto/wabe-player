// Lo que hace la ventana escondida de la IA
import { aiSync } from "./aiSync.js";

export async function runAiJob() {
  const api = window.electronAPI;
  try {
    const { path, lines, synced } = await api.aiJob();
    api.aiProgress("Leyendo el archivo...");
    const data = new Uint8Array(await api.readAudio(path)).buffer;
    const result = await aiSync({ data, lines, synced, signal: new AbortController().signal, onStatus: api.aiProgress });
    api.aiDone({ lines: result });
  } catch (e) {
    api.aiDone({ error: String(e.message || e) });
  }
}
