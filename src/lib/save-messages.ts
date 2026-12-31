import type { WaitReason } from './workout-outbox';

/** What went wrong and what to do next, in plain words. `what` starts the sentence: "This routine wasn't removed". */
export function saveProblem(err: unknown, what: string): string {
  const reason = (err as { reason?: WaitReason } | null)?.reason;
  switch (reason) {
    case 'offline':
      return `${what}: there's no internet connection. Connect and try again.`;
    case 'timeout':
      return `${what}: the connection is too slow. Try again.`;
    case 'signin':
      return `${what}: you've been signed out. Sign in from the Profile tab, then try again.`;
    default:
      return `${what}. Try again in a moment.`;
  }
}

/** Why a finished workout is still only on the phone. */
export function waitingMessage(reason: WaitReason): string {
  switch (reason) {
    case 'offline':
      return 'There’s no internet connection. Nuvia uploads it by itself when you’re back online.';
    case 'timeout':
      return 'The connection is too slow right now. Nuvia uploads it by itself when it gets better.';
    case 'signin':
      return 'You’ve been signed out. Sign in and Nuvia uploads it. Nothing is lost.';
    default:
      return 'Your account didn’t accept it yet. Nuvia keeps it here and tries again later.';
  }
}
