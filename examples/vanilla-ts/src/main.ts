import { createVoice } from "@lyra/voice";
import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <main class="page">
    <header class="head">
      <p class="eyebrow">Lyra starter · plain TypeScript</p>
      <h1>Make the panel blue.</h1>
      <p class="lede">Say <strong>“make it blue”</strong>, or type it and press Run command.</p>
    </header>

    <section class="panel" id="panel" data-color="slate">
      <span class="panel__label">Panel</span>
      <strong class="panel__value" id="panel-value">Slate</strong>
    </section>

    <div class="controls">
      <button class="button button--primary" id="mic" type="button" aria-pressed="false">
        Start voice
      </button>
      <form class="typed" id="typed">
        <label class="sr-only" for="command">Type a command</label>
        <input
          class="typed__input"
          id="command"
          name="command"
          type="text"
          autocomplete="off"
          placeholder="make it blue"
        />
        <button class="button" type="submit">Run command</button>
      </form>
    </div>

    <p class="status" id="status" role="status" aria-live="polite">Mic off. Say or type “make it blue”.</p>
    <p class="heard" id="heard"></p>

    <p class="note">
      The first press downloads Whisper tiny (about 40 MB) once. Audio stays on this device.
      The typed path needs no microphone.
    </p>
  </main>
`;

const panel = app.querySelector<HTMLDivElement>("#panel")!;
const panelValue = app.querySelector<HTMLElement>("#panel-value")!;
const mic = app.querySelector<HTMLButtonElement>("#mic")!;
const status = app.querySelector<HTMLParagraphElement>("#status")!;
const heard = app.querySelector<HTMLParagraphElement>("#heard")!;
const form = app.querySelector<HTMLFormElement>("#typed")!;
const input = app.querySelector<HTMLInputElement>("#command")!;

const STATE_TEXT: Record<string, string> = {
  idle: "Mic off. Say or type “make it blue”.",
  listening: "Listening. Say “make it blue”.",
  processing: "Running your command…",
  speaking: "Speaking…",
  error: "Voice could not start. The typed path still works.",
};

let errorMessage = "";

const voice = createVoice({
  mode: "hands-free",
  whisper: { model: "onnx-community/whisper-tiny.en" },
  commands: [
    {
      id: "blue",
      phrases: ["make it blue", "turn it blue", "go blue"],
      label: "Make it blue",
      example: "make it blue",
      run: ({ transcript }) => {
        panel.dataset.color = "blue";
        panelValue.textContent = "Blue";
        heard.textContent = `Heard “${transcript}”`;
        status.textContent = `Command ran from “${transcript}”. The panel is blue.`;
      },
    },
  ],
});

function renderStatus() {
  if (errorMessage) {
    status.textContent = errorMessage;
    return;
  }

  const engine = voice.recognitionStatus;
  if (engine.message && (engine.status === "loading" || engine.status === "transcribing")) {
    status.textContent = engine.message;
    return;
  }

  status.textContent = STATE_TEXT[voice.getState()] ?? "";
}

voice.on("state", ({ state }) => {
  if (state !== "error") errorMessage = "";

  const listening = voice.listening;
  mic.textContent = listening ? "Stop voice" : "Start voice";
  mic.setAttribute("aria-pressed", String(listening));
  mic.dataset.listening = String(listening);
  renderStatus();
});

voice.on("recognition", renderStatus);

voice.on("error", ({ message }) => {
  errorMessage = message;
  status.textContent = message;
});

mic.addEventListener("click", () => {
  errorMessage = "";
  voice.toggle();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return;

  input.value = "";
  heard.textContent = "";
  const result = await voice.dispatch(text, {
    source: "typed",
    commandsOnly: true,
  });

  if (result.kind !== "command") {
    status.textContent = `No command matched “${text}”. Try “make it blue”.`;
  }
});

window.addEventListener("pagehide", () => voice.dispose());
