import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
    mongoose.set('strictQuery', true);

    try {
        await mongoose.connect(env.mongoUri, {
            serverSelectionTimeoutMS: 10000,
        });

        console.log('MongoDB connected');
    } catch (error) {
        if (env.isProduction) {
            console.error('MongoDB connection failed:', error.name);
        } else {
            console.error('MongoDB connection details:', {
                name: error.name,
                message: error.message,
                servers: error.reason?.servers
                    ? [...error.reason.servers.entries()].map(([host, server]) => ({
                        host,
                        type: server.type,
                        error: server.error?.message,
                    }))
                    : 'No server details available',
            });
        }

        throw error;
    }
}

export async function disconnectDatabase() {
    await mongoose.disconnect();
}

export function isDatabaseReady() {
    return mongoose.connection.readyState === 1;
}