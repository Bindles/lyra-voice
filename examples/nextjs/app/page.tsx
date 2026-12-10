import { ClientOnlyDemo } from "./client-only-demo";

export default function Home() {
  return (
    <main className="page">
      <header className="head">
        <p className="eyebrow">Lyra starter · Next.js</p>
        <h1>Make the panel blue.</h1>
        <p className="lede">
          Say <strong>“make it blue”</strong>, or type it and press Run command.
        </p>
      </header>

      <ClientOnlyDemo />

      <p className="note">
        The first press downloads Whisper tiny (about 40 MB) once. Audio stays on
        this device. The typed path needs no microphone.
      </p>
    </main>
  );
}
