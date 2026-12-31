'use client'; // Error boundaries must be Client Components

import { useEffect } from 'react';

// Shown when even the page frame failed, so the app's own styles aren't available.
const css = `
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box;
    font-family: system-ui, sans-serif; text-align: center; background: #f5f6fa; color: #252938; }
  p { font-size: 15px; line-height: 1.5; max-width: 300px; }
  button { height: 48px; padding: 0 28px; border: 0; border-radius: 12px; font: 700 15px system-ui, sans-serif; background: #8bb9f9; color: #1b2233; }
  @media (prefers-color-scheme: dark) { body { background: #12151d; color: #eef1f6; } }
`;

export default function GlobalError({ error }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <style>{css}</style>
        <title>Nuvia</title>
        <main>
          <h1>Nuvia stopped working</h1>
          <p>What you saved is safe. An open workout is still on this phone, in the Workout tab.</p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload Nuvia
          </button>
        </main>
      </body>
    </html>
  );
}
