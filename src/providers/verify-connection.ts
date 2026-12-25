import { keyFingerprint } from '../capture/timeline';
import { OperationError } from '../core/failures';
import {
  invalidateProviderVerification,
  storeProviderVerification,
} from '../core/provider-readiness';
import { checkProvider } from './openrouter';

/** Runs the paid check for the saved key; only a success for that same key is stored. */
export async function verifyConnection(
  key: string,
  signal: AbortSignal,
): Promise<void> {
  const fingerprint = await keyFingerprint(key);
  await invalidateProviderVerification(fingerprint);
  await checkProvider(key, signal);
  signal.throwIfAborted();
  if (!(await storeProviderVerification(fingerprint)))
    throw new OperationError(
      'settings-changed',
      'The API key changed in another control page. Check the connection again.',
    );
}
