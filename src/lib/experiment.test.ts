import { describe, expect, it } from 'vitest';
import { estimateClass, parseClass } from './classification';
import { demoPacket } from './demo';
import { experimentCsv, type Experiment } from './experiment';
import { SensorSession } from './session';

describe('experiment export', () => {
  it.each(['=SUM(1,2)', '  +1', '-1', '@test', '\ttext', '\rtext'])(
    'neutralizes spreadsheet formula-like label %j', label => {
      const experiment: Experiment = {
        label, source: 'demo', start: 1000, end: 1100, full: false,
        readings: [{ sensor: 1, timestamp: 900, peak: 12, rms: 4, smoothRMS: 3, intensity: 10, detected: false }],
      };
      expect(experimentCsv(experiment)).toContain(`1970-01-01T00:00:00.900Z,0,demo,"'${label}",12,4,3,10,0,1\r\n`);
    },
  );
  it('keeps empty exports parseable with a single header', () => {
    const experiment: Experiment = { label: 'Empty', source: 'serial', start: 0, end: 0, full: false, readings: [] };
    expect(experimentCsv(experiment).split('\r\n')).toEqual([
      'timestamp_utc,elapsed_ms,source,experiment_label,peak_adc,rms_adc,smoothed_rms_adc,intensity_percent,detection,sensor', '',
    ]);
  });
});

describe('offline demo end-to-end data pipeline', () => {
  it('creates reproducible, bounded dual-channel samples and explicitly labels exports demo', () => {
    const session = new SensorSession();
    session.begin('demo', 0);
    session.startRecording('Synthetic baseline', 0);
    for (let at = 0; at < 38000; at += 118) {
      const packet = demoPacket(at, at);
      expect(packet).toEqual(demoPacket(at, at));
      for (const reading of packet) {
        expect(reading).toBeDefined();
        expect(reading!.timestamp).toBe(at);
        expect(reading!.intensity).toBeGreaterThanOrEqual(0);
        expect(reading!.intensity).toBeLessThanOrEqual(100);
        expect(Number.isFinite(reading!.peak)).toBe(true);
      }
      session.receive(packet);
    }
    session.close(38000);
    expect(session.experiment?.readings).toHaveLength(2 * Math.ceil(38000 / 118));
    expect(experimentCsv(session.experiment!)).toContain(',demo,"Synthetic baseline",');
    expect(session.channels[1].eventTotal).toBeGreaterThan(0);
    expect(session.channels[2].eventTotal).toBeGreaterThan(0);
    expect(session.experiment?.end).toBe(38000);
  });
});

describe('class boundaries', () => {
  it.each([
    [1, 30, 1], [1, 31, 2], [1, 100, 2], [1, 101, 3],
    [2, 100, 1], [2, 101, 2], [2, 300, 2], [2, 301, 3],
  ] as const)('sensor %s peak %s gives class %s', (sensor, peak, classification) => {
    expect(estimateClass(sensor, peak)).toBe(classification);
  });
  it('rejects malformed device class values', () => {
    for (const value of ['', '-1', '4', '2.0', '02', ' 1']) expect(parseClass(value)).toBeUndefined();
    expect(['0', '1', '2', '3'].map(parseClass)).toEqual([0, 1, 2, 3]);
  });
});
