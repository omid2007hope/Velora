// SPDX-License-Identifier: LicenseRef-Velora-Proprietary-2.0
/*
 * Copyright (c) 2026 Omid Teimory. All Rights Reserved.
 *
 * PROPRIETARY SOURCE-AVAILABLE SOFTWARE — NOT OPEN SOURCE.
 * Permission to view, clone, or compile this file is granted strictly on the
 * condition precedent of full compliance with the root ./LICENSE file.
 * Copying snippets, modifying, creating derivative works, redistributing,
 * commercial/SaaS use, and AI/ML training (reserved under EU Directive
 * 2019/790 Art. 4(3) and § 42h(6) Austrian UrhG) are strictly prohibited.
 * Removal or alteration of this notice violates 17 U.S.C. § 1202 and § 90d UrhG.
 */

const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const StoreOwner = require('../model/storeOwner');
const Store = require('../model/Store');
const BaseService = require('./BaseService');
const { sendEmail } = require('../utils/mailer');
const { getEnvConfig } = require('../config/env');
const { createHttpError } = require('../utils/httpError');
const logger = require('../utils/logger');

const SALT_ROUNDS = 12;

module.exports = new (class StoreOwnerService extends BaseService {
  // ─── Private Helpers ────────────────────────────────────────────────────────

  /** Generates a secure random hex token and its expiry date. */
  _generateToken(hoursValid = 24) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + hoursValid * 60 * 60 * 1000);
    return { token, expires };
  }

  /** Builds a frontend deep-link for seller email actions (verify, reset). */
  _buildClientLink(pathname, token) {
    const { primaryClientUrl } = getEnvConfig();
    return `${primaryClientUrl.replace(/\/$/, '')}${pathname}?token=${token}&authView=seller`;
  }

  /** Maps a raw Mongoose StoreOwner document to a safe public shape. */
  _mapStoreOwner(storeOwner) {
    if (!storeOwner) return null;
    const name = storeOwner.fullName || storeOwner.storeOwnerName || '';
    const email = storeOwner.email || storeOwner.storeOwnerEmailAddress || '';
    return {
      _id: storeOwner._id,
      fullName: name,
      email,
      storeOwnerName: name,
      storeOwnerEmailAddress: email,
      isEmailVerified: !!storeOwner.isEmailVerified,
    };
  }

  // ─── Auth ────────────────────────────────────────────────────────────────────

  /**
   * Registers a new store owner (seller).
   * - If the email already exists, returns the existing record (idempotent).
   * - On success, sends a verification email (non-blocking).
   */
  async registerStoreOwner(payload = {}) {
    const fullName = (payload.fullName || payload.storeOwnerName || '').trim();
    const email = (payload.email || payload.storeOwnerEmailAddress || '').trim().toLowerCase();
    const password = payload.password || payload.storeOwnerPassword;

    if (!email || !password) {
      throw createHttpError(400, 'Email and password are required');
    }

    // Check for existing account before hashing — avoids wasted bcrypt work.
    const existingStoreOwner = await this.model
      .findOne({ email })
      .lean();

    if (existingStoreOwner) {
      return {
        source: 'database',
        existed: true,
        data: this._mapStoreOwner(existingStoreOwner),
      };
    }

    const savedStoreOwner = await this.createObject({
      fullName,
      email,
      password: await bcrypt.hash(password, SALT_ROUNDS),
    });

    // Send verification email. Failure is non-fatal — account is still created.
    let emailVerificationToken;
    try {
      const { token, expires } = this._generateToken(24);

      await this.update(
        { _id: savedStoreOwner._id },
        { emailVerificationToken: token, emailVerificationExpires: expires },
      );

      const verificationLink = this._buildClientLink('/verify-email', token);

      await sendEmail({
        to: savedStoreOwner.email,
        subject: 'Verify your Velora seller account',
        text: `Welcome to Velora! Confirm your seller email by visiting: ${verificationLink}`,
        html: `<p>Welcome to Velora!</p><p>Please confirm your seller email by clicking the link below:</p><p><a href="${verificationLink}">Verify email</a></p><p>This link expires in 24 hours.</p>`,
      });

      // Only expose the raw token in non-production (for testing/dev).
      emailVerificationToken =
        process.env.NODE_ENV === 'production' ? undefined : token;
    } catch (_error) {
      emailVerificationToken = undefined;
    }

    return {
      source: 'created',
      existed: false,
      data: this._mapStoreOwner(savedStoreOwner),
      emailSent: !!emailVerificationToken,
      emailVerificationToken,
    };
  }

  /**
   * Authenticates a store owner by email and password.
   * Returns { authenticated: false } for any credential mismatch
   * to avoid leaking whether the email exists.
   */
  async loginStoreOwner(payload = {}) {
    const email = (payload.email || payload.storeOwnerEmailAddress || '').trim().toLowerCase();
    const password = payload.password || payload.storeOwnerPassword;

    if (!email || !password) {
      return { authenticated: false };
    }

    const storeOwner = await this.model
      .findOne({ email })
      .select('+password')
      .lean();

    if (!storeOwner || !storeOwner.password) {
      return { authenticated: false };
    }

    const isPasswordValid = await bcrypt.compare(password, storeOwner.password);
    if (!isPasswordValid) {
      return { authenticated: false };
    }

    if (!process.env.JWT_SECRET) {
      throw createHttpError(500, 'JWT_SECRET is not set');
    }

    const store = await Store.findOne({ ownerOfStore: storeOwner._id }).lean();

    const base = {
      sub: storeOwner._id.toString(),
      email: storeOwner.email,
      role: 'seller',
      storeId: store?._id ? store._id.toString() : null,
      storeName: store?.storeName || null,
    };

    return {
      authenticated: true,
      data: this._mapStoreOwner(storeOwner),
      token: jwt.sign(
        { ...base, tokenType: 'access' },
        process.env.JWT_SECRET,
        { expiresIn: '15m' },
      ),
      refreshToken: jwt.sign(
        { ...base, tokenType: 'refresh' },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '7d' },
      ),
    };
  }

  /**
   * Verifies a refresh token and issues a new short-lived access token.
   * Throws 401 on any token problem (expired, wrong type, tampered).
   */
  async refreshAccessToken(refreshToken) {
    if (!process.env.JWT_REFRESH_SECRET) {
      throw createHttpError(500, 'JWT_REFRESH_SECRET is not set');
    }

    const payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);

    if (payload.tokenType !== 'refresh') {
      throw createHttpError(401, 'Invalid token type');
    }

    const store = await Store.findOne({ ownerOfStore: payload.sub }).lean();

    return jwt.sign(
      {
        sub: payload.sub,
        email: payload.email,
        role: payload.role,
        storeId: store?._id ? store._id.toString() : (payload.storeId || null),
        storeName: store?.storeName || payload.storeName || null,
        tokenType: 'access',
      },
      process.env.JWT_SECRET,
      { expiresIn: '15m' },
    );
  }

  // ─── Email Verification ──────────────────────────────────────────────────────

  /**
   * Sends (or re-sends) an email verification link.
   * Returns { status: 'noop' } if email not found — avoids user enumeration.
   * Returns { status: 'already-verified' } if already confirmed.
   */
  async requestEmailVerification(emailInput) {
    const rawEmail = typeof emailInput === 'object' ? (emailInput?.email || emailInput?.storeOwnerEmailAddress) : emailInput;
    const email = (rawEmail || '').trim().toLowerCase();

    if (!email) {
      return { ok: true, status: 'noop' };
    }

    const storeOwner = await this.model.findOne({ email });

    if (!storeOwner) {
      return { ok: true, status: 'noop' };
    }

    if (storeOwner.isEmailVerified) {
      return { ok: true, status: 'already-verified' };
    }

    const { token, expires } = this._generateToken(24);

    await this.update(
      { _id: storeOwner._id },
      { emailVerificationToken: token, emailVerificationExpires: expires },
    );

    const verificationLink = this._buildClientLink('/verify-email', token);

    let emailSent = false;
    try {
      await sendEmail({
        to: storeOwner.email,
        subject: 'Verify your Velora seller account',
        text: `Confirm your Velora seller account by visiting: ${verificationLink}`,
        html: `<p>Confirm your Velora seller account by clicking below:</p><p><a href="${verificationLink}">Verify email</a></p><p>This link expires in 24 hours.</p>`,
      });
      emailSent = true;
    } catch (_error) {
      logger.error('Store owner verification email failed to send', _error);
    }

    return {
      ok: true,
      status: 'sent',
      emailSent,
      email: storeOwner.email,
      token: process.env.NODE_ENV === 'production' ? undefined : token,
    };
  }

  /** Confirms an email verification token and marks the account as verified. */
  async confirmEmailVerification(token) {
    if (!token) {
      return { ok: false, reason: 'missing-token' };
    }

    const storeOwner = await this.model.findOne({
      emailVerificationToken: token,
      emailVerificationExpires: { $gt: new Date() },
    });

    if (!storeOwner) {
      return { ok: false, reason: 'invalid-or-expired' };
    }

    await this.update(
      { _id: storeOwner._id },
      {
        isEmailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      },
    );

    return { ok: true, email: storeOwner.email };
  }

  // ─── Password Reset ──────────────────────────────────────────────────────────

  /**
   * Initiates a password reset flow for a seller.
   * Optionally pre-hashes `newPassword` as a pending hash so the reset
   * link click alone is enough to apply it (no second form submission needed).
   */
  async requestPasswordReset(emailInput, newPassword) {
    const rawEmail = typeof emailInput === 'object' ? (emailInput?.email || emailInput?.storeOwnerEmailAddress) : emailInput;
    const email = (rawEmail || '').trim().toLowerCase();

    if (!email) {
      return { ok: true, status: 'noop' };
    }

    const storeOwner = await this.model.findOne({ email });

    if (!storeOwner) {
      return { ok: true, status: 'noop' };
    }

    const { token, expires } = this._generateToken(1); // 1-hour window

    const updates = {
      passwordResetToken: token,
      passwordResetExpires: expires,
    };

    if (newPassword) {
      updates.pendingPasswordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    }

    await this.update({ _id: storeOwner._id }, updates);

    const resetLink = this._buildClientLink('/reset-password', token);

    let emailSent = false;
    try {
      await sendEmail({
        to: storeOwner.email,
        subject: 'Reset your Velora seller password',
        text: `Someone requested a seller password reset. Open: ${resetLink} (expires in 1 hour). If you did not request this, ignore the email.`,
        html: `<p>We received a request to reset your Velora seller password.</p><p>Click the button below within 1 hour to choose a new password:</p><p><a href="${resetLink}">Reset password</a></p><p>If you didn't request this, you can ignore this email.</p>`,
      });
      emailSent = true;
    } catch (_error) {
      logger.error('Store owner password reset email failed to send', _error);
    }

    return {
      ok: true,
      status: 'sent',
      emailSent,
      token: process.env.NODE_ENV === 'production' ? undefined : token,
    };
  }

  /**
   * Completes the password reset.
   * Priority: if `newPassword` is provided inline it takes precedence over
   * the pre-hashed `pendingPasswordHash` stored during requestPasswordReset.
   */
  async confirmPasswordReset(token, newPassword) {
    if (!token) {
      return { ok: false, reason: 'missing-token' };
    }

    const storeOwner = await this.model
      .findOne({
        passwordResetToken: token,
        passwordResetExpires: { $gt: new Date() },
      })
      .select('+pendingPasswordHash');

    if (!storeOwner) {
      return { ok: false, reason: 'invalid-or-expired' };
    }

    // Inline newPassword takes priority over the pre-stored pending hash.
    const passwordHash = newPassword
      ? await bcrypt.hash(newPassword, SALT_ROUNDS)
      : storeOwner.pendingPasswordHash;

    if (!passwordHash) {
      return { ok: false, reason: 'invalid-or-expired' };
    }

    await this.update(
      { _id: storeOwner._id },
      {
        password: passwordHash,
        pendingPasswordHash: null,
        passwordResetToken: null,
        passwordResetExpires: null,
      },
    );

    return { ok: true, email: storeOwner.email };
  }
})(StoreOwner);
