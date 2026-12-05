#!/usr/bin/env node
'use strict';

const noble = require('@abandonware/noble');

/**
 * BTHome v2 BLE listener.
 *
 * Receives BLE advertisements containing the BTHome service (16-bit UUID 0xFCD2)
 * and prints decoded measurements to the console.
 *
 * Usage:
 *   sudo node index.js          # HCI access requires root on Linux
 *
 * Prerequisites (Ubuntu 24.04):
 *   sudo apt-get install -y bluetooth bluez libbluetooth-dev build-essential nodejs npm
 *   sudo hciconfig hci0 up      # bring the adapter up
 *   npm install
 *
 * BTHome v2 spec: https://bthome.io/format/
 * Reference parser tests: https://github.com/Bluetooth-Devices/bthome-ble/blob/V2/tests/test_parser_v2.py
 */

/** BTHome service UUID (16-bit), stored reversed as D2FC in the advertisement. */
const BTHOME_SERVICE_UUID = 'fcd2';

/**
 * Measurement definitions keyed by BTHome object ID.
 *
 * type: uint8 | sint8 | uint16 | sint16 | uint24 | uint32 | sint32 |
 *       boolean | text | raw | button_event | command_event | dimmer_event |
 *       device_type_id | firmware_version | packet_id
 * factor: multiplier applied to the raw integer value (default 1)
 * unit: human readable unit string
 * category: sensor | binary | event | device | special
 */
