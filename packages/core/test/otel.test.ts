import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual } from 'node:assert';

import { startFakeSparqlEndpoint } from '../lib/testing/index.ts';

const coreDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const otelUrl = pathToFileURL(join(coreDir, 'otel.ts')).href;

/**
 * The parts of an OTLP/JSON trace export that the tests check.
 */
interface ExportedTraces {
  resourceSpans: Array<{
    resource: { attributes: Array<{ key: string; value: { stringValue?: string } }> };
    scopeSpans: Array<{ spans: Array<{ name: string }> }>;
  }>;
}

/**
 * A script that loads the OpenTelemetry setup, records a span, says that it
 * is ready, and then waits to be stopped. The setup installs no signal
 * handler: on SIGTERM, the script stops the telemetry, as the CLI does.
 */
const script = `
const { shutdownTelemetry } = await import(${JSON.stringify(otelUrl)});
process.on('SIGTERM', async () => {
  await shutdownTelemetry();
  process.exit(0);
});
const { trace } = await import('@opentelemetry/api');
trace.getTracer('trifid-test').startSpan('trifid-test-span').end();
process.stdout.write('ready\\n');
setInterval(() => {}, 1000);
`;

/**
 * Run the script in a new Node process, stop it with `SIGTERM` once it is
 * ready, and wait until it exits.
 *
 * @param signal The signal of the test: the process is killed when it ends.
 * @param env The OpenTelemetry environment variables of the process; the
 *   other `OTEL_*` variables are removed.
 * @returns The exit code and signal of the process.
 */
const runUntilStopped = (
  signal: AbortSignal,
  env: Record<string, string>,
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> => {
  const baseEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('OTEL_')),
  );
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    // To resolve `@opentelemetry/api` from trifid-core
    cwd: coreDir,
    // Only detect the resource from the environment: no cloud metadata requests
    env: { ...baseEnv, OTEL_NODE_RESOURCE_DETECTORS: 'env', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    signal,
    killSignal: 'SIGKILL',
  });
  // Killed by the signal, once the test is over: nothing to report
  child.on('error', () => {});

  return new Promise((resolve) => {
    let output = '';
    let stopping = false;
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes('ready') && !stopping) {
        stopping = true;
        child.kill('SIGTERM');
        // Never wait forever for the shutdown. Only the shutdown is timed: the
        // start can be slow when the machine is busy, as when all the tests run
        setTimeout(() => child.kill('SIGKILL'), 15000).unref();
      }
    });
    child.stderr.resume();
    child.on('exit', (code, signal) => resolve({ code, signal }));
  });
};

/**
 * Each test starts a Node process, which loads the OpenTelemetry SDK and its
 * instrumentations: this can take a while when the machine is busy.
 */
const timeout = 60000;

describe('OpenTelemetry', () => {
  it('should exit cleanly on SIGTERM when no endpoint is configured', { timeout }, async (t) => {
    await using collector = await startFakeSparqlEndpoint();

    deepStrictEqual(await runUntilStopped(t.signal, {}), { code: 0, signal: null });
    strictEqual(collector.requests.length, 0);
  });

  it('should not export anything when the SDK is disabled', { timeout }, async (t) => {
    await using collector = await startFakeSparqlEndpoint();

    deepStrictEqual(
      await runUntilStopped(t.signal, {
        OTEL_EXPORTER_OTLP_ENDPOINT: new URL(collector.url).origin,
        OTEL_SDK_DISABLED: 'true',
      }),
      { code: 0, signal: null },
    );
    strictEqual(collector.requests.length, 0);
  });

  it('should export the spans on SIGTERM, and then exit cleanly', { timeout }, async (t) => {
    await using collector = await startFakeSparqlEndpoint();

    deepStrictEqual(
      await runUntilStopped(t.signal, {
        OTEL_EXPORTER_OTLP_ENDPOINT: new URL(collector.url).origin,
        OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
        OTEL_METRIC_EXPORT_INTERVAL: '60000',
      }),
      { code: 0, signal: null },
    );

    const traces = collector.requests.filter(({ body }) => body.includes('trifid-test-span'));
    strictEqual(traces.length, 1);
    strictEqual(traces[0]?.method, 'POST');
    strictEqual(traces[0]?.headers['content-type'], 'application/json');

    const [resourceSpans] = (JSON.parse(traces[0]?.body ?? '') as ExportedTraces).resourceSpans;
    const serviceName = resourceSpans?.resource.attributes.find(
      ({ key }) => key === 'service.name',
    );
    strictEqual(serviceName?.value.stringValue, 'trifid');
    deepStrictEqual(
      resourceSpans?.scopeSpans.flatMap(({ spans }) => spans.map(({ name }) => name)),
      ['trifid-test-span'],
    );
  });
});
