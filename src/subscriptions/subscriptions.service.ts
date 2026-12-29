import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Buffer } from 'node:buffer';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

function mpesaPhone(value: string) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '254' + digits.slice(1);
  if (digits.startsWith('7') && digits.length === 9) return '254' + digits;
  if (digits.startsWith('1') && digits.length === 9) return '254' + digits;
  throw new BadRequestException('Enter a valid Kenyan M-Pesa phone number.');
}

function mpesaTimestamp() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(new Date()).replace(/\D/g, '');
}

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPlans(activeOnly = true) {
    return this.prisma.advertPlan.findMany({
      where: activeOnly ? { isActive: true, agencyOnly: false } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { priceKsh: 'asc' }],
    });
  }

  async listAgencyPlans() {
    return this.prisma.advertPlan.findMany({
      where: { isActive: true, agencyOnly: true },
      orderBy: [{ sortOrder: 'asc' }, { priceKsh: 'asc' }],
    });
  }

  async createPlan(body: any) {
    const data = this.validatePlan(body);
    const slug = String(body.slug || body.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return this.prisma.advertPlan.create({ data: { ...data, slug } });
  }

  async updatePlan(id: string, body: any) {
    const current = await this.prisma.advertPlan.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Advert plan not found.');
    const data = this.validatePlan(body, true);
    return this.prisma.advertPlan.update({ where: { id }, data });
  }

  private validatePlan(body: any, partial = false) {
    const data: any = {};
    const numeric = ['priceKsh', 'durationDays', 'maxActiveAdverts', 'maxGalleryImages', 'maxVideos', 'priority', 'sortOrder'];
    for (const key of numeric) {
      if (body[key] === undefined && partial) continue;
      const value = Number(body[key]);
      if (!Number.isInteger(value) || value < (['priority', 'sortOrder', 'maxGalleryImages', 'maxVideos'].includes(key) ? 0 : 1)) {
        throw new BadRequestException(`${key} must be a valid non-negative/positive whole number.`);
      }
      data[key] = value;
    }
    for (const key of ['name', 'description']) {
      if (body[key] !== undefined) data[key] = body[key] === null ? null : String(body[key]).trim();
      else if (!partial && key === 'name') throw new BadRequestException('Plan name is required.');
    }
    for (const key of ['featuredPlacement', 'isActive', 'agencyOnly']) if (body[key] !== undefined) data[key] = Boolean(body[key]);
    if (body.features !== undefined) {
      if (!Array.isArray(body.features) || body.features.some((item: any) => typeof item !== 'string')) {
        throw new BadRequestException('Plan features must be a list of text values.');
      }
      data.features = body.features;
    }
    if (body.slug !== undefined) data.slug = String(body.slug).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return data;
  }

  async checkout(userId: string, body: any) {
    const [listing, plan] = await Promise.all([
      this.prisma.listing.findFirst({ where: { id: body.listingId, ownerId: userId, agencyId: null } }),
      this.prisma.advertPlan.findFirst({ where: { id: body.planId, isActive: true } }),
    ]);
    if (!listing) throw new NotFoundException('Advert not found in your account.');
    if (!plan) throw new NotFoundException('This subscription plan is unavailable.');
    const media = await this.prisma.listingMedia.findMany({ where: { listingId: listing.id }, select: { type: true } });
    const galleryCount = media.filter((item) => item.type === 'IMAGE').length;
    const videoCount = media.filter((item) => item.type === 'VIDEO').length;
    if (Math.max(0, galleryCount - 1) > plan.maxGalleryImages || videoCount > plan.maxVideos) {
      throw new BadRequestException(`This plan supports up to ${plan.maxGalleryImages} gallery photos and ${plan.maxVideos} videos. Update your advert media or select a plan with higher limits.`);
    }
    const phoneNumber = mpesaPhone(body.phoneNumber || listing.phone);
    const activeListingIds = await this.prisma.advertSubscription.findMany({
      where: { listing: { ownerId: userId }, status: 'ACTIVE', expiresAt: { gt: new Date() } },
      select: { listingId: true },
    });
    const activeCount = new Set(activeListingIds.map((item) => item.listingId)).size;
    const alreadySubscribed = activeListingIds.some((item) => item.listingId === listing.id);
    if (!alreadySubscribed && activeCount >= plan.maxActiveAdverts) {
      throw new BadRequestException(`This plan allows up to ${plan.maxActiveAdverts} active advert(s). Upgrade to a plan with a higher advert limit.`);
    }
    const credentials = await this.mpesaConfig();
    const subscription = await this.prisma.advertSubscription.create({
      data: {
        listingId: listing.id, planId: plan.id, status: 'PENDING_PAYMENT',
        payments: { create: { amountKsh: plan.priceKsh, phoneNumber, provider: 'MPESA' } },
      },
      include: { payments: true },
    });
    const payment = subscription.payments[0];
    try {
      const token = await this.getMpesaToken(credentials);
      const timestamp = mpesaTimestamp();
      const password = Buffer.from(`${credentials.shortcode}${credentials.passkey}${timestamp}`).toString('base64');
      const endpoint = credentials.environment === 'production'
        ? 'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest'
        : 'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: credentials.shortcode, Password: password, Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline', Amount: plan.priceKsh, PartyA: phoneNumber,
          PartyB: credentials.shortcode, PhoneNumber: phoneNumber, CallBackURL: credentials.callbackUrl,
          AccountReference: (process.env.MPESA_ACCOUNT_REFERENCE || 'NAIROBIHUB').slice(0, 12),
          TransactionDesc: `Advert ${plan.name}`.slice(0, 13),
        }),
      });
      const result: any = await response.json();
      if (!response.ok || result.ResponseCode !== '0' || !result.CheckoutRequestID) {
        throw new Error(result.errorMessage || result.ResponseDescription || 'M-Pesa could not start the payment.');
      }
      await this.prisma.advertPayment.update({
        where: { id: payment.id },
        data: { checkoutRequestId: result.CheckoutRequestID, merchantRequestId: result.MerchantRequestID || null },
      });
      return {
        subscriptionId: subscription.id, paymentStatus: 'PENDING',
        message: 'A payment prompt has been sent to your phone. Enter your M-Pesa PIN to complete payment.',
        checkoutRequestId: result.CheckoutRequestID,
      };
    } catch (error: any) {
      await this.prisma.advertPayment.update({
        where: { id: payment.id }, data: { status: 'FAILED', resultDescription: error.message || 'Payment initiation failed.' },
      });
      await this.prisma.advertSubscription.update({ where: { id: subscription.id }, data: { status: 'CANCELLED' } });
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException(error.message || 'M-Pesa payment could not be started. Try again later.');
    }
  }

  private async queryStkPushStatus(
    credentials: { shortcode: string; passkey: string; environment: string; consumerKey: string; consumerSecret: string; callbackUrl: string; callbackToken: string },
    checkoutRequestId: string,
  ): Promise<{ kind: 'success' | 'pending' | 'terminal-failure' | 'unknown'; resultCode?: number; description?: string }> {
    const base = credentials.environment === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
    try {
      const token = await this.getMpesaToken(credentials);
      const timestamp = mpesaTimestamp();
      const password = Buffer.from(`${credentials.shortcode}${credentials.passkey}${timestamp}`).toString('base64');
      const response = await fetch(`${base}/mpesa/stkpushquery/v1/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: credentials.shortcode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: checkoutRequestId,
        }),
      });
      const result: any = await response.json().catch(() => null);
      if (!response.ok || !result || result.ResponseCode !== '0' || result.ResultCode === undefined) {
        return { kind: 'unknown', description: result?.errorMessage || result?.ResponseDescription || 'Safaricom status is not yet available.' };
      }
      const resultCode = Number(result.ResultCode);
      if (resultCode === 0) return { kind: 'success', resultCode, description: result.ResultDesc };
      // Daraja uses 4999 while the customer transaction is still processing.
      if (resultCode === 4999) return { kind: 'pending', resultCode, description: result.ResultDesc };
      return { kind: 'terminal-failure', resultCode, description: result.ResultDesc };
    } catch {
      // A failed status query is not proof that the original payment failed.
      return { kind: 'unknown', description: 'Unable to verify the previous STK request with Safaricom.' };
    }
  }

  async agencyCheckout(userId: string, body: any) {
    const [agency, plan] = await Promise.all([
      this.prisma.agency.findUnique({ where: { ownerId: userId } }),
      this.prisma.advertPlan.findFirst({ where: { id: body.planId, isActive: true, agencyOnly: true } }),
    ]);
    if (!agency) throw new NotFoundException('No agency is associated with this account.');
    if (!plan) throw new NotFoundException('This agency subscription plan is unavailable.');
    const phoneNumber = mpesaPhone(body.phoneNumber || agency.phone || '');
    const credentials = await this.mpesaConfig();
    const existingPending = await this.prisma.agencySubscription.findFirst({
      where: { agencyId: agency.id, status: 'PENDING_PAYMENT', payments: { some: { status: 'PENDING' } } },
      include: { payments: { where: { status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    });
    const existingPayment = existingPending?.payments?.[0];
    if (existingPayment) {
      if (!existingPayment.checkoutRequestId) {
        throw new ConflictException('An agency payment request is already being initiated. Wait briefly and refresh the payment status.');
      }

      // Never assume a stored PENDING row means the customer still has a live
      // prompt. Ask Daraja first; only a confirmed terminal failure makes this
      // payment retryable. Query/network errors are treated as indeterminate,
      // so we do not risk issuing a duplicate charge.
      const previousStatus = await this.queryStkPushStatus(credentials, existingPayment.checkoutRequestId);
      if (previousStatus.kind === 'terminal-failure') {
        await this.prisma.$transaction(async (tx) => {
          await tx.agencyPayment.updateMany({
            where: { id: existingPayment.id, status: 'PENDING' },
            data: {
              status: 'FAILED',
              resultCode: previousStatus.resultCode,
              resultDescription: previousStatus.description || 'Safaricom confirmed that the previous STK request did not complete.',
            },
          });
          await tx.agencySubscription.updateMany({
            where: { id: existingPending.id, status: 'PENDING_PAYMENT' },
            data: { status: 'CANCELLED' },
          });
        });
      } else {
        return {
          paymentId: existingPayment.id,
          subscriptionId: existingPending.id,
          checkoutRequestId: existingPayment.checkoutRequestId,
          paymentStatus: 'PENDING',
          message: previousStatus.kind === 'success'
            ? 'Safaricom reports that this payment was processed. We are waiting for the payment confirmation callback; do not submit another payment.'
            : 'The previous M-Pesa request is still pending or its status cannot yet be confirmed. No duplicate prompt was sent. Refresh the payment status or try again later.',
        };
      }
    }
    const subscription = await this.prisma.agencySubscription.create({
      data: {
        agencyId: agency.id, planId: plan.id, status: 'PENDING_PAYMENT',
        payments: { create: { amountKsh: plan.priceKsh, phoneNumber, provider: 'MPESA' } },
      },
      include: { payments: true },
    });
    const payment = subscription.payments[0];
    try {
      const token = await this.getMpesaToken(credentials);
      const timestamp = mpesaTimestamp();
      const password = Buffer.from(`${credentials.shortcode}${credentials.passkey}${timestamp}`).toString('base64');
      const endpoint = credentials.environment === 'production'
        ? 'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest'
        : 'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: credentials.shortcode, Password: password, Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline', Amount: plan.priceKsh, PartyA: phoneNumber,
          PartyB: credentials.shortcode, PhoneNumber: phoneNumber, CallBackURL: credentials.callbackUrl,
          AccountReference: 'AGENCY-' + agency.id.slice(-8),
          TransactionDesc: `Agency ${plan.name}`.slice(0, 13),
        }),
      });
      const result: any = await response.json();
      if (!response.ok || result.ResponseCode !== '0' || !result.CheckoutRequestID) {
        throw new Error(result.errorMessage || result.ResponseDescription || 'M-Pesa could not start the payment.');
      }
      await this.prisma.agencyPayment.update({
        where: { id: payment.id },
        data: { checkoutRequestId: result.CheckoutRequestID, merchantRequestId: result.MerchantRequestID || null },
      });
      return {
        paymentId: payment.id,
        subscriptionId: subscription.id,
        checkoutRequestId: result.CheckoutRequestID,
        merchantRequestId: result.MerchantRequestID || null,
        paymentStatus: 'PENDING',
        message: 'An M-Pesa prompt has been sent to your phone. Enter your PIN to complete the agency subscription.',
      };
    } catch (error: any) {
      await this.prisma.agencyPayment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', resultDescription: error.message || 'Payment initiation failed.' },
      });
      await this.prisma.agencySubscription.update({ where: { id: subscription.id }, data: { status: 'CANCELLED' } });
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException(error.message || 'M-Pesa payment could not be started. Try again later.');
    }
  }

  async getAgencyPaymentStatus(userId: string, paymentId: string) {
    const payment = await this.prisma.agencyPayment.findFirst({
      where: { id: paymentId, subscription: { agency: { ownerId: userId } } },
      include: { subscription: { include: { plan: true } } },
    });
    if (!payment) throw new NotFoundException('Agency payment was not found.');
    const now = new Date();
    const subscription = payment.subscription;
    const subscriptionActive = subscription.status === 'ACTIVE'
      && Boolean(subscription.startsAt && subscription.startsAt <= now)
      && Boolean(subscription.expiresAt && subscription.expiresAt > now);
    return {
      paymentId: payment.id,
      subscriptionId: subscription.id,
      planName: subscription.plan.name,
      status: payment.status,
      subscriptionStatus: subscriptionActive ? 'ACTIVE' : subscription.status,
      resultCode: payment.resultCode,
      resultDescription: payment.resultDescription,
      mpesaReceiptNumber: payment.mpesaReceiptNumber,
      paidAt: payment.paidAt,
      checkoutRequestId: payment.checkoutRequestId,
      updatedAt: payment.updatedAt,
    };
  }

  async getMyAgencySubscription(userId: string) {
    const agency = await this.prisma.agency.findUnique({ where: { ownerId: userId }, select: { id: true } });
    if (!agency) throw new NotFoundException('No agency is associated with this account.');
    const subscriptions = await this.prisma.agencySubscription.findMany({
      where: { agencyId: agency.id },
      include: { plan: true, payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' }, take: 10,
    });
    return { subscriptions, current: subscriptions.find(item =>
      item.status === 'ACTIVE' && item.startsAt && item.startsAt <= new Date() && item.expiresAt && item.expiresAt > new Date()
    ) || null };
  }

  private encryptionKey() {
    const secret = process.env.MPESA_SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
      throw new ServiceUnavailableException('M-Pesa settings encryption is not configured. Set MPESA_SETTINGS_ENCRYPTION_KEY or JWT_SECRET on the backend.');
    }
    return scryptSync(secret, 'nairobihub-mpesa-settings-v1', 32);
  }

  private encryptSettings(value: any) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
  }

  private decryptSettings(value: string) {
    const [iv, tag, encrypted] = value.split('.');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8'));
  }

  private async storedMpesaSettings() {
    const row = await this.prisma.mpesaSettings.findUnique({ where: { id: 'primary' } });
    if (!row) return null;
    try { return this.decryptSettings(row.encryptedCredentials); }
    catch { throw new ServiceUnavailableException('Saved M-Pesa settings cannot be decrypted. Check MPESA_SETTINGS_ENCRYPTION_KEY.'); }
  }

  async getMpesaSettings() {
    const value = await this.storedMpesaSettings();
    return {
      configured: Boolean(value?.consumerKey && value?.consumerSecret && value?.shortcode && value?.passkey && value?.callbackUrl && value?.callbackToken),
      environment: value?.environment || 'sandbox',
      shortcode: value?.shortcode || '',
      callbackUrl: value?.callbackUrl || '',
      secrets: {
        consumerKey: Boolean(value?.consumerKey),
        consumerSecret: Boolean(value?.consumerSecret),
        passkey: Boolean(value?.passkey),
        callbackToken: Boolean(value?.callbackToken),
      },
    };
  }

  async saveMpesaSettings(body: any) {
    const allowed = ['consumerKey', 'consumerSecret', 'shortcode', 'passkey', 'callbackUrl', 'callbackToken'];
    const current = (await this.storedMpesaSettings()) || {};
    const next: any = { ...current };
    for (const key of allowed) {
      if (body[key] !== undefined && String(body[key]).trim() !== '') next[key] = String(body[key]).trim();
    }
    const environment = String(body.environment || current.environment || 'sandbox').toLowerCase();
    if (!['sandbox', 'production'].includes(environment)) throw new BadRequestException('Environment must be sandbox or production.');
    next.environment = environment;
    if (!next.callbackToken) throw new BadRequestException('A callback security token is required.');
    if (next.callbackUrl && !/^https:\/\//i.test(next.callbackUrl)) throw new BadRequestException('Callback URL must use HTTPS.');
    const encryptedCredentials = this.encryptSettings(next);
    await this.prisma.mpesaSettings.upsert({
      where: { id: 'primary' },
      create: { id: 'primary', encryptedCredentials },
      update: { encryptedCredentials },
    });
    return this.getMpesaSettings();
  }

  private async mpesaConfig() {
    const stored = await this.storedMpesaSettings();
    const config = {
      consumerKey: stored?.consumerKey || process.env.MPESA_CONSUMER_KEY || '',
      consumerSecret: stored?.consumerSecret || process.env.MPESA_CONSUMER_SECRET || '',
      shortcode: stored?.shortcode || process.env.MPESA_SHORTCODE || '',
      passkey: stored?.passkey || process.env.MPESA_PASSKEY || '',
      callbackUrl: stored?.callbackUrl || process.env.MPESA_CALLBACK_URL || '',
      callbackToken: stored?.callbackToken || process.env.MPESA_CALLBACK_TOKEN || '',
      environment: stored?.environment || process.env.MPESA_ENVIRONMENT || 'sandbox',
    };
    if (Object.values(config).some((value) => !value)) {
      throw new ServiceUnavailableException('M-Pesa checkout is not configured yet. Add the Daraja API credentials and callback settings in the admin dashboard.');
    }
    return config;
  }

  private async getMpesaToken(config: { consumerKey: string; consumerSecret: string; shortcode: string; passkey: string; callbackUrl: string; callbackToken: string; environment: string }) {
    const base = config.environment === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
    const auth = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
    const response = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const result: any = await response.json();
    if (!response.ok || !result.access_token) throw new ServiceUnavailableException('Unable to authenticate with M-Pesa.');
    return result.access_token as string;
  }

  async handleMpesaCallback(token: string, body: any) {
    const settings = await this.storedMpesaSettings();
    const expected = settings?.callbackToken || process.env.MPESA_CALLBACK_TOKEN;
    if (!expected || token !== expected) throw new BadRequestException('Invalid callback token.');
    const callback = body?.Body?.stkCallback;
    if (!callback?.CheckoutRequestID) throw new BadRequestException('Invalid M-Pesa callback payload.');
    const agencyPayment = await this.prisma.agencyPayment.findUnique({
      where: { checkoutRequestId: callback.CheckoutRequestID },
      include: { subscription: { include: { plan: true, agency: true } } },
    });
    if (agencyPayment) {
      if (agencyPayment.status !== 'PENDING') return { ResultCode: 0, ResultDesc: 'Callback acknowledged.' };
      const agencyMetadata = callback.CallbackMetadata?.Item || [];
      const agencyAmount = Number(agencyMetadata.find((item: any) => item.Name === 'Amount')?.Value || 0);
      const agencyReceipt = agencyMetadata.find((item: any) => item.Name === 'MpesaReceiptNumber')?.Value || null;
      if (Number(callback.ResultCode) !== 0 || agencyAmount !== agencyPayment.amountKsh) {
        await this.prisma.agencyPayment.updateMany({
          where: { id: agencyPayment.id, status: 'PENDING' },
          data: { status: 'FAILED', resultCode: Number(callback.ResultCode), resultDescription: callback.ResultDesc || 'Payment failed.' },
        });
        return { ResultCode: 0, ResultDesc: 'Callback acknowledged.' };
      }
      const paidAt = new Date();
      const activation = await this.prisma.$transaction(async (tx) => {
        // Claim the pending payment atomically so a repeated/concurrent callback
        // cannot activate the same subscription more than once.
        const claimed = await tx.agencyPayment.updateMany({
          where: { id: agencyPayment.id, status: 'PENDING' },
          data: { status: 'SUCCESS', resultCode: 0, resultDescription: callback.ResultDesc || 'Payment successful.', mpesaReceiptNumber: agencyReceipt, paidAt },
        });
        if (claimed.count !== 1) return false;
        const currentAgencySubscription = await tx.agencySubscription.findFirst({
          where: { agencyId: agencyPayment.subscription.agencyId, status: 'ACTIVE', expiresAt: { gt: paidAt } },
          orderBy: { expiresAt: 'desc' },
        });
        const agencyStartsAt = currentAgencySubscription?.expiresAt && currentAgencySubscription.expiresAt > paidAt
          ? currentAgencySubscription.expiresAt : paidAt;
        const expiresAt = new Date(agencyStartsAt.getTime() + agencyPayment.subscription.plan.durationDays * 86400000);
        await tx.agencySubscription.update({
          where: { id: agencyPayment.subscriptionId },
          data: { status: 'ACTIVE', startsAt: agencyStartsAt, expiresAt },
        });
        if (agencyStartsAt <= paidAt) {
          await tx.listing.updateMany({
            where: { agencyId: agencyPayment.subscription.agencyId },
            data: { isPublished: false },
          });
          const eligibleAgencyListings = await tx.listing.findMany({
            where: { agencyId: agencyPayment.subscription.agencyId, status: 'APPROVED' },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
            take: agencyPayment.subscription.plan.maxActiveAdverts,
          });
          if (eligibleAgencyListings.length) await tx.listing.updateMany({
            where: { id: { in: eligibleAgencyListings.map((item) => item.id) } },
            data: { isPublished: true },
          });
        }
        return true;
      });
      return { ResultCode: 0, ResultDesc: activation ? 'Agency subscription activated.' : 'Callback acknowledged.' };
    }
    const payment = await this.prisma.advertPayment.findUnique({
      where: { checkoutRequestId: callback.CheckoutRequestID },
      include: { subscription: { include: { plan: true, listing: true } } },
    });
    if (!payment || payment.status !== 'PENDING') return { ResultCode: 0, ResultDesc: 'Callback acknowledged.' };
    const metadata = callback.CallbackMetadata?.Item || [];
    const amount = Number(metadata.find((item: any) => item.Name === 'Amount')?.Value || 0);
    const receipt = metadata.find((item: any) => item.Name === 'MpesaReceiptNumber')?.Value || null;
    if (Number(callback.ResultCode) !== 0 || amount !== payment.amountKsh) {
      await this.prisma.advertPayment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', resultCode: Number(callback.ResultCode), resultDescription: callback.ResultDesc || 'Payment failed.' },
      });
      return { ResultCode: 0, ResultDesc: 'Callback acknowledged.' };
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const currentActive = await tx.advertSubscription.findFirst({
        where: { listingId: payment.subscription.listingId, status: 'ACTIVE', expiresAt: { gt: now } },
        orderBy: { expiresAt: 'desc' },
      });
      const startsAt = currentActive?.expiresAt && currentActive.expiresAt > now ? currentActive.expiresAt : now;
      const expiresAt = new Date(startsAt.getTime() + payment.subscription.plan.durationDays * 86400000);
      await tx.advertSubscription.updateMany({
        where: { listingId: payment.subscription.listingId, status: 'ACTIVE' },
        data: { status: 'CANCELLED' },
      });
      await tx.advertPayment.update({
        where: { id: payment.id },
        data: { status: 'SUCCESS', resultCode: 0, resultDescription: callback.ResultDesc || 'Payment successful.', mpesaReceiptNumber: receipt, paidAt: startsAt },
      });
      await tx.advertSubscription.update({
        where: { id: payment.subscriptionId },
        data: { status: 'ACTIVE', startsAt, expiresAt },
      });
      // A verified successful payment both approves and publishes the listing.
      // The public listings endpoint additionally requires this active subscription.
      await tx.listing.update({
        where: { id: payment.subscription.listingId },
        data: { status: 'APPROVED', isPublished: true },
      });
    });
    return { ResultCode: 0, ResultDesc: 'Callback acknowledged.' };
  }

  async expireDueSubscriptions() {
    const now = new Date();
    const due = await this.prisma.advertSubscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: now } },
      select: { id: true, listingId: true },
    });
    const dueAgency = await this.prisma.agencySubscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: now } },
      select: { id: true, agencyId: true },
    });
    if (!due.length && !dueAgency.length) return 0;
    await this.prisma.$transaction(async (tx) => {
      if (due.length) await tx.advertSubscription.updateMany({
        where: { id: { in: due.map((item) => item.id) } },
        data: { status: 'EXPIRED' },
      });
      if (dueAgency.length) await tx.agencySubscription.updateMany({
        where: { id: { in: dueAgency.map((item) => item.id) } },
        data: { status: 'EXPIRED' },
      });
      for (const listingId of [...new Set(due.map((item) => item.listingId))]) {
        const stillActive = await tx.advertSubscription.count({
          where: { listingId, status: 'ACTIVE', expiresAt: { gt: now } },
        });
        if (!stillActive) await tx.listing.update({ where: { id: listingId }, data: { isPublished: false } });
      }
      for (const agencyId of [...new Set(dueAgency.map((item) => item.agencyId))]) {
        const currentAgencyPlan = await tx.agencySubscription.findFirst({
          where: { agencyId, status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
          include: { plan: true },
          orderBy: { startsAt: 'desc' },
        });
        await tx.listing.updateMany({ where: { agencyId }, data: { isPublished: false } });
        if (currentAgencyPlan) {
          const eligibleListings = await tx.listing.findMany({
            where: { agencyId, status: 'APPROVED' },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
            take: currentAgencyPlan.plan.maxActiveAdverts,
          });
          if (eligibleListings.length) await tx.listing.updateMany({
            where: { id: { in: eligibleListings.map((item) => item.id) } },
            data: { isPublished: true },
          });
        }
      }
    });
    return due.length + dueAgency.length;
  }

  async getMySubscriptions(userId: string) {
    await this.expireDueSubscriptions();
    return this.prisma.advertSubscription.findMany({
      where: { listing: { ownerId: userId } },
      include: { plan: true, payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