const MEASUREMENTS = {
  // ---- Special / device ----
  0x00: { name: 'packet_id', type: 'uint8', factor: 1, unit: '', category: 'special' },
  0xF0: { name: 'device_type_id', type: 'uint16', factor: 1, unit: '', category: 'device' },
  0xF1: { name: 'firmware_version', type: 'uint32', factor: 1, unit: '', category: 'device' },
  0xF2: { name: 'firmware_version', type: 'uint24', factor: 1, unit: '', category: 'device' },

  // ---- Sensors ----
  0x01: { name: 'battery', type: 'uint8', factor: 1, unit: '%', category: 'sensor' },
  0x02: { name: 'temperature', type: 'sint16', factor: 0.01, unit: '°C', category: 'sensor' },
  0x03: { name: 'humidity', type: 'uint16', factor: 0.01, unit: '%', category: 'sensor' },
  0x04: { name: 'pressure', type: 'uint24', factor: 0.01, unit: 'hPa', category: 'sensor' },
  0x05: { name: 'illuminance', type: 'uint24', factor: 0.01, unit: 'lx', category: 'sensor' },
  0x06: { name: 'mass_kg', type: 'uint16', factor: 0.01, unit: 'kg', category: 'sensor' },
  0x07: { name: 'mass_lb', type: 'uint16', factor: 0.01, unit: 'lb', category: 'sensor' },
  0x08: { name: 'dewpoint', type: 'sint16', factor: 0.01, unit: '°C', category: 'sensor' },
  0x09: { name: 'count', type: 'uint8', factor: 1, unit: '', category: 'sensor' },
  0x0a: { name: 'energy', type: 'uint24', factor: 0.001, unit: 'kWh', category: 'sensor' },
  0x0b: { name: 'power', type: 'uint24', factor: 0.01, unit: 'W', category: 'sensor' },
  0x0c: { name: 'voltage', type: 'uint16', factor: 0.001, unit: 'V', category: 'sensor' },
  0x0d: { name: 'pm25', type: 'uint16', factor: 1, unit: 'µg/m³', category: 'sensor' },
  0x0e: { name: 'pm10', type: 'uint16', factor: 1, unit: 'µg/m³', category: 'sensor' },
  0x0f: { name: 'generic_boolean', type: 'uint8', factor: 1, unit: '', category: 'sensor' },
  0x12: { name: 'co2', type: 'uint16', factor: 1, unit: 'ppm', category: 'sensor' },
  0x13: { name: 'tvoc', type: 'uint16', factor: 1, unit: 'µg/m³', category: 'sensor' },
  0x14: { name: 'moisture', type: 'uint16', factor: 0.01, unit: '%', category: 'sensor' },
  0x2e: { name: 'humidity', type: 'uint8', factor: 1, unit: '%', category: 'sensor' },
  0x2f: { name: 'moisture', type: 'uint8', factor: 1, unit: '%', category: 'sensor' },
  0x3d: { name: 'count', type: 'uint16', factor: 1, unit: '', category: 'sensor' },
  0x3e: { name: 'count', type: 'uint32', factor: 1, unit: '', category: 'sensor' },
  0x3f: { name: 'rotation', type: 'sint16', factor: 0.1, unit: '°', category: 'sensor' },
  0x40: { name: 'distance_mm', type: 'uint16', factor: 1, unit: 'mm', category: 'sensor' },
  0x41: { name: 'distance_m', type: 'uint16', factor: 0.1, unit: 'm', category: 'sensor' },
  0x42: { name: 'duration', type: 'uint24', factor: 0.001, unit: 's', category: 'sensor' },
  0x43: { name: 'current', type: 'uint16', factor: 0.001, unit: 'A', category: 'sensor' },
  0x44: { name: 'speed', type: 'uint16', factor: 0.01, unit: 'm/s', category: 'sensor' },
  0x45: { name: 'temperature', type: 'sint16', factor: 0.1, unit: '°C', category: 'sensor' },
  0x46: { name: 'uv_index', type: 'uint8', factor: 0.1, unit: '', category: 'sensor' },
  0x47: { name: 'volume_ml', type: 'uint16', factor: 1, unit: 'mL', category: 'sensor' },
  0x48: { name: 'volume_ml_2', type: 'uint16', factor: 1, unit: 'mL', category: 'sensor' },
  0x49: { name: 'volume_flow_rate', type: 'uint16', factor: 0.001, unit: 'm³/hr', category: 'sensor' },
  0x4a: { name: 'voltage', type: 'uint16', factor: 0.1, unit: 'V', category: 'sensor' },
  0x4b: { name: 'gas', type: 'uint24', factor: 0.001, unit: 'm³', category: 'sensor' },
  0x4c: { name: 'gas', type: 'uint32', factor: 0.001, unit: 'm³', category: 'sensor' },
  0x4d: { name: 'energy', type: 'uint32', factor: 0.001, unit: 'kWh', category: 'sensor' },
  0x4e: { name: 'volume_l', type: 'uint32', factor: 0.001, unit: 'L', category: 'sensor' },
  0x4f: { name: 'water', type: 'uint32', factor: 0.001, unit: 'L', category: 'sensor' },
  0x50: { name: 'timestamp', type: 'uint32', factor: 1, unit: 's', category: 'sensor' },
  0x51: { name: 'acceleration', type: 'uint16', factor: 0.001, unit: 'm/s²', category: 'sensor' },
  0x52: { name: 'gyroscope', type: 'uint16', factor: 0.001, unit: '°/s', category: 'sensor' },
  0x53: { name: 'text', type: 'text', factor: 1, unit: '', category: 'sensor' },
  0x54: { name: 'raw', type: 'raw', factor: 1, unit: '', category: 'sensor' },
  0x55: { name: 'volume_storage_l', type: 'uint32', factor: 0.001, unit: 'L', category: 'sensor' },
  0x56: { name: 'conductivity', type: 'uint16', factor: 1, unit: 'µS/cm', category: 'sensor' },
  0x57: { name: 'temperature', type: 'sint8', factor: 1, unit: '°C', category: 'sensor' },
  0x58: { name: 'temperature', type: 'sint8', factor: 0.35, unit: '°C', category: 'sensor' },
  0x59: { name: 'count', type: 'sint8', factor: 1, unit: '', category: 'sensor' },
  0x5a: { name: 'count', type: 'sint16', factor: 1, unit: '', category: 'sensor' },
  0x5b: { name: 'count', type: 'sint32', factor: 1, unit: '', category: 'sensor' },
  0x5c: { name: 'power', type: 'sint32', factor: 0.01, unit: 'W', category: 'sensor' },
  0x5d: { name: 'current', type: 'sint16', factor: 0.001, unit: 'A', category: 'sensor' },
  0x5e: { name: 'direction', type: 'uint16', factor: 0.01, unit: '°', category: 'sensor' },
  0x5f: { name: 'precipitation', type: 'uint16', factor: 0.1, unit: 'mm', category: 'sensor' },
  0x60: { name: 'channel', type: 'uint8', factor: 1, unit: '', category: 'sensor' },
  0x61: { name: 'rotational_speed', type: 'uint16', factor: 1, unit: 'rpm', category: 'sensor' },
  0x62: { name: 'speed_signed', type: 'sint32', factor: 0.000001, unit: 'm/s', category: 'sensor' },
  0x63: { name: 'acceleration_signed', type: 'sint32', factor: 0.000001, unit: 'm/s²', category: 'sensor' },
  0x64: { name: 'light_level', type: 'uint8', factor: 1, unit: '', category: 'sensor' },
  0x65: { name: 'settings_revision', type: 'uint8', factor: 1, unit: '', category: 'sensor' },
  0x66: { name: 'frequency', type: 'uint16', factor: 0.01, unit: 'Hz', category: 'sensor' },
  0x67: { name: 'progress', type: 'uint8', factor: 1, unit: '%', category: 'sensor' },

  // ---- Binary sensors ----
  0x10: { name: 'power', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x11: { name: 'opening', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x15: { name: 'battery_low', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x16: { name: 'battery_charging', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x17: { name: 'carbon_monoxide', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x18: { name: 'cold', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x19: { name: 'connectivity', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1a: { name: 'door', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1b: { name: 'garage_door', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1c: { name: 'gas', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1d: { name: 'heat', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1e: { name: 'light', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x1f: { name: 'lock', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x20: { name: 'moisture_wet', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x21: { name: 'motion', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x22: { name: 'moving', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x23: { name: 'occupancy', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x24: { name: 'plug', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x25: { name: 'presence', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x26: { name: 'problem', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x27: { name: 'running', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x28: { name: 'safety', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x29: { name: 'smoke', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x2a: { name: 'sound', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x2b: { name: 'tamper', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x2c: { name: 'vibration', type: 'boolean', factor: 1, unit: '', category: 'binary' },
  0x2d: { name: 'window', type: 'boolean', factor: 1, unit: '', category: 'binary' },

  // ---- Events ----
  0x3a: { name: 'button_event', type: 'button_event', factor: 1, unit: '', category: 'event' },
  0x3b: { name: 'command_event', type: 'command_event', factor: 1, unit: '', category: 'event' },
  0x3c: { name: 'dimmer_event', type: 'dimmer_event', factor: 1, unit: '', category: 'event' },
};

/** Button event IDs (object id 0x3a). */
const BUTTON_EVENTS = {
  0x00: 'none',
  0x01: 'press',
  0x02: 'double_press',
  0x03: 'triple_press',
  0x04: 'long_press',
  0x05: 'long_double_press',
  0x06: 'long_triple_press',
  0x80: 'hold_press',
  0x81: 'hold_release',
};

/** Command event opcodes (object id 0x3b). */
const COMMAND_EVENTS = {
  0x00: 'off',
  0x01: 'on',
  0x02: 'toggle',
  0x03: 'step_up',
  0x04: 'step_down',
};

/** Dimmer event IDs (object id 0x3c). */
const DIMMER_EVENTS = {
  0x00: 'none',
  0x01: 'rotate_left',
  0x02: 'rotate_right',
};

/** Number of value bytes for fixed-size types (excluding the object id byte). */
const FIXED_LENGTHS = {
  uint8: 1,
  sint8: 1,
  uint16: 2,
  sint16: 2,
  uint24: 3,
  uint32: 4,
  sint32: 4,
  boolean: 1,
};

/** Command opcode display labels. */
const COMMAND_LABELS = {
  off: 'off',
  on: 'on',
  toggle: 'toggle',
  step_up: 'step up',
  step_down: 'step down',
};

/**
 * Read a little-endian unsigned 24-bit integer from a 3-byte buffer.
 */
function readUInt24LE(buf) {
  return buf.readUInt8(0) | (buf.readUInt8(1) << 8) | (buf.readUInt8(2) << 16);
}

/**
 * Read a little-endian signed 24-bit integer from a 3-byte buffer.
 */
function readInt24LE(buf) {
  const val = readUInt24LE(buf);
  if (val >= 0x800000) return val - 0x1000000;
  return val;
}

/**
 * Decode a raw value buffer according to the measurement type.
 */
function decodeValue(info, raw) {
  switch (info.type) {
    case 'uint8':
      return raw.readUInt8(0) * info.factor;
    case 'sint8':
      return raw.readInt8(0) * info.factor;
    case 'uint16':
      return raw.readUInt16LE(0) * info.factor;
    case 'sint16':
      return raw.readInt16LE(0) * info.factor;
    case 'uint24':
      return readUInt24LE(raw) * info.factor;
    case 'sint24':
      return readInt24LE(raw) * info.factor;
    case 'uint32':
      return raw.readUInt32LE(0) * info.factor;
    case 'sint32':
      return raw.readInt32LE(0) * info.factor;
    case 'boolean':
      return raw.readUInt8(0) !== 0;
    case 'text':
      // text/raw: first byte after object id is the length
      return raw.subarray(1).toString('utf8');
    case 'raw':
      return raw.subarray(1).toString('hex');
    default:
      return raw.toString('hex');
  }
}

/**
 * Get the number of value bytes to consume for a measurement, starting right
 * after the object id byte. For variable-length types (text/raw/command) the
 * length is encoded in the first value byte.
 */
function valueLength(info, data, offset) {
  switch (info.type) {
    case 'text':
    case 'raw':
      // first byte after object id is the length of the payload
      return 1 + data.readUInt8(offset);
    case 'command_event':
      // first byte: high 3 bits reserved, low 5 bits = argument length
      const argLen = data.readUInt8(offset) & 0x1f;
      // 1 (length byte) + 1 (opcode) + argLen
      return 2 + argLen;
    case 'button_event':
      return 1;
    case 'dimmer_event':
      // 1 byte event id, plus optional 1 byte steps for rotate_left/right
      if (offset >= data.length) return 1;
      const eventId = data.readUInt8(offset);
      if (eventId === 0x01 || eventId === 0x02) return 2;
      return 1;
    case 'device_type_id':
      return 2;
    case 'firmware_version':
      return info.id === 0xf1 ? 4 : 3; // 0xF1 = uint32, 0xF2 = uint24
    case 'packet_id':
      return 1;
    default:
      return FIXED_LENGTHS[info.type] || 1;
  }
}

/**
 * Format a command event value for console output.
 */
function formatCommandValue(cmdName, argLenHex) {
  const label = COMMAND_LABELS[cmdName] || cmdName;
  return argLenHex ? `${label} ${argLenHex}` : label;
}

/**
 * Parse a BTHome service-data buffer into a list of measurements.
 *
 * Layout: [UUID: 2 bytes][device_info: 1 byte][measurement: object_id + value...]
 */
function parseBthome(data) {
  const result = {
    device_info: null,
    encryption: false,
    trigger_based: false,
    version: null,
    measurements: [],
  };

  if (data.length < 3) return result;

  // Skip UUID (2 bytes) - noble already filtered by service UUID
  let offset = 2;

  // Device information byte
  const deviceInfo = data.readUInt8(offset);
  result.device_info = deviceInfo;
  result.encryption = (deviceInfo & 0x01) !== 0;
  result.trigger_based = (deviceInfo & 0x04) !== 0;
  result.version = (deviceInfo >> 5) & 0x07;
  offset += 1;

  // Track counts per measurement name to add suffixes for duplicates
  const counts = {};

  while (offset < data.length) {
    const id = data.readUInt8(offset);
    offset += 1;

    if (offset >= data.length) break;

    const info = MEASUREMENTS[id];
    if (!info) {
      // Spec: stop parsing at an unsupported object id
      break;
    }

    const len = valueLength(info, data, offset);
    const raw = data.subarray(offset, offset + len);
    offset += len;

    const nameBase = info.name;
    counts[nameBase] = (counts[nameBase] || 0) + 1;
    const name = counts[nameBase] === 1 ? nameBase : `${nameBase}_${counts[nameBase]}`;

    let value;
    let display;

    switch (info.type) {
      case 'button_event': {
        const eventId = raw.readUInt8(0);
        value = BUTTON_EVENTS[eventId] || `unknown_${eventId}`;
        display = value;
        break;
      }
      case 'command_event': {
        // raw[0] = length byte (low 5 bits = arg len), raw[1] = opcode, rest = args
        const argLen = raw.readUInt8(0) & 0x1f;
        const opcode = raw.readUInt8(1);
        const cmdName = COMMAND_EVENTS[opcode] || `unknown_${opcode}`;
        const args = raw.subarray(2, 2 + argLen).toString('hex');
        value = { command: cmdName, args };
        display = formatCommandValue(cmdName, args ? args : null);
        break;
      }
      case 'dimmer_event': {
        const eventId = raw.readUInt8(0);
        const evtName = DIMMER_EVENTS[eventId] || `unknown_${eventId}`;
        let steps = null;
        if (eventId === 0x01 || eventId === 0x02) {
          steps = raw.readUInt8(1);
        }
        value = { event: evtName, steps };
        display = steps !== null ? `${evtName} ${steps} steps` : evtName;
        break;
      }
      case 'device_type_id': {
        value = raw.readUInt16LE(0);
        display = String(value);
        break;
      }
      case 'uint32': {
        if (info.id === 0xf1) {
          // Firmware version uint32: format as w.x.y.z (little-endian bytes reversed)
          value = `${raw.readUInt8(3)}.${raw.readUInt8(2)}.${raw.readUInt8(1)}.${raw.readUInt8(0)}`;
          display = value;
        } else {
          value = decodeValue(info, raw);
          display = formatNumber(value);
          if (info.unit) display += ` ${info.unit}`;
        }
        break;
      }
      case 'uint24': {
        if (info.id === 0xf2) {
          // Firmware version uint24: format as x.y.z (little-endian bytes reversed)
          value = `${raw.readUInt8(2)}.${raw.readUInt8(1)}.${raw.readUInt8(0)}`;
          display = value;
        } else {
          value = decodeValue(info, raw);
          display = formatNumber(value);
          if (info.unit) display += ` ${info.unit}`;
        }
        break;
      }
      case 'packet_id': {
        value = raw.readUInt8(0);
        display = String(value);
        break;
      }
      case 'text':
      case 'raw':
        value = decodeValue(info, raw);
        display = value;
        break;
      case 'timestamp': {
        const ts = raw.readUInt32LE(0) * info.factor;
        value = ts;
        const d = new Date(ts * 1000);
        display = `${ts} (${d.toISOString()})`;
        break;
      }
      default: {
        value = decodeValue(info, raw);
        display = formatNumber(value);
        if (info.unit) display += ` ${info.unit}`;
        break;
      }
    }

    result.measurements.push({
      id,
      name,
      info,
      value,
      display,
      raw: raw.toString('hex'),
    });
  }

  return result;
}

function formatNumber(n) {
  if (typeof n === 'number') {
    // Avoid floating point noise (e.g. 5055 * 0.01 = 50.550000000000004)
    return parseFloat(n.toFixed(6)).toString();
  }
  return String(n);
}

/**
 * Parse the device info byte into a human readable string.
 */
function deviceInfoString(info) {
  const parts = [];
  if (info.encryption) parts.push('encrypted');
  if (info.trigger_based) parts.push('trigger-based');
  if (info.version !== null) parts.push(`v${info.version}`);
  return parts.length ? `[${parts.join(', ')}]` : '[unencrypted]';
}

/** Format a measurement entry for console output. */
function formatMeasurement(m) {
  return `    - ${m.name}: ${m.display}`;
}

/** Print a single parsed BTHome advertisement to the console. */
function printAdvertisement(peripheral, serviceData) {
  const now = new Date().toISOString();
  const address = peripheral.address;
  const addressType = peripheral.addressType;
  const rssi = peripheral.rssi;
  const name = peripheral.advertisement.localName || '(no name)';

  const parsed = parseBthome(serviceData);

  console.log(`\n[${now}] BTHome v2 advertisement`);
  console.log(`  address  : ${address} (${addressType})`);
  console.log(`  name     : ${name}`);
  console.log(`  rssi     : ${rssi} dBm`);
  console.log(`  device   : ${deviceInfoString(parsed)}`);

  if (parsed.measurements.length === 0) {
    console.log('  measurements: (none parsed)');
    return;
  }

  console.log(`  measurements (${parsed.measurements.length}):`);
  for (const m of parsed.measurements) {
    console.log(formatMeasurement(m));
  }
}

/** Start scanning for BLE advertisements and listen for BTHome packets. */
async function main() {
  console.log('BTHome v2 BLE listener');
  console.log(`Listening for service UUID 0x${BTHOME_SERVICE_UUID.toUpperCase()}`);
  console.log('Press Ctrl+C to stop.\n');

  noble.on('stateChange', (state) => {
    if (state === 'poweredOn') {
      console.log('Bluetooth adapter powered on. Scanning for BTHome devices...');
      // Scan for all services so we can see service data; filter for BTHome manually.
      noble.startScanning([], false);
    } else {
      console.error(`Bluetooth adapter state: ${state}`);
      if (state === 'poweredOff') {
        console.error('Power on the adapter, e.g.: sudo hciconfig hci0 up');
      }
    }
  });

  noble.on('discover', (peripheral) => {
    const adv = peripheral.advertisement || {};
    const serviceData = adv.serviceData || [];

    for (const entry of serviceData) {
      if (entry.uuid && entry.uuid.toLowerCase() === BTHOME_SERVICE_UUID) {
        printAdvertisement(peripheral, entry.data);
        break; // one BTHome service per advertisement
      }
    }
  });

  noble.on('scanStart', () => {
    console.log('Scan started.');
  });

  noble.on('scanStop', () => {
    console.log('Scan stopped.');
  });

  process.on('SIGINT', () => {
    console.log('\nStopping scan...');
    noble.stopScanning();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    noble.stopScanning();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
