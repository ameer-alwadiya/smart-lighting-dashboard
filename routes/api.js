/**
 * API Routes
 *
 * REST endpoints for the dashboard
 */

const express = require('express');
const router = express.Router();
const firebase = require('../services/firebase');
const mqtt = require('../services/mqtt');

// Get sensor cache from main server module
const getCache = () => {
    try {
        return require('../server').sensorCache;
    } catch {
        return { mq6: null, bmp280: null, status: null, pwm: null, lastUpdate: null };
    }
};

/**
 * GET /api/status
 * Server and connection status
 */
router.get('/status', (req, res) => {
    res.json({
        server: 'running',
        mqtt: mqtt.isConnected(),
        firebase: firebase.isInitialized(),
        timestamp: new Date().toISOString()
    });
});

/**
 * GET /api/sensors/latest
 * Get latest sensor readings from cache
 */
router.get('/sensors/latest', (req, res) => {
    const cache = getCache();
    res.json({
        mq6: cache.mq6,
        bmp280: cache.bmp280,
        tsl2561: cache.tsl2561,
        status: cache.status,
        pwm: cache.pwm,
        lastUpdate: cache.lastUpdate
    });
});

/**
 * GET /api/sensors/mq6
 * Get MQ6 sensor data
 */
router.get('/sensors/mq6', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit, 10) || 100;
        const history = await firebase.getSensorHistory('mq6', limit);
        const cache = getCache();

        res.json({
            latest: cache.mq6,
            history
        });
    } catch (err) {
        console.error('[API] /sensors/mq6 error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/sensors/bmp280
 * Get BMP280 sensor data
 */
router.get('/sensors/bmp280', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit, 10) || 100;
        const history = await firebase.getSensorHistory('bmp280', limit);
        const cache = getCache();

        res.json({
            latest: cache.bmp280,
            history
        });
    } catch (err) {
        console.error('[API] /sensors/bmp280 error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/sensors/history
 * Get historical data for both sensors
 */
router.get('/sensors/history', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit, 10) || 50;

        const [mq6History, bmp280History] = await Promise.all([
            firebase.getSensorHistory('mq6', limit),
            firebase.getSensorHistory('bmp280', limit)
        ]);

        res.json({
            mq6: mq6History,
            bmp280: bmp280History
        });
    } catch (err) {
        console.error('[API] /sensors/history error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /api/sensors/stats
 * Get daily statistics
 */
router.get('/sensors/stats', async (req, res) => {
    try {
        const date = req.query.date || new Date().toISOString().split('T')[0];

        const [mq6Stats, bmp280Stats] = await Promise.all([
            firebase.getDailyStats('mq6', date),
            firebase.getDailyStats('bmp280', date)
        ]);

        res.json({
            date,
            mq6: mq6Stats,
            bmp280: bmp280Stats
        });
    } catch (err) {
        console.error('[API] /sensors/stats error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/control/pwm
 * Send PWM control command to STM32
 */
router.post('/control/pwm', (req, res) => {
    try {
        const { duty } = req.body;

        if (duty === undefined || typeof duty !== 'number') {
            return res.status(400).json({ error: 'duty (number 0-1000) is required' });
        }

        if (duty < 0 || duty > 1000) {
            return res.status(400).json({ error: 'duty must be between 0 and 1000' });
        }

        mqtt.sendPWMCommand(duty);

        res.json({
            success: true,
            message: `PWM command sent: duty=${duty}`,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[API] /control/pwm error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/control/brightness
 * Send brightness control (0-100%) to STM32 (legacy - applies to all channels)
 */
router.post('/control/brightness', (req, res) => {
    try {
        const { percent } = req.body;

        if (percent === undefined || typeof percent !== 'number') {
            return res.status(400).json({ error: 'percent (number 0-100) is required' });
        }

        if (percent < 0 || percent > 100) {
            return res.status(400).json({ error: 'percent must be between 0 and 100' });
        }

        // Convert percentage to duty (0-1000)
        const duty = Math.round(percent * 10);
        mqtt.sendPWMCommand(duty);

        res.json({
            success: true,
            message: `Brightness set to ${percent}%`,
            duty,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[API] /control/brightness error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/control/light
 * Send three-channel light control command
 * Body: { warm: 0-1000, neutral: 0-1000, cool: 0-1000 }
 */
router.post('/control/light', (req, res) => {
    try {
        const { warm, neutral, cool } = req.body;

        // Validate at least one channel is provided
        if (warm === undefined && neutral === undefined && cool === undefined) {
            return res.status(400).json({
                error: 'At least one channel (warm, neutral, cool) is required'
            });
        }

        // Use current values for missing channels (default to 0)
        const warmVal = Math.min(1000, Math.max(0, warm || 0));
        const neutralVal = Math.min(1000, Math.max(0, neutral || 0));
        const coolVal = Math.min(1000, Math.max(0, cool || 0));

        mqtt.sendLightCommand(warmVal, neutralVal, coolVal);

        res.json({
            success: true,
            message: 'Light command sent',
            warm: warmVal,
            neutral: neutralVal,
            cool: coolVal,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[API] /control/light error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/control/mode
 * Set lighting mode (manual or auto)
 * Body: { mode: 'manual' | 'auto' }
 */
router.post('/control/mode', (req, res) => {
    try {
        const { mode } = req.body;

        if (!mode || (mode !== 'manual' && mode !== 'auto')) {
            return res.status(400).json({
                error: 'mode must be "manual" or "auto"'
            });
        }

        mqtt.setLightMode(mode);

        res.json({
            success: true,
            message: `Light mode set to ${mode}`,
            mode,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[API] /control/mode error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/control/preset
 * Set light with brightness and color temperature preset
 * Body: { brightness: 0-100, colorTemp: 'warm' | 'neutral' | 'cool' | 'mixed' }
 */
router.post('/control/preset', (req, res) => {
    try {
        const { brightness, colorTemp } = req.body;

        if (brightness === undefined || typeof brightness !== 'number') {
            return res.status(400).json({ error: 'brightness (number 0-100) is required' });
        }

        if (brightness < 0 || brightness > 100) {
            return res.status(400).json({ error: 'brightness must be between 0 and 100' });
        }

        const validTemps = ['warm', 'neutral', 'cool', 'mixed'];
        if (!colorTemp || !validTemps.includes(colorTemp)) {
            return res.status(400).json({
                error: 'colorTemp must be one of: warm, neutral, cool, mixed'
            });
        }

        mqtt.setLightPreset(brightness, colorTemp);

        res.json({
            success: true,
            message: `Light preset set: ${brightness}% ${colorTemp}`,
            brightness,
            colorTemp,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[API] /control/preset error:', err.message);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
