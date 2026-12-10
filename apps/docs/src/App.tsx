import { CodeBlock, SectionHead, StarterCard } from "./components";
import {
  RUN_ANY,
  RUN_STARTER,
  NEW_APP,
  command,
  next,
  quickstart,
  react,
  typed,
} from "./code";

const NAV = [
  { href: "#quickstart", label: "Quickstart" },
  { href: "#starters", label: "Starters" },
  { href: "#command", label: "The command" },
  { href: "#help", label: "Troubleshooting" },
];

const STARTERS = [
  {
    mark: "TS",
    tone: "blue" as const,
    title: "Plain TypeScript",
    description:
      "One DOM node, createVoice and a typed fallback. The shortest path to a working command.",
    path: "examples/vanilla-ts",
    command: "bun run --cwd examples/vanilla-ts dev",
    href: "https://github.com/bindlez/lyra-voice/tree/main/examples/vanilla-ts",
  },
  {
    mark: "R",
    tone: "cyan" as const,
    title: "React",
    description:
      "VoiceProvider and useVoice. The config is memoized and the UI stays completely headless.",
    path: "examples/react",
    command: "bun run --cwd examples/react dev",
    href: "https://github.com/bindlez/lyra-voice/tree/main/examples/react",
  },
  {
    mark: "N",
    tone: "white" as const,
    title: "Next.js",
    description:
      "App Router. The page stays server-rendered and the voice UI loads in the browser only.",
    path: "examples/nextjs",
    command: "bun run --cwd examples/nextjs dev",
    href: "https://github.com/bindlez/lyra-voice/tree/main/examples/nextjs",
  },
];

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <div className="topbar__inner">
          <a className="brand" href="#top" aria-label="Lyra adoption kit home">
            <span className="brand__orb" aria-hidden="true" />
            <span className="brand__name">Lyra</span>
            <span className="brand__tag">adoption kit</span>
          </a>

          <nav className="topbar__nav" aria-label="Sections">
            {NAV.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>

          <a
            className="topbar__live"
            href="https://lyra-aj0b28.freebuff.site"
            target="_blank"
            rel="noreferrer"
          >
            Live demo <span aria-hidden="true">↗</span>
          </a>
        </div>
      </header>

      <div className="shell" id="top">
        <aside className="sidebar">
          <p className="sidebar__eyebrow">On this page</p>
          <nav className="sidebar__nav" aria-label="On this page">
            {NAV.map((item, index) => (
              <a key={item.href} href={item.href}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="sidebar__card">
            <span className="sidebar__dot" aria-hidden="true" />
            <p className="sidebar__card-title">v1.1 kit</p>
            <p className="sidebar__card-copy">
              Preview build. The package is publish-pending; the starters use the
              workspace package.
            </p>
            <a
              href="https://github.com/bindlez/lyra-voice"
              target="_blank"
              rel="noreferrer"
            >
              Source <span aria-hidden="true">↗</span>
            </a>
          </div>
        </aside>

        <main className="content" id="main">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero__copy">
              <p className="eyebrow">
                <span className="pulse" aria-hidden="true" />
                Lyra v1.1 adoption kit
              </p>
              <h1 id="hero-title">
                Your first voice command in{" "}
                <span className="text-gradient">five minutes.</span>
              </h1>
              <p className="lede">
                One phrase. One visible result. No account and no API key. Start
                with the command, then put voice in the app you already have.
              </p>

              <div className="actions">
                <a className="button button--primary" href="#quickstart">
                  Start the quickstart
                </a>
                <a className="button" href="#starters">
                  See the three starters
                </a>
              </div>

              <ul className="hero__facts">
                <li>
                  <strong>5 min</strong>
                  to a working command
                </li>
                <li>
                  <strong>3</strong>
                  runnable starters
                </li>
                <li>
                  <strong>0</strong>
                  API keys
                </li>
              </ul>
            </div>

            <div className="hero__demo" aria-hidden="true">
              <div className="mock">
                <div className="mock__bar">
                  <span className="mock__dot" />
                  <span className="mock__file">voice-demo.tsx</span>
                  <span className="mock__pill">1 command</span>
                </div>
                <div className="mock__panel">
                  <span className="mock__label">Panel</span>
                  <strong>Blue</strong>
                  <span className="mock__swatch" />
                </div>
                <div className="mock__controls">
                  <span className="mock__button">Stop voice</span>
                  <span className="mock__input">make it blue</span>
                </div>
                <div className="mock__status">
                  <span className="mock__wave">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Command ran. The panel is blue.
                </div>
              </div>
              <span className="hero__badge">say it or type it</span>
            </div>
          </section>

          <section className="section" id="quickstart">
            <SectionHead
              eyebrow="01 / Quickstart"
              title="One command, five minutes."
              lead="Take the plain TypeScript starter if you want the shortest path. It needs no framework and its typed fallback works before you allow the microphone."
            />

            <div className="callout">
              <span className="callout__label">Preview</span>
              <p>
                <code>@lyra/voice</code> is publish-pending. The starters in this
                repo use <code>"@lyra/voice": "workspace:*"</code>. The{" "}
                <a
                  href="https://lyra-aj0b28.freebuff.site"
                  target="_blank"
                  rel="noreferrer"
                >
                  live playground
                </a>{" "}
                is the public demo today.
              </p>
            </div>

            <div className="step">
              <span className="step__num" aria-hidden="true">
                1
              </span>
              <div className="step__body">
                <h3>Run the starter</h3>
                <p>
                  From the repo root, install once, build the SDK, then start the
                  plain TypeScript app.
                </p>
                <CodeBlock title="Terminal" code={RUN_STARTER} />
                <p className="muted">
                  Vite prints a local URL. The first command works with a
                  microphone or the typed input, so you can check it either way.
                </p>

                <details className="code-details">
                  <summary>Or start from a blank Vite app (after publish)</summary>
                  <CodeBlock title="Terminal" code={NEW_APP} />
                  <p>
                    Then copy the starter&apos;s <code>src/main.ts</code> and{" "}
                    <code>src/style.css</code>. This path needs a published
                    package; the repo path above works today.
                  </p>
                </details>
              </div>
            </div>

            <div className="step">
              <span className="step__num" aria-hidden="true">
                2
              </span>
              <div className="step__body">
                <h3>Add the command</h3>
                <p>
                  This is the core of the starter. The full file adds the panel
                  markup, typed input, status text and styles, but the command is
                  these few lines.
                </p>
                <CodeBlock title="src/main.ts · core" code={quickstart} />
                <p className="muted">
                  <code>whisper-tiny.en</code> is about 40 MB and downloads on
                  the first mic press. Use <code>whisper: false</code> for the
                  browser&apos;s built-in recogniser.
                </p>
              </div>
            </div>

            <div className="step">
              <span className="step__num" aria-hidden="true">
                3
              </span>
              <div className="step__body">
                <h3>Try both paths</h3>
                <p>
                  Use the voice path when you are ready, and the typed path when
                  you are not. They enter the same command router.
                </p>
                <div className="tries">
                  <div className="try">
                    <span className="try__tag">Voice</span>
                    <p>
                      Click <strong>Start voice</strong>, allow the mic, then say{" "}
                      <strong>“make it blue”</strong> and pause. The panel turns
                      blue.
                    </p>
                  </div>
                  <div className="try">
                    <span className="try__tag">Typed</span>
                    <p>
                      Type <strong>make it blue</strong> and press{" "}
                      <strong>Run command</strong>. No microphone and no
                      permission prompt.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="step">
              <span className="step__num" aria-hidden="true">
                4
              </span>
              <div className="step__body">
                <h3>What just happened</h3>
                <div className="explain">
                  <div>
                    <span className="explain__mark">1</span>
                    <h4>Route first</h4>
                    <p>
                      Hands-free mode routes the final transcript through your
                      command templates before unmatched text can become
                      dictation.
                    </p>
                  </div>
                  <div>
                    <span className="explain__mark">2</span>
                    <h4>Run one function</h4>
                    <p>
                      The <code>run</code> handler receives the transcript and
                      slots. Yours changes state, calls an API or opens a route.
                    </p>
                  </div>
                  <div>
                    <span className="explain__mark">3</span>
                    <h4>Same result</h4>
                    <p>
                      A typed command uses <code>dispatch</code>, so it runs the
                      same handler and never waits for speech.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="section" id="starters">
            <SectionHead
              eyebrow="02 / Starters"
              title="Pick the stack you already use."
              lead="Each starter is a small, runnable app with the same command and the same visible result. There is no hidden SDK layer to learn first."
            />

            <div className="starters">
              {STARTERS.map((starter) => (
                <StarterCard key={starter.title} {...starter} />
              ))}
            </div>

            <div className="run-note">
              <div>
                <p className="run-note__label">Same steps, example: React</p>
                <CodeBlock title="Terminal" code={RUN_ANY} />
              </div>
              <div>
                <p className="run-note__label">Ports</p>
                <ul className="port-list">
                  <li>
                    <code>5185</code> plain TypeScript
                  </li>
                  <li>
                    <code>5186</code> React
                  </li>
                  <li>
                    <code>5187</code> Next.js
                  </li>
                </ul>
              </div>
            </div>

            <p className="muted">
              The only repo-specific line is{" "}
              <code>"@lyra/voice": "workspace:*"</code>. After the v1.1 publish,
              swap it for the npm version and the starters become normal apps.
            </p>
          </section>

          <section className="section" id="command">
            <SectionHead
              eyebrow="03 / The command"
              title="Write the command you actually want."
              lead="A command is a phrase, a few alternatives and a function. Keep it narrow. The first one should be easy to say and impossible to miss."
            />

            <CodeBlock title="The command" code={command} />

            <div className="notes">
              <div className="note-card">
                <h3>Phrases are templates</h3>
                <p>
                  The words and their order must match; small recogniser errors
                  are tolerated. Add three or four natural variants, not twenty.{" "}
                  <code>make it green</code> will not run a blue command.
                </p>
              </div>
              <div className="note-card">
                <h3>Run is your app</h3>
                <p>
                  The handler gets <code>slots</code>, <code>transcript</code>,{" "}
                  <code>phrase</code>, <code>score</code>, <code>command</code>{" "}
                  and <code>voice</code>. Do whatever the command means in your
                  product.
                </p>
              </div>
            </div>

            <div className="subhead">
              <h3>The typed path is the same path</h3>
              <p>
                This is the useful part for a first run, a test or a browser with
                no microphone. It matches commands only; it never inserts text
                into an input.
              </p>
            </div>
            <CodeBlock title="Typed fallback" code={typed} />

            <div className="subhead">
              <h3>Framework wiring</h3>
              <p>
                The command object does not change. Only the provider and the
                client boundary change.
              </p>
            </div>

            <div className="framework-grid">
              <article className="framework-card">
                <div className="framework-card__head">
                  <span className="starter__mark" data-tone="cyan" aria-hidden="true">
                    R
                  </span>
                  <h3>React</h3>
                </div>
                <p>
                  Use <code>VoiceProvider</code> once, then{" "}
                  <code>useVoice</code> in the UI. Keep the config stable: the
                  provider reads it once, and a new object later does not rewire
                  the session.
                </p>
                <details className="code-details">
                  <summary>See the React wiring</summary>
                  <CodeBlock title="App.tsx" code={react} />
                </details>
              </article>

              <article className="framework-card">
                <div className="framework-card__head">
                  <span className="starter__mark" data-tone="white" aria-hidden="true">
                    N
                  </span>
                  <h3>Next.js</h3>
                </div>
                <p>
                  The provider reads browser APIs. Put it in a client component
                  and load that component with <code>ssr: false</code>. Keep the
                  page itself a server component.
                </p>
                <details className="code-details">
                  <summary>See the Next.js wiring</summary>
                  <CodeBlock title="client-only-demo.tsx" code={next} />
                </details>
              </article>
            </div>
          </section>

          <section className="section" id="help">
            <SectionHead
              eyebrow="04 / Troubleshooting"
              title="The usual first-run snags."
              lead="Start with the typed path to separate a command problem from a microphone problem. Then check the browser."
            />

            <div className="faq">
              <details>
                <summary>Start voice does nothing.</summary>
                <p>
                  Use <code>localhost</code> or HTTPS. Check the site permission
                  for the microphone. Listen for the{" "}
                  <code>error</code> event and read{" "}
                  <code>voice.supported</code> and{" "}
                  <code>voice.recognitionStatus</code>. The typed form should
                  still work.
                </p>
              </details>

              <details>
                <summary>The first press takes a while.</summary>
                <p>
                  Whisper downloads on the first mic press and is cached after
                  that. Tiny is about 40 MB; base is about 90 MB. Show the{" "}
                  <code>recognition</code> messages while it loads. On
                  Chrome, Edge and Safari you can use <code>whisper: false</code>{" "}
                  for the browser recogniser instead.
                </p>
              </details>

              <details>
                <summary>It hears the wrong phrase.</summary>
                <p>
                  Keep three or four natural variants and test the exact wording
                  you plan to say. Log the <code>command</code> event to see the
                  match and score. If the UI is the suspect, type the same
                  phrase: both paths use one router.
                </p>
              </details>

              <details>
                <summary>No command matches my typed text.</summary>
                <p>
                  <code>commandsOnly: true</code> ignores unmatched text on
                  purpose. The first command is <strong>make it blue</strong>.
                  Check the words, including small words such as “it”, and try
                  the example phrase exactly.
                </p>
              </details>

              <details>
                <summary>Next.js says window is not defined.</summary>
                <p>
                  The voice provider and its hooks are browser-only. Keep them in
                  a <code>&quot;use client&quot;</code> component, load that
                  component with <code>next/dynamic</code> and{" "}
                  <code>ssr: false</code>, and keep{" "}
                  <code>transpilePackages: [&quot;@lyra/voice&quot;]</code> in{" "}
                  <code>next.config.ts</code>.
                </p>
              </details>

              <details>
                <summary>Does audio leave the device?</summary>
                <p>
                  With the Whisper path, audio is processed in the page and is
                  not uploaded by the SDK. The SDK does not record or store
                  audio. If you use <code>whisper: false</code>, the browser
                  recogniser has its own policy, so link to it in your privacy
                  notice.
                </p>
              </details>
            </div>
          </section>

          <section className="section section--last" aria-labelledby="next-title">
            <p className="eyebrow">Next</p>
            <h2 id="next-title">After the first command.</h2>
            <p className="section-head__lead">
              The first one is the demo. The second one is the product. Add a
              command that saves time in the app you already have.
            </p>
            <div className="next-grid">
              <a
                className="next-card"
                href="https://github.com/bindlez/lyra-voice/blob/main/packages/voice-sdk/README.md"
                target="_blank"
                rel="noreferrer"
              >
                <span className="next-card__index">A</span>
                <strong>Add a second command</strong>
                <span>
                  Slots, confirmation and handlers are in the SDK README.
                </span>
              </a>
              <a
                className="next-card"
                href="https://lyra-aj0b28.freebuff.site"
                target="_blank"
                rel="noreferrer"
              >
                <span className="next-card__index">B</span>
                <strong>See the full dock</strong>
                <span>
                  The playground uses the styled dock. The starters stay
                  headless.
                </span>
              </a>
              <a
                className="next-card"
                href="https://github.com/bindlez/lyra-voice/blob/main/docs/recipes.md"
                target="_blank"
                rel="noreferrer"
              >
                <span className="next-card__index">C</span>
                <strong>Read the recipes</strong>
                <span>
                  Provider wiring, headless UI and the rest of the patterns.
                </span>
              </a>
            </div>
          </section>

          <footer className="footer">
            <div className="footer__brand">
              <span className="brand__orb" aria-hidden="true" />
              <span>Lyra</span>
              <span className="footer__tag">v1.1 adoption kit</span>
            </div>
            <div className="footer__links">
              <a
                href="https://github.com/bindlez/lyra-voice"
                target="_blank"
                rel="noreferrer"
              >
                Source
              </a>
              <a
                href="https://lyra-aj0b28.freebuff.site"
                target="_blank"
                rel="noreferrer"
              >
                Live demo
              </a>
              <a href="#quickstart">Back to quickstart</a>
            </div>
            <p className="footer__note">
              MIT licensed. Built for the first command, not the hundredth.
            </p>
          </footer>
        </main>
      </div>
    </>
  );
}
