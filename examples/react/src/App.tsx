import { useMemo, useState, type FormEvent } from "react";
import type { CommandDefinition, VoiceConfig } from "@lyra/voice";
import {
  VoiceProvider,
  useVoice,
  useVoiceLive,
  useVoiceStatus,
} from "@lyra/voice/react";

type Color = "slate" | "blue";

const INITIAL_STATUS = "Mic off. Say or type “make it blue”.";

const STATE_TEXT: Record<string, string> = {
  idle: INITIAL_STATUS,
  listening: "Listening. Say “make it blue”.",
  processing: "Running your command…",
  speaking: "Speaking…",
};

export default function App() {
  const [color, setColor] = useState<Color>("slate");
  const [message, setMessage] = useState(INITIAL_STATUS);

  const commands = useMemo<CommandDefinition[]>(
    () => [
      {
        id: "blue",
        phrases: ["make it blue", "turn it blue", "go blue"],
        label: "Make it blue",
        example: "make it blue",
        run: ({ transcript }) => {
          setColor("blue");
          setMessage(`Command ran from “${transcript}”. The panel is blue.`);
        },
      },
    ],
    [setColor, setMessage],
  );

  const config = useMemo<VoiceConfig>(
    () => ({
      mode: "hands-free",
      whisper: { model: "onnx-community/whisper-tiny.en" },
      commands,
    }),
    [commands],
  );

  return (
    <VoiceProvider config={config}>
      <Demo color={color} message={message} setMessage={setMessage} />
    </VoiceProvider>
  );
}

type DemoProps = {
  color: Color;
  message: string;
  setMessage: (message: string) => void;
};

function Demo({ color, message, setMessage }: DemoProps) {
  const {
    state,
    listening,
    toggle,
    dispatch,
    error,
    recognition,
    supported,
    clearError,
  } = useVoice();
  const { label } = useVoiceStatus();
  const { partial, transcript } = useVoiceLive();
  const [text, setText] = useState("");

  const engineMessage =
    recognition.message &&
    (recognition.status === "loading" || recognition.status === "transcribing")
      ? recognition.message
      : null;
  const status = error
    ? error.message
    : engineMessage ??
      (message === INITIAL_STATUS ? (STATE_TEXT[state] ?? INITIAL_STATUS) : message);

  const start = () => {
    clearError();
    toggle();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;

    setText("");
    clearError();
    const result = await dispatch(value, {
      source: "typed",
      commandsOnly: true,
    });

    if (result.kind !== "command") {
      setMessage(`No command matched “${value}”. Try “make it blue”.`);
    }
  };

  return (
    <main className="page">
      <header className="head">
        <p className="eyebrow">Lyra starter · React</p>
        <h1>Make the panel blue.</h1>
        <p className="lede">
          Say <strong>“make it blue”</strong>, or type it and press Run command.
        </p>
      </header>

      <section className="panel" id="panel" data-color={color}>
        <span className="panel__label">Panel</span>
        <strong className="panel__value">{color === "blue" ? "Blue" : "Slate"}</strong>
      </section>

      <div className="controls">
        <button
          className="button button--primary"
          id="mic"
          type="button"
          onClick={start}
          aria-pressed={listening}
          data-listening={listening}
        >
          {listening ? "Stop voice" : "Start voice"}
        </button>

        <form className="typed" onSubmit={submit}>
          <label className="sr-only" htmlFor="command">
            Type a command
          </label>
          <input
            className="typed__input"
            id="command"
            name="command"
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
            placeholder="make it blue"
          />
          <button className="button" type="submit">
            Run command
          </button>
        </form>
      </div>

      <p className="status" id="status" role="status" aria-live="polite">
        {status}
      </p>
      <p className="heard">
        {partial ? `“${partial}”` : transcript ? `Heard “${transcript}”` : ""}
      </p>
      <p className="voice-state">{label}</p>

      {!supported ? (
        <p className="support-note">
          Voice input is not available in this browser. The typed path still works.
        </p>
      ) : null}

      <p className="note">
        The first press downloads Whisper tiny (about 40 MB) once. Audio stays on
        this device. The typed path needs no microphone.
      </p>
    </main>
  );
}
