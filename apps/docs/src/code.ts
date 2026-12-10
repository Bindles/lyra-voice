import quickstart from "./snippets/quickstart.txt?raw";
import command from "./snippets/command.txt?raw";
import typed from "./snippets/typed.txt?raw";
import react from "./snippets/react.txt?raw";
import next from "./snippets/next.txt?raw";

export { quickstart, command, typed, react, next };

export const RUN_STARTER = `bun install
bun run --cwd packages/voice-sdk build
bun run --cwd examples/vanilla-ts dev`;

export const RUN_ANY = `bun install
bun run --cwd packages/voice-sdk build
bun run --cwd examples/react dev`;

export const NEW_APP = `npm create vite@latest my-voice-app -- --template vanilla-ts
cd my-voice-app
npm install
npm install @lyra/voice`;
