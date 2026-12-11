import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

// In automated tests limits are effectively off, except in files that set RATE_LIMITS_STRICT=1.
const relaxed = env.isTest && !env.strictRateLimits;

const make = (limit, windowMs, message, byUser = false) =>
    rateLimit({
        windowMs,
        limit: relaxed ? 1_000_000 : limit,
        standardHeaders: 'draft-7',
        legacyHeaders: false,

        // Limiters that run after requireAuth count per account,
        // so one student cannot exhaust a shared campus IP.
        ...(byUser
            ? {
                keyGenerator: (req) => `user:${req.user?._id ?? 'anon'}`,
            }
            : {}),

        message: { success: false, message },
    });

const MIN = 60 * 1000;

export const limits = {
    global: make(
        300,
        15 * MIN,
        'Too many requests. Please wait a few minutes and try again.'
    ),

    login: make(
        20,
        15 * MIN,
        'Too many login attempts. Please wait 15 minutes and try again.'
    ),

    register: make(
        10,
        60 * MIN,
        'Too many accounts created from this network. Please try again later.'
    ),

    refresh: make(
        120,
        15 * MIN,
        'Too many session refreshes. Please wait and try again.'
    ),

    password: make(
        10,
        15 * MIN,
        'Too many attempts. Please wait 15 minutes and try again.',
        true
    ),

    messageSend: make(
        20,
        MIN,
        'You are sending messages too quickly. Please slow down.',
        true
    ),

    otpGenerate: make(
        10,
        15 * MIN,
        'Too many code requests. Please wait and try again.',
        true
    ),

    otpVerify: make(
        15,
        15 * MIN,
        'Too many code attempts. Please wait and try again.',
        true
    ),

    wantedCreate: make(
        5,
        60 * MIN,
        'You are posting too quickly. Please try again later.',
        true
    ),

    wantedRespond: make(
        20,
        60 * MIN,
        'You are responding too quickly. Please try again later.',
        true
    ),

    borrowRequest: make(
        30,
        60 * MIN,
        'Too many borrow requests. Please try again later.',
        true
    ),

    itemWrite: make(
        40,
        60 * MIN,
        'Too many changes. Please try again later.',
        true
    ),

    wishlist: make(
        120,
        15 * MIN,
        'Too many changes. Please try again later.',
        true
    ),

    notifications: make(
        240,
        15 * MIN,
        'Too many requests. Please try again later.',
        true
    ),

    report: make(
        10,
        60 * MIN,
        'Too many reports. Please try again later.',
        true
    ),

    publicStats: make(
        60,
        15 * MIN,
        'Too many requests. Please try again later.'
    ),
};