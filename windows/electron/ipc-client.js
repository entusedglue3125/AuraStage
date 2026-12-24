'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

function defaultConfigDir() {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || os.homedir();
    return path.join(base, 'aurastage');
  }
  return path.join(os.homedir(), '.config', 'aurastage');
}

function discoverWindowsIpcPort(defaultPort = 8766, configDir = defaultConfigDir()) {
  const envPort = process.env.AURASTAGE_IPC_PORT;
  if (envPort) {
    const parsed = Number.parseInt(envPort, 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      return parsed;
    }
  }
  const portFile = path.join(configDir, 'ipc.port');
  try {
    if (fs.existsSync(portFile)) {
      const raw = fs.readFileSync(portFile, 'utf8').trim();
      const val = Number.parseInt(raw, 10);
      if (Number.isInteger(val) && val >= 1 && val <= 65535) {
        return val;
      }
    }
  } catch {
    // ignore read errors and fall back to default port
  }
  return defaultPort;
}

function clampVolume(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0.0, Math.min(1.0, num));
}

class AuraStageIpcClient {
  constructor(opts = {}) {
    this.configDir = opts.configDir || defaultConfigDir();
    this.host = opts.host || process.env.AURASTAGE_IPC_HOST || '127.0.0.1';
    this.explicitPort = opts.port !== undefined ? Number(opts.port) : null;
    this.timeoutMs = Number(opts.timeoutMs || 600);
  }

  getPort() {
    if (this.explicitPort && Number.isInteger(this.explicitPort)) {
      return this.explicitPort;
    }
    return discoverWindowsIpcPort(8766, this.configDir);
  }

  isPortOpen(timeoutMs = 150) {
    return new Promise(resolve => {
      const sock = net.createConnection({ host: this.host, port: this.getPort() });
      let settled = false;
      const done = val => {
        if (settled) return;
        settled = true;
        try {
          sock.destroy();
        } catch {
          // ignore
        }
        resolve(val);
      };
      sock.setTimeout(timeoutMs);
      sock.once('connect', () => done(true));
      sock.once('timeout', () => done(false));
      sock.once('error', () => done(false));
    });
  }

  sendRequest(action, payload = undefined) {
    return new Promise(resolve => {
      const reqObj = { action };
      if (payload !== undefined && payload !== null) {
        reqObj.payload = payload;
      }
      const sock = net.createConnection({ host: this.host, port: this.getPort() });
      const chunks = [];
      let settled = false;

      const finish = result => {
        if (settled) return;
        settled = true;
        try {
          sock.destroy();
        } catch {
          // ignore
        }
        resolve(result);
      };

      sock.setTimeout(this.timeoutMs);
      sock.once('connect', () => {
        try {
          sock.end(Buffer.from(JSON.stringify(reqObj), 'utf8'));
        } catch (err) {
          finish({ status: 'error', data: String(err) });
        }
      });
      sock.on('data', chunk => chunks.push(chunk));
      sock.once('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) {
          finish({ status: 'error', data: 'Empty response' });
          return;
        }
        try {
          finish(JSON.parse(raw));
        } catch (err) {
          finish({ status: 'error', data: `Invalid JSON: ${String(err)}` });
        }
      });
      sock.once('timeout', () => finish({ status: 'error', data: 'IPC timeout' }));
      sock.once('error', err => finish({ status: 'error', data: String(err) }));
    });
  }

  async getState() {
    const resp = await this.sendRequest('get_state');
    return resp && resp.status === 'ok' ? resp.data || null : null;
  }

  async getLyrics() {
    const resp = await this.sendRequest('get_lyrics');
    return resp && resp.status === 'ok' && resp.data ? resp.data : {};
  }

  async getBeat() {
    const resp = await this.sendRequest('get_beat');
    if (resp && resp.status === 'ok' && resp.data && typeof resp.data === 'object') {
      return resp.data;
    }
    return {
      amplitude: 0.0,
      bass: 0.0,
      mid: 0.0,
      treble: 0.0,
      beat_env: 0.0,
      active_capture: false,
    };
  }

  async getDiagnostics() {
    const resp = await this.sendRequest('get_diagnostics');
    return resp && resp.status === 'ok' && resp.data && typeof resp.data === 'object' ? resp.data : null;
  }

  async getWeather() {
    const resp = await this.sendRequest('get_weather');
    return resp && resp.status === 'ok' ? resp.data || null : null;
  }

  async saveSettings(settings) {
    const resp = await this.sendRequest('save_settings', settings);
    return Boolean(resp && resp.status === 'ok');
  }

  async playerAction(action) {
    const resp = await this.sendRequest('player_action', action);
    return Boolean(resp && resp.status === 'ok');
  }

  async setPosition(positionSeconds) {
    const pos = Number(positionSeconds);
    if (!Number.isFinite(pos)) return false;
    const target = Math.max(0.0, pos);
    const resp = await this.sendRequest('set_position', target);
    return Boolean(resp && resp.status === 'ok');
  }

  async seek(offsetUs) {
    return this.seekDelta(Number(offsetUs) / 1_000_000.0);
  }

  async seekDelta(deltaSeconds) {
    const delta = Number(deltaSeconds);
    if (!Number.isFinite(delta)) return false;
    const resp = await this.sendRequest('seek_delta', delta);
    return Boolean(resp && resp.status === 'ok');
  }

  async setVolume(volume) {
    const clamped = clampVolume(volume);
    if (clamped === null) return false;
    const resp = await this.sendRequest('set_volume', clamped);
    return Boolean(resp && resp.status === 'ok');
  }
}

module.exports = {
  AuraStageIpcClient,
  clampVolume,
  defaultConfigDir,
  discoverWindowsIpcPort,
};
