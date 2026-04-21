/**
 * Render MCP Immune System
 * 
 * 3-Layer Protection:
 * 1. Immediate Retry: For transient network errors.
 * 2. Backoff & Retry: For Rate Limiting (429) or Server Overload (503).
 * 3. Quarantine: Isolation of critical failures (401 Auth errors).
 */

export interface ImmuneStatus {
  lastSuccess?: string;
  lastError?: string;
  errorCount: number;
  quarantined: boolean;
  recoveryCount: number;
}

export class ImmuneSystem {
  private status: ImmuneStatus = {
    errorCount: 0,
    quarantined: false,
    recoveryCount: 0
  };

  getStatus(): ImmuneStatus {
    return { ...this.status };
  }

  async resilientExec<T>(
    operation: () => Promise<T>,
    context: string
  ): Promise<T> {
    if (this.status.quarantined) {
      throw new Error(`[RENDER_IMMUNE_SYSTEM] Component in quarantine due to critical failure in context: ${context}`);
    }

    let retries = 0;
    const maxRetries = 3;

    while (retries < maxRetries) {
      try {
        const result = await operation();
        
        // Reset count on success
        if (this.status.errorCount > 0) {
          this.status.recoveryCount++;
          this.status.errorCount = 0;
        }
        this.status.lastSuccess = new Date().toISOString();
        return result;

      } catch (error: any) {
        retries++;
        this.status.errorCount++;
        this.status.lastError = error.message;

        const status = error.response?.status;

        // LAYER 3: Quarantine on Auth errors (401/403)
        if (status === 401 || status === 403) {
          this.status.quarantined = true;
          console.error(`[RENDER_IMMUNE_SYSTEM] CRITICAL AUTH ERROR. Entering quarantine.`);
          throw error;
        }

        // LAYER 2: Backoff & Retry on Rate Limit (429) or Server Overload (503)
        if (status === 429 || status === 503) {
          const waitTime = Math.pow(2, retries) * 1000;
          console.warn(`[RENDER_IMMUNE_SYSTEM] Rate limited or server busy. Waiting ${waitTime}ms...`);
          await new Promise(r => setTimeout(r, waitTime));
          continue;
        }

        // LAYER 1: Immediate Retry for other errors (up to maxRetries)
        if (retries < maxRetries) {
          console.warn(`[RENDER_IMMUNE_SYSTEM] Temporary error in ${context}. Retrying (${retries}/${maxRetries})...`);
          continue;
        }

        throw error;
      }
    }

    throw new Error(`[RENDER_IMMUNE_SYSTEM] Failed after ${maxRetries} retries.`);
  }
}
