# BTHome v2 BLE Listener

A Node.js app for Ubuntu 24.04 that listens for BTHome v2 BLE advertisement
packets (service UUID `0xFCD2`, used by Shelly and other BTHome-compatible
sensors) and prints decoded measurements to the console.

Implements the official BTHome v2 format including sensor data, binary
sensors, button/command/dimmer events, device information, timestamps,
text/raw sensors, encryption detection, and duplicate-measurement suffixes.

## Prerequisites

Install the Bluetooth stack and build tools:

```bash
sudo apt-get update
sudo apt-get install -y bluetooth bluez libbluetooth-dev build-essential \
  nodejs npm
```

Bring the Bluetooth adapter up:

```bash
sudo hciconfig hci0 up
```

Verify the adapter is powered on:

```bash
hciconfig
```

## Install

```bash
cd /home/eberhard/Projects/TrashBin/bthome-shelly
npm install
```

## Run

BLE scanning requires root on Linux:

```bash
sudo node index.js
```

Or use the npm script:

```bash
sudo npm start
```

## Example output

```text
[2026-12-05T11:00:00.000Z] BTHome v2 advertisement
  address  : aa:bb:cc:dd:ee:ff (random)
  name     : Shelly H1
  rssi     : -47 dBm
  device   : [unencrypted, v2]
  measurements (3):
    - temperature: 21.5 °C
    - humidity: 45.2 %
    - battery: 92 %
```

Encrypted and trigger-based devices are flagged in the `device` line, e.g.
`[encrypted, trigger-based, v2]`.

## Notes

* HCI socket access requires root on Linux — run with `sudo`.
* Make sure your BTHome devices are broadcasting (they usually advertise
  continuously).
* If you see `Bluetooth adapter state: poweredOff`, run `sudo hciconfig
  hci0 up`.
* If scanning returns nothing, confirm the adapter is up and that BTHome
  devices are nearby and advertising.
* Parsing stops at the first unsupported object ID, per the BTHome v2 spec.
