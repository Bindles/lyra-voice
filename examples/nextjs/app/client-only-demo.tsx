"use client";

import dynamic from "next/dynamic";

const VoiceDemo = dynamic(() => import("./voice-demo"), {
  ssr: false,
  loading: () => (
    <div className="demo-loading" role="status">
      Loading the voice UI…
    </div>
  ),
});

export function ClientOnlyDemo() {
  return <VoiceDemo />;
}
