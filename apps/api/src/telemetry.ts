/**
 * Sends this API's traces, metrics and logs to Atlas. It does nothing unless ATLAS_URL and ATLAS_KEY are set,
 * and must be imported before anything else that makes requests, so the libraries can be instrumented.
 */
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { resourceFromAttributes } from '@opentelemetry/resources';

const url = (process.env.ATLAS_URL || '').replace(/\/$/, '');
const key = process.env.ATLAS_KEY || '';
export const telemetryEnabled = !!url && !!key;

if (telemetryEnabled) {
  const headers = { 'x-atlas-key': key };
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      'service.name': process.env.ATLAS_SERVICE || 'api',
      'service.version': process.env.APP_VERSION || '',
      'deployment.environment': process.env.NODE_ENV || 'production',
      'host.name': process.env.ATLAS_HOST_NAME || '',
    }),
    traceExporter: new OTLPTraceExporter({ url: `${url}/v1/traces`, headers }),
    metricReader: new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter({ url: `${url}/v1/metrics`, headers }), exportIntervalMillis: 30_000 }),
    logRecordProcessors: [new BatchLogRecordProcessor(new OTLPLogExporter({ url: `${url}/v1/logs`, headers }))],
    instrumentations: [getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-http': { headersToSpanAttributes: { server: { requestHeaders: ['x-forwarded-for', 'user-agent'] } } },
    })],
  });
  sdk.start();
  const stop = () => { sdk.shutdown().catch(() => undefined); };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
