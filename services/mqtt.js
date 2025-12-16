/**
 * MQTT Service
 *
 * Connects to MQTT broker and subscribes to STM32 sensor topics
 */

const mqtt = require('mqtt');
const EventEmitter = require('events');

class MQTTService extends EventEmitter {
    constructor() {
        super();
        this.client = null;
        this.connected = false;

        // Topics to subscribe (matching STM32 MQTT configuration)
        this.topics = {
            mq6: 'sensors/stm32/mq6',
            bmp280: 'sensors/stm32/bmp280',
            tsl2561: 'sensors/stm32/tsl2561',
            combined: 'sensors/stm32/combined',
            pwm: 'sensors/stm32/pwm',
            status: 'devices/stm32/status'
        };

        // Control topic for sending commands to STM32
        this.controlTopic = 'devices/stm32/control';

        this.connect();
    }

    connect() {
        const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://broker.hivemq.com:1883';
        const clientId = process.env.MQTT_CLIENT_ID || `stm32_dashboard_${Date.now()}`;

        console.log(`[MQTT] Connecting to ${brokerUrl}...`);

        this.client = mqtt.connect(brokerUrl, {
            clientId: clientId,
            clean: true,
            connectTimeout: 10000,
            reconnectPeriod: 5000
        });

        this.client.on('connect', () => {
            console.log('[MQTT] Connected to broker');
            this.connected = true;
            this.subscribeToTopics();
        });

        this.client.on('error', (err) => {
            console.error('[MQTT] Error:', err.message);
            this.connected = false;
        });

        this.client.on('close', () => {
            console.log('[MQTT] Connection closed');
            this.connected = false;
        });

        this.client.on('reconnect', () => {
            console.log('[MQTT] Reconnecting...');
        });

        this.client.on('message', (topic, message) => {
            this.handleMessage(topic, message);
        });
    }

    subscribeToTopics() {
        const topicList = Object.values(this.topics);

        this.client.subscribe(topicList, { qos: 1 }, (err, granted) => {
            if (err) {
                console.error('[MQTT] Subscribe error:', err.message);
                return;
            }
            console.log('[MQTT] Subscribed to topics:');
            granted.forEach(g => console.log(`  - ${g.topic} (QoS ${g.qos})`));
        });
    }

    handleMessage(topic, message) {
        try {
            const payload = message.toString();
            let data;

            try {
                data = JSON.parse(payload);
            } catch {
                // Not JSON, use raw string
                data = { raw: payload };
            }

            // Add server timestamp
            data.serverTimestamp = Date.now();

            // Emit event based on topic
            if (topic === this.topics.mq6) {
                this.emit('mq6', data);
            } else if (topic === this.topics.bmp280) {
                this.emit('bmp280', data);
            } else if (topic === this.topics.tsl2561) {
                this.emit('tsl2561', data);
            } else if (topic === this.topics.combined) {
                this.emit('combined', data);
            } else if (topic === this.topics.pwm) {
                this.emit('pwm', data);
            } else if (topic === this.topics.status) {
                this.emit('status', data);
            }

            // Also emit generic 'data' event
            this.emit('data', { topic, data });
        } catch (err) {
            console.error('[MQTT] Error handling message:', err.message);
        }
    }

    /**
     * Send PWM control command to STM32 (legacy single-channel)
     * @param {number} duty - Duty cycle (0-1000)
     */
    sendPWMCommand(duty) {
        if (!this.connected) {
            throw new Error('MQTT not connected');
        }

        const payload = JSON.stringify({ duty: Math.min(1000, Math.max(0, duty)) });
        this.client.publish(this.controlTopic, payload, { qos: 1 }, (err) => {
            if (err) {
                console.error('[MQTT] Error publishing control:', err.message);
            } else {
                console.log(`[MQTT] Sent PWM command: ${payload}`);
            }
        });
    }

    /**
     * Send three-channel light control command to STM32
     * @param {number} warm - Warm white (3000K) duty cycle (0-1000)
     * @param {number} neutral - Neutral white (4000K) duty cycle (0-1000)
     * @param {number} cool - Cool white (6000K) duty cycle (0-1000)
     */
    sendLightCommand(warm, neutral, cool) {
        if (!this.connected) {
            throw new Error('MQTT not connected');
        }

        const payload = JSON.stringify({
            mode: 'manual',
            warm: Math.min(1000, Math.max(0, warm)),
            neutral: Math.min(1000, Math.max(0, neutral)),
            cool: Math.min(1000, Math.max(0, cool))
        });

        this.client.publish(this.controlTopic, payload, { qos: 1 }, (err) => {
            if (err) {
                console.error('[MQTT] Error publishing light control:', err.message);
            } else {
                console.log(`[MQTT] Sent light command: ${payload}`);
            }
        });
    }

    /**
     * Set lighting mode (manual or automatic)
     * @param {string} mode - 'manual' or 'auto'
     */
    setLightMode(mode) {
        if (!this.connected) {
            throw new Error('MQTT not connected');
        }

        const payload = JSON.stringify({ mode: mode });
        this.client.publish(this.controlTopic, payload, { qos: 1 }, (err) => {
            if (err) {
                console.error('[MQTT] Error publishing mode:', err.message);
            } else {
                console.log(`[MQTT] Sent mode command: ${payload}`);
            }
        });
    }

    /**
     * Set light with brightness and color temperature preset
     * @param {number} brightness - Brightness percentage (0-100)
     * @param {string} colorTemp - Color temperature: 'warm', 'neutral', 'cool', or 'mixed'
     */
    setLightPreset(brightness, colorTemp) {
        if (!this.connected) {
            throw new Error('MQTT not connected');
        }

        const duty = Math.round(brightness * 10); // Convert 0-100% to 0-1000
        let warm = 0, neutral = 0, cool = 0;

        switch (colorTemp) {
            case 'warm':
                warm = duty;
                break;
            case 'neutral':
                neutral = duty;
                break;
            case 'cool':
                cool = duty;
                break;
            case 'mixed':
            default:
                // Equal distribution
                warm = Math.round(duty / 3);
                neutral = Math.round(duty / 3);
                cool = Math.round(duty / 3);
                break;
        }

        this.sendLightCommand(warm, neutral, cool);
    }

    isConnected() {
        return this.connected;
    }
}

// Singleton instance
module.exports = new MQTTService();
