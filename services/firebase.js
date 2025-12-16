/**
 * Firebase/Firestore Service (Node backend)
 *
 * Handles storing sensor data in Cloud Firestore
 */

const admin = require('firebase-admin');
const path = require('path');
require('dotenv').config(); // load .env (safe to call multiple times)

class FirebaseService {
    constructor() {
        this.db = null;
        this.initialized = false;
        this.initialize();
    }

    initialize() {
        if (this.initialized) {
            return;
        }

        try {
            const projectId =
                process.env.FIREBASE_PROJECT_ID || 'smart-lighting-b5a83';
            const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

            if (!projectId) {
                console.warn('[Firebase] No FIREBASE_PROJECT_ID set. Offline mode.');
                return;
            }

            let credential;

            if (serviceAccountPath) {
                const resolvedPath = path.resolve(serviceAccountPath);
                console.log(
                    '[Firebase] Initializing Firestore with project ID:',
                    projectId
                );
                console.log('[Firebase] Using service account file:', resolvedPath);

                const serviceAccount = require(resolvedPath);
                credential = admin.credential.cert(serviceAccount);
            } else {
                console.warn(
                    '[Firebase] FIREBASE_SERVICE_ACCOUNT_PATH not set. ' +
                    'Trying application default credentials (GCP only)...'
                );
                credential = admin.credential.applicationDefault();
            }

            if (admin.apps.length === 0) {
                admin.initializeApp({
                    credential,
                    projectId
                });
            }

            this.db = admin.firestore();
            this.initialized = true;
            console.log('[Firebase] Firestore initialized successfully');
        } catch (err) {
            console.error('[Firebase] Initialization error:', err.message);
            this.db = null;
            this.initialized = false;
            console.warn(
                '[Firebase] Running in offline mode - data will not be persisted'
            );
        }
    }

    isInitialized() {
        return this.initialized;
    }

    /**
     * Store sensor data with timestamp
     * @param {string} sensorType - 'mq6' or 'bmp280'
     * @param {object} data - Sensor data from MQTT
     */
    async storeSensorData(sensorType, data) {
        if (!this.initialized || !this.db) return null;

        const collection = `sensors_${sensorType}`;
        const docData = {
            ...data,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            date: new Date().toISOString().split('T')[0]
        };

        const docRef = await this.db.collection(collection).add(docData);

        // Also update the 'latest' document for quick access
        await this.db.collection('latest').doc(sensorType).set({
            ...data,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return docRef.id;
    }

    /**
     * Store combined sensor data
     * @param {object} data - Combined sensor data from MQTT
     */
    async storeCombinedData(data) {
        if (!this.initialized || !this.db) return null;

        const docData = {
            ...data,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            date: new Date().toISOString().split('T')[0]
        };

        const docRef = await this.db.collection('sensors_combined').add(docData);

        // Update latest for both sensors if present
        if (data.mq6) {
            await this.db.collection('latest').doc('mq6').set({
                ...data.mq6,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        if (data.bmp280) {
            await this.db.collection('latest').doc('bmp280').set({
                ...data.bmp280,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }

        return docRef.id;
    }

    /**
     * Store device status
     * @param {object} data - Status data from MQTT
     */
    async storeStatus(data) {
        if (!this.initialized || !this.db) return null;

        await this.db.collection('latest').doc('status').set({
            ...data,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return 'status';
    }

    /**
     * Get latest sensor readings
     */
    async getLatestReadings() {
        if (!this.initialized || !this.db) return null;

        const latest = {};
        const docs = await this.db.collection('latest').get();

        docs.forEach(doc => {
            latest[doc.id] = doc.data();
        });

        return latest;
    }

    /**
     * Get sensor history for a specific sensor
     * @param {string} sensorType - 'mq6' or 'bmp280'
     * @param {number} limit - Number of records to fetch
     */
    async getSensorHistory(sensorType, limit = 100) {
        if (!this.initialized || !this.db) return [];

        const collection = `sensors_${sensorType}`;
        const snapshot = await this.db
            .collection(collection)
            .orderBy('createdAt', 'desc')
            .limit(limit)
            .get();

        const data = [];
        snapshot.forEach(doc => {
            const docData = doc.data();
            data.push({
                id: doc.id,
                ...docData,
                createdAt: docData.createdAt?.toDate?.()?.toISOString() || null
            });
        });

        // Return in chronological order
        return data.reverse();
    }

    /**
     * Get sensor data for a specific date range
     * @param {string} sensorType - 'mq6' or 'bmp280'
     * @param {Date} startDate - Start date
     * @param {Date} endDate - End date
     */
    async getSensorDataByDateRange(sensorType, startDate, endDate) {
        if (!this.initialized || !this.db) return [];

        const collection = `sensors_${sensorType}`;
        const snapshot = await this.db
            .collection(collection)
            .where('createdAt', '>=', startDate)
            .where('createdAt', '<=', endDate)
            .orderBy('createdAt', 'asc')
            .get();

        const data = [];
        snapshot.forEach(doc => {
            const docData = doc.data();
            data.push({
                id: doc.id,
                ...docData,
                createdAt: docData.createdAt?.toDate?.()?.toISOString() || null
            });
        });

        return data;
    }

    /**
     * Get aggregated statistics for a sensor
     * @param {string} sensorType - 'mq6' or 'bmp280'
     * @param {string} date - Date string (YYYY-MM-DD)
     */
    async getDailyStats(sensorType, date) {
        if (!this.initialized || !this.db) return null;

        const collection = `sensors_${sensorType}`;
        const snapshot = await this.db
            .collection(collection)
            .where('date', '==', date)
            .get();

        if (snapshot.empty) return null;

        const values = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            if (sensorType === 'mq6' && data.gas_ppm !== undefined) {
                values.push(data.gas_ppm);
            } else if (sensorType === 'bmp280' && data.temp_c !== undefined) {
                values.push(data.temp_c);
            }
        });

        if (values.length === 0) return null;

        return {
            count: values.length,
            min: Math.min(...values),
            max: Math.max(...values),
            avg: values.reduce((a, b) => a + b, 0) / values.length
        };
    }
}

// Singleton instance
module.exports = new FirebaseService();
