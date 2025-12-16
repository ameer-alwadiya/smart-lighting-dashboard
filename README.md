# Smart Lighting Dashboard

A real-time IoT dashboard and control system for STM32-based smart lighting. This Node.js web server receives sensor data via MQTT, stores it in Firebase Firestore, and provides a responsive web interface for monitoring and controlling smart LED lighting.

## Features

- **Real-time Sensor Monitoring**
  - MQ6 Gas Sensor (PPM and voltage readings)
  - BMP280 Environment Sensor (temperature and pressure)
  - TSL2561 Light Sensor (lux and raw channel values)

- **Smart Light Control**
  - Three-channel LED control (Warm 3000K, Neutral 4000K, Cool 6000K)
  - Manual brightness control with individual channel sliders
  - Quick presets for common lighting scenarios
  - Automatic mode based on ambient light and temperature

- **Data Visualization**
  - Live-updating charts using Chart.js
  - Historical sensor data graphs
  - System status indicators

- **Cloud Storage**
  - Firebase Firestore integration for data persistence
  - Historical data retrieval and statistics

## Architecture

```
STM32 MCU ──(MQTT)──> Node.js Server ──> Web Dashboard
                           │
                           └──> Firebase Firestore
```

## Prerequisites

- Node.js 16.x or higher
- MQTT Broker (default: HiveMQ public broker)
- Firebase project with Firestore (optional, for data persistence)

## Installation

1. Clone the repository and navigate to the webserver directory:
   ```bash
   cd webserver
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file based on the example:
   ```bash
   cp .env.example .env
   ```

4. Configure your environment variables in `.env`:
   ```env
   # MQTT Broker Configuration
   MQTT_BROKER_URL=mqtt://broker.hivemq.com:1883
   MQTT_CLIENT_ID=stm32_dashboard_server

   # Firebase Configuration (optional)
   FIREBASE_PROJECT_ID=your-project-id
   FIREBASE_SERVICE_ACCOUNT_PATH=./firebase-service-account.json

   # Server Configuration
   PORT=3000
   ```

5. (Optional) For Firebase integration, download your service account key:
   - Go to Firebase Console > Project Settings > Service Accounts
   - Click "Generate New Private Key"
   - Save the file as `firebase-service-account.json` in the webserver directory

## Usage

### Start the server

```bash
npm start
```

For development with auto-reload:
```bash
npm run dev
```

The dashboard will be available at `http://localhost:3000`

## MQTT Topics

### Subscribed Topics (from STM32)

| Topic | Description | Payload Example |
|-------|-------------|-----------------|
| `sensors/stm32/mq6` | MQ6 gas sensor data | `{"gas_ppm": 150, "voltage_mv": 1250}` |
| `sensors/stm32/bmp280` | BMP280 environment data | `{"temp_c": 25.5, "pressure_hpa": 1013.25}` |
| `sensors/stm32/tsl2561` | TSL2561 light sensor data | `{"lux": 500, "ch0": 1200, "ch1": 400}` |
| `sensors/stm32/pwm` | Current PWM/LED status | `{"warm": 500, "neutral": 300, "cool": 200, "mode": "manual"}` |
| `sensors/stm32/combined` | Combined sensor data | `{"mq6": {...}, "bmp280": {...}}` |
| `devices/stm32/status` | Device status | `{"mq6_status": "OK", "timestamp": 12345}` |

### Published Topics (to STM32)

| Topic | Description | Payload Example |
|-------|-------------|-----------------|
| `devices/stm32/control` | Light control commands | `{"mode": "manual", "warm": 500, "neutral": 300, "cool": 200}` |

## API Endpoints

### Status

- `GET /api/status` - Server and connection status

### Sensor Data

- `GET /api/sensors/latest` - Latest sensor readings from cache
- `GET /api/sensors/mq6?limit=100` - MQ6 sensor data with history
- `GET /api/sensors/bmp280?limit=100` - BMP280 sensor data with history
- `GET /api/sensors/history?limit=50` - Historical data for all sensors
- `GET /api/sensors/stats?date=YYYY-MM-DD` - Daily statistics

### Light Control

- `POST /api/control/pwm` - Set PWM duty cycle (0-1000)
  ```json
  { "duty": 500 }
  ```

- `POST /api/control/brightness` - Set brightness percentage (0-100)
  ```json
  { "percent": 50 }
  ```

- `POST /api/control/light` - Set individual channel values (0-1000)
  ```json
  { "warm": 500, "neutral": 300, "cool": 200 }
  ```

- `POST /api/control/mode` - Set lighting mode
  ```json
  { "mode": "manual" }
  ```
  or
  ```json
  { "mode": "auto" }
  ```

- `POST /api/control/preset` - Apply a lighting preset
  ```json
  { "brightness": 70, "colorTemp": "warm" }
  ```
  Color temperatures: `warm`, `neutral`, `cool`, `mixed`

## Project Structure

```
webserver/
├── server.js           # Main server entry point
├── package.json        # Dependencies and scripts
├── .env.example        # Environment variables template
├── public/
│   └── index.html      # Dashboard web interface
├── routes/
│   └── api.js          # REST API endpoints
└── services/
    ├── mqtt.js         # MQTT client service
    └── firebase.js     # Firebase/Firestore service
```

## Dependencies

- **express** - Web server framework
- **mqtt** - MQTT client for sensor communication
- **firebase-admin** - Firebase Admin SDK for Firestore
- **cors** - Cross-origin resource sharing
- **dotenv** - Environment variable management

