/**
 * STM32 Dashboard Server
 *
 * Local web server that:
 * 1. Subscribes to MQTT topics from STM32 sensor station
 * 2. Stores sensor data in Firebase Firestore
 * 3. Serves a real-time dashboard
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mqttClient = require('./services/mqtt');
const firebase = require('./services/firebase');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
app.use('/api', apiRoutes);

// Serve dashboard
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// In-memory cache for latest sensor data (for quick API responses)
const sensorCache = {
    mq6: null,
    bmp280: null,
    tsl2561: null,
    status: null,
    pwm: null,
    lastUpdate: null
};

// Export cache for use in routes (/routes/api.js uses this)
module.exports.sensorCache = sensorCache;

// ---- MQTT Message Handlers → update cache & Firestore ----

mqttClient.on('mq6', async (data) => {
    console.log('[MQTT] MQ6 data received:', data);
    const now = new Date().toISOString();

    sensorCache.mq6 = { ...data, receivedAt: now };
    sensorCache.lastUpdate = now;

    if (!firebase.isInitialized()) {
        console.warn('[Firebase] Not initialized, skipping MQ6 Firestore write');
        return;
    }

    try {
        await firebase.storeSensorData('mq6', data);
    } catch (err) {
        console.error('[Firebase] Error storing MQ6 data:', err.message);
    }
});

mqttClient.on('bmp280', async (data) => {
    console.log('[MQTT] BMP280 data received:', data);
    const now = new Date().toISOString();

    sensorCache.bmp280 = { ...data, receivedAt: now };
    sensorCache.lastUpdate = now;

    if (!firebase.isInitialized()) {
        console.warn('[Firebase] Not initialized, skipping BMP280 Firestore write');
        return;
    }

    try {
        await firebase.storeSensorData('bmp280', data);
    } catch (err) {
        console.error('[Firebase] Error storing BMP280 data:', err.message);
    }
});

mqttClient.on('tsl2561', async (data) => {
    console.log('[MQTT] TSL2561 data received:', data);
    const now = new Date().toISOString();

    sensorCache.tsl2561 = { ...data, receivedAt: now };
    sensorCache.lastUpdate = now;

    if (!firebase.isInitialized()) {
        console.warn('[Firebase] Not initialized, skipping TSL2561 Firestore write');
        return;
    }

    try {
        await firebase.storeSensorData('tsl2561', data);
    } catch (err) {
        console.error('[Firebase] Error storing TSL2561 data:', err.message);
    }
});

mqttClient.on('status', async (data) => {
    console.log('[MQTT] Status received:', data);
    const now = new Date().toISOString();

    sensorCache.status = { ...data, receivedAt: now };

    if (!firebase.isInitialized()) {
        console.warn('[Firebase] Not initialized, skipping status Firestore write');
        return;
    }

    try {
        await firebase.storeStatus(data);
    } catch (err) {
        console.error('[Firebase] Error storing status:', err.message);
    }
});

mqttClient.on('pwm', async (data) => {
    console.log('[MQTT] PWM data received:', data);
    const now = new Date().toISOString();

    sensorCache.pwm = { ...data, receivedAt: now };
    sensorCache.lastUpdate = now;
});

mqttClient.on('combined', async (data) => {
    console.log('[MQTT] Combined data received:', data);
    const now = new Date().toISOString();

    sensorCache.lastUpdate = now;

    if (data.mq6) {
        sensorCache.mq6 = { ...data.mq6, receivedAt: now };
    }
    if (data.bmp280) {
        sensorCache.bmp280 = { ...data.bmp280, receivedAt: now };
    }

    if (!firebase.isInitialized()) {
        console.warn('[Firebase] Not initialized, skipping combined Firestore write');
        return;
    }

    try {
        await firebase.storeCombinedData(data);
    } catch (err) {
        console.error('[Firebase] Error storing combined data:', err.message);
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`[Server] Dashboard running at http://localhost:${PORT}`);
    console.log('[Server] Waiting for MQTT messages from STM32...');
    console.log(`[Server] Firebase initialized: ${firebase.isInitialized()}`);
});
