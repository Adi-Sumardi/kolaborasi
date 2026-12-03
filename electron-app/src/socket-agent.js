const { io } = require('socket.io-client');
const { app } = require('electron');

let socket = null;
let onConfigCallback = null;

function connect(serverUrl, token) {
  if (!serverUrl || !token) {
    console.log('[Socket] Missing serverUrl or token');
    return null;
  }

  if (socket?.connected) return socket;

  // Disconnect old socket if exists
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  socket = io(serverUrl, {
    auth: { token, source: 'desktop-agent', version: app.getVersion() },
    path: '/socket.io/',
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 30000
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected to server');
  });

  socket.on('disconnect', (reason) => {
    console.log('[Socket] Disconnected:', reason);
  });

  socket.on('connect_error', (err) => {
    console.log('[Socket] Connection error:', err.message);
  });

  // Listen for config changes from server (fps, quality)
  socket.on('agent:config', (config) => {
    console.log('[Socket] Received config:', config);
    if (onConfigCallback) {
      onConfigCallback(config);
    }
  });

  return socket;
}

function disconnect() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

function getSocket() {
  return socket;
}

function emitScreenshot(buffer) {
  if (socket?.connected) {
    socket.emit('agent:screenshot', buffer);
  }
}

function emitIdle() {
  if (socket?.connected) {
    socket.emit('activity:idle');
  }
}

function emitActive() {
  if (socket?.connected) {
    socket.emit('activity:active');
  }
}

function emitClockIn(mood) {
  if (socket?.connected) {
    socket.emit('worksession:clock-in', { source: 'electron', mood });
  }
}

function emitClockOut() {
  if (socket?.connected) {
    socket.emit('worksession:clock-out');
  }
}

// Kirim segmen pemakaian aplikasi. Return false bila offline (data tetap
// diantrekan di app-tracker). ack(true) hanya bila server sudah menyimpan.
function emitAppActivity(segments, ack) {
  if (!socket?.connected) return false;
  socket.timeout(15000).emit('agent:app-activity', { segments }, (err, res) => {
    ack(!err && res?.ok === true);
  });
  return true;
}

function emitCurrentApp(cur) {
  if (socket?.connected) {
    socket.emit('agent:current-app', cur);
  }
}

function onConfig(callback) {
  onConfigCallback = callback;
}

module.exports = {
  connect,
  disconnect,
  getSocket,
  emitScreenshot,
  emitIdle,
  emitActive,
  emitClockIn,
  emitClockOut,
  emitAppActivity,
  emitCurrentApp,
  onConfig
};
