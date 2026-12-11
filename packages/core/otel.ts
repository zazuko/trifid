import { NodeSDK } from '@opentelemetry/sdk-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { FastifyOtelInstrumentation } from '@fastify/otel';

const SHUTDOWN_TIMEOUT_MS = 5000;

// Only start OTel when an endpoint is explicitly configured; otherwise the
// PeriodicExportingMetricReader timer keeps the event loop alive and the
// export attempts on shutdown block process exit for several seconds.
const otelEndpoint =
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
  process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT;
const otelDisabled = process.env.OTEL_SDK_DISABLED === 'true';

/**
 * The running OpenTelemetry SDK, if telemetry is enabled.
 */
let sdk: NodeSDK | undefined;

if (otelEndpoint && !otelDisabled) {
  const configMetricsInterval = process.env.OTEL_METRIC_EXPORT_INTERVAL
    ? parseInt(process.env.OTEL_METRIC_EXPORT_INTERVAL, 10)
    : 30000;

  const traceExporter = new OTLPTraceExporter();
  const metricExporter = new OTLPMetricExporter();
  const metricReader = new PeriodicExportingMetricReader({
    exporter: metricExporter,
    exportIntervalMillis: configMetricsInterval,
  });

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: 'trifid',
    }),
    traceExporter,
    metricReaders: [metricReader],
    instrumentations: [
      getNodeAutoInstrumentations(),
      new FastifyOtelInstrumentation({
        registerOnInitialization: true,
      }),
    ],
  });

  try {
    sdk.start();
  } catch (error) {
    // Telemetry is best-effort: a failure to start it must never prevent the
    // server itself from starting.
    // eslint-disable-next-line no-console
    console.error('Failed to start the OpenTelemetry SDK', error);
  }
}

/**
 * Export the pending telemetry and stop the OpenTelemetry SDK, waiting at most
 * a few seconds for the collector. It does nothing when telemetry is disabled,
 * or already stopped, and it never rejects.
 *
 * No signal handler is installed when this module is imported, so that an
 * application that uses Trifid as a library keeps control over its shutdown:
 * call this function once the server is closed.
 */
export const shutdownTelemetry = async (): Promise<void> => {
  const current = sdk;
  if (!current) {
    return;
  }
  sdk = undefined;

  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      current.shutdown(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // Telemetry is best-effort: ignore the errors of the shutdown
  } finally {
    clearTimeout(timer);
  }
};
